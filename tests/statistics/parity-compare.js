function expect(document, uid, expected) {
  return expected.map(({ name, path, value, tolerance = 0 }) => {
    const mission = path[0] === 'mission';
    const actual = (mission ? path.slice(1) : path).reduce((node, key) => node?.[key], mission ? document?.mission : document?.players?.[uid]);
    const passed = typeof actual === 'number' && Math.abs(actual - value) <= tolerance;
    return { name, passed, detail: `${path.join('.')} expected ${value}${tolerance ? ` ±${tolerance}` : ''}, got ${JSON.stringify(actual)}` };
  });
}

module.exports = { expect };
