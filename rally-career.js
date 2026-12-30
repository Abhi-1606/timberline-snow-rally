import { rallyDamage } from './rally-damage.js';
import { rallyGarage } from './rally-garage.js';
export const rallyCareer = (() => {
  const tiers = ['Rookie', 'Amateur', 'Professional', 'Elite', 'Rally Legend'];
  const events = [
    {
      name: 'Rookie Rally',
      tier: 0,
      tracks: [0],
      laps: 1,
      opponents: 2,
      difficulty: 0,
      weather: [0],
      place: 3,
      xp: 220,
      tc: 1600,
      bonus: 'clean'
    },
    {
      name: 'Frostpine Forest Challenge',
      tier: 1,
      tracks: [1],
      laps: 1,
      opponents: 3,
      difficulty: 1,
      weather: [1],
      place: 3,
      xp: 300,
      tc: 2150,
      bonus: 'noReset'
    },
    {
      name: 'Glacier Sprint',
      tier: 2,
      tracks: [2],
      laps: 1,
      opponents: 4,
      difficulty: 2,
      weather: [2],
      place: 3,
      xp: 390,
      tc: 2800,
      bonus: 'best'
    },
    {
      name: 'Summit Ridge Masters',
      tier: 3,
      tracks: [3],
      laps: 1,
      opponents: 4,
      difficulty: 3,
      weather: [4],
      place: 3,
      xp: 510,
      tc: 3500,
      bonus: 'clean'
    },
    {
      name: 'Midnight Endurance',
      tier: 3,
      tracks: [4],
      laps: 2,
      opponents: 5,
      difficulty: 3,
      weather: [3],
      place: 3,
      xp: 650,
      tc: 4300,
      bonus: 'noReset'
    },
    {
      name: 'Winter Rally Championship',
      tier: 4,
      tracks: [0, 1, 2, 3, 4],
      laps: 1,
      opponents: 5,
      difficulty: 4,
      weather: [2, 1, 3, 4, 3],
      place: 1,
      xp: 1250,
      tc: 9000,
      bonus: 'clean'
    }
  ];
  const cars = [
    { tier: 0, price: 0 },
    { tier: 1, price: 2400 },
    { tier: 2, price: 4700 },
    { tier: 3, price: 5800 }
  ];
  const objectives = { clean: 'Finish with at least 90% health', noReset: 'Finish without recovery', best: 'Beat a previous valid lap' };
  const sponsors = [
    { name: 'Pinecrest Instruments', text: 'Earn a career podium', key: 'podiums', goal: 1, xp: 65, tc: 450 },
    { name: 'Northline Fabrication', text: 'Complete three valid events or rounds', key: 'races', goal: 3, xp: 120, tc: 740 },
    { name: 'Aster Snow Systems', text: 'Win with at least 85% health', key: 'healthyWins', goal: 1, xp: 100, tc: 780 },
    { name: 'Frostline Outfitters', text: 'Complete an event without recovery', key: 'noReset', goal: 1, xp: 75, tc: 510 },
    { name: 'Polar Relay', text: 'Improve a verified personal best', key: 'bests', goal: 1, xp: 90, tc: 650 }
  ];
  const achievements = [
    ['First Victory', 'Win a career race', 'wins', 1],
    ['Ice Master', 'Win Glacier Sprint', 'iceWins', 1],
    ['Mountain King', 'Win on Summit Ridge', 'mountainWins', 1],
    ['Midnight Champion', 'Win Midnight Endurance', 'midnightWins', 1],
    ['Clean Driver', 'Finish three races with ≥90% health', 'clean', 3],
    ['Drift Specialist', 'Finish with 8 total seconds of controlled drift', 'drift', 8],
    ['Mechanical Expert', 'Buy three different performance parts', 'parts', 3],
    ['Recovery Survivor', 'Finish a valid race after recovery', 'recovered', 1],
    ['Championship Winner', 'Win the Winter Rally Championship', 'champions', 1],
    ['Timberline Legend', 'Complete all six career events', 'completed', 6]
  ];
  const parts = {
    engine: {
      label: 'Engine / ECU',
      stock: 'Factory ECU',
      name: 'Snow Stage ECU',
      cost: 850,
      note: 'More drive force. Extra wheelspin on ice.',
      weight: 0
    },
    turbo: {
      label: 'Turbocharger',
      stock: 'Factory turbo',
      name: 'High-flow turbo',
      cost: 1150,
      note: 'Stronger pull at speed. Adds mass and delivers less usable gain on ice.',
      weight: 9
    },
    brakes: {
      label: 'Brakes',
      stock: 'Factory discs',
      name: 'Ventilated rally discs',
      cost: 580,
      note: 'Shorter stops on snow. Adds mass, and ice still limits braking.',
      weight: 6
    },
    suspension: {
      label: 'Suspension',
      stock: 'Factory coilovers',
      name: 'Long-travel snow kit',
      cost: 720,
      note: 'Less off-road drag and more stability. Slightly slower turn-in.',
      weight: 8
    },
    transmission: {
      label: 'Transmission',
      stock: 'Factory gearbox',
      name: 'Close-ratio sequential',
      cost: 900,
      note: 'Faster shifts and stronger acceleration. Lower maximum speed.',
      weight: 4
    },
    exhaust: {
      label: 'Exhaust',
      stock: 'Factory exhaust',
      name: 'Lightweight side exit',
      cost: 460,
      note: 'Less weight and slightly more power. Less benefit than the ECU.',
      weight: -10
    },
    differential: {
      label: 'Differential',
      stock: 'Factory differential',
      name: 'Snow limited-slip differential',
      cost: 790,
      note: 'More traction accelerating. Less turn-in and more understeer.',
      weight: 5
    },
    tires: {
      label: 'Tires',
      stock: 'Standard Snow Tires',
      name: 'Studded Ice Tires',
      cost: 560,
      note: 'Much more bite on ice. Less grip on loose snow and slightly more drag.',
      weight: 0
    },
    deep: {
      label: 'Tires',
      stock: 'Standard Snow Tires',
      name: 'Deep Snow Tires',
      cost: 540,
      note: 'More grip and less drag in deep snow. Lower ice grip.',
      weight: 0
    }
  };
  const tuning = {
    bias: ['Brake balance', 45, 65, 55, 'Front brake share. Higher values reduce rotation under braking.'],
    diff: ['Differential lock', 20, 80, 45, 'Higher lock improves drive grip but resists turn-in.'],
    drive: ['Final drive', 88, 112, 100, 'Higher ratio improves acceleration and reduces top speed.'],
    stiffness: ['Suspension stiffness', 75, 125, 100, 'Higher values sharpen response but increase deep-snow drag.'],
    height: ['Ride height', 85, 120, 100, 'Higher ride height helps in deep snow but dulls steering.'],
    steer: ['Steering response', 82, 118, 100, 'Adjusts steering speed and sensitivity.'],
    pressure: ['Tire pressure', 85, 114, 100, 'Lower pressures improve snow grip with more rolling resistance.']
  };
  const presets = {
    Snow: { bias: 55, diff: 55, drive: 102, stiffness: 86, height: 113, steer: 98, pressure: 90 },
    Ice: { bias: 62, diff: 62, drive: 94, stiffness: 88, height: 102, steer: 87, pressure: 94 },
    'High-Speed': { bias: 59, diff: 43, drive: 91, stiffness: 115, height: 89, steer: 89, pressure: 108 },
    'Technical Rally': { bias: 52, diff: 40, drive: 109, stiffness: 111, height: 95, steer: 113, pressure: 96 }
  };
  const repairGroups = {
    mechanical: ['engine', 'transmission', 'suspension', 'steering', 'brakes'],
    tires: ['tires'],
    body: ['front', 'rear', 'right', 'left', 'glass', 'lampLeft', 'lampRight']
  };
  const integer = (n, min, max, fallback = 0) => (Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback);
  const string = (v, fallback, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);
  const statsKeys = [
    'races',
    'wins',
    'podiums',
    'clean',
    'healthyWins',
    'noReset',
    'bests',
    'iceWins',
    'mountainWins',
    'midnightWins',
    'drift',
    'parts',
    'recovered',
    'champions',
    'completed'
  ];
  const tune = source =>
    Object.fromEntries(Object.entries(tuning).map(([key, [, lo, hi, base]]) => [key, integer(source?.[key], lo, hi, base)]));
  function validate(raw) {
    const s = raw?.version === 1 || raw?.version === 2 ? raw : {};
    const garage = rallyGarage;
    const damage = rallyDamage;
    const balances = {
      tc: integer(s.tc, 0, 1e8, 1500),
      xp: integer(s.xp, 0, 1e8),
      earnings: integer(s.earnings, 0, 1e8),
      rep: integer(s.rep, 0, 1e8)
    };
    const profile = {
      name: string(s.profile?.name, 'Rookie Driver', 28),
      team: string(s.profile?.team, 'Independent', 28),
      number: integer(s.profile?.number, 0, 99, 4)
    };
    const owned = cars.map((_, i) => i === 0 || s.owned?.[i] === true);
    const chosen = integer(s.selected, 0, cars.length - 1);
    const stats = Object.fromEntries(statsKeys.map(key => [key, integer(s.stats?.[key], 0, 1e7)]));
    const claims = Array.isArray(s.claims)
      ? [
          ...new Set(
            s.claims.filter(
              k => typeof k === 'string' && /^(?:event|result|bonus|sponsor|achievement|round|round-result):[a-z0-9:-]+$/.test(k)
            )
          )
        ].slice(0, 200)
      : [];
    const scores = events.map((event, i) => {
      const v = s.scores?.[i];
      return {
        completed: claims.includes('event:' + i),
        place: integer(v?.place, 1, 6, 0),
        best: integer(v?.best, 1, 7200000, 0),
        physics: integer(v?.physics, 9, 13, 9)
      };
    });
    stats.completed = scores.filter(r => r.completed).length;
    const rounds = [];
    for (const round of Array.isArray(s.rounds) ? s.rounds.slice(0, 5) : []) {
      if (
        !Array.isArray(round) ||
        round.length !== 6 ||
        new Set(round.map(r => r?.id)).size !== 6 ||
        round.some(r => !Number.isInteger(r?.id) || r.id < 0 || r.id > 5 || !Number.isInteger(r.points) || r.points < 0 || r.points > 25)
      )
        break;
      rounds.push(round.map(r => ({ id: r.id, points: r.points })));
    }
    return {
      version: 2,
      ...balances,
      profile,
      owned,
      selected: owned[chosen] ? chosen : 0,
      stats,
      claims,
      scores,
      rounds,
      seriesClean: s.seriesClean !== false,
      attempt: integer(s.attempt, 0, 1e9),
      lastSettled: integer(s.lastSettled, 0, integer(s.attempt, 0, 1e9)),
      bests: Object.fromEntries(
        Object.entries(s.bests ?? {})
          .filter(([k, v]) => /^(?:(?:11|12|13):)?\d:\d$/.test(k) && integer(v, 1, 7200000))
          .slice(0, 64)
      ),
      history: Array.isArray(s.history)
        ? s.history
            .filter(
              h => h && typeof h.label === 'string' && Number.isSafeInteger(h.tc) && Math.abs(h.tc) <= 1e8 && integer(h.xp, 0, 1e8) === h.xp
            )
            .slice(0, 80)
            .map(h => ({ label: h.label.slice(0, 100), tc: h.tc, xp: h.xp }))
        : [],
      builds: cars.map((_, i) => garage.validate({ version: 1, builds: { [i]: s.builds?.[i] } }).builds[i]),
      parts: cars.map((_, i) => Object.keys(parts).filter(k => Array.isArray(s.parts?.[i]) && s.parts[i].includes(k))),
      installed: cars.map((_, i) =>
        Object.keys(parts)
          .filter(
            k => Array.isArray(s.installed?.[i]) && s.installed[i].includes(k) && Array.isArray(s.parts?.[i]) && s.parts[i].includes(k)
          )
          .filter((k, _, list) => k !== 'deep' || !list.includes('tires'))
      ),
      cosmetics: cars.map((_, i) => garage.paint.filter(p => Array.isArray(s.cosmetics?.[i]) && s.cosmetics[i].includes(p))),
      tunes: cars.map((_, i) => tune(s.tunes?.[i])),
      service: damage.service(s.service)
    };
  }

  const tier = s => [0, 1, 2, 3, 3, 4, 4][s.stats.completed];
  const level = s => 1 + Math.floor(s.xp / 240);
  const open = (s, i) => i >= 0 && i < events.length && (i === 0 || s.scores[i - 1].completed);
  function transact(s, label, tc, xp = 0) {
    if (!Number.isSafeInteger(tc) || s.tc + tc < 0 || s.tc + tc > 1e8) return false;
    s.tc += tc;
    s.xp = Math.min(1e8, s.xp + xp);
    if (tc > 0) s.earnings = Math.min(1e8, s.earnings + tc);
    if (tc || xp) s.history = [{ label, tc, xp }, ...s.history].slice(0, 80);
    return true;
  }
  function claim(s, key, label, tc, xp) {
    if (s.claims.includes(key) || !transact(s, label, tc, xp)) return false;
    s.claims.push(key);
    return true;
  }
  function milestones(s) {
    for (const [i, [name, , key, goal]] of achievements.entries()) if (s.stats[key] >= goal) claim(s, 'achievement:' + i, name, 250, 60);
    for (const [i, sponsor] of sponsors.entries())
      if (s.stats[sponsor.key] >= sponsor.goal) claim(s, 'sponsor:' + i, sponsor.name, sponsor.tc, sponsor.xp);
  }
  function buyCar(s, i) {
    const car = cars[i];
    if (!car || tier(s) < car.tier || s.owned[i] || !transact(s, 'Vehicle · ' + rallyGarage.cars[i].name, -car.price)) return false;
    s.owned[i] = true;
    s.selected = i;
    return true;
  }
  function install(s, key) {
    const part = parts[key],
      i = s.selected,
      bought = s.parts[i];
    if (!Object.hasOwn(parts, key)) return false;
    if (!bought.includes(key)) {
      if (!transact(s, 'Part · ' + part.name, -part.cost)) return false;
      bought.push(key);
      s.stats.parts++;
      milestones(s);
    }
    if (s.installed[i].includes(key)) s.installed[i] = s.installed[i].filter(k => k !== key);
    else {
      if (key === 'deep' || key === 'tires') s.installed[i] = s.installed[i].filter(k => k !== 'deep' && k !== 'tires');
      s.installed[i].push(key);
    }
    return true;
  }
  function spec(s, index = s.selected, installed = s.installed[index]) {
    const garage = rallyGarage;
    const u = garage.upgradeDefaults();
    if (installed.includes('exhaust')) u.exhaust = 2;
    const base = garage.effectiveSpec(index, u),
      t = s.tunes[index];
    const has = k => installed.includes(k);
    const mass = installed.reduce((kg, k) => kg + parts[k].weight, 0);
    const ratio = t.drive / 100;
    const stiffness = t.stiffness / 100,
      height = t.height / 100,
      pressure = t.pressure / 100;
    const differential = (t.diff - 45) / 100;
    return {
      ...base,
      mass: base.mass + mass / 1200,
      weight: Math.round(base.mass * 1200 + mass),
      power: base.power * (has('engine') ? 1.11 : 1) * (has('turbo') ? 1.04 : 1) * (has('exhaust') ? 1.035 : 1),
      turbo: has('turbo') ? 0.16 : 0,
      powerIce: 1 - (has('engine') ? 0.055 : 0) - (has('turbo') ? 0.055 : 0),
      cap: Math.round((base.cap * (has('transmission') ? 0.955 : 1)) / Math.sqrt(ratio)),
      ratio: ratio * (has('transmission') ? 1.08 : 1),
      shiftScale: has('transmission') ? 0.73 : 1,
      brake: base.brake * (has('brakes') ? 1.18 : 1),
      bias: t.bias / 100,
      traction: base.traction * (1 + (1 - pressure) * 0.29),
      launchGrip: 1 + differential * 0.18 + (has('differential') ? 0.09 : 0),
      lock: Math.max(0.1, Math.min(0.88, base.lock + differential * 0.63 + (has('differential') ? 0.18 : 0))),
      travel: base.travel * height * (has('suspension') ? 1.26 : 1),
      steer:
        base.steer *
        (t.steer / 100) *
        (has('suspension') ? 0.95 : 1) *
        (1 + (stiffness - 1) * 0.24 - (height - 1) * 0.26 - differential * 0.14 - (has('differential') ? 0.055 : 0)),
      suspension: base.suspension * stiffness * (has('suspension') ? 0.86 : 1),
      lateral: base.lateral * (has('suspension') ? 1.055 : 1),
      offroad: base.offroad * (has('suspension') ? 0.79 : 1) * (1 + (stiffness - 1) * 0.43 - (height - 1) * 0.44),
      tire: has('tires') ? 1 : has('deep') ? 2 : 0,
      rolling: 1 + (1 - pressure) * 0.3
    };
  }
  function standings(s) {
    return Array.from({ length: 6 }, (_, id) => ({
      id,
      points: s.rounds.reduce((n, r) => n + (r.find(v => v.id === id)?.points ?? 0), 0),
      wins: s.rounds.filter(r => r[0].id === id && r[0].points > 0).length
    })).sort((a, b) => b.points - a.points || b.wins - a.wins || Number(a.id === 0) - Number(b.id === 0) || a.id - b.id);
  }
  function settle(s, i, outcome) {
    const event = events[i];
    if (
      !open(s, i) ||
      !outcome.finished ||
      !outcome.valid ||
      !Number.isFinite(outcome.best) ||
      outcome.best <= 0 ||
      !Number.isSafeInteger(outcome.attempt) ||
      outcome.attempt !== s.attempt ||
      outcome.attempt <= s.lastSettled
    )
      return null;
    if (i === 5 && (outcome.round !== s.rounds.length || s.rounds.length === 5)) return null;
    s.lastSettled = outcome.attempt;
    const xp = s.xp,
      tc = s.tc,
      score = s.scores[i],
      previousHistory = s.history[0];
    const bestKey = (outcome.physics >= 11 ? outcome.physics + ':' : '') + i + ':' + outcome.round;
    const prior = s.bests[bestKey];
    const improved = Boolean(outcome.eligibleBest && prior && outcome.best < prior);
    if (outcome.eligibleBest && (!prior || improved)) s.bests[bestKey] = Math.round(outcome.best);
    if (improved) s.stats.bests++;
    s.stats.races++;
    s.stats.wins += Number(outcome.place === 1);
    s.stats.podiums += Number(outcome.place <= 3);
    s.stats.clean += Number(outcome.health >= 90);
    s.stats.healthyWins += Number(outcome.place === 1 && outcome.health >= 85);
    s.stats.noReset += Number(!outcome.recoveries);
    s.stats.recovered += Number(outcome.recoveries > 0);
    s.stats.drift += Math.floor(outcome.drift);
    if (outcome.place === 1 && i === 2) s.stats.iceWins++;
    if (outcome.place === 1 && i === 3) s.stats.mountainWins++;
    if (outcome.place === 1 && i === 4) s.stats.midnightWins++;
    let place = outcome.place;
    if (i === 5) {
      s.rounds.push(outcome.standings);
      s.seriesClean &&= outcome.health >= 90;
      claim(s, 'round:' + outcome.round, 'Championship round completed', 760, 110);
      if (place <= 3) claim(s, 'round-result:' + outcome.round, 'Championship round podium', place === 1 ? 380 : 230, 55);
      place = s.rounds.length === 5 ? standings(s).findIndex(row => row.id === 0) + 1 : 0;
    } else {
      claim(s, 'round:' + i + ':stage', event.name + ' · valid finish', Math.round(event.tc * 0.36), Math.round(event.xp * 0.36));
      if (outcome.place === 1 || outcome.place <= 3)
        claim(
          s,
          'result:' + i + ':' + (outcome.place === 1 ? 'win' : 'podium'),
          event.name + (outcome.place === 1 ? ' · winner' : ' · podium'),
          outcome.place === 1 ? 430 : 240,
          outcome.place === 1 ? 95 : 50
        );
    }
    if (place && (!score.place || place < score.place)) score.place = place;
    if (outcome.eligibleBest && (!score.best || score.physics !== (outcome.physics ?? 9) || outcome.best < score.best)) {
      score.best = Math.round(outcome.best);
      score.physics = outcome.physics ?? 9;
    }
    if (place && place <= event.place && !score.completed) {
      score.completed = claim(
        s,
        'event:' + i,
        event.name,
        i === 5 ? event.tc : Math.round(event.tc * 0.64),
        i === 5 ? event.xp : Math.round(event.xp * 0.64)
      );
      if (score.completed) {
        s.rep += 7 + i * 4;
        s.stats.completed++;
        if (i === 5) s.stats.champions++;
      }
    }
    const goal =
      event.bonus === 'clean'
        ? i === 5
          ? s.rounds.length === 5 && s.seriesClean
          : outcome.health >= 90
        : event.bonus === 'noReset'
          ? !outcome.recoveries
          : improved;
    if (goal) claim(s, 'bonus:' + i, event.name + ' · secondary objective', 360 + i * 90, 75);
    milestones(s);
    const end = previousHistory ? s.history.indexOf(previousHistory) : s.history.length;
    return {
      xp: s.xp - xp,
      tc: s.tc - tc,
      place,
      complete: score.completed,
      improved,
      met: Boolean(place && place <= event.place),
      breakdown: s.history.slice(0, end < 0 ? s.history.length : end).reverse()
    };
  }
  function serviceDiscount(s) {
    return [0, 5, 10, 15, 20][tier(s)];
  }
  function repairQuote(s, group) {
    const keys =
      group === 'all'
        ? Object.values(repairGroups).flat()
        : Object.hasOwn(repairGroups, group)
          ? repairGroups[group]
          : Object.values(repairGroups).flat().includes(group)
            ? [group]
            : [];
    const car = s.service.cars[s.selected];
    const structure = group === 'body' || group === 'all';
    const loss = keys.reduce((n, k) => n + car.condition[k], 0) + (structure ? (100 - car.health) / 75 : 0);
    const base = loss > 0 ? Math.ceil(loss * 98 + 25) : 0;
    const discount = Math.floor((base * serviceDiscount(s)) / 100);
    return { keys, structure, base, discount, cost: base - discount, minutes: Math.ceil(loss * 8) };
  }
  function repair(s, group) {
    const bill = repairQuote(s, group);
    if (!bill.cost || !transact(s, 'Service · ' + (rallyDamage.labels[group] ?? group), -bill.cost)) return false;
    const car = s.service.cars[s.selected];
    for (const key of bill.keys) car.condition[key] = 0;
    if (bill.structure) car.health = 100;
    return true;
  }
  return {
    tiers,
    events,
    cars,
    objectives,
    sponsors,
    achievements,
    parts,
    tuning,
    presets,
    repairGroups,
    validate,
    tune,
    tier,
    level,
    open,
    buyCar,
    install,
    spec,
    standings,
    settle,
    serviceDiscount,
    repairQuote,
    repair,
    transact
  };
})();
