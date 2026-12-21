function sealResults(serverText) {
  const results = {};
  for (const [, producer, result] of serverText.matchAll(/\[UKSF\] \(lifecycle\) (?:INFO|WARNING|ERROR): seal (\S+) (done|sealed|failed|timeout|departed)\b/g)) (results[producer] ||= []).push(result);
  return results;
}

module.exports = { sealResults };
