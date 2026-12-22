function parseSqf(text) {
  let i = 0;
  const space = () => { while (/\s/.test(text[i])) i++; };
  const value = () => {
    space();
    if (text[i] === '[') {
      i++;
      const items = [];
      space();
      if (text[i] === ']') { i++; return items; }
      for (;;) {
        items.push(value());
        space();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ']') { i++; return items; }
        throw new Error(`expected , or ] at ${i}: ${text.slice(i, i + 20)}`);
      }
    }
    if (text[i] === '"') {
      let out = '';
      i++;
      for (;;) {
        if (i >= text.length) throw new Error('unterminated string');
        if (text[i] === '"') {
          if (text[i + 1] === '"') { out += '"'; i += 2; continue; }
          i++;
          return out;
        }
        out += text[i++];
      }
    }
    const token = text.slice(i).match(/^[^,\]\s]+/);
    if (!token) throw new Error(`unexpected ${text.slice(i, i + 20)} at ${i}`);
    i += token[0].length;
    if (token[0] === 'true' || token[0] === 'false') return token[0] === 'true';
    const number = Number(token[0]);
    return Number.isNaN(number) ? token[0] : number;
  };
  const result = value();
  space();
  if (i < text.length) throw new Error(`trailing ${text.slice(i, i + 20)}`);
  return result;
}

module.exports = { parseSqf };
