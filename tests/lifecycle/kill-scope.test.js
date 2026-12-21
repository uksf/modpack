const test = require('node:test');
const assert = require('node:assert/strict');
const { killOwnTargets } = require('./kill-scope');

function fakeApi(offered) {
  const calls = [];
  return {
    calls,
    async request(method, url, body) {
      calls.push([method, url, body]);
      return method === 'GET' ? { json: offered } : { status: 200 };
    },
  };
}

test('an offered identity this run did not launch stops the kill before the POST', async () => {
  const api = fakeApi([{ processId: 11 }, { processId: 99 }]);
  const result = await killOwnTargets(api, [11]);
  assert.deepEqual(result.foreign, [{ processId: 99 }]);
  assert.equal(result.response, null);
  assert.deepEqual(api.calls.map(([method]) => method), ['GET']);
});

test('posts the offered identities when every one was launched by this run', async () => {
  const api = fakeApi([{ processId: 11 }]);
  const result = await killOwnTargets(api, [10, 11]);
  assert.equal(result.response.status, 200);
  assert.deepEqual(api.calls.at(-1), ['POST', '/gameservers/killall', [{ processId: 11 }]]);
});

test('an empty offer posts nothing', async () => {
  const api = fakeApi([]);
  const result = await killOwnTargets(api, [11]);
  assert.equal(result.response, null);
  assert.deepEqual(api.calls.map(([method]) => method), ['GET']);
});
