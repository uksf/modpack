const { setTimeout: delay } = require('node:timers/promises');
const { signal } = require('./interrupt');

const sleep = ms => delay(ms, undefined, { signal: signal() });

module.exports = { sleep };
