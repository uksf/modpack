function flags(server, slot, launch) {
  return [`-uksfTelemetryServer=${server}`, `-uksfTelemetrySlot=${slot}`, `-uksfTelemetryLaunch=${launch}`];
}

function dediArgs({ name, port, profiles, apiUrl, server, launch }) {
  return [`-port=${port}`, `-profiles=${profiles}`, `-name=${name}`, `-apiUrl=${apiUrl}`, '-world=empty', ...flags(server, 'dedi', launch)];
}

function hcArgs({ name, port, profiles, apiUrl, index, server, launch }) {
  return [`-profiles=${profiles}`, `-name=${name}`, `-port=${port}`, `-apiUrl=${apiUrl}`, '-client', ...flags(server, `hc-${index}`, launch)];
}

module.exports = { flags, dediArgs, hcArgs };
