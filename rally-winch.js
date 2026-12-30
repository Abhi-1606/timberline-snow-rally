// Recovery planning and simulation use horizontal world metres and model footprints.
// Rendering supplies terrain heights separately so actors remain on the road grade.
export const rallyWinch = (() => {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const angle = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const heading = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const offset = (p, l, f) => ({
    x: p.x + Math.cos(p.yaw) * l + Math.sin(p.yaw) * f,
    z: p.z - Math.sin(p.yaw) * l + Math.cos(p.yaw) * f,
    yaw: p.yaw
  });
  const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: a.yaw + angle(a.yaw, b.yaw) * t });
  const truckSize = { wide: 1.32, long: 3.47 };
  const workerSize = { wide: 0.27, long: 0.27 };
  const corners = (p, size) => [-1, 1].flatMap(i => [-1, 1].map(j => offset(p, i * size.wide, j * size.long)));
  function overlaps(p, size, obstacle) {
    const dx = obstacle.x - p.x,
      dz = obstacle.z - p.z;
    const horizontal = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
    const longitudinal = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
    if (obstacle.radius != null) {
      return Math.hypot(Math.max(0, Math.abs(horizontal) - size.wide), Math.max(0, Math.abs(longitudinal) - size.long)) < obstacle.radius;
    }
    const cos = Math.abs(Math.cos(p.yaw - obstacle.yaw)),
      sin = Math.abs(Math.sin(p.yaw - obstacle.yaw));
    if (
      Math.abs(horizontal) >= size.wide + obstacle.wide * cos + obstacle.long * sin ||
      Math.abs(longitudinal) >= size.long + obstacle.long * cos + obstacle.wide * sin
    )
      return false;
    const side = dx * Math.cos(obstacle.yaw) - dz * Math.sin(obstacle.yaw);
    const ahead = dx * Math.sin(obstacle.yaw) + dz * Math.cos(obstacle.yaw);
    return (
      Math.abs(side) < obstacle.wide + size.wide * cos + size.long * sin &&
      Math.abs(ahead) < obstacle.long + size.long * cos + size.wide * sin
    );
  }
  const rig = (p, size) => ({ ...p, ...size });
  function clear(p, size, world, obstacles) {
    // Testing the footprint corners and side midpoints also keeps long rigs
    // inside a curved barrier, even when the centre is well inside it.
    if (
      !world.inside(p) ||
      corners(p, size).some(point => !world.inside(point)) ||
      [offset(p, -size.wide, 0), offset(p, size.wide, 0)].some(point => !world.inside(point))
    )
      return false;
    return !obstacles.some(obstacle => overlaps(p, size, obstacle));
  }
  function sweep(a, b, size, world, obstacles) {
    const steps = Math.max(1, Math.ceil((distance(a, b) + size.long * Math.abs(angle(a.yaw, b.yaw))) / 0.24));
    for (let i = 1; i <= steps; i++) if (!clear(mix(a, b, i / steps), size, world, obstacles)) return false;
    return true;
  }
  function cableObstacle(job) {
    if (!job.cable || !job.plan) return null;
    const a = job.plan.pull.anchor,
      b = offset(job.wreck, 0, job.plan.end * job.size.long);
    const middle = mix(a, b, 0.5);
    return { ...middle, yaw: heading(a, b), wide: 0.075, long: distance(a, b) / 2 };
  }
  function cableClear(a, b, world, obstacles) {
    if (!sweep({ ...a, yaw: 0 }, { ...b, yaw: 0 }, { wide: 0.048, long: 0.048 }, world, obstacles)) return false;
    const top = world.height(a) + 0.75,
      bottom = world.height(b) + 0.4;
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      if (world.height(mix(a, b, t)) > top + (bottom - top) * t - 0.07) return false;
    }
    return true;
  }
  function queue() {
    const items = [];
    return {
      add(item) {
        let i = items.length;
        items.push(item);
        while (i > 0) {
          const parent = (i - 1) >> 1;
          if (items[parent].score <= item.score) break;
          items[i] = items[parent];
          i = parent;
        }
        items[i] = item;
      },
      pop() {
        const first = items[0],
          last = items.pop();
        if (items.length) {
          let i = 0;
          while (i * 2 + 1 < items.length) {
            let child = i * 2 + 1;
            if (child + 1 < items.length && items[child + 1].score < items[child].score) child++;
            if (items[child].score >= last.score) break;
            items[i] = items[child];
            i = child;
          }
          items[i] = last;
        }
        return first;
      }
    };
  }
  function pathTo(start, to, world, objects, { vehicle = false, limit = 1000 } = {}) {
    const size = vehicle ? truckSize : workerSize;
    const open = queue(),
      seen = new Map();
    const key = p =>
      [
        Math.round(p.x / (vehicle ? 0.88 : 0.51)),
        Math.round(p.z / (vehicle ? 0.88 : 0.51)),
        vehicle ? Math.round(p.yaw / (Math.PI / 10)) : 0
      ].join(':');
    const heuristic = p => distance(p, to) + (vehicle ? 2 * Math.abs(angle(p.yaw, to.yaw)) : 0);
    if (!clear(to, size, world, objects) || !clear(start, size, world, objects)) return null;
    open.add({ p: start, cost: 0, score: heuristic(start), prev: null });
    for (let iteration = 0; iteration < limit; iteration++) {
      const node = open.pop();
      if (!node) break;
      const id = key(node.p);
      if ((seen.get(id) ?? Infinity) <= node.cost) continue;
      seen.set(id, node.cost);
      const p = node.p;
      const close = distance(p, to) < (vehicle ? 1.7 : 0.84);
      const aligned =
        !vehicle || (Math.abs(angle(p.yaw, to.yaw)) < 0.32 && Math.abs(Math.sin(heading(p, to) - p.yaw)) * distance(p, to) < 0.4);
      if (close && aligned && sweep(p, to, size, world, objects)) {
        const path = [to];
        for (let current = node; current; current = current.prev) path.push(current.p);
        return path.reverse();
      }
      const moves = [];
      if (vehicle) {
        for (const sign of [-1, 1])
          for (const turn of [-0.25, 0, 0.25]) {
            const y = p.yaw + turn;
            moves.push({
              p: offset({ ...p, yaw: p.yaw + turn / 2 }, 0, sign * 1.46),
              yaw: y,
              extra: (sign < 0 ? 0.24 : 0) + Math.abs(turn) * 0.4
            });
          }
      } else
        for (let i = 0; i < 8; i++) {
          const y = (i * Math.PI) / 4;
          moves.push({ p: offset({ ...p, yaw: y }, 0, 0.68), yaw: y, extra: 0 });
        }
      for (const move of moves) {
        const next = { ...move.p, yaw: vehicle ? Math.atan2(Math.sin(move.yaw), Math.cos(move.yaw)) : 0 };
        if (distance(start, next) > 46 || seen.has(key(next)) || !sweep(p, next, size, world, objects)) continue;
        const cost = node.cost + distance(p, next) + move.extra;
        open.add({ p: next, cost, score: cost + heuristic(next) * 1.27, prev: node });
      }
    }
    return null;
  }
  // Turns the coarse search result into a drivable line: rounded, evenly curved, and marked with the
  // distance left to the next point where the truck must stop and change direction.
  function drivable(route, world, objects) {
    const legs = [[route[0]]];
    let facing = 0;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i];
      if (distance(a, b) < 0.02 && Math.abs(angle(a.yaw, b.yaw)) < 0.01) continue;
      const side = Math.cos(heading(a, b) - (a.yaw + angle(a.yaw, b.yaw) / 2)) < 0 ? -1 : 1;
      if (facing && side !== facing) legs.push([a]);
      facing = side;
      legs.at(-1).push(b);
    }
    const safe = points => points.every((p, i) => !i || sweep(points[i - 1], p, truckSize, world, objects));
    const line = [];
    for (const leg of legs) {
      let best = leg;
      for (const passes of [14, 6, 2, 0]) {
        let points = leg.slice();
        for (let k = 0; k < passes; k++)
          points = points.map((p, i) => (i && i < points.length - 1 ? mix(p, mix(points[i - 1], points[i + 1], 0.5), 0.5) : p));
        for (let k = 0; k < 3 && points.length > 2; k++)
          points = points.flatMap((p, i) =>
            i === points.length - 1
              ? [p]
              : i
                ? [mix(p, points[i + 1], 0.25), mix(p, points[i + 1], 0.75)]
                : [p, mix(p, points[i + 1], 0.75)]
          );
        if (safe(points)) {
          best = points;
          break;
        }
      }
      let left = 0;
      const marked = best.map(p => ({ ...p }));
      for (let i = marked.length - 1; i >= 0; i--) {
        if (i < marked.length - 1) left += distance(marked[i], marked[i + 1]);
        marked[i].left = left;
      }
      line.push(...(line.length ? marked.slice(1) : marked));
    }
    return line;
  }
  function findPull(wreck, size, park, end, world, objects) {
    const anchor = offset(park, 0, -truckSize.long);
    const stepDirection = heading(wreck, anchor);
    const towPoint = offset(wreck, 0, end * size.long);
    if (!cableClear(anchor, towPoint, world, objects)) return null;
    const parkObstacles = [...objects, rig(park, truckSize)];
    for (const travel of [3.5, 2.6, 1.8]) {
      let p = wreck,
        pass = true;
      for (let t = 0.15; t < travel + 0.16; t += 0.15) {
        const waypoint = offset({ ...wreck, yaw: stepDirection }, 0, t);
        const yaw = wreck.yaw + angle(wreck.yaw, stepDirection + (end < 0 ? Math.PI : 0)) * Math.min(0.46, t * 0.11);
        const next = { ...waypoint, yaw };
        if (!sweep(p, next, size, world, parkObstacles) || !cableClear(anchor, offset(next, 0, end * size.long), world, objects)) {
          pass = false;
          break;
        }
        p = next;
      }
      const deck = offset(park, 0, -0.92);
      deck.yaw = park.yaw + (end < 0 ? Math.PI : 0);
      if (pass && world.safeStop(p) && sweep(p, deck, size, world, objects)) return { goal: p, length: distance(wreck, p), anchor };
    }
    return null;
  }
  function choose(wreck, size, world, objects) {
    const fixed = [...objects, rig(wreck, size)];
    if (world.overturned && !clear(wreck, { wide: size.wide + 0.42, long: size.long }, world, objects)) return null;
    const candidates = [];
    for (const end of [-1, 1]) {
      const baseline = wreck.yaw + (end < 0 ? Math.PI : 0);
      for (const delta of [0, -0.32, 0.32, -0.62, 0.62, -0.78, 0.78]) {
        const outward = baseline + delta;
        for (const spacing of [10.5, 12.25]) {
          const park = offset({ ...wreck, yaw: outward }, 0, spacing);
          if (!clear(park, truckSize, world, fixed)) continue;
          const pull = findPull(wreck, size, park, end, world, objects);
          if (pull) candidates.push({ park, pull, end, cost: Math.abs(delta) * 8 + spacing * 0.1 + (end > 0 ? 0.1 : 0) });
        }
      }
    }
    candidates.sort((a, b) => a.cost - b.cost);
    const starts = world.starts(wreck).filter(p => clear(p, truckSize, world, fixed));
    for (const candidate of candidates.slice(0, 12)) {
      const { park, pull, end } = candidate;
      const towPoint = offset(wreck, 0, end * size.long);
      const occupied = [...fixed, rig(park, truckSize), cableObstacle({ cable: true, plan: candidate, wreck, size })];
      let walking, door;
      for (const side of [-1, 1]) {
        door = offset(park, side * 1.81, 1.82);
        const walkGoal = offset({ ...towPoint, yaw: wreck.yaw }, side * end * 0.61, end * 0.44);
        walking = pathTo(door, walkGoal, world, occupied, { limit: 450 });
        if (walking) break;
      }
      if (!walking) continue;
      const sorted = starts.slice().sort((a, b) => distance(a, park) - distance(b, park));
      for (const start of sorted.slice(0, 5)) {
        const route = pathTo(park, start, world, fixed, { vehicle: true, limit: 1050 });
        if (!route) continue;
        return { end, park, pull, towPoint, door, walking, route: drivable(route.reverse(), world, fixed) };
      }
    }
    return null;
  }
  function create(wreck, size, world, objects) {
    const plan = choose(wreck, size, world, objects);
    return {
      wreck: { ...wreck },
      initial: { ...wreck },
      size,
      world,
      plan,
      truck: plan?.route[0] ?? null,
      phase: plan ? 'dispatch' : 'blocked',
      clock: 0,
      index: 1,
      worker: null,
      worker2: null,
      driverActor: null,
      driverWalked: 0,
      walked: 0,
      walked2: 0,
      ramp: 0,
      rampPitch: 0,
      carLift: 0,
      carLoaded: 0,
      loadedOnTruck: false,
      carryingCable: false,
      hasHook: false,
      w1Side: 1,
      w1Ready: false,
      w2Ready: false,
      driverWaving: false,
      driverWaveSpot: null,
      travel: 0,
      speed: 0,
      tension: 0,
      cable: false,
      replans: 0,
      stalled: 0,
      deckCar: null
    };
  }
  function phase(job, name) {
    job.phase = name;
    job.clock = 0;
    job.index = 1;
    job.stalled = 0;
  }
  function follow(job, field, route, speed, dt, size, obstacles) {
    if (job.index >= route.length) return 'done';
    const pose = job[field];
    // A fine route can have several points inside one step.
    while (field === 'truck' && job.index < route.length - 1 && route[job.index].left > 0 && distance(pose, route[job.index]) < speed * dt)
      job.index++;
    const next = route[job.index];
    const gap = distance(pose, next);
    const step = Math.min(1, (speed * dt) / Math.max(0.000001, gap));
    const movement = mix(pose, next, step);
    if (field === 'worker') movement.yaw = heading(pose, next);
    const walking = field === 'worker';
    const from = walking ? { ...pose, yaw: 0 } : pose;
    const to = walking ? { ...movement, yaw: 0 } : movement;
    if (!sweep(from, to, size, job.world, obstacles)) return 'blocked';
    if (field === 'truck' && gap > 0.001) {
      const direction = heading(pose, movement);
      job.reversing = Math.cos(direction - pose.yaw) < 0;
    }
    job[field] = movement;
    if (field === 'worker') job.walked += distance(pose, movement);
    if (step === 1) job.index++;
    return job.index >= route.length ? 'done' : 'moving';
  }
  function walkActor(job, field, goal, speed, dt, obstacles, look = goal) {
    const current = job[field],
      span = distance(current, goal);
    if (span < 0.001) return true;
    const next = mix(current, goal, Math.min(1, (speed * dt) / span));
    next.yaw = heading(current, look);
    if (!sweep(current, next, workerSize, job.world, obstacles)) return false;
    const counter = field === 'driverActor' ? 'driverWalked' : field === 'worker' ? 'walked' : 'walked2';
    job[counter] += distance(current, next);
    job[field] = next;
    return true;
  }
  function step(job, dt, objects) {
    if (['blocked', 'complete'].includes(job.phase)) return;
    job.clock += dt;
    const { world, plan, size } = job;
    if (job.cable && !cableClear(plan.pull.anchor, offset(job.deckCar ?? job.wreck, 0, plan.end * size.long), world, objects)) {
      job.cable = false;
      job.tension = 0;
      phase(job, 'blocked');
      return;
    }
    if (job.phase === 'dispatch') {
      // Driver gets out and stands cleanly alongside the wrecked car on the track.
      if (!job.driverActor) {
        for (const side of [-1, 1]) {
          const doorSide = offset(job.wreck, side * (size.wide + 0.55), 0.2);
          const safe = offset(job.wreck, side * (size.wide + 1.55), 0.15);
          const fixed = [...objects, rig(job.wreck, size), rig(job.truck, truckSize)];
          if (!clear(doorSide, workerSize, world, fixed) || !sweep(doorSide, safe, workerSize, world, fixed)) continue;
          job.driverActor = { ...doorSide, yaw: heading(doorSide, job.truck) };
          job.driverSafe = safe;
          break;
        }
      }
      if (job.clock > 0.24) phase(job, 'approach');
      return;
    }
    const car = rig(job.wreck, size);
    if (job.phase === 'approach' || job.phase === 'depart') {
      const departing = job.phase === 'depart';
      const obstacles = departing ? [...objects] : [...objects, car];
      if (departing) job.leaving ??= drivable(plan.route.slice().reverse(), world, objects);
      const route = job.route ?? (departing ? job.leaving : plan.route);
      // Pull away gently, slow down in good time, and stop before every change of direction.
      const next = route[Math.min(job.index, route.length - 1)];
      const stopping =
        distance(job.truck, next) +
        (next.left ?? 0) +
        (departing && !route.some((p, i) => i >= job.index && i < route.length - 1 && p.left === 0) ? 14 : 0);
      const desired = Math.min(departing ? 6.6 : 6, Math.sqrt(stopping * 2.9) + 0.18);
      job.speed = Math.max(0, job.speed + clamp(desired - job.speed, -4 * dt, 1.9 * dt));
      // While the truck drives in, keep the driver walking cleanly to the safe side spot.
      if (!departing && job.driverActor) {
        const safeStand = job.driverSafe ?? offset(job.wreck, -size.wide - 1.75, -0.5);
        const dD = distance(job.driverActor, safeStand);
        if (dD > 0.05) walkActor(job, 'driverActor', safeStand, 1.45, dt, [...obstacles, rig(job.truck, truckSize)], job.truck);
        job.driverActor.yaw = heading(job.driverActor, job.truck);
      }
      if (job.driverActor) obstacles.push({ ...job.driverActor, radius: 0.35 });
      const result = follow(job, 'truck', route, job.speed, dt, truckSize, obstacles);
      // Carry the loaded car solidly on top of the flatbed deck while departing!
      if (departing && job.loadedOnTruck) {
        const deckBase = offset(job.truck, 0, -0.92);
        job.deckCar = { ...deckBase, yaw: job.truck.yaw + (plan.end < 0 ? Math.PI : 0) };
        job.carLift = 0.86;
        job.rampPitch = 0;
        job.ramp = 0;
        // Driver stays by the roadside watching the truck leave, waving goodbye!
        if (job.driverActor) {
          job.driverWaving = true;
          job.driverActor.yaw = heading(job.driverActor, job.truck);
        }
      }
      // The job is done once the car is aboard. Passing traffic can hold the truck only for a moment.
      if (departing && result === 'blocked') job.held = (job.held ?? 0) + dt;
      if (departing && (job.held > 2 || job.clock > 10)) {
        job.speed = 0;
        phase(job, 'complete');
        return;
      }
      if (result === 'done') {
        job.speed = 0;
        job.route = null;
        job.reversing = false;
        if (departing) phase(job, 'complete');
        else phase(job, 'park');
      } else if (result === 'blocked') {
        job.speed = 0;
        job.stalled += dt;
        if (job.stalled > 1) {
          const starts = departing ? world.starts(job.wreck) : [plan.park];
          const alternative =
            job.replans++ < 3
              ? starts
                  .slice(0, 5)
                  .map(end => pathTo(job.truck, end, world, obstacles, { vehicle: true }))
                  .find(Boolean)
              : null;
          if (alternative) {
            job.route = drivable(alternative, world, obstacles);
            job.index = 1;
            job.stalled = 0;
          } else if (job.replans > 3) phase(job, 'blocked');
          else job.stalled = 0.55;
        }
      } else job.stalled = 0;
      return;
    }
    if (job.phase === 'park') {
      if (job.clock > 0.34) {
        if (!clear(plan.door, workerSize, world, [...objects, car, rig(job.truck, truckSize)])) {
          if (job.clock > 3) phase(job, 'blocked');
          return;
        }
        // Two truck crew members exit simultaneously from opposite cab doors (empty-handed!).
        const doorRight = offset(job.truck, 1.81, 1.82);
        const w1Right = Math.hypot(plan.door.x - doorRight.x, plan.door.z - doorRight.z) < 0.2;
        const w1Side = w1Right ? 1 : -1;
        job.w1Side = w1Side;
        const door2 = offset(job.truck, -w1Side * 1.81, 1.82);
        job.worker = { ...plan.door };
        if (clear(door2, workerSize, world, [...objects, car, rig(job.truck, truckSize)])) job.worker2 = { ...door2 };
        // Crew 1 grabs the tow hook from the rear winch corner outside the flatbed clearance.
        job.hookSpot = offset(job.truck, w1Side * 1.68, -3.75);
        job.rampSpot = offset(job.truck, -w1Side * 1.68, -3.55);
        job.hasHook = false;
        job.carryingCable = false;
        phase(job, 'exit');
      }
      return;
    }
    if (job.phase === 'exit' || job.phase === 'board') {
      const blocked = !clear(job.worker, workerSize, world, [...objects, car, rig(job.truck, truckSize)]);
      if (blocked) {
        if (job.clock > 2) phase(job, 'blocked');
        return;
      }
      if (job.clock > 0.34) {
        if (job.phase === 'board') {
          job.worker = null;
          if (job.loadedOnTruck) {
            job.worker2 = null;
            job.driverActor = null;
            phase(job, 'depart');
          } else {
            job.w1Ready = true;
            phase(job, job.world.overturned ? 'righting' : 'winch');
          }
        } else {
          // Crew 1 walks to the back of the truck FIRST to grab the winch hook (no wire in hand yet!).
          job.carryingCable = false;
          job.hasHook = false;
          phase(job, 'walk');
        }
      }
      return;
    }
    const stationary = [...objects, car, rig(job.truck, truckSize)];
    const cable = cableObstacle(job);
    if (cable) stationary.push(cable);
    if (job.phase === 'walk' || job.phase === 'return') {
      const returning = job.phase === 'return';
      const route = job.walkRoute ?? (returning ? plan.walking.slice().reverse() : plan.walking);
      // Crew 2 works in parallel: opens the loading ramps while Crew 1 goes to grab the hook!
      if (!returning && job.worker2 && job.rampSpot) {
        const d2 = distance(job.worker2, job.rampSpot);
        if (d2 > 0.15) {
          walkActor(job, 'worker2', job.rampSpot, 1.9, dt, stationary);
        } else {
          job.worker2.yaw = heading(job.worker2, offset(job.truck, 0, -3.5));
          job.ramp = Math.min(1, job.ramp + dt * 0.95);
        }
      }
      // During return, Crew 2 steps clear on their own side near the rear while watching the winch pull.
      if (returning && job.worker2 && job.rampSpot) {
        job.ramp = Math.min(1, job.ramp + dt * 1.4);
        const stand = offset(job.truck, -(job.w1Side ?? 1) * 2.1, -2.5);
        const d2 = distance(job.worker2, stand);
        if (d2 > 0.15) {
          walkActor(job, 'worker2', stand, 1.6, dt, stationary, job.wreck);
        } else job.worker2.yaw = heading(job.worker2, job.wreck);
      }
      // Crew 1 picks up the hook from the back of the truck before walking out with the wire!
      if (!returning && !job.hasHook && job.hookSpot) {
        const dh = distance(job.worker, job.hookSpot);
        if (dh > 0.22) {
          const st = Math.min(1, (2.28 * dt) / dh);
          const nextW = mix(job.worker, job.hookSpot, st);
          nextW.yaw = heading(job.worker, job.hookSpot);
          if (clear({ ...nextW, yaw: 0 }, workerSize, world, stationary)) {
            job.walked += distance(job.worker, nextW);
            job.worker = nextW;
            return;
          }
          // If the rear corner is blocked by scenery, grab the hook directly and head out safely.
        } else {
          job.worker.yaw = heading(job.worker, offset(job.truck, 0, -3.4));
          job.hookClock = (job.hookClock ?? 0) + dt;
          if (job.hookClock < 0.45) return;
        }
        job.hasHook = true;
        job.carryingCable = true;
        job.walkRoute = pathTo(job.worker, plan.walking.at(-1), world, stationary, { limit: 450 }) || [job.worker, plan.walking.at(-1)];
        job.index = 1;
        return;
      }
      const result = follow(job, 'worker', route, 2.52, dt, workerSize, stationary);
      if (result === 'done') {
        job.walkRoute = null;
        if (returning) phase(job, 'board');
        else phase(job, 'attach');
      } else if (result === 'blocked') {
        job.stalled += dt;
        if (job.stalled > 0.55) {
          const alternate = pathTo(job.worker, route.at(-1), world, stationary, { limit: 550 });
          if (alternate && job.replans++ < 7) {
            job.walkRoute = alternate;
            job.index = 1;
            job.stalled = 0;
          } else if (job.stalled > 2.4 || job.replans > 7) phase(job, 'blocked');
        }
      } else job.stalled = 0;
      return;
    }
    if (job.phase === 'attach') {
      job.worker.yaw = heading(job.worker, offset(job.wreck, 0, plan.end * size.long));
      // Finish opening the ramps while Crew 1 hooks up the cable!
      job.ramp = Math.min(1, job.ramp + dt * 1.4);
      if (job.worker2) job.worker2.yaw = heading(job.worker2, offset(job.truck, 0, -3.5));
      if (job.clock > 0.68) {
        if (!cableClear(plan.pull.anchor, offset(job.wreck, 0, plan.end * size.long), world, objects)) {
          if (job.clock > 2.5) phase(job, 'blocked');
          return;
        }
        job.carryingCable = false;
        job.cable = true;
        phase(job, 'return');
      }
      return;
    }
    if (job.phase === 'righting') {
      const room = { wide: size.wide + 0.42, long: size.long };
      if (
        !clear(job.wreck, room, world, objects) ||
        !cableClear(plan.pull.anchor, offset(job.wreck, 0, plan.end * size.long), world, objects)
      ) {
        if (job.clock > 2) phase(job, 'blocked');
        return;
      }
      const progress = clamp(job.clock / 2.25, 0, 1);
      job.tension = world.mass * 4.2 * Math.sin(progress * Math.PI) + 1200;
      job.righting = progress * progress * (3 - 2 * progress);
      if (progress === 1) phase(job, 'winch');
      return;
    }
    if (job.phase === 'winch') {
      const { goal, length, anchor } = plan.pull;
      const p = job.wreck;
      const toward = heading(p, goal);
      const friction = world.friction(p);
      const rise = world.height(offset({ ...p, yaw: toward }, 0, 0.45)) - world.height(p);
      const mass = world.mass;
      const paidOut = length - Math.min(length + 0.24, job.clock * 1.34);
      const extension = Math.max(0, length - job.travel - paidOut);
      job.tension = clamp(extension * 7600 + (extension > 0 ? 300 : 0), 0, 13500);
      const load = mass * 9.81 * (friction * 0.045 + rise / 0.45) + job.speed * 460;
      const nextSpeed = clamp(job.speed + ((job.tension - load) / mass) * dt, 0, 1.51);
      const movement = Math.min(distance(p, goal), nextSpeed * dt);
      const next = offset({ ...p, yaw: toward }, 0, movement);
      next.yaw = p.yaw + clamp(angle(p.yaw, goal.yaw), -movement * 0.23, movement * 0.23);
      const clearCable = cableClear(anchor, offset(next, 0, plan.end * size.long), world, objects);
      if (clearCable && sweep(p, next, size, world, [...objects, rig(job.truck, truckSize)])) {
        job.wreck = next;
        job.speed = nextSpeed;
        job.travel += movement;
        // Keep the car planted on the snow while being winched up to the foot of the ramps!
        job.carLift = 0;
        job.rampPitch = 0;
        job.carLoaded = clamp(job.travel / Math.max(0.5, length), 0, 1);
        if (movement > 0.0001) job.stalled = 0;
      } else {
        job.speed = 0;
        job.stalled += dt;
      }
      if (job.worker) job.worker.yaw = heading(job.worker, job.wreck);
      if (job.worker2) job.worker2.yaw = heading(job.worker2, job.wreck);
      if (distance(next, goal) < 0.025 && clearCable && distance(job.wreck, next) < 0.001) {
        job.speed = 0;
        job.carLoaded = 1;
        phase(job, 'secure');
      } else if (job.stalled > 2.2 || job.clock > 12) phase(job, 'blocked');
      return;
    }
    if (job.phase === 'secure') {
      // Slide the car smoothly UP the inclined loading ramps and flat onto the flatbed deck.
      // Keep job.wreck valid at plan.pull.goal so horizontal clearance checks never clip!
      const deckBase = offset(job.truck, 0, -0.92);
      const deckSpot = { ...deckBase, yaw: job.truck.yaw + (plan.end < 0 ? Math.PI : 0) };
      const slideDuration = Math.max(1.45, distance(plan.pull.goal, deckSpot) / 2.48);
      const slideT = clamp(job.clock / slideDuration, 0, 1);
      const smoothT = slideT * slideT * (3 - 2 * slideT);
      const raised = mix(plan.pull.goal, deckSpot, smoothT);
      if (!sweep(job.deckCar ?? job.wreck, raised, size, world, objects)) {
        job.cable = false;
        job.tension = 0;
        phase(job, 'blocked');
        return;
      }
      job.deckCar = raised;
      // Tilt the leading end UP while climbing the ramps (nose up if forward, rear up if backing on).
      job.carLift = smoothT * 0.86;
      const climbEnvelope = Math.sin(clamp(slideT / 0.88, 0, 1) * Math.PI);
      job.rampPitch = slideT < 0.88 ? plan.end * climbEnvelope * 0.24 : 0;
      job.carLoaded = 1 + smoothT * 0.5;
      const rampDone = slideT >= 0.96;
      const w1Side = job.w1Side ?? 1;
      const w2Side = -w1Side;
      const cabDoor2 = offset(job.truck, w2Side * 1.81, 1.82);
      const sideWp2 = offset(job.truck, w2Side * 1.92, -3.55);
      if (rampDone) {
        job.loadedOnTruck = true;
        job.cable = false;
        job.tension = 0;
        job.rampPitch = 0;
        job.carLift = 0.86;
        // Crew 2 folds the ramps back up at the rear corner first!
        if (job.worker2 && job.ramp > 0) {
          const dR = distance(job.worker2, job.rampSpot ?? sideWp2);
          if (dR > 0.22) {
            walkActor(job, 'worker2', job.rampSpot ?? sideWp2, 2, dt, stationary);
          } else {
            job.worker2.yaw = heading(job.worker2, offset(job.truck, 0, -3.5));
            job.ramp = Math.max(0, job.ramp - dt * 1.58);
          }
        } else {
          job.ramp = Math.max(0, job.ramp - dt * 1.58);
        }
      }
      // Driver stays standing alongside the car on the track, turning toward the truck, ready to wave on departure.
      if (job.driverActor) {
        job.driverActor.yaw = heading(job.driverActor, job.deckCar ?? job.truck);
      }
      if (job.worker2 && job.ramp <= 0.02 && !job.w2Ready) {
        const d2 = distance(job.worker2, cabDoor2);
        if (d2 > 0.26) {
          walkActor(job, 'worker2', cabDoor2, 2.58, dt, stationary);
          job.w2Step = d2 < 0.85 ? (1 - d2 / 0.85) * 0.45 : 0;
        } else {
          job.w2Ready = true;
          job.worker2 = null;
        }
      }
      // Only depart once ramps are folded AND BOTH workers visibly climbed into the cab (or safety timeout).
      if (rampDone && job.ramp <= 0.02 && ((job.w1Ready && job.w2Ready) || job.clock > slideDuration + 5.5)) {
        job.ramp = 0;
        job.worker = null;
        job.worker2 = null;
        job.driverWaving = true;
        phase(job, 'depart');
      }
    }
  }
  const carriedCableClear = (job, objects) =>
    job.carryingCable && job.worker && cableClear(job.plan.pull.anchor, job.worker, job.world, objects);
  return { create, step, offset, cableObstacle, carriedCableClear, overlaps, clear, sweep, pathTo, truckSize, workerSize };
})();
