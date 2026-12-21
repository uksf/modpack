const { SAVE_NOTICE } = require('../../tests/lifecycle/forbidden-lines');

module.exports = {
  'no-persistence': {
    description: 'Shutdown of a mission without a persistence key does not attempt a save',
    scenario: { noPersistence: true, player: true, headlessClients: 0 },
    async run(run) {
      await run.stop();
      const stopped = await run.waitForStop(300e3);
      const text = run.logs.server.text();
      run.check('server exits after drain', stopped, stopped ? 'server exited' : 'server or HC still running');
      run.check('unconfigured save reports unsaved', /\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): report persistence shutdown done unsaved/.test(text), (text.match(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): report persistence shutdown [^\r\n]*/) || ['no persistence shutdown report'])[0]);
      run.check('unconfigured mission does not capture or send saving and delivering notices', !SAVE_NOTICE.test(text), (text.match(SAVE_NOTICE) || ['no capture or save notices'])[0]);
    },
  },
};
