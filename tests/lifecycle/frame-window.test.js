const test = require('node:test');
const assert = require('node:assert/strict');
const { shutdownFrameWindow, checkShutdownFrames } = require('./checks');

function log(lines) {
  return { lines: pattern => lines.filter(line => pattern.test(line)) };
}

test('shutdown window excludes mission loading and keeps a stall inside shutdown', () => {
  const source = log([
    '12:00:00 [LC] shutdownStarted server 100 ',
    '12:00:01 [LC] frame server 101 30 20',
    '12:00:02 [LC] shutdownSaveFinished server 102 ',
    '12:00:05 [LC] frame server 105 1 3900',
    '12:00:10 [LC] shutdownStarted server 110 ',
    '12:00:12 [LC] frame server 112 1 1200',
    '12:00:13 [LC] shutdownSaveFinished server 113 ',
    '12:00:15 [LC] frame server 115 1 4000',
  ]);
  assert.deepEqual(shutdownFrameWindow(source, 0), [20]);
  assert.deepEqual(shutdownFrameWindow(source, 1), [1200]);
  const results = [];
  const run = { logs: { server: source }, check: (name, passed) => results.push(passed) };
  checkShutdownFrames(run, 0);
  checkShutdownFrames(run, 1);
  assert.deepEqual(results, [true, false]);
});

test('shutdown window is unavailable without both boundaries', () => {
  assert.deepEqual(shutdownFrameWindow(log(['12:00:00 [LC] shutdownStarted server 100 ']), 0), []);
});

test('shutdown frame check fails when the window has no samples', () => {
  const source = log([
    '12:00:00 [LC] shutdownStarted server 100 ',
    '12:00:01 [LC] shutdownSaveFinished server 101 ',
    '12:00:02 [LC] frame server 102 30 20',
  ]);
  const results = [];
  checkShutdownFrames({ logs: { server: source }, check: (name, passed) => results.push(passed) }, 0);
  assert.deepEqual(results, [false]);
});
