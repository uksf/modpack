function flags(server, slot, launch) {
  return [`-uksfTelemetryServer=${server}`, `-uksfTelemetrySlot=${slot}`, `-uksfTelemetryLaunch=${launch}`];
}

function dediArgs({ name, port, profiles, apiUrl, server, launch }) {
  return [`-port=${port}`, `-profiles=${profiles}`, `-name=${name}`, `-apiUrl=${apiUrl}`, '-world=empty', ...flags(server, 'dedi', launch)];
}

module.exports = { dediArgs };
