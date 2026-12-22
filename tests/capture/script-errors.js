const FILE_LINE = /File [^\r\n]*?addons[\\/]telemetry[\\/][^\r\n]*?(fnc_\w+\.sqf)[^\r\n]*?line (\d+)/i;

function telemetryScriptErrors(text) {
  const lines = String(text || '').split(/\r?\n/);
  const errors = [];
  lines.forEach((line, index) => {
    const match = line.match(FILE_LINE);
    if (!match) return;
    const reason = lines.slice(Math.max(0, index - 4), index).reverse().find(previous => /\bError\b/.test(previous)) || 'no error text';
    errors.push(`${match[1]}:${match[2]} ${reason.replace(/^\s*\d+:\d+:\d+\s*/, '').trim()}`);
  });
  return errors;
}

module.exports = { telemetryScriptErrors };
