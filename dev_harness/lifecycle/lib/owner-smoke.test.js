const { test } = require('node:test');
const assert = require('node:assert/strict');
const scenarios = require('../scenarios-owner');

test('owner capture smoke retains rows for its quality checks', () => {
  assert.equal(scenarios['owner-capture-smoke'].scenario.ownerCapture.rowMode, 'keep');
});
