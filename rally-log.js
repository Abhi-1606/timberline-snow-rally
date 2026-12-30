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
  function quiet(where, error) {
    if (!development) return;
    const key = where + ':' + (error?.message ?? error);
    if (seen.has(key)) return;
    seen.add(key);
    console.warn('Timberline (' + where + '):', error?.message ?? error);
  }
  return {
    quiet,
    get development() {
      return development;
    }
  };
})();
