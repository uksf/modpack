function lines(text, pattern) {
  return String(text || '').split(/\r?\n/).filter(line => pattern.test(line));
}

function order(text, patterns) {
  const source = String(text || '');
  const at = patterns.map(pattern => source.search(pattern));
  return {
    ok: at.every(index => index >= 0) && at.every((index, n) => n === 0 || index > at[n - 1]),
    at,
  };
}

function lastIndex(text, pattern) {
  let at = -1;
  for (const match of String(text || '').matchAll(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`))) {
    at = match.index;
  }
  return at;
}

const LIFECYCLE = '\\[UKSF\\] \\((?:lifecycle|api|persistence|telemetry)\\) (?:INFO|WARNING|ERROR): ';

function lifecycleLine(text) {
  return new RegExp(LIFECYCLE + text);
}

function persistenceKey(serverName, world = 'VR') {
  const runId = String(serverName || '').replace(/^arma-run-/, '');
  return `uksf_persistence_key_${world}_arun_${runId}`;
}

function playerUid(text) {
  const source = String(text || '');
  const admitted = source.match(/play admitted (\d{17})/);
  if (admitted) return admitted[1];
  const connected = source.match(/\[LC\] playerConnected server \S+ (\d{17})/);
  return connected ? connected[1] : '';
}

function sessionId(text) {
  const hit = String(text || '').match(/Sending mission_ended for (\S+), saved/);
  return hit ? hit[1] : '';
}

module.exports = { lines, order, lastIndex, lifecycleLine, persistenceKey, playerUid, sessionId };
