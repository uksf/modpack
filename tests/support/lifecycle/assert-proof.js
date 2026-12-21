function assertProof(run, checks) {
  for (const [name, ok, detail] of checks) {
    run.assert(name, ok ? true : String(detail), true);
  }
}

function missing(name) {
  const error = new Error(`${name} is not available on this runner`);
  error.code = 'WAITING';
  throw error;
}

module.exports = { assertProof, missing };
