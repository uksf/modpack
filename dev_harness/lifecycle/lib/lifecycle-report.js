const { sleep } = require('./sleep');

const SHUTDOWN_PHASES = ['shutdown:admitStop', 'shutdown:freeze', 'shutdown:capture', 'shutdown:drain', 'shutdown:shutdown'];
const RESTART_THEN_SHUTDOWN = [
    'restart:admitStop', 'restart:freeze', 'restart:capture', 'restart:drain', 'restart:shutdown',
    'shutdown:drain'
];
const SEALED = ['client:done', 'hc:done', 'server:done'];
const CAPTURE_SPEC_PRODUCERS = ['client:done', 'hc:open', 'server:done'];

const SHUTDOWN = { goal: 'shutdown', phase: 'shutdown', phases: SHUTDOWN_PHASES, producers: SEALED };
const RESTART_SAVE = { goal: 'shutdown', phase: 'drain', phases: RESTART_THEN_SHUTDOWN, producers: SEALED };
const CAPTURE = { goal: 'shutdown', phase: 'shutdown', phases: SHUTDOWN_PHASES, producers: CAPTURE_SPEC_PRODUCERS };

function phaseSequence(row) {
    return (row.phases || []).filter(item => item && item.phase).map(item => `${item.goal}:${item.phase}`);
}

function producerStates(row) {
    return (row.reportedProducers || []).map(producer => `${producer.role || 'unknown'}:${producer.seal || 'open'}`).sort();
}

function lifecycleMatches(row, expected) {
    const phases = phaseSequence(row || {});
    const producers = producerStates(row || {});
    const wanted = expected.producers.slice().sort();
    const ok = !!row && row.goal === expected.goal && row.phase === expected.phase
        && JSON.stringify(phases) === JSON.stringify(expected.phases)
        && JSON.stringify(producers) === JSON.stringify(wanted);
    return {
        ok,
        detail: `goal ${row && row.goal} phase ${row && row.phase} phases ${JSON.stringify(phases)} producers ${JSON.stringify(producers)}`
    };
}

async function readReportedLifecycle(ctx, expected, timeoutMs) {
    if (!ctx.api || typeof ctx.api.lifecycle !== 'function') {
        return { ok: false, detail: 'lifecycle endpoint is not available' };
    }
    const deadline = Date.now() + timeoutMs;
    let best = { ok: false, detail: 'no lifecycle row' };
    let bestScore = -1;
    while (Date.now() < deadline) {
        try {
            const row = await ctx.api.lifecycle(ctx.serverName);
            if (row) {
                const match = lifecycleMatches(row, expected);
                const scored = phaseSequence(row).length + producerStates(row).length;
                if (scored >= bestScore) {
                    best = match;
                    bestScore = scored;
                }
                if (match.ok) return match;
            }
        } catch (error) {
            if (bestScore < 0) best = { ok: false, detail: error.message };
        }
        await sleep(250);
    }
    return best;
}

module.exports = { lifecycleMatches, readReportedLifecycle, SHUTDOWN, RESTART_SAVE, CAPTURE };
