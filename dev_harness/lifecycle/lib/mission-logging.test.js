const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const harness = path.join(__dirname, '..', '..');
const missionDirectories = ['lifecycle/mission', 'dev_mission/src', 'client/mission'];
const cbaHeader = /^(?:#define PREFIX \w+\n#define COMPONENT \w+\n#include "\\x\\cba\\addons\\main\\script_macros_common\.hpp"|#include "\\u\\uksf\\addons\\\w+\\script_component\.hpp")\n/;
const logMacro = /\b(?:INFO|WARNING|ERROR)(?:_\d)?\(/;

function missionScripts() {
  return missionDirectories.flatMap(directory => fs.readdirSync(path.join(harness, directory))
    .filter(name => name.endsWith('.sqf'))
    .map(name => ({ name: `${directory}/${name}`, text: fs.readFileSync(path.join(harness, directory, name), 'utf8').replace(/\r\n/g, '\n') })));
}

test('mission tree logs only through CBA macros under a CBA header', () => {
  const scripts = missionScripts();
  assert.ok(scripts.length > 30, `found only ${scripts.length} mission scripts`);
  const rawLogs = scripts.filter(script => /\bdiag_log\b/.test(script.text)).map(script => script.name);
  assert.deepEqual(rawLogs, []);
  const headerless = scripts.filter(script => logMacro.test(script.text) && !cbaHeader.test(script.text)).map(script => script.name);
  assert.deepEqual(headerless, []);
});

function nestedMacroCommas(text) {
  const found = [];
  const macro = new RegExp(logMacro.source, 'g');
  for (let match = macro.exec(text); match; match = macro.exec(text)) {
    let depth = 0;
    let quote = null;
    for (let i = match.index + match[0].length - 1; i < text.length; i++) {
      const c = text[i];
      if (quote) { if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'") quote = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c) && --depth === 0) break;
      else if (c === ',' && depth > 1) { found.push(text.slice(match.index, i + 1).split('\n').pop()); break; }
    }
  }
  return found;
}

test('log macro arguments carry no nested comma, because the preprocessor splits on every comma', () => {
  const broken = missionScripts().flatMap(script => nestedMacroCommas(script.text).map(line => `${script.name}: ${line.trim()}`));
  assert.deepEqual(broken, []);
  assert.deepEqual(nestedMacroCommas('INFO_1("%1",(x getVariable ["a", 1]));'), ['INFO_1("%1",(x getVariable ["a",']);
  assert.deepEqual(nestedMacroCommas('INFO_2("%1, %2",_a,_b);'), []);
});

test('mission tree still emits every marker the harness readers match', () => {
  const text = missionScripts().map(script => script.text).join('\n');
  const markers = [
    '"[vclient] %1"', '"done" call vc_fnc_log', '"start" call vc_fnc_log',
    '"[LCSEAT] done ', '"[LCSEAT] partner timeout"', '"[LCSEAT] swap ',
    '"[LCHANDOFF] ready %1 %2 %3 %4 %5"', '"[LCHANDOFF] events %1 %2"', '"[LCHANDOFF] finish %1 %2"',
    '"[LCHANDOFF] local shooter %1"', '"[LCHANDOFF] capture-local-suppressed %1 %2"', '"[LCHANDOFF] serial-before %1 %2"',
    '"[LCTOKEN] %1 %2 %3"', '"[LC-SAVE] mutated"', '"[LC-SAVE] profile mutated=%1 late=%2 stored=%3 bytes=%4"',
    '"[LCPROFILE] %1 %2 %3 %4 %5"', '"[LCPROFILE] %1 %2 end %3"',
    '"[LCOWNER] LOCAL %1"', '"[LCOWNER] WINDOW %1 %2 %3 %4 %5"', '"[LCOWNER] TRUTH %1"', '"[LCOWNER] FPS %1"',
    '"[CAPTURESPEC] twin %1 %2 %3 %4 %5"', '"[CAPTURESPEC] boom seq=%1 target=%2 x=%3 y=%4 z=%5 nsel=%6"',
    '"[CAPTURESPEC] wound %1 %2 %3 %4"', '"[CAPTURESPEC] playerPos %1 %2 %3 water=%4"', '"[CAPTURESPEC] DONE"',
  ];
  assert.deepEqual(markers.filter(marker => !text.includes(marker)), []);
});
