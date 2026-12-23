const test = require('node:test');
const assert = require('node:assert');
const { killRows } = require('./kill-rows');

const row = (kind, t, ...fields) => ({ kind, t, fields });

test('kill rows keep the weapon shot, the hits and death of the target class, and control changes in time order', () => {
  const producers = [
    { producerId: '1', rawRows: [row(14, 1, '5:1', 'O_MBT_02_cannon_F'), row(14, 1, '6:1', 'O_Truck_02_transport_F'), row(4, 30, '5:1', '7:1', '2:1'), row(4, 31, '6:1', '', '2:1'), row(0, 32, '5:1')] },
    { producerId: '3', rawRows: [row(28, 10, '2:1', '9:1', 3), row(1, 20, '7:1', 4, 'launcher'), row(1, 21, '2:1', 5, 'rifle'), row(2, 29, 4, '5:1')] },
  ];
  assert.deepStrictEqual(killRows(producers, 'O_MBT_02_cannon_F', 'launcher').map(item => [item.producer, item.t, item.kind]), [
    ['3', 10, 28], ['3', 20, 1], ['3', 29, 2], ['1', 30, 4],
  ]);
});
