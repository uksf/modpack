const { roundtripProof } = require('../../support/lifecycle/proofs-roundtrip');
const { events, keyed } = require('../../support/lifecycle/events');
const { parseSqf } = require('../../support/sqf');
const { awaitSeen, stopAndCollect, logText, waitCount, assertProof } = require('../../support/lifecycle/scenario-run');

async function waitEvent(run, name, timeoutMs) {
  const hit = await awaitSeen(run, 'server', new RegExp(`\\[LC\\] ${name} server `), timeoutMs);
  return hit.match ? events(hit.text, name)[0] ?? null : null;
}

const ROUNDING = 1e-5;

function objectMismatches(text) {
  return [...text.matchAll(/WARNING: Object (\S+?):? (field '\w+': .*|in (?:API|profile) only.*)/g)]
    .filter(([, , detail]) => {
      const rounded = detail.match(/^field '(?:position|vectorDirUp|attached)': .*diff=(\S+)/);
      return !(rounded && Math.abs(Number(rounded[1])) < ROUNDING);
    })
    .map(([, id, detail]) => `${id} ${detail}`);
}

module.exports = async function scenario(run) {
  const released = await run.sqf('releaseplayer', { expect: true });
  run.assert('player released to prepare and stop', released.pass ? true : released.detail, true);
  run.assert('player prepared and shutdown action triggered', await waitEvent(run, 'rtReady', 240e3) !== null, true);
  const quadId = await waitEvent(run, 'quadId', 5e3);
  const grenadeIds = parseSqf(await waitEvent(run, 'grenadeIds', 5e3) || '[]');
  const first = await stopAndCollect(run, { boxes: 5 });
  const before = keyed(events(first.text, 'rtA'));
  const playerBefore = keyed(events(first.text, 'playerData'));
  await run.relaunch();
  await waitCount(run, 'server', /\[LC\] rtB server /, Object.keys(before).length, 240e3);
  await waitEvent(run, 'playerRestored', 240e3);
  const reloaded = await logText(run, 'server');
  const restoredLine = events(reloaded, 'playerRestored')[0];
  const second = await stopAndCollect(run, { boxes: 5 });
  const text = second.text || reloaded;
  assertProof(run, roundtripProof({
    before,
    after: keyed(events(text, 'rtB')),
    playerBefore,
    restored: restoredLine ? keyed([restoredLine])[first.uid] : null,
    playerUid: first.uid,
    quadId,
    grenadeIds,
    deleted: parseSqf(events(text, 'deletedLoaded')[0] || '[]'),
    grenadeBoxes: events(text, 'grenadeBoxes')[0],
    markers: parseSqf(events(text, 'markersLoaded')[0] || '[]'),
    custom: events(text, 'customLoaded')[0] && parseSqf(events(text, 'customLoaded')[0]),
    expected: parseSqf(events(text, 'customExpected')[0] || '[]'),
    redeployed: events(text, 'redeployData').length > 0,
  }));
  run.assert('the API copy of the objects was compared', /Objects: (MIS)?MATCH/.test(text), true);
  run.assert('the API copy of every object matches the profile, apart from rounding', objectMismatches(text).join('; '), '');
};

module.exports.objectMismatches = objectMismatches;
