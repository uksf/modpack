const { failClosed } = require('./evidence');
const { pauseFailures, startedOffFailures, pauseAreaFailures, projectileFailures } = require('./capture-off');

const RESULT = /\[LCOFF\] \(capture\) INFO: (?:offstart|done|fail) [^\r\n]*/g;
const LIVE = /\[LCOFF\] \(capture\) INFO: (?:done (\S+) (\[[0-9, ]+\])|fail [^\r\n]*)/;
const PROJECTILE = /\[LCOFF\] \(capture\) INFO: projectile (\[.*\])\s*$/m;

function sealLine(text) {
  return (String(text || '').match(/seal done producer \S+ status \S+ \S+/g) || []).pop() || 'no seal line';
}

function sealsWhileOff(logs) {
  return [
    failClosed('server seals and uploads while off', /status sealed done/.test(sealLine(logs.server)), sealLine(logs.server)),
    failClosed('hc seals while off', /status sealed done/.test(sealLine(logs.hc)), sealLine(logs.hc)),
    failClosed('player client seals and uploads while off', /status sealed done/.test(sealLine(logs.player)), sealLine(logs.player)),
  ];
}

function settingCheck(logs) {
  const pick = text => String(text || '').split(/\r?\n/).filter(line => /capture paused|capture resumed|Error params|Type Bool, expected Array/.test(line));
  const all = `${logs.server}${logs.hc}${logs.player}`;
  const parts = ['server', 'hc', 'player'].map(name => `${name}: ${pick(logs[name]).join(' || ') || 'none'}`);
  const ok = /capture paused/.test(logs.server) && /capture resumed/.test(logs.server) && !/Error params|Type Bool, expected Array/.test(all);
  return [failClosed('setting script pauses and resumes without a params error', ok, parts.join(' ; '))];
}

function startedOff(line, read, label) {
  const started = String(line || '').match(/offstart (\S+) (\[[0-9, ]+\])/);
  const pairs = [failClosed(`${label} starts with capture off`, !!started, line || 'no result')];
  if (!started) return pairs;
  const failures = startedOffFailures(read(started[1]), JSON.parse(started[2]).map(String));
  pairs.push(failClosed(`${label} records only the off state on every producer`, failures.length === 0, failures.join('; ')));
  return pairs;
}

function resultLines(text) {
  return String(text || '').match(RESULT) || [];
}

function pausedRun(text, producers, ids) {
  const failures = pauseFailures(producers, ids);
  const areaFailures = pauseAreaFailures(producers, ids);
  const projectile = PROJECTILE.exec(text);
  const values = projectile ? JSON.parse(projectile[1]) : null;
  const projectileErrors = values ? projectileFailures(values) : [];
  return [
    failClosed('no capture rows while off, entities claimed again after on, on every producer', failures.length === 0, failures.join('; ')),
    failClosed('area changes during the pause match the area state, with no repeat for an area that stayed off', areaFailures.length === 0, areaFailures.join('; ')),
    failClosed('projectile handlers and submunition tear down during pause', !!values && projectileErrors.length === 0, values ? projectileErrors.join('; ') : 'no projectile line'),
  ];
}

module.exports = { LIVE, sealLine, sealsWhileOff, settingCheck, startedOff, resultLines, pausedRun };
