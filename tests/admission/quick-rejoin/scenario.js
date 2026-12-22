const { quickRejoinProof } = require('../../support/lifecycle/proofs-admission');
const { awaitSeen, launchAfterExit, waitCount, stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');
const { telemetryProducers } = require('../../support/lifecycle/spool');

const STORED = /\[LCTOKEN\] stored ([a-f0-9-]+) (\d+)/i;
const NEVER = /(?!)/;

module.exports = async function scenario(run) {
  const first = await awaitSeen(run, 'player', STORED, 240e3);
  await run.kill('player');
  const mark = await launchAfterExit(run);
  await waitCount(run, 'server', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): play admitted /, 2, 180e3);
  const second = await run.waitLog('player', STORED, { mark, timeoutMs: 120e3 });
  const { text, exited, uid } = await stopAndCollect(run, { frames: false });
  const admissions = text.split(/\r?\n/).filter(line => /play admitted /.test(line) && line.includes(uid));
  const distinct = new Set(admissions.map(line => line.slice(line.indexOf(uid) + uid.length))).size;
  const segments = first.match ? telemetryProducers(first.match[1], text) : [];
  const joins = segments.flatMap(producer => (producer.rawRows || []).filter(row => row.kind === 26 && row.fields[2] === uid));
  const ids = new Set(joins.map(row => row.fields[0]));
  const twoProducers = !!first.match && !!second.match && ids.size === 2 && ids.has(first.match[2]) && ids.has(second.match[2]);
  const old = first.match && segments.find(producer => producer.producerId === first.match[2]);
  assertProof(run, quickRejoinProof({
    first: first.match && first.match.slice(0, 3), second: second.match && second.match.slice(0, 3),
    admissions: distinct, exited, joins: twoProducers ? joins.map(row => row.fields) : [], oldSealed: !!old && old.segments.length > 0,
  }));
  const after = await run.waitLog('player', NEVER, { mark, timeoutMs: 1 });
  run.assert('player log kept both connections', Boolean(second.match) && (after.text || '').includes(second.match[0]), true);
};
