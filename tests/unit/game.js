// @ts-check
// Loads game modules for unit tests. `await gameModules('rally-physics', ...)` returns modules(name), which gives
// the named modules' exports merged into one object, the same shape tests/support/modules.cjs gives browser suites.
const sources = import.meta.glob('../../*.js');

/**
 * @param {...string} names module file names, with or without .js
 * @returns {Promise<(...names: (string | string[])[]) => Record<string, any>>}
 */
export async function gameModules(...names) {
  /** @type {Map<string, Record<string, any>>} */
  const loaded = new Map();
  const key = (/** @type {string} */ name) => name.replace(/\.js$/, '');
  for (const name of names.map(key)) {
    const load = sources['../../' + name + '.js'];
    if (!load) throw new Error('No game module named ' + name);
    loaded.set(name, /** @type {Record<string, any>} */ (await load()));
  }
  return (...wanted) =>
    Object.assign(
      {},
      ...wanted.flat().map(name => {
        const exports = loaded.get(key(name));
        if (!exports) throw new Error(name + ' was not loaded; add it to gameModules()');
        return exports;
      })
    );
}
