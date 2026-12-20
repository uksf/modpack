const fs = require('fs');
const path = require('path');

function commandPasswordFromBuild(uksfPath) {
  const pbo = path.join(uksfPath, 'addons', 'uksf_main.pbo');
  const text = fs.existsSync(pbo) ? fs.readFileSync(pbo, 'latin1') : '';
  const match = text.match(/#define\s+SERVER_COMMAND\s+QUOTE\(([^)\r\n]+)\)/);
  if (!match) throw new Error(`${pbo} has no SERVER_COMMAND`);
  return match[1].trim();
}

function resolveCommandPassword(uksfPath, env = process.env) {
  if (env.LIFECYCLE_COMMAND_PASSWORD) return env.LIFECYCLE_COMMAND_PASSWORD;
  return commandPasswordFromBuild(uksfPath);
}

module.exports = { commandPasswordFromBuild, resolveCommandPassword };
