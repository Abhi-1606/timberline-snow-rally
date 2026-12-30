import { rallyDamage } from './rally-damage.js';
import { rallyGarage } from './rally-garage.js';
import { timberlinePhysics } from './rally-physics.js';
export const rallyCompetition = (() => {
  const modes = [
    ['quick', 'Quick Race', 'Race a custom field over 1, 3 or 5 laps.'],
    ['trial', 'Time Trial', 'Run a solo timed lap against your best matching ghost.'],
    ['practice', 'Practice', 'Drive freely with telemetry and instant recovery.'],
    ['championship', 'Championship', 'Earn points over five rounds with the same roster.'],
    ['elimination', 'Elimination', 'After 25 seconds, the last driver is cut every 15 seconds.']
  ];
  const levels = [
    { name: 'Beginner', react: 280, grip: 0.65, reserve: 0.74, look: 1.15, pace: 0.715, noise: 0.22, pass: 0.45 },
    { name: 'Amateur', react: 205, grip: 0.79, reserve: 0.84, look: 1.08, pace: 0.85, noise: 0.15, pass: 0.68 },
    { name: 'Professional', react: 135, grip: 0.9, reserve: 0.92, look: 1.03, pace: 0.94, noise: 0.09, pass: 0.85 },
    { name: 'Expert', react: 95, grip: 0.97, reserve: 0.96, look: 0.99, pace: 1.01, noise: 0.05, pass: 0.95 },
    { name: 'Legend', react: 65, grip: 1.0, reserve: 0.99, look: 0.95, pace: 1, noise: 0.02, pass: 1 }
  ];
  const drivers = [
    {
      name: 'Mara Voss',
      number: '08',
      style: 'Aggressive attacker',
      vehicle: 2,
      pace: 1.03,
      pass: 0.99,
      defend: 0.46,
      behavior: { brake: 0.93, corner: 1.04, ice: 0.95, reaction: 135, pace: 0.65 }
    },
    {
      name: 'Ivo Serrin',
      number: '16',
      style: 'High-speed professional',
      vehicle: 0,
      pace: 0.98,
      pass: 0.64,
      defend: 0.97,
      behavior: { brake: 1, corner: 0.99, ice: 0.97, reaction: 205, pace: 0.44 }
    },
    {
      name: 'Saya Rook',
      number: '24',
      style: 'Technical cornering specialist',
      vehicle: 1,
      pace: 1.01,
      pass: 0.81,
      defend: 0.63,
      behavior: { brake: 1.05, corner: 1.08, ice: 0.96, reaction: 185, pace: 0.22 }
    },
    {
      name: 'Nico Boreal',
      number: '27',
      style: 'Conservative winter specialist',
      vehicle: 3,
      pace: 0.93,
      pass: 0.48,
      defend: 0.31,
      behavior: { brake: 1.08, corner: 0.91, ice: 1.12, reaction: 310, pace: -0.6 }
    },
    {
      name: 'Tess Alder',
      number: '05',
      style: 'Balanced snow and ice specialist',
      vehicle: 0,
      pace: 1,
      pass: 0.76,
      defend: 0.71,
      behavior: { brake: 1.02, corner: 0.99, ice: 1.08, reaction: 246, pace: 0 }
    }
  ];
  const liveries = [
    ['#c55432', '#ffd389'],
    ['#424ed1', '#e4f560'],
    ['#f0f5f8', '#e64058'],
    ['#473c55', '#f79238'],
    ['#728a95', '#ee5c43']
  ];
  const opponentVehicle = index => {
    const driver = drivers[index];
    const build = rallyGarage.defaults(driver.vehicle);
    const [paint, accent] = liveries[index];
    Object.assign(build, { paint, accent, number: driver.number, livery: index % 5 });
    return { index: driver.vehicle, build };
  };
  const assistNames = {
    traction: 'Traction control',
    abs: 'Anti-lock braking',
    stability: 'Stability assistance',
    autoBrake: 'Automatic braking',
    line: 'Suggested racing line',
    manual: 'Manual transmission'
  };
  const presets = [
    { traction: true, abs: true, stability: true, autoBrake: true, line: true, manual: false },
    { traction: true, abs: true, stability: false, autoBrake: false, line: false, manual: false },
    { traction: false, abs: false, stability: false, autoBrake: false, line: false, manual: true }
  ];
  const assists = raw => Object.fromEntries(Object.keys(assistNames).map(key => [key, raw?.[key] === true]));
  const signature = value =>
    Object.keys(assistNames)
      .map(key => (value[key] ? 1 : 0))
      .join('');
  const assistLabel = value => {
    if (typeof value !== 'string' || !/^[01]{6}$/.test(value)) return 'Assists unrecorded';
    const index = presets.findIndex(preset => signature(preset) === value);
    if (index >= 0) return ['Beginner assists', 'Balanced assists', 'Simulation assists'][index];
    const active = Object.values(assistNames).filter((_, index) => value[index] === '1');
    return active.length ? active.join(', ') : 'Automatic transmission only';
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrap = (n, m) => ((n % m) + m) % m;
  const points = [10, 6, 4, 3, 2, 1];
  const int = (value, low, high, fallback) => (Number.isInteger(value) && value >= low && value <= high ? value : fallback);
  function preferences(raw) {
    const value = raw?.version === 1 ? raw : {};
    return {
      version: 1,
      track: int(value.track, 0, 4, 0),
      weather: int(value.weather, 0, 5, null),
      day: int(value.day, 0, 4, null),
      laps: [1, 3, 5].includes(value.laps) ? value.laps : 3,
      opponents: int(value.opponents, 1, 5, 5),
      grid: int(value.grid, -1, 5, null),
      difficulty: int(value.difficulty, 0, 4, 2),
      assists: assists(value.assists)
    };
  }
  function championship(raw) {
    if (raw?.version !== 1 || !Array.isArray(raw.rounds) || raw.rounds.length > 5) return null;
    const rounds = [];
    for (const round of raw.rounds) {
      if (
        !Array.isArray(round) ||
        round.length !== 6 ||
        new Set(round.map(r => r?.id)).size !== 6 ||
        !round.every(
          r =>
            Number.isInteger(r?.id) &&
            r.id >= 0 &&
            r.id < 6 &&
            ['DNF', 'Finished', 'Running'].includes(r.status) &&
            (r.time === null || (Number.isFinite(r.time) && r.time > 0))
        )
      )
        break;
      rounds.push(round.map((r, i) => ({ id: r.id, status: r.status, time: r.time, points: r.status === 'DNF' ? 0 : points[i] })));
    }
    return { version: 1, difficulty: int(raw.difficulty, 0, 4, 2), rounds, service: rallyDamage?.service(raw.service) ?? null };
  }
  function table(series) {
    return Array.from({ length: 6 }, (_, id) => {
      const results = series.rounds.map(round => round.find(row => row.id === id));
      return {
        id,
        score: results.reduce((a, row) => a + row.points, 0),
        wins: results.filter(row => row.points === 10).length,
        latest: results.at(-1)?.points ?? 0
      };
    }).sort((a, b) => b.score - a.score || b.wins - a.wins || b.latest - a.latest || a.id - b.id);
  }
  function ghosts(raw) {
    if (raw?.version !== 1 || !Array.isArray(raw.laps)) return { version: 1, laps: [] };
    return {
      version: 1,
      laps: raw.laps
        .slice(0, 36)
        .filter(
          item =>
            item &&
            typeof item.key === 'string' &&
            Number.isFinite(item.time) &&
            item.time > 0 &&
            Array.isArray(item.samples) &&
            item.samples.length > 2 &&
            item.samples.length <= 3000 &&
            item.samples.every(
              (sample, i) =>
                Array.isArray(sample) &&
                sample.length === 4 &&
                sample.every(Number.isFinite) &&
                sample[0] >= 0 &&
                sample[0] <= item.time + 1 &&
                (!i || sample[0] > item.samples[i - 1][0]) &&
                Math.abs(sample[2]) <= 4
            )
        )
    };
  }
  function sampleAt(samples, value, axis = 0) {
    if (!samples?.length) return null;
    let lo = 0,
      hi = samples.length - 1;
    if (value <= samples[lo][axis]) return samples[lo];
    if (value >= samples[hi][axis]) return samples[hi];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid][axis] <= value) lo = mid;
      else hi = mid;
    }
    const a = samples[lo],
      b = samples[hi],
      t = (value - a[axis]) / Math.max(0.000001, b[axis] - a[axis]);
    return a.map((v, i) => v + (b[i] - v) * t);
  }
  function progress(car, spacing) {
    return Math.min(car.distance, (car.nextGate - (car.routeViolation ? 1 : 0)) * spacing - 0.001);
  }
  function compare(a, b, spacing) {
    const group = car => (car.finishTime != null ? 0 : car.eliminatedAt != null ? 2 : car.retired || car.crashed ? 3 : 1);
    return (
      group(a) - group(b) ||
      (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity) ||
      (b.eliminatedAt ?? 0) - (a.eliminatedAt ?? 0) ||
      progress(b, spacing) - progress(a, spacing) ||
      a.id - b.id
    );
  }
  function line(course, distance) {
    const radius = course.ratio;
    const now = course.bend(distance),
      approach = course.bend(distance + radius * 17),
      exit = course.bend(distance - radius * 15);
    return (clamp(now * 0.88 - (approach + exit) * 0.56, -0.43, 0.43) * course.width(distance)) / 5;
  }
  function planning(course, car, grip, level) {
    const surface = timberlinePhysics.rawGrip;
    const scale = course.ratio,
      stride = course.length / 240;
    const trackCap = car.spec.cap;
    const speed = [];
    for (let i = 0; i < 240; i++) {
      const d = i * stride;
      const curve = Math.max(0.001, Math.abs(course.bend(d)) / 18);
      const traction = surface(course.surface(d, 0), car.tire, car.spec, grip);
      const climb = Math.abs(course.center(d + scale * 10)[1] - course.center(d - scale * 10)[1]) / 20;
      const lateral = 6.8 + 13.4 * traction * car.spec.lateral;
      speed.push(Math.min(trackCap, 3.6 * Math.sqrt((lateral * level.grip) / curve) * (1 - climb * 0.09) * level.pace));
    }
    const decel = (4.0 + 5.6 * grip) * level.reserve;
    for (let pass = 0; pass < 2; pass++)
      for (let i = 239; i >= 0; i--) {
        speed[i] = Math.min(speed[i], Math.sqrt(speed[(i + 1) % 240] ** 2 + ((2 * decel * stride) / scale) * 3.6 ** 2));
      }
    return speed;
  }
  return {
    modes,
    levels,
    drivers,
    opponentVehicle,
    assistNames,
    presets,
    preferences,
    championship,
    table,
    ghosts,
    sampleAt,
    signature,
    assistLabel,
    progress,
    compare,
    line,
    planning,
    points,
    wrap,
    clamp
  };
})();
