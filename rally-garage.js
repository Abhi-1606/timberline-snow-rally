// Dimensions (metres) and physics coefficients relative to the Alpine Works.
import { timberlinePhysics } from './rally-physics.js';

export const rallyGarage = (() => {
  const cars = [
    {
      name: 'Alpine Works',
      description: 'Balanced AWD factory hatch',
      number: '04',
      paint: '#eff6ff',
      accent: '#cbff31',
      trim: '#183454',
      size: [1, 1, 1],
      cap: 235,
      power: 1,
      mass: 1,
      brake: 1,
      steer: 1,
      traction: 1,
      lateral: 1,
      suspension: 1,
      drag: 1,
      offroad: 1,
      driveFront: 0.52,
      weightFront: 0.55,
      cg: 0.54,
      wheelbase: 2.53,
      inertia: 1,
      lock: 0.34,
      travel: 0.21
    },
    {
      name: 'Frost RS',
      description: 'Light, short-wheelbase FWD hatch',
      number: '12',
      paint: '#328bba',
      accent: '#dbfcff',
      trim: '#162942',
      size: [0.93, 0.94, 0.91],
      cap: 226,
      power: 0.93,
      mass: 0.85,
      brake: 1.08,
      steer: 1.27,
      traction: 0.99,
      lateral: 0.99,
      suspension: 1.23,
      drag: 1.04,
      offroad: 1.15,
      driveFront: 1,
      weightFront: 0.65,
      cg: 0.47,
      wheelbase: 2.3,
      inertia: 0.83,
      lock: 0.31,
      travel: 0.17
    },
    {
      name: 'Blizzard GT',
      description: 'Low RWD fastback with power oversteer',
      number: '27',
      paint: '#ce343c',
      accent: '#ffca79',
      trim: '#221c32',
      size: [1.07, 0.89, 1.12],
      cap: 258,
      power: 1.32,
      mass: 1.12,
      brake: 1.05,
      steer: 0.86,
      traction: 0.93,
      lateral: 0.8,
      suspension: 0.86,
      drag: 0.86,
      offroad: 1.36,
      driveFront: 0,
      weightFront: 0.49,
      cg: 0.44,
      wheelbase: 2.8,
      inertia: 1.19,
      lock: 0.46,
      travel: 0.16
    },
    {
      name: 'Timber X',
      description: 'Long-travel AWD snow specialist',
      number: '63',
      paint: '#22755e',
      accent: '#ffce37',
      trim: '#182b26',
      size: [1.05, 1.13, 1.06],
      cap: 214,
      power: 1.08,
      mass: 1.16,
      brake: 1.12,
      steer: 0.94,
      traction: 1.17,
      lateral: 1.32,
      suspension: 0.73,
      drag: 1.19,
      offroad: 0.52,
      driveFront: 0.43,
      weightFront: 0.53,
      cg: 0.69,
      wheelbase: 2.68,
      inertia: 1.32,
      lock: 0.55,
      travel: 0.27
    }
  ];
  const tires = [
    {
      name: 'Standard Snow Tires',
      note: 'Balanced grip and rolling resistance across all surfaces.',
      snow: 1,
      ice: 1,
      offroad: 1,
      drag: 1,
      loose: 1
    },
    {
      name: 'Studded Ice Tires',
      note: 'More bite and shorter stops on ice. Less grip in loose snow and on exposed asphalt.',
      snow: 0.91,
      ice: 1.43,
      offroad: 0.85,
      gravel: 0.96,
      wood: 0.94,
      asphalt: 0.89,
      drag: 1.08,
      loose: 1.14
    },
    {
      name: 'Deep Snow Tires',
      note: 'More grip and less drag in deep snow. Lower grip on ice.',
      snow: 1.09,
      ice: 0.77,
      offroad: 1.35,
      gravel: 1.04,
      wood: 0.92,
      asphalt: 0.93,
      drag: 1.09,
      loose: 0.68
    }
  ];
  const paint = ['#eff6ff', '#111823', '#439ecb', '#cd2638', '#225f49', '#cbff31'];
  const fields = {
    livery: ['Factory Rally', 'Alpine Motorsport', 'Arctic Storm', 'Midnight Edition', 'Classic Racing Stripes', 'Minimal Edition'],
    wheels: ['Standard rally wheels', 'Lightweight racing wheels', 'Heavy-duty snow wheels', 'Classic rally wheels'],
    tire: tires.map(tire => tire.name),
    spoiler: ['Factory spoiler', 'Low lip', 'High wing', 'None'],
    roof: ['Factory roof', 'Light pod', 'Spare wheel', 'Clear roof']
  };
  const upgradeFields = {
    engine: ['Stock Engine', 'ECU Stage 1 Tune', 'Rally Spec Cam', 'Group B Turbo'],
    brakes: ['Stock Discs', 'Slotted Rotors', '6-Pot Rally', 'Carbon-Ceramic'],
    suspension: ['Factory Coilovers', 'Rally Stiff', 'Long-Travel Snow', 'Active Gravel'],
    rimFinish: ['Silver Alloy', 'Matte Black', 'Forged Gold', 'Rally Bronze', 'Arctic White'],
    exhaust: ['Factory Single', 'Sport Dual', 'Rally Side-Exit', 'Titanium Twin']
  };
  const rimColors = ['#aab5bf', '#262c34', '#d8b24c', '#9b6b43', '#edf4f8'];
  const upgradeDefaults = () => ({ engine: 0, brakes: 0, suspension: 0, rimFinish: 0, exhaust: 0 });
  const defaults = index => {
    const car = cars[index];
    return { paint: car.paint, accent: car.accent, number: car.number, livery: 0, wheels: 0, tire: 0, spoiler: 0, roof: 0 };
  };
  const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const number = value => typeof value === 'string' && /^\d{1,2}$/.test(value);
  function effectiveSpec(index, upgrade) {
    const base = cars[index] || cars[0];
    const u = upgrade || upgradeDefaults();
    const engPower = [1, 1.09, 1.19, 1.3][u.engine] ?? 1;
    const engCap = [1, 1.04, 1.09, 1.14][u.engine] ?? 1;
    const brk = [1, 1.12, 1.24, 1.36][u.brakes] ?? 1;
    const susp = [1, 1.18, 0.9, 1.28][u.suspension] ?? 1;
    const lat = [1, 1.08, 1.04, 1.14][u.suspension] ?? 1;
    const off = [1, 1.05, 0.8, 0.95][u.suspension] ?? 1;
    return {
      ...base,
      power: base.power * engPower,
      cap: Math.round(base.cap * engCap),
      brake: base.brake * brk,
      suspension: base.suspension * susp,
      lateral: base.lateral * lat,
      offroad: base.offroad * off,
      rimColor: rimColors[u.rimFinish] ?? rimColors[0],
      exhaust: u.exhaust ?? 0
    };
  }
  function validate(save) {
    const selected = save?.version === 1 && cars[save.selected] && Number.isInteger(save.selected) ? save.selected : 0;
    return {
      version: 1,
      selected,
      builds: cars.map((_, index) => {
        const config = save?.version === 1 ? save.builds?.[index] : null;
        const build = defaults(index);
        if (!config) return build;
        for (const key of ['paint', 'accent']) if (color(config[key])) build[key] = config[key];
        if (number(config.number)) build.number = config.number.padStart(2, '0');
        for (const [key, choices] of Object.entries(fields)) {
          if (Number.isInteger(config[key]) && choices[config[key]] !== undefined) build[key] = config[key];
        }
        return build;
      }),
      upgrades: cars.map((_, index) => {
        const raw = save?.version === 1 ? save.upgrades?.[index] : null;
        const up = upgradeDefaults();
        if (!raw) return up;
        for (const [key, choices] of Object.entries(upgradeFields)) {
          if (Number.isInteger(raw[key]) && choices[raw[key]] !== undefined) up[key] = raw[key];
        }
        return up;
      })
    };
  }
  function stats(index, tire, upgrade, comparison) {
    const spec = comparison ?? effectiveSpec(index, upgrade);
    const run = (speed, input, surface, seconds, done = () => false, slip = 0) => {
      const { makeMotion, step, STEP } = timberlinePhysics;
      const car = { ...makeMotion(), speed, slip, spec, tire: tires[tire] };
      let time = 0,
        distance = 0;
      while (time < seconds && !done(car)) {
        step(car, input, surface, STEP);
        distance += (Math.abs(car.speed) / 3.6) * STEP;
        time += STEP;
      }
      return { car, time, distance };
    };
    const top = run(0, { gas: true }, 'snow', 70).car.speed;
    const acceleration = run(0, { gas: true }, 'snow', 20, c => c.speed >= 100).time;
    const braking = run(100, { brake: true }, 'snow', 12, c => c.speed <= 0);
    const turn = (run(45, { right: true }, 'snow', 0.15).car.yawRate * 180) / Math.PI;
    const grip = run(65, { right: true }, 'snow', 2).car.grip * spec.lateral;
    const settle = run(85, {}, 'snow', 5, c => c.slip < 0.035, 0.4).time;
    const offroad = run(0, { gas: true }, 'offroad', 5).car.speed;
    return [
      ['Top speed', Math.round(top) + ' km/h', top / 270],
      ['Acceleration · 0–100 km/h', acceleration.toFixed(2) + ' s', 3 / acceleration],
      ['Braking · 100–0 km/h', Math.round(braking.distance) + ' m', 32 / braking.distance],
      ['Handling · yaw after 0.15 s', turn.toFixed(0) + ' °/s', turn / 105],
      ['Snow grip · lateral grip', grip.toFixed(2), grip / 1.4],
      ['Stability · settle a slide', settle.toFixed(2) + ' s', 0.31 / settle],
      ['Off-road · speed after 5 s', Math.round(offroad) + ' km/h', offroad / 125],
      ...(comparison
        ? [
            ['Ice · lateral grip', (run(65, { right: true }, 'ice', 2).car.grip * spec.lateral).toFixed(2)],
            ['Ice · braking from 100 km/h', Math.round(run(100, { brake: true }, 'ice', 12, c => c.speed <= 0).distance) + ' m']
          ]
        : [])
    ];
  }
  return { cars, tires, paint, fields, upgradeFields, upgradeDefaults, rimColors, effectiveSpec, defaults, validate, stats, color, number };
})();
