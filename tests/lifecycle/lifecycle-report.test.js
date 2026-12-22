const test = require('node:test');
const assert = require('node:assert/strict');
const { lifecycleMatches, SHUTDOWN, END, RESTARTED, RESTART_SAVE, CAPTURE } = require('./lifecycle-report');

function row(phases, producers, goal = 'shutdown', phase = ((phases.at(-1) || 'shutdown:close').split(':')[1]), run = 'run-a') {
    return {
        run,
        goal,
        phase,
        phases: phases.map(item => {
            const [itemGoal, itemPhase] = item.split(':');
            return { goal: itemGoal, phase: itemPhase, at: '2026-12-18T18:00:00.000Z' };
        }),
        reportedProducers: producers.map(item => {
            const [role, seal, departed] = item.split(':');
            return { id: 1, role, seal: seal === 'open' ? '' : seal, departed: departed === 'departed' };
        })
    };
}

test('a shutdown row matches only when every phase and seal is present', () => {
    const seen = row(SHUTDOWN.phases, ['server:done', 'hc:done', 'client:done:departed']);
    assert.equal(lifecycleMatches(seen, SHUTDOWN).ok, true);
    assert.equal(lifecycleMatches(seen, SHUTDOWN).detail, 'run run-a goal shutdown phase close phases ["shutdown:admitStop","shutdown:freeze","shutdown:capture","shutdown:drain","shutdown:shutdown","shutdown:close"] producers ["client:done","hc:done","server:done"] departed ["client:done"]');
});

test('an old modpack row with no lifecycle report fails the shutdown check', () => {
    const match = lifecycleMatches({ run: null, goal: null, phase: null, phases: [], reportedProducers: [] }, SHUTDOWN);
    assert.equal(match.ok, false);
    assert.equal(match.detail, 'run null goal null phase null phases [] producers [] departed []');
});

test('a restart save row keeps the second drain under shutdown and then closes', () => {
    const seen = row(RESTART_SAVE.phases, ['client:done', 'server:done', 'hc:done'], 'shutdown', 'close');
    assert.equal(lifecycleMatches(seen, RESTART_SAVE).ok, true);
    assert.equal(lifecycleMatches(row(SHUTDOWN.phases, ['client:done', 'server:done', 'hc:done']), RESTART_SAVE).ok, false);
});

test('capture spec expects the kicked headless client departed with its seal open', () => {
    assert.equal(lifecycleMatches(row(CAPTURE.phases, ['server:done', 'client:done', 'hc:open:departed']), CAPTURE).ok, true);
    assert.equal(lifecycleMatches(row(CAPTURE.phases, ['server:done', 'client:done', 'hc:open']), CAPTURE).ok, false);
});

test('an end row needs the end goal on every phase and sealed producers', () => {
    assert.equal(lifecycleMatches(row(END.phases, ['server:done', 'client:done', 'hc:done'], 'end'), END).ok, true);
    assert.equal(lifecycleMatches(row(END.phases, ['server:open', 'client:open', 'hc:open'], 'end'), END).ok, false);
});

test('a restarted run must differ from the first run and carry no phases', () => {
    const expected = { ...RESTARTED, otherRun: 'run-a' };
    const restarted = row([], ['server:open', 'client:open'], '', null, 'run-b');
    assert.equal(lifecycleMatches(restarted, expected).ok, true);
    assert.equal(lifecycleMatches({ ...restarted, run: 'run-a' }, expected).ok, false);
    assert.equal(lifecycleMatches(row([], ['client:open'], '', null, 'run-b'), expected).ok, false);
    assert.equal(lifecycleMatches(row(['restart:admitStop'], ['server:open', 'client:open'], 'restart', 'admitStop', 'run-b'), expected).ok, false);
});
