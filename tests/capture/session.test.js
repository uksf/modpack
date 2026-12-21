const test = require('node:test');
const assert = require('node:assert/strict');
const { runBatch, selectCases } = require('./session');
const { instantDeath } = require('./vr-proof');

function fakeRun(appendOnStart) {
  const logs = { server: 'boot\n', player: '' };
  const assertions = [];
  const calls = [];
  return {
    assertions,
    calls,
    async sqf(action, options) {
      calls.push(`${options.role} ${action} ${action === 'cleanup' ? '' : options.payload || ''}`.trim());
      if (action === 'cleanup') logs.server += `[LC] cleanupDone server 3.0 ${options.payload} 0\n`;
      if (action === 'start' && options.role === 'server') logs.server += appendOnStart[options.payload] || '';
      return { pass: true };
    },
    async waitLog(role, pattern, options = {}) {
      const text = logs[role] || '';
      const source = options.fromStart ? text : text.slice(options.cursor || 0);
      return { match: source.match(pattern), text: source };
    },
    async stop() {
      return { survivors: [], serverLog: `${logs.server}\nserverCommand '#shutdown' by server` };
    },
    assert(name, actual, expected) {
      assertions.push({ name, actual, expected, pass: actual === expected });
    },
  };
}

const CASES = [
  { id: 'a', script: 'alpha', roles: ['server'], done: /ALPHA done/, timeoutMs: 5, proof: () => [['alpha row', 'ok', 'ok']] },
  { id: 'b', script: 'beta', roles: ['server', 'player'], timeoutMs: 5, proof: () => [['beta row', 'missing', 'ok']] },
];

test('a batch starts each script on its roles, cleans up after each case and evaluates each proof after one stop', async () => {
  const run = fakeRun({ alpha: '[LC] scriptEnd server 1.0 alpha 1234abcd-1\nALPHA done\n', beta: '[LC] scriptEnd server 2.0 beta 1234abcd-1\n' });
  await runBatch(run, CASES, 'b,a');
  assert.deepEqual(run.calls, ['server start beta', 'player start beta', 'server cleanup', 'server start alpha', 'server cleanup']);
  const failed = run.assertions.filter(item => !item.pass).map(item => `${item.name}=${item.actual}`);
  assert.deepEqual(failed, ['b: beta row=missing']);
});

test('a script that never ends fails its own case by name and the batch still stops', async () => {
  const run = fakeRun({ beta: '[LC] scriptEnd server 2.0 beta 1234abcd-1\n' });
  await runBatch(run, CASES, 'a,b');
  const failed = run.assertions.filter(item => !item.pass).map(item => item.name);
  assert.deepEqual(failed, ['a: server script ended', 'a: completion line', 'b: beta row']);
  assert.equal(run.assertions.find(item => item.name === 'a: server script ended').actual, 'server alpha did not end within 5 ms');
});

test('a log wait ignores a match written before its cursor', async () => {
  const { waitServer } = require('./session');
  const run = fakeRun({});
  const text = 'early ALPHA\nlate BETA\n';
  run.waitLog = async () => ({ match: null, text });
  const match = await waitServer(run, /(ALPHA|BETA)/, 'early ALPHA\n'.length, 50, 'later token');
  assert.equal(match[1], 'BETA');
});

test('an unknown case id is refused with the known ids', () => {
  assert.throws(() => selectCases(CASES, 'a,zz'), /unknown case zz; known a,b/);
});

test('instant death fails closed on missing setup lines and absent rows', () => {
  const pairs = instantDeath('', []);
  assert.deepEqual(pairs.map(([name, actual]) => `${name}=${actual}`), [
    'instant-death setup completed=no completion line',
    'server instant-death setup is local=missing setup line',
    'server death has exactly one preceding identity and class row={"id":"","type":"","side":"","producers":[],"identity":[],"classes":[],"deaths":[]}',
    'hc instant-death setup is local=missing setup line',
    'hc death has exactly one preceding identity and class row={"id":"","type":"","side":"","producers":[],"identity":[],"classes":[],"deaths":[]}',
  ]);
});
