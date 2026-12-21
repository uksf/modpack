const test = require('node:test');
const assert = require('node:assert/strict');
const { panelResults, panelFailures } = require('./cost-panel');

const line = (phase, data, off) => `12:00:00 [LCCOSTS] (capture) INFO: result ${phase} ${data} markersOff ${off}`;
const good = [
  line('denied', '[]', false),
  line('requested', '[3,1,2]', false),
  line('panel', '[["client  #3","hc  #2","server  #1"],["Capture frame handler: 2310 µs  (180 frames)","Off","Turn on","41"]]', true),
  line('toggled', '"Turn off"', false),
  line('closed', '[true,[]]', false),
];

test('a working panel and curator path passes', () => {
  assert.deepEqual(panelFailures(panelResults(good), [1, 2, 3]), []);
});

test('each broken step is named', () => {
  const broken = [
    line('denied', '[1]', true),
    line('requested', '[1,2]', false),
    line('panel', '[["server  #1"],["Waiting for producer samples...","-","Turn off","-"]]', false),
    line('toggled', '"Turn on"', true),
    line('closed', '[true,[2]]', false),
  ];
  assert.deepEqual(panelFailures(panelResults(broken), [1, 2, 3]), [
    'non-curator request or switch was accepted: {"data":[1],"markersOff":true}',
    'curator request reports 1,2 not 1,2,3',
    'curator switch did not turn markers off',
    'panel lists 1 producers: server  #1',
    'panel total: Waiting for producer samples...',
    'markers row shows - / Turn off',
    'buildings row shows -',
    'panel button did not turn markers on: {"data":"Turn on","markersOff":true}',
    'closed panel still receives reports: {"data":[true,[2]],"markersOff":false}',
  ]);
});

test('a panel that never opened is reported once', () => {
  const lines = [...good.slice(0, 2), line('panel', '"no curator display"', false)];
  assert.deepEqual(panelFailures(panelResults(lines), [1, 2, 3]), ['no cost panel: {"data":"no curator display","markersOff":false}']);
});
