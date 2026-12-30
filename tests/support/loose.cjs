// Tests add hooks to the game by replacing a known line of its source. loose('text') matches that text
// whatever the spacing and line breaks around its tokens, so reformatting the code does not break a test,
// replaces it literally (no $ patterns), and throws when the text is gone instead of silently doing nothing.
function loose(anchor) {
  const plain = anchor.replace(/\s+/g, '');
  const pattern = new RegExp([...plain].map(c => c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('\\s*'));
  return {
    [Symbol.replace](source, replacement) {
      const found = pattern.exec(source);
      if (!found) throw new Error('Test hook target not found in the game source: ' + anchor.trim().slice(0, 80));
      const text = typeof replacement === 'function' ? replacement(found[0]) : replacement;
      return source.slice(0, found.index) + text + source.slice(found.index + found[0].length);
    },
    toString() {
      return anchor;
    }
  };
}
module.exports = { loose };
