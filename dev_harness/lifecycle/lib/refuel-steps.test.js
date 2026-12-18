const test = require('node:test');
const assert = require('node:assert/strict');
const { clientStepFailures, refuelProducerFailures } = require('./refuel-steps');

const TRUCK = 'B_Truck_01_fuel_F';
const refuel = (source, sink, litres, player = '2:9', sourceClass = TRUCK) => ({ kind: 46, fields: [source, sourceClass, sink, player, litres].map(String) });
const marker = (area, state) => ({ kind: 42, fields: [area, state] });
const start = name => marker(`refuel:${name}`, 'start');
const stop = name => marker(`refuel:${name}`, 'stop');
const around = (name, ...rows) => [start(name), ...rows, stop(name)];

const phaseOf = (truck, car, litres) => ({ truck, truckClass: TRUCK, car, litres, player: '2:9', tick: 1, ack: 'ok' });
const phases = () => ({ before: phaseOf('2:30', '2:31', 20), full: phaseOf('2:40', '2:41', 60), after: phaseOf('2:50', '2:51', 10) });
const cases = () => ({
  'client-logistics': ['2:20', TRUCK, '2:21', '2:9', 10, 4, 8, 'logistics', 1, 'ok'],
  'client-pause': ['2:10', TRUCK, '2:11', '2:9', 16, 6, 8, 'all', 1, 'ok'],
});

function blocks() {
  return {
    before: around('before', refuel('2:30', '2:31', 20)),
    full: around('full', refuel('2:40', '2:41', 35), refuel('2:40', '2:41', 25)),
    logistics: [
      start('client-logistics'),
      refuel('2:20', '2:21', 10),
      marker('medical', '0'),
      marker('logistics', '0'),
      marker('medical', '1'),
      marker('logistics', '1'),
      refuel('2:20', '2:21', 4),
      stop('client-logistics'),
    ],
    after: around('after', refuel('2:50', '2:51', 10)),
    pause: [start('client-pause'), refuel('2:10', '2:11', 16), marker('all', '0'), marker('all', '1'), refuel('2:10', '2:11', 6), stop('client-pause')],
  };
}

const flat = parts => Object.values(parts).flat();
const check = (rows, phaseSet = phases(), caseSet = cases()) => clientStepFailures(rows, phaseSet, caseSet, '2');

test('a periodic plus final row summing to the fill passes, with medical off inside the logistics step', () => {
  assert.deepEqual(check(flat(blocks())), []);
});

test('a fill split at any point passes when the sum is right', () => {
  for (const split of [[0.01, 59.99], [59.5, 0.5], [20, 20, 20]]) {
    const parts = blocks();
    parts.full = around('full', ...split.map(litres => refuel('2:40', '2:41', litres)));
    assert.deepEqual(check(flat(parts)), [], `split ${split}`);
  }
});

test('a third surplus row fails on the sum', () => {
  const parts = blocks();
  parts.full = around('full', refuel('2:40', '2:41', 35), refuel('2:40', '2:41', 25), refuel('2:40', '2:41', 5));
  assert.deepEqual(check(flat(parts)), [`full: litres 65 not 60 within one 1 L tick for 2:40|${TRUCK}|2:41|2:9`]);
});

test('a removed switch pair fails naming the step', () => {
  const logistics = blocks();
  logistics.logistics = logistics.logistics.filter(row => row.fields[0] !== 'logistics');
  assert.deepEqual(check(flat(logistics)), ['client-logistics: logistics off [] on [] not one off before one on inside the step']);
  const pause = blocks();
  pause.pause = pause.pause.filter(row => row.fields[0] !== 'all');
  assert.deepEqual(check(flat(pause)), ['client-pause: all off [] on [] not one off before one on inside the step']);
});

