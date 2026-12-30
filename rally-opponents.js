import { timberlinePhysics } from './rally-physics.js';
export const rallyOpponents = (() => {
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const wrap = (n, m) => ((n % m) + m) % m;
  const delta = (a, b, len) => wrap(a - b + len / 2, len) - len / 2;
  const roll = (seed, sample) => ((Math.imul(seed + 13, 1948139) ^ Math.imul(sample + 1, 1597334677)) >>> 0) / 4294967296;
  const clear = (a, b, field, course) =>
    !field.some(
      other =>
        other !== a &&
        !other.finished &&
        !other.retired &&
        other.eliminatedAt == null &&
        Math.abs(delta(other.distance, a.distance, course.length)) < course.ratio * 11 &&
        Math.abs(other.lane - b) < 0.43
    );

  function decide(car, course, road, weather, level, field, elapsed) {
    const { distance, driver, tire, spec } = car;
    const metres = course.ratio,
      speed = Math.max(0, car.speed) / 3.6;
    const look = clamp(speed * 2.4 + 15, 27, 105),
      width = course.width(distance);
    const near = m => distance + m * metres;
    const bend = course.bend(near(8)),
      next = course.bend(near(24));
    const margin = Math.max(0.12, (width - 1.2) / 5);
    const icy = course.surface(distance, car.lane) === 'ice';
    const localGrip =
      weather.grip * road.sample(distance, car.lane * 5, course.surface(distance, car.lane), (car.roadCondition ??= {})).roadGrip;
    const behavior = driver.behavior;
    const sequence = Math.floor(elapsed / 8500);
    const error = elapsed > 8500 && roll(car.id, sequence) < level.noise * (icy ? 1.35 : 0.64) && elapsed % 8500 < 900;
    let line = clamp(bend * 0.7 - next * 0.43, -margin * 0.73, margin * 0.73);
    if (distance < 16 * metres) line = car.gridLane * (1 - clamp(distance / (16 * metres), 0, 1) * 0.48);
    if (error) line += Math.sign(bend) * 0.11;
    let cap = spec.cap * (0.83 + 0.17 * (car.damageFactors?.power ?? 1));
    const brake = (4.2 + 5.7 * localGrip) * level.reserve * behavior.brake * (car.damageFactors?.brake ?? 1);
    const visibility = clamp(2.25 / weather.fog, 45, 145);
    cap = Math.min(cap, Math.sqrt(2 * brake * visibility) * 3.6);
    for (let ahead = 5; ahead <= look; ahead += 9) {
      const d = near(ahead),
        surface = course.surface(d, line);
      const grip = timberlinePhysics.rawGrip(
        surface,
        tire,
        spec,
        weather.grip * road.sample(d, line * 5, surface, (car.previewCondition ??= {})).roadGrip
      );
      const curvature = Math.max(0.001, Math.abs(course.bend(d)) / 18);
      const skill = level.grip * behavior.corner * (surface === 'ice' ? behavior.ice : 1);
      const lateral = (3.8 + 10.6 * grip * spec.lateral) * skill * (1 - (car.damage?.steering ?? 0) * 0.27);
      const cornerSpeed = Math.sqrt(lateral / curvature) * (error ? 1.09 : 1);
      const grade = (course.height(d + metres * 3) - course.height(d - metres * 3)) / 6;
      const stop = Math.max(0, ahead - speed * (level.look * 0.2 + behavior.reaction * 0.00029));
      cap = Math.min(cap, 3.6 * Math.sqrt(cornerSpeed ** 2 + 2 * Math.max(2, brake + grade * 8) * stop));
    }
    if (icy && Math.abs(bend) > 0.33) cap *= 0.94;
    let lead = null,
      space = Infinity,
      passing = false,
      blocked = false;
    for (const other of field) {
      if (other === car || other.retired || other.finished || other.eliminatedAt != null) continue;
      const gap = delta(other.distance, distance, course.length) / metres;
      if (gap > 0 && gap < Math.min(look, space) && Math.abs(other.lane - car.lane) < 0.44) {
        lead = other;
        space = gap;
      }
      if (Math.abs(gap) < 8 && Math.abs(other.lane - line) < 0.42 && Math.abs(other.lane - car.lane) > 0.32) {
        line = clamp(other.lane + Math.sign(car.lane - other.lane) * 0.47, -margin, margin);
      }
      if (
        gap < -5 &&
        gap > -16 &&
        Math.abs(bend) < 0.35 &&
        driver.defend > 0.65 &&
        other.speed > car.speed &&
        Math.abs(other.lane - car.lane) < 0.32
      )
        line = clamp(line + car.lane * 0.24, -margin, margin);
    }
    if (lead) {
      const slow = lead.crashed || lead.speed < 12;
      const preferred = car.passSide || Math.sign(bend) || Math.sign(car.lane - lead.lane) || 1;
      const clearLine = [preferred, -preferred]
        .map(side => [side, clamp(lead.lane + side * 0.54, -margin, margin)])
        .filter(
          ([, lane]) =>
            Math.abs(lane - lead.lane) > 0.45 &&
            clear(car, lane, field, course) &&
            course.surface(near(18), lane) !== 'offroad' &&
            (course.surface(near(18), lane) !== 'ice' || course.surface(near(18), lead.lane) === 'ice')
        );
      const room = space > 5.7 && space < (slow ? look : Math.max(15, speed * 1.65)) && Math.abs(next) < (slow ? 0.87 : 0.62);
      if (clearLine.length && room && (slow || (cap > lead.speed + 7 && driver.pass * level.pass > 0.39))) {
        const [side, lane] = clearLine[0];
        car.passSide = side;
        line = lane;
        passing = true;
      } else {
        car.passSide = 0;
        const leadSpeed = Math.max(0, lead.speed) / 3.6;
        const following = Math.max(0, space - (5.4 + speed * 0.22));
        cap = Math.min(cap, 3.6 * Math.sqrt(leadSpeed ** 2 + 2 * brake * following));
        if (space < 7.4) cap = Math.min(cap, Math.max(0, lead.speed) + (space - 5.6) * 2.2);
        blocked = true;
      }
    } else car.passSide = 0;
    if (car.stranded > 1) line = 0;
    if (car.stranded > 1) cap = Math.min(cap, 39);
    car.targetLane = clamp(line, -margin, margin);
    car.target = Math.max(0, cap * clamp(level.pace + behavior.pace * 0.025, 0.68, 1));
    car.intent = passing ? 'passing' : blocked ? 'following' : Math.abs(bend) > 0.4 ? 'cornering' : 'clear';
    car.decideAt = elapsed + level.react + car.id * 7;
    return localGrip;
  }
  return { decide, roll, clear };
})();
