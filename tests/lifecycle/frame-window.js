function probes(log) {
  return log.lines(/\[LC\] /).map(line => {
    const match = line.match(/\[LC\] (\S+) (\S+) ([\d.]+) (.*)$/);
    return match ? { event: match[1], role: match[2], tick: +match[3], data: match[4].trim() } : null;
  }).filter(Boolean);
}

function shutdownFrameWindow(log, occurrence = -1) {
  const entries = probes(log);
  const starts = entries.map((entry, index) => entry.event === 'shutdownStarted' ? index : -1).filter(index => index >= 0);
  const start = occurrence < 0 ? starts.at(occurrence) : starts[occurrence];
  if (start === undefined) return [];
  const end = entries.findIndex((entry, index) => index > start && entry.event === 'shutdownSaveFinished');
  if (end < 0) return [];
  return entries.slice(start + 1, end).filter(entry => entry.event === 'frame').map(entry => +entry.data.split(' ')[1]);
}

module.exports = { probes, shutdownFrameWindow };