test('swapped pre and post blocks fail on both sums', () => {
  const logistics = blocks();
  [logistics.logistics[1], logistics.logistics[6]] = [logistics.logistics[6], logistics.logistics[1]];
  assert.deepEqual(check(flat(logistics)), [
    `client-logistics pre: litres 4 not 10 within one 1 L tick for 2:20|${TRUCK}|2:21|2:9`,
    `client-logistics post: litres 10 not 4 within one 1 L tick for 2:20|${TRUCK}|2:21|2:9`,
  ]);
  const pause = blocks();
  [pause.pause[1], pause.pause[4]] = [pause.pause[4], pause.pause[1]];
  assert.deepEqual(check(flat(pause)), [
    `client-pause pre: litres 6 not 16 within one 1 L tick for 2:10|${TRUCK}|2:11|2:9`,
    `client-pause post: litres 16 not 6 within one 1 L tick for 2:10|${TRUCK}|2:11|2:9`,
  ]);
});

test('an on edge before the off edge fails naming the step', () => {
  const parts = blocks();
  parts.pause = [start('client-pause'), refuel('2:10', '2:11', 16), marker('all', '1'), marker('all', '0'), refuel('2:10', '2:11', 6), stop('client-pause')];
  assert.deepEqual(check(flat(parts)), [
    `producer 2: kind 46 while all off: 2:10|${TRUCK}|2:11|2:9|6`,
    'client-pause: all off [21] on [20] not one off before one on inside the step',
  ]);
});

test('a row between the off and on edges fails', () => {
  const parts = blocks();
  parts.logistics.splice(4, 0, refuel('2:20', '2:21', 1));
  assert.deepEqual(check(flat(parts)), [`producer 2: kind 46 while logistics off: 2:20|${TRUCK}|2:21|2:9|1`]);
});

test('a kind 46 row while capture or logistics is off fails naming the producer and the row', () => {
  const full = blocks();
  full.full = [start('full'), marker('all', '0'), refuel('2:40', '2:41', 60), marker('all', '1'), stop('full')];
  assert.deepEqual(check(flat(full)), [
    `producer 2: kind 46 while all off: 2:40|${TRUCK}|2:41|2:9|60`,
    `full: litres 0 not 60 within one 1 L tick for 2:40|${TRUCK}|2:41|2:9`,
  ]);
  const after = blocks();
  after.after = [marker('logistics', '0'), start('after'), refuel('2:50', '2:51', 10), stop('after'), marker('logistics', '1')];
  assert.deepEqual(check(flat(after)), [
    `producer 2: kind 46 while logistics off: 2:50|${TRUCK}|2:51|2:9|10`,
    `after: litres 0 not 10 within one 1 L tick for 2:50|${TRUCK}|2:51|2:9`,
  ]);
  const namedMedical = cases();
  namedMedical['client-logistics'][7] = 'medical';
  const span = blocks();
  span.logistics = [
    start('client-logistics'), refuel('2:20', '2:21', 10),
    marker('medical', '0'), marker('logistics', '0'), marker('medical', '1'),
    refuel('2:20', '2:21', 1),
    marker('logistics', '1'), refuel('2:20', '2:21', 4), stop('client-logistics'),
  ];
  assert.deepEqual(check(flat(span), phases(), namedMedical), [
    `producer 2: kind 46 while logistics off: 2:20|${TRUCK}|2:21|2:9|1`,
  ]);
  const server = { producerId: '1', rawRows: [marker('all', '0'), refuel('2:1', '2:2', 3.75, '2:3'), marker('all', '1')] };
  assert.deepEqual(refuelProducerFailures([server, { producerId: '2', rawRows: flat(blocks()) }], '2', phases(), cases()), [
    `producer 1: kind 46 while all off: 2:1|${TRUCK}|2:2|2:3|3.75`,
  ]);
  const medicalOnly = blocks();
  medicalOnly.before = [start('before'), marker('medical', '0'), refuel('2:30', '2:31', 20), marker('medical', '1'), stop('before')];
  assert.deepEqual(check(flat(medicalOnly)), []);
});

