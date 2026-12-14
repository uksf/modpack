function foreignTargets(offered, launchedPids) {
  return (offered || []).filter(target => !launchedPids.includes(target.processId));
}

async function killOwnTargets(api, launchedPids) {
  const offered = (await api.request('GET', '/gameservers/killall')).json || [];
  const foreign = foreignTargets(offered, launchedPids);
  if (offered.length === 0 || foreign.length > 0) return { offered, foreign, response: null };
  return { offered, foreign, response: await api.request('POST', '/gameservers/killall', offered) };
}

module.exports = { foreignTargets, killOwnTargets };
