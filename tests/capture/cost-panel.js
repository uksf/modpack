const RESULT = /\[LCCOSTS\] \(capture\) INFO: result (\w+) (.*) markersOff (true|false)\s*$/;

function panelResults(lines) {
  const results = {};
  for (const line of lines) {
    const match = RESULT.exec(line);
    if (match) results[match[1]] = { data: JSON.parse(match[2].trim()), markersOff: match[3] === 'true' };
  }
  return results;
}

function panelFailures(results, ids) {
  const failures = [];
  const expect = (ok, text) => { if (!ok) failures.push(text); };
  const { denied, requested, panel, toggled, closed } = results;
  expect(denied && denied.data.length === 0 && !denied.markersOff, `non-curator request or switch was accepted: ${JSON.stringify(denied)}`);
  const wanted = [...ids].map(String).sort();
  const got = requested ? requested.data.map(String).sort() : [];
  expect(JSON.stringify(got) === JSON.stringify(wanted), `curator request reports ${got.join(',')} not ${wanted.join(',')}`);
  if (!panel || !Array.isArray(panel.data)) {
    failures.push(`no cost panel: ${JSON.stringify(panel)}`);
    return failures;
  }
  const [names, [total, markers, button, buildings]] = panel.data;
  expect(panel.markersOff, 'curator switch did not turn markers off');
  expect(names.length === ids.length, `panel lists ${names.length} producers: ${names.join('; ')}`);
  expect(/^Capture frame handler: \d+ \S+s +\(\d+ frames\)$/.test(total), `panel total: ${total}`);
  expect(markers === 'Off' && button === 'Turn on', `markers row shows ${markers} / ${button}`);
  expect(/^\d+$/.test(buildings), `buildings row shows ${buildings}`);
  expect(toggled && !toggled.markersOff && toggled.data === 'Turn off', `panel button did not turn markers on: ${JSON.stringify(toggled)}`);
  expect(closed && closed.data[0] === true && closed.data[1].length === 0, `closed panel still receives reports: ${JSON.stringify(closed)}`);
  return failures;
}

module.exports = { panelResults, panelFailures };
