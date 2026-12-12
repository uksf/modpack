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

function conditionBefore(source, marker) {
  const at = source.indexOf(marker);
  assert.ok(at >= 0, `missing ${marker}`);
  const start = source.lastIndexOf('if (', at);
  assert.ok(start >= 0, `no if before ${marker}`);
  let depth = 0;
  for (let i = start + 3; i < at; i += 1) {
    if (source[i] === '(') depth += 1;
    if (source[i] === ')') {
      depth -= 1;
      if (depth === 0) return source.slice(start + 4, i);
    }
  }
  throw new Error(`unclosed if before ${marker}`);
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
  if (text === '_role == "client"') return env.role === 'client';
  if (text === '_sealStatus == "sealed"') return env.sealStatus === 'sealed';
  if (text === '_sealStatus != "sealed"') return env.sealStatus !== 'sealed';
  if (text === '_flushState != "acked"') return env.flushState !== 'acked';
  if (text === '_flushState isEqualTo ""') return env.flushState === '';
  if (text === 'diag_tickTime >= _flushDeadline') return env.now >= env.deadline;
  if (text === 'diag_tickTime < _flushDeadline') return env.now < env.deadline;
  if (text === 'diag_tickTime < _deadline') return env.now < env.deadline;
  throw new Error(`unhandled seal condition: ${text}`);
}

function decide(expr, env) {
  return splitAnd(expr).every(part => atom(part, env));
}

function tick(source, env) {
  let flushState = 'notRequested';
  if (env.sealStatus === 'sealed' && env.role === 'client') {
    flushState = env.response;
    const timeout = conditionBefore(source, '_flushState = "timeout"');
    if (decide(timeout, { ...env, flushState })) flushState = 'timeout';
  }
  const wait = conditionBefore(source, 'call CBA_fnc_removePerFrameHandler');
  return { flushState, waiting: decide(wait, { ...env, flushState }) };
}

test('seal forwards the flush receipt and times out only an empty response', () => {
  const source = read('fnc_seal.sqf');
  const committed = tick(source, { response: 'committed', now: 100, deadline: 10, role: 'client', sealStatus: 'sealed' });
  assert.equal(committed.flushState, 'committed');
  assert.equal(committed.waiting, false);
  const duplicate = tick(source, { response: 'duplicate', now: 100, deadline: 10, role: 'client', sealStatus: 'sealed' });
  assert.equal(duplicate.flushState, 'duplicate');
  assert.equal(duplicate.waiting, false);
  const early = tick(source, { response: '', now: 5, deadline: 10, role: 'client', sealStatus: 'sealed' });
  assert.equal(early.flushState, '');
  assert.equal(early.waiting, true);
  const late = tick(source, { response: '', now: 11, deadline: 10, role: 'client', sealStatus: 'sealed' });
  assert.equal(late.flushState, 'timeout');
  assert.equal(late.waiting, false);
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
