const PHASE_A = '';
const PROXY = 'save proxy';
const OUTAGE = 'API outage';
const KILL = 'declared destructive kill';
const SETTINGS = 'relaunch with changed mission settings';
const NO_KEY = 'mission fixture without a persistence key';
const TELEMETRY = 'run telemetry segment reader';
const RECONNECT = 'run.reconnect waiting for a fresh player ready line';
const NO_HC = 'suite with hcCount 0';
const RELAUNCH = 'API relaunch that journals the new server and HC and relaunches the real player';
const TEMPLATES = 'mission fixture clearing respawnTemplates for respawnOnStart 1';

const SCENARIOS = [
  { id: 'stop', suite: 'lifecycle/stop', needs: [PHASE_A] },
  { id: 'late-player', suite: 'lifecycle/late-player', needs: [PHASE_A] },
  { id: 'api-outage-recover', suite: 'lifecycle/api-outage-recover', needs: [OUTAGE] },
  { id: 'api-outage-lost', suite: 'lifecycle/api-outage-lost', needs: [OUTAGE] },
  { id: 'end-mission', suite: 'lifecycle/end-mission', needs: [PHASE_A] },
  { id: 'restart', suite: 'lifecycle/restart', needs: [RECONNECT] },
  { id: 'stop-during-restart', suite: 'lifecycle/stop-during-restart', needs: [PHASE_A] },
  { id: 'vehicle-eligibility', suite: 'lifecycle/vehicle-eligibility', needs: [PHASE_A] },
  { id: 'kill-guards', suite: 'lifecycle/kill-guards', needs: [KILL] },
  { id: 'orphans', suite: 'lifecycle/orphans', needs: [KILL] },
  { id: 'no-persistence', suite: 'lifecycle/no-persistence', needs: [NO_KEY] },
  { id: 'idle-shutdown', suite: 'lifecycle/idle-shutdown', needs: [PHASE_A] },
  { id: 'roundtrip', suite: 'persistence/roundtrip', needs: [RELAUNCH] },
  { id: 'partial-save', suite: 'persistence/partial-save', needs: [PROXY] },
  { id: 'open-live', suite: 'persistence/open-live', needs: [PROXY] },
  { id: 'open-delivered', suite: 'persistence/open-delivered', needs: [PROXY] },
  { id: 'terminal-save', suite: 'persistence/terminal-save', needs: [PROXY] },
  { id: 'stop-after-restart-save', suite: 'persistence/stop-after-restart-save', needs: [PROXY] },
  { id: 'stop-during-load', suite: 'persistence/stop-during-load', needs: [SETTINGS] },
  { id: 'play-during-load', suite: 'admission/play-during-load', needs: [TEMPLATES] },
  { id: 'disconnect-before-spawn', suite: 'admission/disconnect-before-spawn', needs: [SETTINGS, TEMPLATES] },
  { id: 'join-after-stop', suite: 'admission/join-after-stop', needs: ['player launch without a ready wait', TELEMETRY] },
  { id: 'stop-before-spawn', suite: 'admission/stop-before-spawn', needs: [SETTINGS, TEMPLATES] },
  { id: 'stop-no-start-respawn', suite: 'admission/stop-no-start-respawn', needs: [NO_HC] },
  { id: 'player-token', suite: 'admission/player-token', needs: [NO_HC] },
  { id: 'late-drain-token', suite: 'admission/late-drain-token', needs: [PROXY, TELEMETRY] },
  { id: 'quick-rejoin', suite: 'admission/quick-rejoin', needs: [KILL, TELEMETRY] },
];

module.exports = { SCENARIOS, PHASE_A };
