const lifecycleLine = text => new RegExp(`\\[UKSF\\] \\(lifecycle\\) (?:INFO|WARNING|ERROR): ${text}`);

const SAVE_SKIPPED = /\[UKSF\] \(persistence\) (?:INFO|WARNING|ERROR): save skipped/;
const RESTART_COMMAND = lifecycleLine('command #restart');
const SAVE_NOTICE = new RegExp(`Shutdown save capture started[^\\r\\n]*|${lifecycleLine('report persistence \\S+ working submitted[^\\r\\n]*').source}`);

module.exports = { SAVE_SKIPPED, RESTART_COMMAND, SAVE_NOTICE };
