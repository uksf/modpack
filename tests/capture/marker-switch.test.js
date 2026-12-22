const test = require('node:test');
const assert = require('node:assert/strict');
const { rowsFromLines } = require('./spool_lines');
const { switchFailures } = require('./marker-switch');

const data = ['0\tunit', '21\tlcMarker_before', '42\tmarkers\t0', '0\tunit', '42\tmarkers\t1', '21\tlcMarker_after', '0\tunit'];
function producer(producerId, records) {
  const plain = records.map(record => `R\t${record}\n`).join('');
  return { producerId, rawRows: rowsFromLines(plain, plain.length).rows };
}
test('all optional streams pause together and periodic samples resume', () => {
  const kinds = { markers: [21, 22, 23], weather: [19], fps: [36], buildings: [24], status: [33], control: [28], medical: [7, 8, 15, 44, 45], explosives: [16, 17], paths: [32], turrets: [41], objects: [], doors: [43], logistics: [46], loadouts: [47] };
  const changes = state => Object.keys(kinds).map(area => `42\t${area}\t${state}`);
  const before = ['0\tunit', '21\tlcMarker_before', '19\tweather', '36\tfps', ...changes(0)];
  const after = [...changes(1), '0\tunit', '21\tlcMarker_after', '19\tweather', '36\tfps'];
  const verify = records => switchFailures([producer('srv', records)], ['srv'], 'srv');
  const records = [...before, '0\tunit', ...after];
  assert.deepEqual(verify(records), []);
  assert.deepEqual(verify([...before, ...after]), ['srv: no position during switch interval']);
  assert.deepEqual(verify(records.slice(0, -2)), ['srv: no weather after switch interval', 'srv: no fps after switch interval']);
  for (const [area, codes] of Object.entries(kinds)) {
    for (const code of codes) {
      assert.deepEqual(verify(records.toSpliced(before.length, 0, `${code}\tprobe`)), [`srv: ${area} kind ${code} while off`]);
    }
  }
});

const server = producer('srv', data);
const client = producer('client', data.filter(record => !record.startsWith('21')));
const check = (...producers) => switchFailures(producers, ['srv', 'client'], 'srv', undefined, ['markers']);

test('each producer keeps sampling while the server suspends and resumes marker capture', () => {
  assert.deepEqual(check(server, client), []);
  assert.deepEqual(check(server), ['client: expected markers off then on, got []']);
  assert.deepEqual(check(producer('srv', data.toSpliced(3, 1)), client), ['srv: no position during switch interval']);
  assert.deepEqual(check(producer('srv', data.toSpliced(5, 1)), client), ['srv: missing lcMarker_after']);
});

test('an area change after the switch marker belongs to a later case', () => {
  const later = [...data, '42\tmarkers\t0', '42\tweather\t0'];
  assert.deepEqual(check(producer('srv', later), client), []);
});

test('a later case area change on another producer is outside the server marker time', () => {
  const server = producer('srv', data);
  const other = producer('client', [...data.filter(record => !record.startsWith('21')), '42\tmarkers\t0']);
  server.rawRows.forEach((row, index) => { row.t = index; });
  other.rawRows.forEach((row, index) => { row.t = index; });
  const marker = server.rawRows.find(row => row.kind === 21 && row.fields[0] === 'lcMarker_after');
  const on = other.rawRows.find(row => row.kind === 42 && row.fields[1] === '1');
  on.t = marker.t + 1000;
  other.rawRows.at(-1).t = marker.t + 20000;
  assert.deepEqual(switchFailures([server, other], ['srv', 'client'], 'srv', undefined, ['markers']), []);
});

test('an earlier case area change is outside the switch case, and one after its opening marker still fails', () => {
  const earlier = ['42\tmarkers\t0', '42\tmarkers\t1'];
  const timed = (id, records, at) => {
    const item = producer(id, records);
    item.rawRows.forEach((row, index) => { row.t = at[index]; });
    return item;
  };
  const times = [1, 2, 10, 11, 20, 21, 30, 31, 32];
  const other = data.filter(record => !record.startsWith('21'));
  const quiet = timed('client', [...earlier, ...other], [1, 2, 10, 20, 21, 30, 32]);
  assert.deepEqual(check(timed('srv', [...earlier, ...data], times), quiet), []);
  const extra = timed('srv', [...data.slice(0, 2), ...earlier, ...data.slice(2)], [10, 11, 12, 13, 20, 21, 30, 31, 32]);
  assert.deepEqual(check(extra, quiet), ['srv: expected markers off then on, got ["0","1","0","1"]']);
});

test('a new producer records the existing gap before its first sample and resumes with the others', () => {
  const late = records => switchFailures([server, producer('new', records)], ['srv', 'new'], 'srv', 'new', ['markers']);
  const records = ['42\tmarkers\t0', '0\tunit', '42\tmarkers\t1', '0\tunit'];
  assert.deepEqual(late(records), []);
  assert.deepEqual(late(records.slice(1)), ['new: expected markers off then on, got ["1"]']);
  for (const kind of [0, 21, 22, 23]) {
    assert.deepEqual(late([`${kind}\tother`, ...records]), [`new: kind ${kind} before initial markers state`]);
  }
});

test('a missing, duplicate or reversed transition cannot borrow evidence from another producer', () => {
  for (const states of [[], [0], [1, 0], [0, 0, 1]]) {
    const other = producer('client', states.map(state => `42\tmarkers\t${state}`));
    assert.deepEqual(check(server, other), [`client: expected markers off then on, got ${JSON.stringify(states.map(String))}`]);
  }
});

test('any marker creation, update or deletion between transitions fails even in the same timestamp group', () => {
  for (const kind of [21, 22, 23]) {
    assert.deepEqual(check(producer('srv', data.toSpliced(4, 0, `${kind}\tother`)), client), [`srv: markers kind ${kind} while off`]);
  }
});
