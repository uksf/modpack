const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function refusedDisconnectStore(text, uid) {
  const stores = [...text.matchAll(new RegExp(`\\[UKSF\\] \\(persistence\\) INFO: disconnect stored ${escape(uid)}(?=\\r?\\n|$)`, 'g'))].map(match => match.index);
  const refusedAt = text.search(new RegExp(`\\[UKSF\\] \\(persistence\\) INFO: play refused ${escape(uid)} `));
  const ok = stores.length === 1 && refusedAt >= 0 && stores[0] < refusedAt;
  return { ok, detail: `stores at ${stores.join(',') || 'none'}, refused at ${refusedAt}` };
}

module.exports = { refusedDisconnectStore };
