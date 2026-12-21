function killGuardsProof({ phases, early, unconfirmed, refusedAll, confirmed, stillRunning, exited, offline, doc }) {
  return [
    ['watcher saw Ending before the kill guards', phases.includes('Ending'), phases.join(' > ') || 'no phase'],
    ['kill refused while shutdown is proceeding normally', early.status === 400 && /stopping normally/.test(early.text), `${early.status} ${String(early.text).slice(0, 160)}`],
    ['kill without confirmation refused', unconfirmed.status === 400 && /persistence data/.test(unconfirmed.text), `${unconfirmed.status} ${String(unconfirmed.text).slice(0, 160)}`],
    ['kill all without confirmation refused', refusedAll.status === 400 && /persistence data/.test(refusedAll.text), `${refusedAll.status} ${String(refusedAll.text).slice(0, 160)}`],
    ['server still running after refused kills', stillRunning, 'no owned process'],
    ['confirmed kill accepted', confirmed.status === 200, `${confirmed.status} ${String(confirmed.text).slice(0, 160)}`],
    ['server and HC processes exit', exited, 'processes still running'],
    ['API record returns to offline', offline, phases.join(' > ')],
    ['API stored nothing', !doc, JSON.stringify(doc)],
  ];
}

function orphansProof({ serverGone, hcGone, pruned, witnessAlive, serverPid, hcPids, tracked, witnessPid }) {
  return [
    ['dedicated server is gone', serverGone, String(serverPid)],
    ['the API stops the HC of its crashed server', hcGone, hcPids.join(',')],
    ['the stopped HC is pruned from its row', pruned && tracked.length === 0, JSON.stringify(tracked)],
    ['untracked process is left alone', witnessAlive, String(witnessPid)],
  ];
}

module.exports = { killGuardsProof, orphansProof };
