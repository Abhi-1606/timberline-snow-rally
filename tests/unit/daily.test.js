import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { rallyDaily as daily } from '../../rally-daily.js';

// The daily challenge comes from the date alone, so every player gets the same one without a server.
const pool = { tracks: 5, cars: 4, weathers: 3, times: 4 };

describe('daily challenge', () => {
  test('names the day by its local date', () => {
    assert.equal(daily.day(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
    assert.equal(daily.day(new Date(2027, 0, 1, 0, 0)), '2027-01-01');
  });

  test('the same date always gives the same challenge, in range', () => {
    const date = new Date(2026, 11, 31, 8);
    const first = daily.forDate(date, pool);
    assert.deepEqual(daily.forDate(new Date(2026, 11, 31, 22), pool), first);
    assert.equal(first.id, '2026-12-31');
    assert.equal(first.reversed, false);
    for (let i = 0; i < 365; i++) {
      const c = daily.forDate(new Date(2026, 0, 1 + i), pool);
      assert(c.track >= 0 && c.track < pool.tracks && Number.isInteger(c.track));
      assert(c.car >= 0 && c.car < pool.cars && Number.isInteger(c.car));
      assert(c.weather >= 0 && c.weather < pool.weathers);
      assert(c.day >= 0 && c.day < pool.times);
    }
  });

  test('a year of challenges uses every track and car', () => {
    const year = Array.from({ length: 365 }, (_, i) => daily.forDate(new Date(2026, 0, 1 + i), pool));
    assert.equal(new Set(year.map(c => c.track)).size, pool.tracks);
    assert.equal(new Set(year.map(c => c.car)).size, pool.cars);
    // Two days in a row are seldom the same.
    const repeats = year.slice(1).filter((c, i) => c.track === year[i].track && c.car === year[i].car).length;
    assert(repeats < 40, repeats + ' repeated days');
  });

  test('saved times are checked, and only the last 30 days are kept', () => {
    assert.deepEqual(daily.validate(null), { version: 1, days: {} });
    assert.deepEqual(daily.validate({ version: 2, days: { '2026-12-31': { best: 60, tries: 1 } } }).days, {});
    const days = {};
    for (let i = 1; i <= 40; i++) days['2026-11-' + String(i).padStart(2, '0')] = { best: 60000 + i, tries: 1 };
    Object.assign(days, {
      'not-a-day': { best: 1, tries: 1 },
      '2026-12-01': { best: -5, tries: 1 },
      '2026-12-02': { best: 61000, tries: 0 },
      '2026-12-03': { best: 61000, tries: 1e6 }
    });
    const kept = daily.validate({ version: 1, days });
    assert.equal(Object.keys(kept.days).length, 30);
    assert.equal(kept.days['2026-12-03'].tries, 9999);
    assert(!('not-a-day' in kept.days) && !('2026-12-01' in kept.days) && !('2026-12-02' in kept.days));
    assert(Object.keys(kept.days).every(id => id >= '2026-11-12'));
  });

  test('a run is a best only when it is faster', () => {
    const store = daily.validate(null);
    assert.deepEqual(daily.record(store, '2026-12-31', 72000), { best: true, previous: null });
    assert.deepEqual(daily.record(store, '2026-12-31', 75000), { best: false, previous: 72000 });
    assert.deepEqual(daily.record(store, '2026-12-31', 70500), { best: true, previous: 72000 });
    assert.deepEqual(store.days['2026-12-31'], { best: 70500, tries: 3 });
  });
});