test('a duplicate step start fails naming the step and its row', () => {
  const parts = blocks();
  parts.before = [start('before'), ...parts.before];
  assert.deepEqual(check(flat(parts)), [
    'before: markers start [0,1] stop [3] not one start before one stop',
    `producer 2: kind 46 outside every step: 2:30|${TRUCK}|2:31|2:9|20`,
  ]);
});

test('overlapping steps fail', () => {
  const parts = blocks();
  parts.before = [start('before'), refuel('2:30', '2:31', 20)];
  parts.full = [start('full'), stop('before'), ...parts.full.slice(1)];
  assert.deepEqual(check(flat(parts)), ['full: overlaps before']);
});

test('a row outside every step and a row of the wrong identity fail', () => {
  const parts = blocks();
  parts.after = [refuel('2:50', '2:51', 10), start('after'), refuel('2:50', '2:51', 10, '2:8'), stop('after')];
  assert.deepEqual(check(flat(parts)), [
    `producer 2: kind 46 outside every step: 2:50|${TRUCK}|2:51|2:9|10`,
    `after: kind 46 2:50|${TRUCK}|2:51|2:8|10 not a positive row for 2:50|${TRUCK}|2:51|2:9`,
    `after: litres 0 not 10 within one 1 L tick for 2:50|${TRUCK}|2:51|2:9`,
  ]);
});

test('an extra or misplaced row on another producer fails naming producer and row', () => {
  const server = { producerId: '1', rawRows: [refuel('2:1', '2:2', 3)] };
  const valid = { producerId: '2', rawRows: flat(blocks()) };
  assert.deepEqual(refuelProducerFailures([server, valid], '2', phases(), cases()), []);
  const copy = { producerId: '3', rawRows: [refuel('2:40', '2:41', 35)] };
  assert.deepEqual(refuelProducerFailures([server, valid, copy], '2', phases(), cases()), [
    `producer 3: kind 46 with no fixture step: 2:40|${TRUCK}|2:41|2:9|35`,
  ]);
  const parts = blocks();
  parts.before = around('before');
  const moved = { producerId: '3', rawRows: [refuel('2:30', '2:31', 20)] };
  assert.deepEqual(refuelProducerFailures([server, { producerId: '2', rawRows: flat(parts) }, moved], '2', phases(), cases()), [
    `before: litres 0 not 20 within one 1 L tick for 2:30|${TRUCK}|2:31|2:9`,
    `producer 3: kind 46 with no fixture step: 2:30|${TRUCK}|2:31|2:9|20`,
  ]);
});

test('missing fixture evidence fails naming the step', () => {
  const noPlayer = phases();
  delete noPlayer.before.player;
  assert.deepEqual(check(flat(blocks()), noPlayer), ['before: player undefined missing']);
  const parts = blocks();
  parts.after = [start('after'), refuel('2:50', '2:51', 10)];
  assert.deepEqual(check(flat(parts)), [
    'after: markers start [15] stop [] not one start before one stop',
    `producer 2: kind 46 outside every step: 2:50|${TRUCK}|2:51|2:9|10`,
  ]);
  const unmeasured = phases();
  unmeasured.full.litres = null;
  assert.deepEqual(check(flat(blocks()), unmeasured), ['full: measured all litres null not finite']);
  const timedOut = phases();
  timedOut.after.ack = 'stop timeout';
  const undrained = cases();
  undrained['client-pause'][9] = 'undrained';
  assert.deepEqual(check(flat(blocks()), timedOut, undrained), [
    'after: marker acknowledgement stop timeout',
    'client-pause: marker acknowledgement undrained',
  ]);
  const unlogged = phases();
  delete unlogged.before;
  const noCase = cases();
  delete noCase['client-logistics'];
  assert.deepEqual(check(flat(blocks()), unlogged, noCase), [
    'before: step not logged',
    'client-logistics: step not logged',
    `producer 2: kind 46 outside every step: 2:30|${TRUCK}|2:31|2:9|20`,
    `producer 2: kind 46 outside every step: 2:20|${TRUCK}|2:21|2:9|10`,
    `producer 2: kind 46 outside every step: 2:20|${TRUCK}|2:21|2:9|4`,
  ]);
});

