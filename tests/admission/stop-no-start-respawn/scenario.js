const { stopNoStartRespawnProof } = require('../../support/lifecycle/proofs-admission');
const { awaitSeen, stopAndCollect, assertProof } = require('../../support/lifecycle/scenario-run');

module.exports = async function scenario(run) {
  const admitted = await awaitSeen(run, 'server', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): play admitted (\d{17}) [^\r\n]*/, 240e3);
  const { uid, doc } = await stopAndCollect(run, { boxes: 0 });
  const saved = doc && doc.players && doc.players[uid];
  assertProof(run, stopNoStartRespawnProof({ admitted: admitted.match && admitted.match[0], saved, playerUid: uid }));
};
