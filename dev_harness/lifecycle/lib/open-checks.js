const CLEAR = '[LC-OPEN] old-event-clear';
const OLD_EVENT = '[LC-OPEN] old event';

function oldEventWindow(serverText, clientText = '') {
  const clearAt = serverText.indexOf(CLEAR);
  if (clearAt < 0) return { closed: false, noSeal: false };
  const before = serverText.slice(0, clearAt);
  const oldAt = before.indexOf(OLD_EVENT);
  const windowText = oldAt < 0 ? before : before.slice(oldAt);
  const sealed = /seal begin/.test(windowText) || /seal begin/.test(clientText);
  return { closed: true, noSeal: !sealed };
}

function sealResults(serverText) {
  const results = {};
  for (const [, producer, result] of serverText.matchAll(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): seal (\S+) (done|sealed|failed|timeout|departed)\b/g)) (results[producer] ||= []).push(result);
  return results;
}

module.exports = { oldEventWindow, sealResults, CLEAR, OLD_EVENT };
