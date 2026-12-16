const lifecycleLine = text => new RegExp(`\\[UKSF\\] \\(lifecycle\\) (?:INFO|WARNING|ERROR): ${text}`);

const SAVE_SKIPPED = lifecycleLine('event saveSkipped');
const RESTART_COMMAND = lifecycleLine('command #restart');
const SAVE_NOTICE = new RegExp(`Shutdown save capture started[^\\r\\n]*|${lifecycleLine('event shutdown_(?:saving|delivering)[^\\r\\n]*').source}`);

module.exports = { SAVE_SKIPPED, RESTART_COMMAND, SAVE_NOTICE };
