const { failClosed, exact } = require('./evidence');
const { settleChecks } = require('./settle-check');
const { switchFailures } = require('./marker-switch');
const { panelResults, panelFailures } = require('./cost-panel');
const { phasesFrom, medicalFailures, casesFrom, caseFailures, REFUEL_CASES, caseSources } = require('./medical-rows');
const { refuelProducerFailures, rowsByRig } = require('./refuel-steps');

const SETTLE = /\[LCSETTLE\] \(capture\) INFO: (done|fail) ([^\r\n]*)/;
const SWITCH = /\[LCSWITCH\] \(capture\) INFO: (?:done (\S+) (\[[0-9, ]+\])|fail [^\r\n]*)/;
const PANEL = /\[LCCOSTS\] \(capture\) INFO: (?:done (\S+) (\[[0-9, ]+\])|fail [^\r\n]*)/;

function lines(text, pattern) {
  return String(text || '').split(/\r?\n/).filter(line => pattern.test(line));
}

function settle(text, producers) {
  const signal = text.match(SETTLE);
  return [
    failClosed('settle mission signalled', !!signal, 'no settle signal'),
    ...settleChecks(text, producers).map(([name, ok, detail]) => failClosed(name, ok, detail)),
  ];
}

function captureSwitch(text, producers, rejoinUid = '') {
  const signal = text.match(SWITCH);
  const pairs = [failClosed('three producers active and all core switches refused', !!(signal && signal[1]), signal ? signal[0] : 'no switch result')];
  if (!signal || !signal[1]) return pairs;
  const ids = JSON.parse(signal[2]).map(String);
  pairs.push(exact('three distinct producers', new Set(ids).size, 3));
  let lateId;
  if (rejoinUid) {
    const server = producers.find(producer => producer.producerId === '1');
    const joins = server ? server.rawRows.filter(row => row.kind === 26 && row.fields[2] === rejoinUid).map(row => row.fields[0]) : [];
    lateId = joins[1];
    pairs.push(failClosed('only the replacement player producer remains active', joins.length === 2 && !ids.includes(joins[0]) && ids.includes(lateId), JSON.stringify(joins)));
  }
  const failures = switchFailures(producers, ids, '1', lateId);
  pairs.push(failClosed('optional capture gaps and continuous positions on every producer', failures.length === 0, failures.join('; ')));
  return pairs;
}

function panel(text) {
  const signal = text.match(PANEL);
  const pairs = [
    failClosed('three producers active', !!(signal && signal[1]), signal ? signal[0] : 'no panel result'),
    failClosed('curator assigned', /curator assigned true/.test(text), 'curator was not assigned'),
  ];
  if (signal && signal[1]) {
    const failures = panelFailures(panelResults(text.split(/\r?\n/)), JSON.parse(signal[2]));
    pairs.push(failClosed('curator request, panel values, switch button and close', failures.length === 0, failures.join('; ')));
  }
  return pairs;
}

function medical(text, producers) {
  const runId = (text.match(/\[LCMED\] \(capture\) INFO: run (\S+)/) || [])[1];
  const clientId = (text.match(/\[LCMED\] \(capture\) INFO: client (\d+)/) || [])[1];
  const server = producers.find(producer => producer.producerId === '1');
  const client = producers.find(producer => producer.producerId === clientId);
  const pairs = [
    failClosed('medical and refuel sequence finished', /\[LCMED\] \(capture\) INFO: done/.test(text), 'no done line'),
    failClosed('capture run id logged', !!runId, 'no run line'),
    failClosed('server producer captured', !!server, 'no producer 1 segments'),
    failClosed('client producer captured', !!client, `no producer ${clientId || 'missing'}`),
  ];
  if (!server || !client) return pairs;
  const phases = phasesFrom(lines(text, /\[LCMED\] \(capture\) INFO: phase /));
  const cases = casesFrom(lines(text, /\[LCMED\] \(capture\) INFO: case /));
  const rigSources = caseSources(cases);
  const failures = [
    ...medicalFailures(server.rawRows, phases, ['before', 'full', 'failed', 'during', 'after'], { refuel: false }),
    ...refuelProducerFailures(producers, '1', phases, cases, rigSources),
    ...caseFailures(rowsByRig(server.rawRows, rigSources).caseRows, cases, REFUEL_CASES),
  ];
  pairs.push(failClosed('treatment, CPR flag, partial refuel and tank fill in the enabled phases, none while off, and each refuel case', failures.length === 0, failures.join('; ')));
  const gaps = switchFailures([server], ['1'], '1', undefined, ['medical', 'logistics']);
  pairs.push(failClosed('medical and logistics switch off then on once', gaps.length === 0, gaps.join('; ')));
  return pairs;
}

module.exports = { SETTLE, SWITCH, PANEL, lines, settle, captureSwitch, panel, medical };
