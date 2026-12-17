const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { rowsFromLines } = require('./spool_lines');
const { pauseFailures, startedOffFailures, pauseAreaFailures } = require('./capture-off');

function producer(producerId, records) {
  const plain = records.map(record => `R\t${record}\n`).join('');
  return { producerId, rawRows: rowsFromLines(plain, plain.length).rows };
}

const paused = ['0\tunit', '42\tall\t0', '26\t3\t4\tuid\tname\tclient', '42\tall\t1', '12\tunit', '0\tunit', '42\tall\t0', '20'];

test('a pause with only recording rows, a claim and position after resume, and a second pause passes', () => {
  assert.deepEqual(pauseFailures([producer('1', paused)], ['1']), []);
});

test('a capture row while paused names the producer and kind', () => {
  assert.deepEqual(pauseFailures([producer('1', paused.toSpliced(2, 0, '1\tshot'))], ['1']), ['1: 1 rows while off, first kind 1']);
  assert.deepEqual(pauseFailures([producer('1', [...paused, '0\tunit'])], ['1']), ['1: 1 rows after the second off, first kind 0']);
});

test('a resume without a kind 12 claim fails', () => {
  assert.deepEqual(pauseFailures([producer('1', paused.filter(record => !record.startsWith('12')))], ['1']), ['1: no kind 12 claim after on']);
});

test('a producer without the pause rows fails', () => {
  assert.deepEqual(pauseFailures([producer('1', ['0\tunit', '12\tunit'])], ['1', '2']), ['1: expected all off then on, got off -1 on -1', '2: expected all off then on, got off -1 on -1']);
});

test('a refresh that repeats the all off row is named', () => {
  assert.deepEqual(pauseFailures([producer('1', paused.toSpliced(2, 0, '42\tall\t0'))], ['1']), ['1: expected 2 all off rows, got 3']);
});

const areas = [
  '0\tunit', '18\tAltis', '42\tweather\t0', '42\tfps\t0', '42\tall\t0',
  '42\tmarkers\t0', '42\tmarkers\t1', '42\tfps\t1', '42\tfps\t0',
  '42\tall\t1', '21\tlcOff_back', '12\tunit', '0\tunit', '42\tall\t0', '20',
];

test('area changes during a pause are recorded once and an unchanged off area is not repeated', () => {
  const server = producer('1', areas);
  const client = producer('2', areas.filter(record => !record.startsWith('18') && !record.startsWith('21')));
  assert.deepEqual(pauseAreaFailures([server, client], ['1', '2']), []);
});

test('markers switched off then on during a pause fails when the on row is missing', () => {
  const records = areas.filter(record => record !== '42\tmarkers\t0' && record !== '42\tmarkers\t1');
  assert.deepEqual(pauseAreaFailures([producer('1', records)], ['1']), ['1: markers off then on during pause, got []']);
});

test('a marker row between the off and on rows is named', () => {
  const records = areas.toSpliced(areas.indexOf('42\tmarkers\t1'), 0, '21\tlcOff_gap');
  assert.deepEqual(pauseAreaFailures([producer('1', records)], ['1']), ['1: markers kind 21 before markers on']);
});

test('fps switched on then off during a pause fails when the on row is missing', () => {
  const records = [
    '0\tunit', '18\tAltis', '42\tweather\t0', '42\tfps\t0', '42\tall\t0',
    '42\tmarkers\t0', '42\tmarkers\t1', '42\tall\t1', '42\tfps\t0', '21\tlcOff_back', '12\tunit', '0\tunit', '42\tall\t0',
  ];
  assert.deepEqual(pauseAreaFailures([producer('1', records)], ['1']), ['1: fps on then off during pause, got ["0","0"]']);
});

test('an fps row after the during-pause off is named', () => {
  const records = areas.toSpliced(areas.indexOf('42\tall\t1') + 1, 0, '36\t60\t50');
  assert.deepEqual(pauseAreaFailures([producer('1', records)], ['1']), ['1: fps kind 36 after fps off']);
});

test('a weather off that arrives during the pause is kept and not repeated on resume', () => {
  const records = [
    '0\tunit', '18\tAltis', '42\tfps\t0', '42\tall\t0', '42\tweather\t0',
    '42\tmarkers\t0', '42\tmarkers\t1', '42\tfps\t1', '42\tfps\t0',
    '42\tall\t1', '21\tlcOff_back', '12\tunit', '0\tunit', '42\tall\t0',
  ];
  assert.deepEqual(pauseAreaFailures([producer('1', records)], ['1']), []);
});

test('an off that arrives during the pause and is written only on resume is named', () => {
  const records = [
    '0\tunit', '18\tAltis', '42\tall\t0', '42\tfps\t0', '42\tall\t1', '42\tweather\t0', '21\tlcOff_back', '12\tunit', '0\tunit', '42\tall\t0',
  ];
  assert.deepEqual(pauseAreaFailures([producer('1', records)], ['1']), [
    '1: markers off then on during pause, got []',
    '1: fps on then off during pause, got ["0"]',
    '1: weather stayed off, got ["0"]',
  ]);
});

test('weather that stays off fails when resume repeats the off row', () => {
  const records = areas.toSpliced(areas.indexOf('42\tall\t1') + 1, 0, '42\tweather\t0');
  assert.deepEqual(pauseAreaFailures([producer('1', records)], ['1']), ['1: weather stayed off, got ["0","0"]']);
});

test('a weather row while weather stayed off is named', () => {
  const records = areas.toSpliced(areas.indexOf('42\tall\t0'), 0, '19\t0.1');
  assert.deepEqual(pauseAreaFailures([producer('1', records)], ['1']), ['1: weather kind 19 while weather stayed off']);
});

test('pause writes the all off row, removes handlers and flushes before the pause filter', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../../addons/telemetry/functions/fnc_captureEnable.sqf'), 'utf8');
  const off = source.slice(source.lastIndexOf('[42, ["all", 0]]'));
  const steps = [
    '[42, ["all", 0]] call FUNC(eventEmit);',
    '[false] call FUNC(captureHandlers);',
    'call FUNC(captureFlush);',
    'GVAR(capturePaused) = true;',
  ];
  const indexes = steps.map(step => off.indexOf(step));
  assert.deepEqual(indexes.map((index, i) => index >= 0 && (i === 0 || index > indexes[i - 1]) ? 'in order' : `${index} ${steps[i]}`), steps.map(() => 'in order'));
});

test('a mission started off passes with only recording rows and fails on any capture row or resume', () => {
  const started = ['26\t1\t2\t\t__SERVER__\tserver', '18\tAltis', '42\tall\t0', '20'];
  assert.deepEqual(startedOffFailures([producer('1', started)], ['1']), []);
  assert.deepEqual(startedOffFailures([producer('1', [...started, '12\tunit'])], ['1']), ['1: 1 capture rows, first kind 12']);
  assert.deepEqual(startedOffFailures([producer('1', [...started, '42\tall\t1'])], ['1']), ['1: all on row in a mission started off']);
  assert.deepEqual(startedOffFailures([producer('1', ['0\tunit'])], ['1']), ['1: no all off row', '1: 1 capture rows, first kind 0']);
});
