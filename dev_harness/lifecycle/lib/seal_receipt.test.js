const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

const root = path.resolve(__dirname, '../../../addons/telemetry');

function read(name) {
  return fs.readFileSync(path.join(root, 'functions', name), 'utf8');
}

function body(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

function conditions(source, marker) {
  const stop = source.indexOf(marker);
  assert.ok(stop >= 0, `missing ${marker}`);
  const found = [];
  let at = source.indexOf('if (');
  while (at >= 0 && at < stop) {
    let depth = 0;
    for (let i = at + 3; i < stop; i += 1) {
      if (source[i] === '(') depth += 1;
      if (source[i] === ')') {
        depth -= 1;
        if (depth === 0) {
          found.push({ expr: source.slice(at + 4, i), then: source.slice(i + 1, source.indexOf('};', i)).trim() });
          break;
        }
      }
    }
    at = source.indexOf('if (', at + 4);
  }
  return found;
}

function splitAnd(expr) {
  const parts = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < expr.length; i += 1) {
    if (expr[i] === '{') depth += 1;
    if (expr[i] === '}') depth -= 1;
    if (depth === 0 && expr.slice(i, i + 2) === '&&') {
      parts.push(expr.slice(start, i));
      start = i + 2;
    }
  }
  parts.push(expr.slice(start));
  return parts;
}

function atom(expr, env) {
  const text = expr.trim().replace(/^\{|\}$/g, '').trim();
  if (text === '_sealStatus isEqualTo "sealed"') return env.sealStatus === 'sealed';
  if (text === '_sealStatus isNotEqualTo "sealed"') return env.sealStatus !== 'sealed';
  if (text === '_sealStatus isNotEqualTo "error"') return env.sealStatus !== 'error';
  if (text === '_flushing') return env.flushing;
  if (text === '_rawFlush isEqualTo ""') return env.response === '';
  if (text === 'diag_tickTime < _flushDeadline') return env.now < env.flushDeadline;
  if (text === 'diag_tickTime < _deadline') return env.now < env.deadline;
  throw new Error(`unhandled seal condition: ${text}`);
}

function decide(expr, env) {
  return splitAnd(expr).every(part => atom(part, env));
}

function tick(source, env) {
  const state = { ...env, response: env.sealStatus === 'sealed' && env.flushing ? env.response : '' };
  for (const { expr, then } of conditions(source, 'call CBA_fnc_removePerFrameHandler')) {
    if (!expr.includes('_sealStatus')) continue;
    if (!decide(expr, state)) continue;
    if (then.startsWith('exitWith')) return { waiting: true, sealStatus: state.sealStatus, flush: state.response };
    if (then.includes('_sealStatus = "timeout";')) state.sealStatus = 'timeout';
  }
  return { waiting: false, sealStatus: state.sealStatus, flush: state.response };
}

const committed = '["committed","5e04","run-server","7",1]';

test('seal forwards the flush receipt and stops waiting without one only at the flush deadline', () => {
  const source = body(read('fnc_seal.sqf'));
  assert.match(source, /private _flushState = \[_rawFlush\] call FUNC\(receipt\);/);
  const base = { sealStatus: 'sealed', flushing: true, deadline: 10, flushDeadline: 20 };
  assert.deepEqual(tick(source, { ...base, response: committed, now: 5 }), { waiting: false, sealStatus: 'sealed', flush: committed });
  assert.deepEqual(tick(source, { ...base, response: '', now: 15 }), { waiting: true, sealStatus: 'sealed', flush: '' });
  assert.deepEqual(tick(source, { ...base, response: '', now: 21 }), { waiting: false, sealStatus: 'sealed', flush: '' });
  assert.deepEqual(tick(source, { ...base, flushing: false, response: committed, now: 5 }), { waiting: false, sealStatus: 'sealed', flush: '' });
});

