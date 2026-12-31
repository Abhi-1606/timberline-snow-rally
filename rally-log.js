// @ts-check
// Errors the game expects and recovers from (storage switched off, a refused fullscreen request, speech
// that cannot be cancelled) are reported while developing and kept quiet for players.
// Development means the Vite development server (npm run dev), or ?dev on any address.
export const rallyLog = (() => {
  let development = Boolean(import.meta.env?.DEV);
  try {
    development ||= /(^|[?&])dev(=1|&|$)/.test(location.search);
  } catch {
    /* No location in workers and tests. */
  }
  const seen = new Set();
  /**
   * Reports an expected, recovered error while developing; players see nothing.
   * @param {string} where what the game was doing, such as 'storage read'
   * @param {unknown} error
   */
  function quiet(where, error) {
    if (!development) return;
    const message = /** @type {any} */ (error)?.message ?? error;
    const key = where + ':' + message;
    if (seen.has(key)) return;
    seen.add(key);
    console.warn('Timberline (' + where + '):', message);
  }
  return {
    quiet,
    get development() {
      return development;
    }
  };
})();
