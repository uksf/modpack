const { setTimeout: sleep } = require('node:timers/promises');

const SHUTDOWN_PHASES = ['shutdown:admitStop', 'shutdown:freeze', 'shutdown:capture', 'shutdown:drain', 'shutdown:shutdown', 'shutdown:close'];
const END_PHASES = ['end:admitStop', 'end:freeze', 'end:capture', 'end:drain', 'end:shutdown', 'end:close'];
const RESTART_THEN_SHUTDOWN = [
    'restart:admitStop', 'restart:freeze', 'restart:capture', 'restart:drain', 'restart:shutdown',
    'shutdown:drain', 'shutdown:close'
];
const SEALED = ['client:done', 'hc:done', 'server:done'];
const CAPTURE_SPEC_PRODUCERS = ['client:done', 'hc:open', 'server:done'];

const SHUTDOWN = { goal: 'shutdown', phase: 'close', phases: SHUTDOWN_PHASES, producers: SEALED };
const UNSEALED = ['client:open', 'hc:open', 'server:open'];
const RESTARTED = { goal: null, phase: null, phases: [], present: ['server:open'] };
const END = { goal: 'end', phase: 'close', phases: END_PHASES, producers: SEALED };
const RESTART_SAVE = { goal: 'shutdown', phase: 'close', phases: RESTART_THEN_SHUTDOWN, producers: SEALED };
const OPEN = { goal: null, phase: null, phases: [], producers: UNSEALED };
const OPEN_WITHOUT_HC = { ...OPEN, producers: ['client:open', 'server:open'] };
const CAPTURE = { goal: 'shutdown', phase: 'close', phases: SHUTDOWN_PHASES, producers: CAPTURE_SPEC_PRODUCERS, departed: ['hc:open'] };

function phaseSequence(row) {
    return (row.phases || []).filter(item => item && item.phase).map(item => `${item.goal}:${item.phase}`);
}

function producerState(producer) {
    return `${producer.role || 'unknown'}:${producer.seal || 'open'}`;
}

function producerStates(row) {
    return (row.reportedProducers || []).map(producerState).sort();
}

function departedStates(row) {
    return (row.reportedProducers || []).filter(producer => producer.departed).map(producerState).sort();
}

function lifecycleMatches(row, expected) {
    const phases = phaseSequence(row || {});
    const producers = producerStates(row || {});
    const departed = departedStates(row || {});
    const wanted = expected.producers ? expected.producers.slice().sort() : null;
    const ok = !!row && (expected.run === undefined || row.run === expected.run)
        && (expected.otherRun === undefined || (!!row.run && row.run !== expected.otherRun))
        && (row.goal || null) === expected.goal && (row.phase || null) === expected.phase
        && JSON.stringify(phases) === JSON.stringify(expected.phases)
        && (!wanted || JSON.stringify(producers) === JSON.stringify(wanted))
        && (expected.present || []).every(state => producers.includes(state))
        && (expected.departed || []).every(state => departed.includes(state));
    return {
        ok,
        detail: `run ${row && row.run} goal ${row && row.goal} phase ${row && row.phase} phases ${JSON.stringify(phases)} producers ${JSON.stringify(producers)} departed ${JSON.stringify(departed)}`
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
                if (match.ok) return { ...match, row };
            }
        } catch (error) {
            if (bestScore < 0) best = { ok: false, detail: error.message };
        }
        await sleep(250);
    }
    return best;
}

module.exports = { lifecycleMatches, readReportedLifecycle, SHUTDOWN, END, OPEN, OPEN_WITHOUT_HC, RESTARTED, RESTART_SAVE, CAPTURE };