test('an unsealed writer waits until the seal deadline, then reports timeout, and a terminal error reports at once', () => {
  const source = body(read('fnc_seal.sqf'));
  const base = { flushing: true, deadline: 10, flushDeadline: 20, response: committed };
  assert.deepEqual(tick(source, { ...base, sealStatus: 'sealing', now: 5 }), { waiting: true, sealStatus: 'sealing', flush: '' });
  assert.deepEqual(tick(source, { ...base, sealStatus: 'sealing', now: 11 }), { waiting: false, sealStatus: 'timeout', flush: '' });
  assert.deepEqual(tick(source, { ...base, sealStatus: 'error', now: 5 }), { waiting: false, sealStatus: 'error', flush: '' });
});

function fresh(server) {
  return {
    isServer: server,
    hasInterface: !server,
    role: server ? 'server' : 'client',
    captureActive: false,
    opens: 0,
    events: [],
    scheduled: [],
  };
}

function extension(world, command) {
  if (command === 'telemetryStatus') return '["idle"]';
  if (command === 'telemetryOpen') {
    world.opens += 1;
    if (world.opens === 1) return 'error: busy';
    world.events.push('open-ok');
    return 'ok';
  }
  if (command === 'telemetryToken') {
    world.events.push(world.events.includes('open-ok') ? 'token-after-ok' : 'token-before-ok');
    return 'ok';
  }
  return '';
}

function runCaptureStart(world) {
  const source = body(read('fnc_captureStart.sqf'));
  const result = extension(world, 'telemetryOpen');
  if ((result === 'error: busy' || result === 'error: timeout') && source.includes('call FUNC(captureRetry)')) {
    runNamed('captureRetry', world);
    return false;
  }
  if (result !== 'ok') return false;
  world.captureActive = true;
  if (source.includes('call FUNC(clientReady)')) runNamed('clientReady', world);
  if (world.isServer && world.role === 'server' && source.includes('call FUNC(admitConnected)')) runNamed('admitConnected', world);
  return true;
}

function runNamed(name, world) {
  const source = body(read(`fnc_${name}.sqf`));
  if (name === 'captureRetry') {
    const block = source.slice(source.indexOf('[{'), source.indexOf('}, 0.2'));
    world.scheduled.push(block);
    return;
  }
  if (name === 'clientReady') {
    if (source.includes('telemetryToken')) extension(world, 'telemetryToken');
    return;
  }
  if (name === 'admitConnected') {
    world.events.push(world.events.includes('open-ok') ? 'admit-after-ok' : 'admit-before-ok');
  }
}

function afterStart(source) {
  const at = source.indexOf('call FUNC(captureStart)');
  return at < 0 ? '' : source.slice(at);
}

function runClient(world) {
  const source = body(read('fnc_clientAdmit.sqf'));
  if (extension(world, 'telemetryStatus') === '') return;
  runCaptureStart(world);
  const rest = afterStart(source);
  if (rest.includes('telemetryToken')) extension(world, 'telemetryToken');
  if (rest.includes('admitAck') && world.captureActive) world.events.push('ack');
}

function runServer(world) {
  const source = body(read('fnc_admitBegin.sqf'));
  runCaptureStart(world);
  const rest = afterStart(source);
  if (rest.includes('addMissionEventHandler') || rest.includes('admitOwner')) {
    world.events.push(world.events.includes('open-ok') ? 'admit-after-ok' : 'admit-before-ok');
  }
}

function drain(world) {
  while (world.scheduled.length > 0) {
    const block = world.scheduled.shift();
    const result = extension(world, 'telemetryOpen');
    if (result === 'error: busy' || result === 'error: timeout') continue;
    if (result === 'ok' && block.includes('call FUNC(captureStart)')) runCaptureStart(world);
  }
}

test('a busy open does not publish a token or admit machines', () => {
  const client = fresh(false);
  runClient(client);
  drain(client);
  assert.equal(client.events.includes('token-before-ok'), false, client.events.join(','));
  assert.equal(client.events.includes('token-after-ok'), true, client.events.join(','));
  const server = fresh(true);
  runServer(server);
  drain(server);
  assert.equal(server.events.includes('admit-before-ok'), false, server.events.join(','));
  assert.equal(server.events.includes('admit-after-ok'), true, server.events.join(','));
});
