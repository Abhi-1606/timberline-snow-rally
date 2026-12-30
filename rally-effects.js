import { rallyDamage } from './rally-damage.js';
export const createTimberlineEffects = function (hash) {
  const limit = 1100,
    stride = 36,
    plumes = 620,
    ORDER = [2, 3, 0, 1];
  const trails = Array.from({ length: limit }, () => ({
    since: -Infinity,
    points: new Float32Array(12),
    strength: 0.5,
    color: 0.5,
    pitch: 0.5,
    phase: 0.5
  }));
  const trailData = new Float32Array(limit * stride);
  const flakes = new Float32Array(3300 * 6);
  const plumeData = new Float32Array(plumes * 6);
  const plume = Array.from({ length: plumes }, () => ({
    age: 0.5,
    lifetime: 0.1,
    x: 0.5,
    y: 0.5,
    z: 0.5,
    vx: 0.5,
    vy: 0.5,
    vz: 0.5,
    shade: 0.5,
    size: 0.46
  }));
  const wheelCarry = [0, 0, 0, 0],
    patchCache = new WeakMap(),
    CORNERS = [0, 1, 3, 0, 3, 2];
  // Fixed traits of every snowflake: start x, y, z, wind share, sway phase, fall speed, shade, size, light.
  const traits = new Float32Array(3300 * 9);
  for (let i = 0; i < 3300; i++) {
    const k = i * 6;
    [13, 2, 43, 19, 81, 10, 21, 57, 75].forEach((n, j) => {
      traits[i * 9 + j] = hash(k + n);
    });
  }
  let rivalPrior = new WeakMap();
  let trailCursor = 0,
    plumeCursor = 0,
    trailTime = -Infinity,
    prior = null,
    rivalCarry = 0,
    exhaust = 0,
    run = null,
    impact = null;
  function reset(player) {
    for (const strip of trails) strip.since = -Infinity;
    for (const particle of plume) particle.lifetime = 0;
    trailCursor = plumeCursor = 0;
    trailTime = -Infinity;
    prior = null;
    exhaust = rivalCarry = smokeCarry = 0;
    wheelCarry.fill(0);
    rivalPrior = new WeakMap();
    run = player;
    impact = null;
  }

  // The loops below run for every particle on every frame. They take plain numbers and fill fixed arrays.
  function movePlume(dt, px, pz) {
    const smoke = Math.pow(0.982, dt * 60),
      powder = Math.pow(0.984, dt * 60),
      grain = Math.pow(0.978, dt * 60);
    let count = 0;
    for (let i = 0; i < plumes; i++) {
      const p = plume[i];
      p.age += dt;
      if (p.age >= p.lifetime) continue;
      const isSmoke = p.shade < 0.37 || p.steam,
        damping = isSmoke ? smoke : p.size > 0.5 ? powder : grain;
      p.vx *= damping;
      p.vz *= damping;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= (isSmoke ? -0.62 : p.size < 0.32 ? 9.4 : 3.0) * dt;
      if (Math.abs(p.x - px) + Math.abs(p.z - pz) > 85) continue;
      const o = count++ * 6;
      plumeData[o] = p.x;
      plumeData[o + 1] = p.y;
      plumeData[o + 2] = p.z;
      plumeData[o + 3] = p.shade;
      plumeData[o + 4] = p.size > 0.4 ? p.size * (0.55 + (1.25 * p.age) / p.lifetime) : p.size;
      plumeData[o + 5] = 1 - p.age / p.lifetime;
    }
    return count;
  }
  function fadeTrails(time, retention, px, pz) {
    let count = 0;
    for (let i = 0; i < limit; i++) {
      const strip = trails[i],
        age = time - strip.since;
      if (age > retention) continue;
      const a = strip.points;
      if (Math.abs(a[0] - px) + Math.abs(a[2] - pz) > 120) continue;
      for (let c = 0; c < 6; c++) {
        const index = CORNERS[c],
          o = count++ * 6;
        trailData[o] = a[index * 3];
        trailData[o + 1] = a[index * 3 + 1];
        trailData[o + 2] = a[index * 3 + 2];
        trailData[o + 3] = strip.strength * (1 - age / retention);
        trailData[o + 4] = strip.color;
        trailData[o + 5] = (strip.phase + (index >= 2 ? strip.pitch : 0) + (index % 2) * 0.42) / 64;
      }
    }
    return count;
  }
  const within = (n, m) => ((n % m) + m) % m;
  function dropSnow(count, seconds, wind, gust, ex, ey, ez) {
    for (let i = 0; i < count; i++) {
      const k = i * 6,
        t = i * 9,
        close = i % 3 === 0,
        width = close ? 13 : 36,
        tall = close ? 9 : 20;
      const drift = seconds * (wind * 0.8 + traits[t + 3] * 1.1) + Math.sin(seconds * 0.65 + traits[t + 4] * 6) * 0.42;
      flakes[k] = ex + within(traits[t] * width + drift - ex, width) - width * 0.5;
      flakes[k + 1] = ey + within(traits[t + 1] * tall - seconds * (0.91 + traits[t + 5] * 2.05) - ey, tall) - tall * 0.42;
      flakes[k + 2] = ez + within(traits[t + 2] * width + drift * 0.39 - ez, width) - width * 0.5;
      flakes[k + 3] = 0.54 + traits[t + 6] * 0.45;
      flakes[k + 4] = Math.min(0.395, 0.1 + traits[t + 7] * 0.17 + (close ? 0.05 : 0) + gust * 0.008);
      flakes[k + 5] = 0.47 + traits[t + 8] * 0.46;
    }
  }

  let smokeCarry = 0;
  function update(frame, world) {
    const { player, time, dt, state, motion, eye, position, right, forward, ground } = frame;
    if (run !== player) reset(player);
    const speed = Math.abs(player.speed);
    const rolling = state === 'racing' && !player.crashed;
    const conditions = frame.conditions;
    const budget = frame.budget ?? 1,
      density = [0.48, 0.75, 1][frame.density ?? 2] * budget;
    const retention = 14500 - (conditions?.snow ?? 0) * 5400;
    const isHard = surface => surface === 'gravel' || surface === 'asphalt' || surface === 'wood';
    const isLoose = surface => surface === 'offroad' || surface === 'loose';
    // Contact patches sit under the drawn wheel hubs. Physics axle dimensions are the fallback.
    // Order: rear left, rear right, front left, front right.
    const patches = (spec, pivots) => {
      const key = pivots ?? spec ?? patchCache;
      if (!patchCache.has(key)) patchCache.set(key, findPatches(spec, pivots));
      return patchCache.get(key);
    };
    const findPatches = (spec, pivots) => {
      if (pivots)
        return ORDER.map(i => {
          const pivot = pivots.find(p => (p.front ? 0 : 2) + (p.x > 0 ? 1 : 0) === i);
          return [pivot.x, pivot.z, i];
        });
      const x = 0.865 * (spec?.size?.[0] ?? 1),
        z = (spec?.wheelbase ?? 2.53) * 0.5;
      return [
        [-x, -z, 2],
        [x, -z, 3],
        [-x, z, 0],
        [x, z, 1]
      ];
    };
    const wheelAt = (car, i) => car.wheels?.[i];
    function lay(before, ends, surfaces, strengths, distance) {
      let moved = 0;
      for (let i = 0; i < ends.length; i++) {
        const a = before.ends[i],
          b = ends[i];
        const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
        moved = Math.max(moved, span);
        if (strengths[i] <= 0 || before.strengths[i] <= 0 || span > 9) continue;
        const strip = trails[trailCursor++ % limit];
        strip.since = time;
        strip.strength = strengths[i];
        strip.pitch = span / 0.21;
        strip.phase = before.phase;
        strip.points.set(a, 0);
        strip.points.set(b, 6);
        strip.color = surfaces[i] === 'asphalt' ? 0.4 : isHard(surfaces[i]) ? 0.75 : 0;
      }
      return (before.phase + moved / 0.21) % 1;
    }
    function footprint(car, spec, pivots, place, wheels) {
      const ends = [],
        surfaces = [],
        strengths = [];
      const slide = Math.abs(car.slip ?? 0);
      for (const [x, z, i] of patches(spec, pivots).slice(0, wheels)) {
        const wheel = wheelAt(car, i),
          surface = wheel?.surface ?? car.surface ?? 'snow';
        const spin = Math.abs(wheel?.slip ?? 0),
          hard = isHard(surface);
        const half = surface === 'ice' ? 0.066 : hard ? 0.052 : 0.093 + slide * 0.08;
        ends.push([...place(x - half, z), ...place(x + half, z)]);
        surfaces.push(surface);
        // Load, wheel slip and sliding decide how deeply each tire presses the surface.
        const press = Math.min(
          0.8,
          0.24 + slide * 0.62 + spin * 0.55 + ((wheel?.load ?? 0.25) - 0.25) * 0.5 + (car.brake ?? 0) * 0.14 + (isLoose(surface) ? 0.13 : 0)
        );
        strengths.push((wheel?.contact ?? 1) < 0.25 ? 0 : press * (surface === 'ice' ? 0.5 : hard ? 0.6 : 1));
      }
      return { ends, surfaces, strengths };
    }
    if (prior && prior.stamp !== player.recoveryStamp) prior = null;
    if (!rolling || speed < 3) prior = null;
    if (rolling && speed >= 3 && time - trailTime > Math.max(46, 145 - speed * 0.57)) {
      const place = (x, z) => {
        const p = world(x, 0.02, z);
        p[1] = ground(p, player.distance + z * frame.unitsPerMeter) + 0.052;
        return p;
      };
      const next = footprint(player, player.spec, frame.pivots, place, density > 0.3 ? 4 : 2);
      const joined = prior && prior.ends.length === next.ends.length && Math.abs(prior.distance - player.distance) < 85;
      const phase = joined ? lay(prior, next.ends, next.surfaces, next.strengths) : 0;
      prior = { ...next, phase, stamp: player.recoveryStamp, distance: player.distance };
      if (density > 0.6)
        for (const rival of frame.rivals ?? []) {
          const car = rival.car,
            away = Math.abs(rival.position[0] - position[0]) + Math.abs(rival.position[2] - position[2]);
          const before = rivalPrior.get(car);
          if (away > 75 || Math.abs(car.speed) < 4 || car.crashed) {
            rivalPrior.delete(car);
            continue;
          }
          const spot = (x, z) => {
            const { position: o, right: r, forward: f } = rival,
              p = [o[0] + r[0] * x + f[0] * z, o[1] + r[1] * x + f[1] * z, o[2] + r[2] * x + f[2] * z];
            p[1] = ground(p, car.distance + z * frame.unitsPerMeter) + 0.05;
            return p;
          };
          const mark = footprint(car, car.spec, rival.pivots, spot, 2);
          const linked = before && time - before.time < 400 && Math.abs(before.distance - car.distance) < 85;
          rivalPrior.set(car, {
            ...mark,
            time,
            distance: car.distance,
            phase: linked ? lay(before, mark.ends, mark.surfaces, mark.strengths) : 0
          });
        }
      trailTime = time;
    }

    function emit(position, yaw, vertical, along, lifetime, shade, size = 0.46, rx = right, fwd = forward, steam = false) {
      const p = plume[plumeCursor++ % plume.length];
      p.x = position[0];
      p.y = position[1];
      p.z = position[2];
      p.age = 0;
      p.lifetime = lifetime;
      p.vx = rx[0] * yaw + fwd[0] * along;
      p.vz = rx[2] * yaw + fwd[2] * along;
      p.vy = vertical;
      p.shade = shade;
      p.size = size;
      p.steam = steam;
    }
    const burst = player.impactVisual > 0.09 && player.impactUntil !== impact;
    const fxParticles = frame.particles !== false;
    // Every wheel throws snow according to its own speed, slip, contact and surface.
    const thrown = { snow: 1, loose: 1.5, offroad: 1.45, ice: 0.3, gravel: 0.34, wood: 0.18, asphalt: 0.1 };
    function wheelSpray(car, spec, i, x, z, at, rx, fwd, scale, carry) {
      const wheel = wheelAt(car, i),
        surface = wheel?.surface ?? car.surface ?? 'snow',
        front = i < 2;
      const pace = Math.abs(car.speed),
        spin = Math.abs(wheel?.slip ?? 0),
        slide = Math.abs(car.slip ?? 0);
      if ((wheel?.contact ?? 1) < 0.2) return carry;
      const looseness = 1.25 - Math.min(0.9, wheel?.grip ?? car.grip ?? 0.7) * 0.55;
      const work =
        0.16 +
        spin * 2.1 +
        slide * 2.0 +
        (front ? Math.abs(car.steer ?? 0) * 0.45 + (car.brake ?? 0) * 0.3 : (car.throttle ?? 0) * 0.24 + (car.handbrake ?? 0) * 0.55);
      carry += dt * scale * (thrown[surface] ?? 1) * looseness * work * Math.min(1.5, pace / 80 + spin) * 150;
      const number = Math.min(14, Math.floor(carry));
      const side = x < 0 ? -1 : 1;
      for (let k = 0; k < number; k++) {
        const n = plumeCursor * 1.37 + i * 31 + k * 73;
        const grain = k % 4 === 3 || surface === 'ice';
        const soil = surface === 'gravel';
        const push = side * (0.25 + hash(n) * 1.1) - (car.slip ?? 0) * pace * 0.075 + (front ? (car.steer ?? 0) * -1.3 : 0);
        // Powder is dragged along in the wake. Heavy grains drop out almost at once.
        const lift = 0.8 + hash(n + 1) * (1.1 + pace * 0.016) + spin * 2.4 + slide * 1.8;
        emit(
          at(x + side * 0.06, 0.1 + hash(n + 4) * 0.1, z - 0.27),
          push,
          lift,
          (grain ? 0.05 + hash(n + 2) * 0.12 : 0.12 + hash(n + 2) * 0.11) * pace - spin * 3.0,
          grain ? 0.38 + hash(n + 3) * 0.25 : 0.42 + hash(n + 3) * 0.5,
          soil ? 0.5 : grain ? 0.98 : 0.9,
          grain ? 0.16 + hash(n + 5) * 0.12 : 0.62 + hash(n + 5) * 0.62 + slide * 1.1,
          rx,
          fwd
        );
      }
      return carry - Math.floor(carry);
    }
    if (fxParticles && motion) {
      if (rolling && speed > 6)
        for (const [x, z, i] of patches(player.spec, frame.pivots))
          wheelCarry[i] = wheelSpray(player, player.spec, i, x, z, world, right, forward, density, wheelCarry[i]);
      if (burst) {
        impact = player.impactUntil;
        const [sx, , sz] = player.spec?.size ?? [1, 1, 1];
        const count = Math.min(44, Math.floor((18 + 36 * player.impactVisual) * density));
        for (let i = 0; i < count; i++) {
          const n = plumeCursor + i * 73,
            side = i % 2 ? 1 : -1;
          emit(
            world(0.7 * side * sx * hash(n + 6), 0.3, (i % 3 ? 1.9 : -1.6) * sz),
            side * (0.6 + hash(n) * 3.2),
            1.3 + hash(n + 1) * 4.4,
            -1.2 - speed * 0.02 + hash(n + 2) * 2,
            0.5 + hash(n + 3) * 0.6,
            i % 4 ? 0.92 : 0.6,
            i % 4 ? 0.62 + hash(n + 4) * 0.5 : 0.26
          );
        }
      }
      for (const rival of frame.rivals ?? []) {
        const car = rival.car;
        if (Math.abs(car.speed) < 12 || Math.abs(rival.position[0] - position[0]) + Math.abs(rival.position[2] - position[2]) > 80)
          continue;
        const { position: o, right: r, forward: f } = rival,
          at = (x, y, z) => [o[0] + r[0] * x + f[0] * z, o[1] + r[1] * x + f[1] * z + y, o[2] + r[2] * x + f[2] * z];
        const rear = patches(car.spec, rival.pivots);
        const w = rear[plumeCursor % 2];
        rivalCarry = wheelSpray(car, car.spec, w[2], w[0], w[1], at, rival.right, rival.forward, density * 1.5, rivalCarry);
      }
    }
    if (motion && rolling) {
      exhaust += dt * (7 + player.throttle * 4);
      if (exhaust > 1) {
        exhaust -= 1;
        emit(world(0.42, 0.29, -1.99), 0.15, 0.42, -0.9, 0.62, 0.56, 0.26);
      }
    }

    // A holed radiator steams white. A failing engine smokes, darker as it gets worse.
    if (motion) {
      const wrecked = (player.health ?? 100) <= 0,
        amount = [0.45, 0.75, 1][frame.density ?? 2];
      const look = rallyDamage.appearance(player.damage);
      smokeCarry = fume(look.steam, wrecked ? 1.5 : look.smoke, smokeCarry, (x, y, z) => world(x, y, z), speed, right, forward);
      for (const rival of frame.rivals ?? []) {
        const { car, position: o, right: r, forward: f } = rival;
        if ((car.damage?.engine ?? 0) < 0.1 || Math.abs(o[0] - position[0]) + Math.abs(o[2] - position[2]) > 90) continue;
        const seen = rallyDamage.appearance(car.damage);
        car.fumes = fume(
          seen.steam,
          car.health <= 0 ? 1.2 : seen.smoke,
          car.fumes ?? 0,
          (x, y, z) => [o[0] + r[0] * x + f[0] * z, o[1] + r[1] * x + f[1] * z + y, o[2] + r[2] * x + f[2] * z],
          Math.abs(car.speed),
          r,
          f
        );
      }
      function fume(steam, smoke, carry, at, pace, rx, fwd) {
        if (steam + smoke < 0.02) return 0;
        carry += dt * amount * (steam * 17 + smoke * 30);
        const number = Math.min(10, Math.floor(carry));
        for (let i = 0; i < number; i++) {
          const k = plumeCursor * 1.7 + i * 17,
            white = hash(k + 6) * (steam + smoke) < steam;
          const spot = at((hash(k) - 0.5) * (smoke > 1 ? 0.85 : 0.5), 0.86, 1.3 + hash(k + 7) * 0.3);
          if (white)
            emit(
              spot,
              (hash(k + 1) - 0.5) * 0.8,
              0.8 + hash(k + 4) * 1.1,
              -pace * 0.03,
              0.7 + hash(k + 5) * 0.7,
              0.86,
              0.34 + hash(k + 3) * 0.3 + steam * 0.18,
              rx,
              fwd,
              true
            );
          else
            emit(
              spot,
              (hash(k + 1) - 0.5) * (smoke > 1 ? 1.8 : 0.9),
              1 + smoke * 0.9 + hash(k + 4) * 1.5,
              -pace * 0.028,
              1.1 + smoke * 0.5 + hash(k + 5) * 0.9,
              smoke > 1 ? 0.04 + hash(k + 2) * 0.14 : Math.max(0.08, 0.34 - smoke * 0.26),
              0.45 + smoke * 0.35 + hash(k + 3) * 0.25,
              rx,
              fwd
            );
        }
        return carry - Math.floor(carry);
      }
    }
    const plumeCount = movePlume(dt, position[0], position[2]);
    const trailCount = fadeTrails(time, retention, position[0], position[2]);
    const count = Math.round(
      (motion ? 2400 : 900) * [0.26, 0.6, 1.35][frame.density ?? 2] * (conditions?.snow ?? 1) * budget * (fxParticles ? 1 : 0.3)
    );
    dropSnow(count, time * 0.001, conditions?.wind ?? 1.4, conditions?.wind ?? 0, eye[0], eye[1], eye[2]);
    return {
      flakes: flakes.subarray(0, count * 6),
      plume: plumeData.subarray(0, plumeCount * 6),
      tracks: trailData.subarray(0, trailCount * 6)
    };
  }
  return { update, reset: () => reset(null), flakes, plumeData, trailData };
};