test('a switch with no fuel moved while off fails as unproven', () => {
  const flatGap = cases();
  flatGap['client-logistics'][6] = 1;
  assert.deepEqual(check(flat(blocks()), phases(), flatGap), ['client-logistics: gap 1 not over one tick of 1']);
});

test('a partial phase with no movement and no rows fails by name even when the marker is ok', () => {
  for (const name of ['before', 'after']) {
    const phaseSet = phases();
    phaseSet[name] = { ...phaseSet[name], litres: 0, ack: 'ok' };
    const parts = blocks();
    parts[name] = around(name);
    assert.deepEqual(check(flat(parts), phaseSet), [`${name}: no movement and no kind 46 rows`]);
  }
});

test('an infinite tick with no full-fill row fails by name', () => {
  const phaseSet = phases();
  phaseSet.full.tick = Infinity;
  const parts = blocks();
  parts.full = around('full');
  assert.deepEqual(check(flat(parts), phaseSet), ['full: tick Infinity not a positive number']);
});

test('a negative pre or post measurement fails by name', () => {
  const quiet = [
    start('client-logistics'), marker('logistics', '0'), marker('logistics', '1'), stop('client-logistics'),
  ];
  const pre = cases();
  pre['client-logistics'][4] = -1;
  const preParts = blocks();
  preParts.logistics = quiet;
  assert.deepEqual(check(flat(preParts), phases(), pre), ['client-logistics: measured pre litres -1 negative']);
  const post = cases();
  post['client-logistics'][5] = -1;
  const postParts = blocks();
  postParts.logistics = quiet;
  assert.deepEqual(check(flat(postParts), phases(), post), ['client-logistics: measured post litres -1 negative']);
});

test('a partial phase uses the stop ratio, not a later engine sample', () => {
  for (const name of ['before', 'after']) {
    const phase = phases()[name];
    const phaseSet = phases();
    phaseSet[name] = { ...phase, litres: 2, stopLitres: 4, tick: 1 };
    const accept = blocks();
    accept[name] = around(name, refuel(phase.truck, phase.car, 4));
    assert.deepEqual(check(flat(accept), phaseSet), [], name);
    const reject = blocks();
    reject[name] = around(name, refuel(phase.truck, phase.car, 2));
    assert.deepEqual(check(flat(reject), phaseSet), [
      `${name}: litres 2 not 4 within one 1 L tick for ${phase.truck}|${TRUCK}|${phase.car}|2:9`,
    ]);
  }
});

test('sub-hundredth surplus rows are rejected before they are added', () => {
  const parts = blocks();
  const surplus = Array.from({ length: 300 }, () => refuel('2:40', '2:41', 0.004));
  parts.full = around('full', refuel('2:40', '2:41', 60), ...surplus);
  const failures = check(flat(parts));
  assert.equal(failures.length, 300);
  assert.equal(failures[0], `full: kind 46 2:40|${TRUCK}|2:41|2:9|0.004 not a whole number of hundredths`);
  assert.ok(failures.every(line => line.includes('0.004') && line.includes('hundredth')));
});

test('litres compare at the emitted two decimals within one tick', () => {
  const measured = phases();
  measured.before.litres = 1.14;
  const at = litres => {
    const parts = blocks();
    parts.before = around('before', refuel('2:30', '2:31', litres));
    return check(flat(parts), measured);
  };
  assert.deepEqual(at(2.13), []);
  assert.deepEqual(at(2.14), []);
  assert.deepEqual(at(2.15), [`before: litres 2.15 not 1.14 within one 1 L tick for 2:30|${TRUCK}|2:31|2:9`]);
});
