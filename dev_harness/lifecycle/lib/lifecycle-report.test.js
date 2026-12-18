const test = require('node:test');
const assert = require('node:assert/strict');
const { lifecycleMatches, SHUTDOWN, RESTART_SAVE, CAPTURE } = require('./lifecycle-report');

function row(phases, producers, goal = 'shutdown', phase = 'shutdown') {
    return {
        goal,
        phase,
        phases: phases.map(item => {
            const [itemGoal, itemPhase] = item.split(':');
            return { goal: itemGoal, phase: itemPhase, at: '2026-12-18T18:00:00.000Z' };
        }),
        reportedProducers: producers.map(item => {
            const [role, seal] = item.split(':');
            return { id: 1, role, seal: seal === 'open' ? '' : seal };
        })
    };
}

test('a shutdown row matches only when every phase and seal is present', () => {
    const seen = row(SHUTDOWN.phases, ['server:done', 'hc:done', 'client:done']);
    assert.equal(lifecycleMatches(seen, SHUTDOWN).ok, true);
    assert.equal(lifecycleMatches(seen, SHUTDOWN).detail, 'goal shutdown phase shutdown phases ["shutdown:admitStop","shutdown:freeze","shutdown:capture","shutdown:drain","shutdown:shutdown"] producers ["client:done","hc:done","server:done"]');
});

test('an old modpack row with no lifecycle report fails the shutdown check', () => {
    const match = lifecycleMatches({ goal: null, phase: null, phases: [], reportedProducers: [] }, SHUTDOWN);
    assert.equal(match.ok, false);
    assert.match(match.detail, /goal null phase null phases \[\] producers \[\]/);
});

test('a restart save row keeps the second drain under shutdown and stays in drain', () => {
    const seen = row(RESTART_SAVE.phases, ['client:done', 'server:done', 'hc:done'], 'shutdown', 'drain');
    assert.equal(lifecycleMatches(seen, RESTART_SAVE).ok, true);
    assert.equal(lifecycleMatches(seen, RESTART_SAVE).detail, 'goal shutdown phase drain phases ["restart:admitStop","restart:freeze","restart:capture","restart:drain","restart:shutdown","shutdown:drain"] producers ["client:done","hc:done","server:done"]');
    assert.equal(lifecycleMatches(row(SHUTDOWN.phases, ['client:done', 'server:done', 'hc:done']), RESTART_SAVE).ok, false);
});

test('capture spec expects the kicked headless client still open', () => {
    const seen = row(CAPTURE.phases, ['server:done', 'client:done', 'hc:open']);
    assert.equal(lifecycleMatches(seen, CAPTURE).ok, true);
    assert.equal(lifecycleMatches(seen, SHUTDOWN).ok, false);
});
