// @ts-check
// Daily challenge: one Time Trial a day with the same track, car, weather and time of day for everyone.
// The choice comes from the date alone, so it needs no server. Best times stay on this device.
/**
 * @typedef {{ tracks: number, cars: number, weathers: number, times: number }} DailyPool how many of each there are to pick from
 * @typedef {{ id: string, track: number, car: number, weather: number, day: number, reversed: boolean }} DailyChallenge
 * @typedef {{ best: number, tries: number }} DailyEntry best time in milliseconds and the number of finished runs
 * @typedef {{ version: 1, days: Record<string, DailyEntry> }} DailyStore
 */
export const rallyDaily = (() => {
  /** The local date as YYYY-MM-DD. */
  const day = (date = new Date()) =>
    [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  /**
   * A small, stable hash of the date, as a function that gives numbers from 0 up to 1.
   * @param {string} id
   */
  function seed(id) {
    let h = 2166136261;
    for (const ch of 'timberline-daily-' + id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    return () => {
      h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
      h = (h ^ (h >>> 16)) >>> 0;
      return h / 4294967296;
    };
  }
  /**
   * @param {Date} date
   * @param {DailyPool} pool
   * @returns {DailyChallenge}
   */
  function forDate(date, { tracks, cars, weathers, times }) {
    const id = day(date),
      next = seed(id),
      pick = (/** @type {number} */ n) => Math.floor(next() * n);
    return { id, track: pick(tracks), car: pick(cars), weather: pick(weathers), day: pick(times), reversed: false };
  }
  // Saved as {version:1,days:{'2026-12-31':{best,tries}}}; only the last 30 days are kept.
  /**
   * @param {any} raw what was saved, which may be missing or from another version
   * @returns {DailyStore}
   */
  function validate(raw) {
    /** @type {Record<string, DailyEntry>} */
    const days = {};
    if (raw?.version === 1 && raw.days && typeof raw.days === 'object')
      for (const [id, entry] of Object.entries(raw.days))
        if (
          /^\d{4}-\d{2}-\d{2}$/.test(id) &&
          Number.isFinite(entry?.best) &&
          entry.best > 0 &&
          Number.isInteger(entry.tries) &&
          entry.tries > 0
        )
          days[id] = { best: entry.best, tries: Math.min(entry.tries, 9999) };
    const kept = Object.keys(days).sort().slice(-30);
    return { version: 1, days: Object.fromEntries(kept.map(id => [id, days[id]])) };
  }
  /**
   * Adds a finished run and says whether it is a new best.
   * @param {DailyStore} store
   * @param {string} id
   * @param {number} time
   */
  function record(store, id, time) {
    const before = store.days[id];
    const best = !before || time < before.best;
    store.days[id] = { best: best ? time : before.best, tries: (before?.tries ?? 0) + 1 };
    Object.assign(store, validate(store));
    return { best, previous: before?.best ?? null };
  }
  return { day, forDate, validate, record };
})();
