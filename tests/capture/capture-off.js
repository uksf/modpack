const RECORDING_KINDS = [18, 20, 26, 42];
const isAll = state => row => row.kind === 42 && row.fields[0] === 'all' && row.fields[1] === state;

function pauseFailures(producers, ids) {
  const failures = [];
  for (const id of ids) {
    const rows = producers.find(producer => producer.producerId === id)?.rawRows ?? [];
    const off = rows.findIndex(isAll('0'));
    const on = rows.findIndex(isAll('1'));
    if (off < 0 || on < off) {
      failures.push(`${id}: expected all off then on, got off ${off} on ${on}`);
      continue;
    }
    const leaked = rows.slice(off + 1, on).filter(row => !RECORDING_KINDS.includes(row.kind));
    if (leaked.length) failures.push(`${id}: ${leaked.length} rows while off, first kind ${leaked[0].kind}`);
    if (!rows.slice(0, off).some(row => row.kind === 0)) failures.push(`${id}: no position before off`);
    const after = rows.slice(on + 1);
    if (!after.some(row => row.kind === 12)) failures.push(`${id}: no kind 12 claim after on`);
    if (!after.some(row => row.kind === 0)) failures.push(`${id}: no position after on`);
    const offCount = rows.filter(isAll('0')).length;
    const onCount = rows.filter(isAll('1')).length;
    if (offCount !== 2) failures.push(`${id}: expected 2 all off rows, got ${offCount}`);
    if (onCount !== 1) failures.push(`${id}: expected 1 all on row, got ${onCount}`);
    const lastOff = rows.findLastIndex(isAll('0'));
    if (lastOff <= on) {
      failures.push(`${id}: no second off after on`);
      continue;
    }
    const late = rows.slice(lastOff + 1).filter(row => !RECORDING_KINDS.includes(row.kind));
    if (late.length) failures.push(`${id}: ${late.length} rows after the second off, first kind ${late[0].kind}`);
  }
  return failures;
}

function startedOffFailures(producers, ids) {
  const failures = [];
  for (const id of ids) {
    const rows = producers.find(producer => producer.producerId === id)?.rawRows ?? [];
    if (!rows.some(isAll('0'))) failures.push(`${id}: no all off row`);
    if (rows.some(isAll('1'))) failures.push(`${id}: all on row in a mission started off`);
    const leaked = rows.filter(row => !RECORDING_KINDS.includes(row.kind));
    if (leaked.length) failures.push(`${id}: ${leaked.length} capture rows, first kind ${leaked[0].kind}`);
  }
  return failures;
}

function areaStates(rows, area) {
  const states = [];
  rows.forEach((row, index) => {
    if (row.kind === 42 && row.fields[0] === area) states.push({ index, state: row.fields[1] });
  });
  return states;
}

function pauseAreaFailures(producers, ids) {
  const failures = [];
  const server = producers.find(producer => ids.includes(producer.producerId) && (producer.rawRows ?? []).some(row => row.kind === 18));
  if (!server) failures.push('no server producer with a mission header');
  for (const id of ids) {
    const rows = producers.find(producer => producer.producerId === id)?.rawRows ?? [];
    const pause = rows.findIndex(isAll('0'));
    const resume = rows.findIndex((row, index) => index > pause && isAll('1')(row));
    if (pause < 0 || resume < 0) {
      failures.push(`${id}: no pause window for area changes, off ${pause} on ${resume}`);
      continue;
    }
    const markers = areaStates(rows, 'markers');
    const markerOff = markers.find(item => item.state === '0' && item.index > pause && item.index < resume);
    const markerOn = markers.find(item => item.state === '1' && item.index > (markerOff ? markerOff.index : pause) && item.index < resume);
    if (!markerOff || !markerOn) {
      failures.push(`${id}: markers off then on during pause, got ${JSON.stringify(markers.map(item => item.state))}`);
    } else if (server && id === server.producerId) {
      const between = rows.slice(markerOff.index + 1, markerOn.index).find(row => [21, 22, 23].includes(row.kind));
      if (between) failures.push(`${id}: markers kind ${between.kind} before markers on`);
      if (!rows.slice(markerOn.index + 1).some(row => row.kind === 21 && row.fields[0] === 'lcOff_back')) {
        failures.push(`${id}: no lcOff_back marker after markers on`);
      }
    }
    const fps = areaStates(rows, 'fps');
    const fpsOn = fps.find(item => item.state === '1' && item.index > pause && item.index < resume);
    const fpsOff = fps.find(item => item.state === '0' && item.index > (fpsOn ? fpsOn.index : -1) && item.index < resume);
    if (!fpsOn || !fpsOff) {
      failures.push(`${id}: fps on then off during pause, got ${JSON.stringify(fps.map(item => item.state))}`);
    } else {
      const lateFps = rows.slice(fpsOff.index + 1).find(row => row.kind === 36);
      if (lateFps) failures.push(`${id}: fps kind 36 after fps off`);
      if (fps.some(item => item.state === '0' && item.index > resume)) failures.push(`${id}: fps off repeated after resume`);
    }
    const weather = areaStates(rows, 'weather');
    const weatherOff = weather.filter(item => item.state === '0');
    if (weather.some(item => item.state === '1') || weatherOff.length !== 1 || weatherOff[0].index >= resume) {
      failures.push(`${id}: weather stayed off, got ${JSON.stringify(weather.map(item => item.state))}`);
    } else if (server && id === server.producerId) {
      const lateWeather = rows.slice(weatherOff[0].index + 1).find(row => row.kind === 19);
      if (lateWeather) failures.push(`${id}: weather kind 19 while weather stayed off`);
    }
  }
  return failures;
}

function projectileFailures(values) {
  const [hitBefore, boomBefore, subBefore, hitPaths, pathsCleared, hitPause, boomPause, subPause, childCount, childHandlers, childSeq, pathAfter, childClass] = values;
  const failures = [];
  if (hitBefore !== 1 || boomBefore !== 1 || subBefore !== 1) failures.push(`handlers before pause ${hitBefore} ${boomBefore} ${subBefore}`);
  if (hitPaths !== 1) failures.push(`paths off removed HitPart (${hitPaths})`);
  if (pathsCleared !== 0) failures.push(`paths off left ${pathsCleared} path entries`);
  if (hitPause !== 0 || boomPause !== 0 || subPause !== 0) failures.push(`handlers after pause ${hitPause} ${boomPause} ${subPause}`);
  if (!childCount) failures.push(`no submunition of ${childClass || 'unknown ammo'} during pause`);
  if (childHandlers !== 0) failures.push(`submunition registered ${childHandlers} handlers during pause`);
  if (childSeq !== 0) failures.push(`submunition kept ${childSeq} shot sequences during pause`);
  if (pathAfter !== -1) failures.push(`submunition entered the resumed path sampler at ${pathAfter}`);
  return failures;
}

module.exports = { pauseFailures, startedOffFailures, pauseAreaFailures, projectileFailures };
