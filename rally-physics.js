import { rallyGarage } from './rally-garage.js';
export const timberlinePhysics = (() => {
  const STEP = 1 / 120;
  const GATES_PER_LAP = 8;
  const MAX_SPEED = 235;
  const FIELD_FENCE = 21;
  const FIELD_LIMIT = (FIELD_FENCE - 1.2) / 5;
  const RESET_PENALTY = 4000;
  const gearRatios = [0, 4.12, 2.38, 1.66, 1.25, 0.98, 0.78];
  const gripBySurface = { snow: 0.79, ice: 0.36, offroad: 0.51, loose: 0.63, gravel: 0.84, wood: 0.58, asphalt: 0.94 };
  const resistance = { snow: 0.05, ice: 0.018, offroad: 1, loose: 0.56, gravel: 0.14, wood: 0.08, asphalt: 0 };
  const lateralBySurface = { snow: 1.14, ice: 0.84, offroad: 0.88, loose: 0.92, gravel: 0.96, wood: 0.93, asphalt: 1.06 };
  const rawGrip = (surface, tire, spec, weather = 1) => {
    const tread = tire?.[surface === 'loose' ? 'offroad' : surface] ?? 1;
    return (gripBySurface[surface] ?? gripBySurface.snow) * (spec?.traction ?? 1) * tread * weather;
  };
  // Seconds for the engine to pull fully again after a crash.
  const RECOIL = 0.5;
  // Pull that keeps the body on the road. Above real gravity, so only sharp crests lift the car.
  const PLANT = 16.5,
    MAX_HEAVE = 0.42;
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const approach = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

  function surfaceAt(distance, lane, length) {
    if (Math.abs(lane) >= 0.93) return 'offroad';
    const t = (((distance % length) + length) % length) / length;
    if ((t > 0.175 && t < 0.24) || (t > 0.433 && t < 0.498) || (t > 0.735 && t < 0.805)) return 'ice';
    return 'snow';
  }

  function makeMotion() {
    return {
      speed: 0,
      steer: 0,
      throttle: 0,
      brake: 0,
      handbrake: 0,
      yawRate: 0,
      slip: 0,
      grip: gripBySurface.snow,
      engineRev: 900,
      gear: 0,
      shift: 0,
      reverseWait: 0,
      longitudinal: 0,
      lateral: 0,
      wheels: null,
      roadSample: null,
      sprung: null,
      heave: 0,
      pitch: 0,
      roll: 0,
      airborne: false,
      landing: 0
    };
  }

  // Axle positions use car-local metres, ordered front left, front right, rear left, rear right.
  function sampleRoad(car, course, road = null, testSurface = null) {
    const samples = (car.roadSample ??= Array.from({ length: 4 }, () => ({ height: 0, surface: 'snow' })));
    const front = (car.spec?.wheelbase ?? 2.53) * 0.5;
    const halfTrack = 0.865 * (car.spec?.size?.[0] ?? 1);
    const angle = ((car.yaw ?? 0) * Math.PI) / 180,
      sin = Math.sin(angle),
      cos = Math.cos(angle);
    const ratio = course.ratio,
      d = car.distance;
    const crossfall = (course.height(d + ratio * 3) - course.height(d - ratio * 3)) / 6;
    for (let i = 0; i < 4; i++) {
      const z = i < 2 ? front : -front,
        x = i % 2 ? halfTrack : -halfTrack;
      const offset = x * cos + z * sin;
      const distance = d + (z * cos - x * sin) * ratio;
      const lateral = (car.x ?? car.lane ?? 0) * 5 + offset;
      const height = course.height(distance) + course.shoulderHeight(lateral, distance);
      const natural = course.surface(distance, lateral / 5);
      const surface = testSurface && natural !== 'offroad' ? testSurface : natural;
      const bump =
        surface === 'wood'
          ? 0.016 * Math.sin((distance / ratio) * 6.4)
          : surface === 'gravel'
            ? 0.021 * Math.sin((distance / ratio) * 4.2)
            : surface === 'offroad'
              ? 0.041 * Math.sin((distance / ratio) * 2.3 + lateral * 1.8)
              : 0;
      samples[i].height = height + bump;
      samples[i].surface = surface;
      if (road && !testSurface) road.sample(distance, lateral, surface, samples[i]);
      else {
        samples[i].roadGrip = 1;
        samples[i].roadDrag = 0;
      }
    }
    return { samples, grade: crossfall * cos };
  }

  function suspension(car, samples, dt, travel, spring, mass) {
    car.landing = 0;
    if (!samples) {
      car.airborne = false;
      return;
    }
    const front = (samples[0].height + samples[1].height) * 0.5;
    const rear = (samples[2].height + samples[3].height) * 0.5;
    const ground = (front + rear) * 0.5;
    const body = (car.sprung ??= { height: ground, ground, velocity: 0, rate: 0 });
    body.rate = approach(body.rate, (ground - body.ground) / dt, 16, dt);
    body.ground = ground;
    const gap = body.height - ground;
    const isAirborne = car.airborne;
    const support =
      gap < travel ? clamp(PLANT - (gap * 86 * spring + (body.velocity - body.rate) * 11) / Math.sqrt(mass), 0, 34 + PLANT) : 0;
    body.velocity += (support - PLANT) * dt;
    body.height += body.velocity * dt;
    if (body.height < ground - 0.12) {
      body.height = ground - 0.12;
      body.velocity = Math.max(body.velocity, body.rate * 0.65);
    }
    car.airborne = body.height - ground > travel;
    if (isAirborne && !car.airborne) car.landing = Math.max(0, body.rate - body.velocity);
    car.heave = clamp(body.height - ground, -0.12, MAX_HEAVE);
  }

  // Filled again on every call: step() is the only reader and uses it at once.
  const forces = { grip: 0, front: 0, rear: 0, brake: 0, drive: 0, drag: 0, contact: 0, yawForce: 0 };
  function tireForces(car, surface, dt, spec, conditions, driveDemand, footDemand) {
    const wheels = (car.wheels ??= Array.from({ length: 4 }, () => ({
      surface: 'snow',
      grip: null,
      compression: 0,
      contact: 1,
      load: 0.25,
      slip: 0
    })));
    const { samples, assists: assist = {} } = conditions;
    const tire = car.tire,
      damage = car.damageFactors;
    const mass = spec?.mass ?? 1,
      travel = spec?.travel ?? 0.21;
    const spring = (spec?.suspension ?? 1) * (1 - (car.damage?.suspension ?? 0) * 0.38);
    suspension(car, samples, dt, travel, spring, mass);
    const cg = spec?.cg ?? 0.54,
      wheelbase = spec?.wheelbase ?? 2.53;
    const pitchShift = ((car.longitudinal * cg) / wheelbase) * 0.55;
    const rollShift = ((car.lateral * cg) / (1.73 * (spec?.size?.[0] ?? 1))) * 0.43;
    const frontLoad = clamp((spec?.weightFront ?? 0.55) - pitchShift, 0.28, 0.76);
    const driveFront = spec?.driveFront ?? 0.52;
    const bias = spec?.bias ?? 0.62;
    const lock = spec?.lock ?? 0.34;
    const twoWheelDrive = driveFront === 0 || driveFront === 1;
    const launchSupport = twoWheelDrive ? 1.28 + 0.48 * clamp(1 - Math.abs(car.speed) / 95, 0, 1) : 1.12;
    let grip = 0,
      front = 0,
      rear = 0,
      drive = 0,
      brake = 0,
      drag = 0,
      contactSum = 0,
      yawForce = 0,
      abs = false,
      traction = false;
    const mean = samples ? car.sprung.ground : 0;
    // Suspension travel is relative to the chassis support plane on inclines.
    const axleRise = samples ? (samples[0].height + samples[1].height - samples[2].height - samples[3].height) * 0.25 : 0;
    const bankRise = samples ? (samples[1].height + samples[3].height - samples[0].height - samples[2].height) * 0.25 : 0;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i],
        isFront = i < 2,
        side = i % 2 ? 1 : -1;
      const material = samples?.[i].surface ?? surface;
      w.surface = material;
      const load = (isFront ? frontLoad : 1 - frontLoad) * 0.5;
      const bump = samples ? samples[i].height - mean - (isFront ? axleRise : -axleRise) - side * bankRise : 0;
      const relative = car.heave - bump;
      const contact = samples ? clamp(1 - Math.max(0, relative - travel * 0.56) / (travel * 0.85), 0, 1) : 1;
      w.contact = contact;
      contactSum += contact;
      w.load = Math.max(0.025, load + side * rollShift) * contact;
      w.compression = approach(
        w.compression,
        clamp(bump * 0.66 - car.heave * 0.42 + (w.load - 0.25) * 0.36, -travel, travel),
        13 * spring,
        dt
      );
      const targetGrip =
        rawGrip(material, tire, spec, conditions.grip) * (damage?.grip ?? 1) * (samples?.[i].roadGrip ?? conditions.roadGrip ?? 1);
      w.grip = approach(w.grip ?? targetGrip, targetGrip, 10, dt);
      const capacity = 43 * w.grip * w.load;
      const driveShare = isFront ? driveFront : 1 - driveFront;
      const footShare = (isFront ? bias : 1 - bias) * 0.5;
      const requestedBrake = footDemand * footShare + (isFront ? 0 : car.handbrake * (5 + 9 * w.grip) * 0.5);
      const opposed = wheels[i ^ 1].contact;
      const passiveOpen = 0.5 - 0.2 * (1 - lock) * (1 - opposed);
      const driveRequest = driveDemand * driveShare * (passiveOpen + lock * 0.31 * (contact - opposed));
      const combinedCapacity = capacity * (1 - Math.min(0.31, Math.abs(car.slip) * 0.39));
      const driveLimit = combinedCapacity * launchSupport;
      const spinning = driveRequest > driveLimit && driveRequest > 0.1;
      const locking = requestedBrake > capacity && Math.abs(car.speed) > 8;
      const utilization = driveRequest / Math.max(1, driveLimit) - requestedBrake / Math.max(1, capacity);
      const slipTarget =
        clamp(utilization * 0.05 + Math.sign(utilization) * Math.max(0, Math.abs(utilization) - 1) * 0.4, -1, 1) *
        (utilization < 0 ? clamp(Math.abs(car.speed) / 12, 0, 1) * (assist.abs ? 0.47 : 1) : assist.traction ? 0.5 : 1);
      w.slip = approach(w.slip, slipTarget, 16, dt);
      w.angle = ((w.angle ?? 0) + (((car.speed / 3.6) * dt) / (0.35 * (spec?.size?.[1] ?? 1))) * (1 + w.slip)) % (2 * Math.PI);
      const excess = clamp((driveRequest / Math.max(1, driveLimit) - 1) * 1.1, 0, 1);
      const driveForce = assist.traction
        ? Math.min(driveRequest, driveLimit) * (1 - excess * (0.08 + Math.abs(car.slip) * 0.2))
        : Math.min(driveRequest, driveLimit * (1 + excess * 0.055));
      const brakeForce = Math.min(requestedBrake, capacity) * (locking ? (assist.abs ? 0.98 : 0.76) : 1);
      drive += driveForce;
      brake += brakeForce;
      yawForce += side * (brakeForce - driveForce);
      traction ||= Boolean(assist.traction && spinning);
      abs ||= Boolean(assist.abs && locking && footDemand > 0);
      const tireSide =
        w.grip *
        w.load *
        (lateralBySurface[material] ?? 1) *
        (1 - (locking && !assist.abs ? 0.3 : 0) - (spinning ? (assist.traction ? 0.09 : 0.17) : 0)) *
        (isFront ? 1 : 1 - car.handbrake * 0.46);
      grip += w.grip * w.load;
      if (isFront) front += tireSide;
      else rear += tireSide;
      const loose = material === 'loose' || material === 'offroad';
      drag +=
        ((resistance[material] ?? 0) * (loose ? (spec?.offroad ?? 1) * (tire?.loose ?? 1) : 1) +
          (samples?.[i].roadDrag ?? conditions.roadDrag ?? 0) * 0.24) *
        0.25 *
        contact;
    }
    car.absActive = abs;
    car.tractionActive = traction;
    car.pitch = approach(car.pitch, car.longitudinal * cg * 0.12, 10 * spring, dt);
    car.roll = approach(car.roll, car.lateral * cg * 0.15, 9 * spring, dt);
    forces.grip = grip;
    forces.front = front * 2;
    forces.rear = rear * 2;
    forces.brake = brake;
    forces.drive = drive;
    forces.drag = drag;
    forces.contact = contactSum * 0.25;
    forces.yawForce = yawForce;
    return forces;
  }

  function step(car, input, surface, dt, sensitivity = 1, conditions = {}) {
    const assist = conditions.assists || {};
    const spec = car.spec || rallyGarage?.cars[0];
    const tire = car.tire;
    const mass = spec?.mass ?? 1;
    const cap = spec?.cap ?? MAX_SPEED;
    const condition = car.damageFactors;
    const weight = car.longitudinal;
    const downhill = -(conditions.grade || 0) * 35.3;
    const gas = clamp(Number(input.gas) || 0, 0, 1),
      brake = clamp(Number(input.brake) || 0, 0, 1);
    if (gas > 0 && !brake && car.speed < 0 && car.speed > -0.38) car.speed = 0;
    const beforeSpeed = car.speed;
    car.recoil = Math.max(0, (car.recoil ?? 0) - dt);
    const magnitude = Math.abs(car.speed);
    const top = clamp(magnitude / cap, 0, 1);
    const handbrake = Boolean(input.handbrake);
    const autoBrake = assist.autoBrake && gas > 0 && car.speed > (conditions.targetSpeed ?? Infinity) + 7;
    const requested = gas && !autoBrake ? 1 : brake ? -1 : 0;

    // Down brakes a moving car first. Reverse engages only after a short hold at rest.
    car.reverseWait = requested < 0 && car.speed >= 0 && magnitude < 0.45 ? car.reverseWait + dt : 0;
    const reverse = requested < 0 && (car.speed < 0 || car.reverseWait >= 0.3);
    const manualNeutral = assist.manual && car.manualGear === 0;
    const driveForward = requested > 0 && car.speed >= 0 && !manualNeutral;
    const drive = !handbrake && (driveForward ? 1 : reverse ? -1 : 0);
    const braking = autoBrake || (gas > 0 && brake > 0) || (requested < 0 && car.speed > 0 && !reverse) || (requested > 0 && car.speed < 0);
    const throttle = drive > 0 ? gas : brake;
    car.throttle = approach(car.throttle, drive && !braking ? throttle : 0, drive ? 6.5 : 9, dt);
    car.brake = approach(car.brake, braking ? (autoBrake ? 1 : brake || gas) : 0, braking ? 23 : 14, dt);
    car.handbrake = approach(car.handbrake, handbrake ? 1 : 0, handbrake ? 14 : 7, dt);
    const shiftSpeed = magnitude;
    const shiftScale = spec?.shiftScale ?? 1;
    if (car.speed < -0.3 || (reverse && !handbrake)) {
      car.gear = -1;
      car.shift = 0;
    } else if (manualNeutral || (!assist.manual && magnitude < 0.45 && !driveForward)) {
      car.gear = 0;
      car.shift = 0;
    } else {
      if (car.gear < 1) car.gear = assist.manual ? clamp(car.manualGear || 1, 1, 6) : 1;
      car.shift = Math.max(0, car.shift - dt);
      if (assist.manual) {
        const gear = clamp(car.manualGear || 1, 1, 6);
        if (gear !== car.gear) {
          car.gear = gear;
          car.shift = (0.21 * shiftScale) / (condition?.shift ?? 1);
        }
      } else if (!car.shift) {
        if (car.gear < 6 && shiftSpeed > redlineSpeed(car, car.gear) * (0.88 + 0.065 * gas)) {
          car.gear++;
          car.shift = (0.19 * shiftScale) / (condition?.shift ?? 1);
        } else if (car.gear > 1 && shiftSpeed < redlineSpeed(car, car.gear - 1) * (0.72 + 0.05 * gas)) {
          car.gear--;
          car.shift = (0.12 * shiftScale) / (condition?.shift ?? 1);
        }
      }
    }

    const gearing = gearRatios[car.gear] ?? 1;
    const rev = magnitude / redlineSpeed(car, car.gear);
    const limiter = 1 - clamp((rev - 0.975) / 0.025, 0, 1);
    const torque = (0.75 + 0.3 * Math.sin(Math.PI * clamp(rev, 0.19, 1) * 0.76)) * (0.9 + gearing * 0.087);
    const lugging = car.gear > 1 ? clamp((magnitude + 14) / (redlineSpeed(car, car.gear) * 0.63), 0.25, 1) : 1;
    const shiftTorque = (1 - 0.77 * clamp(car.shift / (0.19 * shiftScale), 0, 1)) * lugging * (condition?.shift ?? 1);
    const turbo = 1 + (spec?.turbo ?? 0) * clamp((rev - 0.33) / 0.48, 0, 1) * clamp(top / 0.31, 0, 1);
    const usablePower = (spec?.power ?? 1) * turbo * (surface === 'ice' ? (spec?.powerIce ?? 1) : 1);
    const launch = 1 + ((spec?.launchGrip ?? 1) - 1) * clamp(1 - magnitude / 110, 0, 1);
    const torqueDemand =
      drive > 0
        ? (40 - 12 * top) *
          torque *
          shiftTorque *
          limiter *
          usablePower *
          launch *
          (spec?.ratio ?? 1) *
          (condition?.power ?? 1) *
          (1 - car.handbrake * 0.67) *
          (1 - clamp(car.recoil / RECOIL, 0, 1))
        : 21;
    const rolling = (2.6 + magnitude * 0.021) * (spec?.rolling ?? 1) * (tire?.drag ?? 1);
    const aerodynamic = (magnitude * magnitude * 0.000155 * (spec?.drag ?? 1)) / mass;
    const engineBrake = car.gear > 0 ? (1 - car.throttle) * (1.2 + gearing * 0.65) * clamp(rev, 0, 1) * (condition?.shift ?? 1) : 0;
    const loose = surface === 'loose' || surface === 'offroad';
    const tires = tireForces(
      car,
      surface,
      dt,
      spec,
      conditions,
      braking ? 0 : car.throttle * torqueDemand * mass ** 0.27,
      car.brake * 27 * (spec?.brake ?? 1) * (condition?.brake ?? 1) * mass ** 0.34
    );
    car.grip = approach(car.grip, tires.grip, car.grip > tires.grip ? 11 : 5, dt);
    const snowDrag = (2 + magnitude * 0.12 + magnitude * magnitude * 0.00072) * tires.drag;
    const parkHold = magnitude < 0.26 && car.handbrake > 0.54 && tires.brake / mass >= Math.abs(downhill);
    const brakeBalance = (spec?.bias ?? 0.55) - 0.55;
    const retard = (rolling + engineBrake) * tires.contact + aerodynamic + snowDrag + tires.brake / mass;
    const coast = Math.max(0, magnitude - retard * dt) * Math.sign(car.speed);
    car.speed = clamp(coast + (tires.drive / mass) * drive * dt + (car.airborne ? 0 : downhill) * dt, -31, cap);
    if (parkHold || (Math.abs(car.speed) < 0.1 && !drive && Math.abs(downhill) <= retard)) car.speed = 0;
    if (!assist.manual && Math.abs(car.speed) < 0.25 && !driveForward && !reverse) car.gear = 0;

    const v = Math.abs(car.speed);
    const steerTarget = (input.steer ?? Number(Boolean(input.right)) - Number(Boolean(input.left))) + (condition?.pull ?? 0) * top;
    car.steer = approach(car.steer, steerTarget, (steerTarget ? 17 - 4 * top : 17 - 3 * top) * (spec?.steer ?? 1), dt);
    const handling = conditions.handling ?? 1;
    const stability = handling === 0 ? 1.36 : handling === 2 ? 0.78 : 1;
    const fineSteer = car.steer * (1 - (0.27 + 0.12 * top) * (1 - Math.abs(car.steer)));
    const crawl = loose ? clamp(1 - v / 48, 0, 1) : 0;
    const steeringDemand =
      fineSteer *
      sensitivity *
      (condition?.steering ?? 1) *
      (spec?.steer ?? 1) *
      (2.53 / (spec?.wheelbase ?? 2.53)) *
      (1.97 - 0.96 * top + crawl * 0.68) *
      clamp(v / (17 - crawl * 9), 0, 1) *
      (1 - car.brake * brakeBalance * 1.5);
    // Keep some arcade steering authority at speed while retaining a lower ice limit.
    const cornerGrip =
      (0.13 + (8 + 22 * tires.front * (spec?.lateral ?? 1)) / Math.max(8, v / 3.6)) *
      (car.airborne ? 0.02 : 1) *
      (1 - Math.max(0, weight) * 0.08 - car.brake * 0.1 + (car.absActive ? 0.07 : 0));
    const gripLimited = clamp(steeringDemand, -cornerGrip, cornerGrip);
    const excess = Math.abs(steeringDemand - gripLimited);
    const drift = car.handbrake * clamp((v - 23) / 48, 0, 1);
    const yawLimit = 2.65 - 1.22 * drift;
    const powerOversteer =
      (1 - (spec?.driveFront ?? 0.52)) * car.throttle * clamp((tires.front - tires.rear + 0.1) * 1.6, 0, 0.35) * clamp(v / 60, 0, 1);
    const unevenGrip = clamp((tires.yawForce * 0.018) / (spec?.inertia ?? 1), -0.2, 0.2) * clamp(v / 24, 0, 1);
    const yawTarget =
      clamp(gripLimited * (1 + drift * 0.3 + powerOversteer) + fineSteer * drift * 0.27 + unevenGrip, -yawLimit, yawLimit) *
      (car.airborne ? 0 : 1) *
      (car.speed < 0 ? -1 : 1);
    const catching = car.slip * fineSteer * Math.sign(car.speed) > 0;
    car.yawRate = approach(
      car.yawRate,
      yawTarget,
      (car.airborne ? 0.7 : 9 + car.grip * 4 + (!steerTarget || catching ? 3 : 0)) / (spec?.inertia ?? 1),
      dt
    );
    const rotation = car.yawRate * dt;
    const oldSlip = car.slip;
    const rearGrip = tires.rear * (1 - 0.29 * drift - 0.36 * powerOversteer);
    const slowShoulderGrip = loose ? 5 * clamp((78 - v) / 70, 0, 1) * (1 - drift) : 0;
    const recovery =
      ((1.05 + rearGrip * 4.8 * (spec?.lateral ?? 1) * (condition?.stable ?? 1) + top * 0.68) *
        (0.61 + 0.49 * car.grip) *
        (1 - 0.5 * drift)) /
        (1 + excess * 0.98) +
      slowShoulderGrip +
      (catching ? 2.1 : 0);
    // Side force grows with slip angle, then saturates as the rear tires scrub.
    // Releasing the handbrake restores rear cornering stiffness progressively.
    const slipAngle = car.slip - rotation;
    const peakAngle = 0.15 + 0.12 * rearGrip;
    const normalized = slipAngle / peakAngle;
    const saturation = Math.abs(normalized) > 0.0001 ? Math.tanh(normalized) / normalized : 1;
    const corneringStiffness = (1 + stability * rearGrip * 1.35 * (1 - drift)) * recovery;
    const damping = car.airborne ? 0.08 : corneringStiffness * (0.4 + 0.6 * saturation) + (assist.stability && !handbrake ? 3.2 : 0);
    car.slip = clamp(slipAngle * Math.exp(-damping * dt), -0.7, 0.7);
    if (v < 2) car.slip = approach(car.slip, 0, 10, dt);
    car.longitudinal = approach(car.longitudinal, clamp((car.speed - beforeSpeed) / (dt * 70), -1, 1), 8 * (spec?.suspension ?? 1), dt);
    const lateral = (((rotation + car.slip - oldSlip) / dt) * car.speed) / 35.3;
    car.lateral = approach(car.lateral, clamp(lateral, -1, 1), 8 * (spec?.suspension ?? 1), dt);

    const metres = (v * dt) / 3.6;
    const dirty = surface === 'gravel' || surface === 'offroad';
    car.snowCoat = approach(
      car.snowCoat ?? 0,
      surface === 'asphalt' ? 0 : surface === 'ice' ? 0.23 : dirty ? 0.41 : 0.83,
      0.0035 * (1 + Math.abs(car.slip)),
      metres
    );
    car.dirtCoat = approach(car.dirtCoat ?? 0, dirty ? 1 : 0, dirty ? 0.007 : 0.0014, metres);
    const engineTarget = car.gear === 0 ? 900 + (!handbrake ? 4300 * gas : 0) : linkedRPM(car);
    car.engineRev = approach(car.engineRev ?? 900, engineTarget, car.shift > 0 ? 17 : 9, dt);
    return { rotation, travel: ((car.speed * (conditions.ratio ?? 3.204)) / 3.6) * dt };
  }

  // Health lost at an impact speed, in km/h straight into the object. 120 km/h or more costs a fifth of the car.
  const damageCurve = [
    [10, 0],
    [30, 5],
    [60, 12],
    [90, 18],
    [120, 20]
  ];
  const CAR_DAMAGE = 0.7;
  function damageForImpact(speed) {
    if (!(speed >= damageCurve[0][0])) return 0;
    for (let i = 1; i < damageCurve.length; i++) {
      const [v, loss] = damageCurve[i],
        [u, before] = damageCurve[i - 1];
      if (speed <= v) return Math.round((before + ((loss - before) * (speed - u)) / (v - u)) * 10) / 10;
    }
    return damageCurve.at(-1)[1];
  }

  // Speed after two cars touch. Only a square hit from behind may push the front car on, by 5 km/h at most.
  const SHUNT = 5;
  function contactSpeed(speed, facing, change) {
    const gain = facing * change;
    if (gain * Math.sign(speed || 1) <= 0) {
      const next = speed + gain;
      return speed > 0 ? Math.max(0, next) : speed < 0 ? Math.min(0, next) : 0;
    }
    return facing > 0.8 ? speed + Math.min(SHUNT, gain) : speed;
  }

  // How far a car's corners reach past the fences at both sides, in metres.
  const reachPast = { left: 0, right: 0 };
  function cornersPast(limitAt, size, distance, lateral, angle, ratio) {
    const c = Math.cos(angle),
      s = Math.sin(angle),
      wide = 0.94 * size[0],
      long = 1.95 * size[2];
    reachPast.left = reachPast.right = -Infinity;
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? wide : -wide,
        z = i < 2 ? long : -long;
      const at = lateral + x * c + z * s,
        limit = limitAt(distance + (z * c - x * s) * ratio);
      reachPast.right = Math.max(reachPast.right, at - limit);
      reachPast.left = Math.max(reachPast.left, -at - limit);
    }
    return reachPast;
  }

  // Moves a car in short pieces, stops at the first contact and then checks all four corners against the fence,
  // so no speed or spin can carry any part of the car through it.
  const PIECE = 0.25;
  const probe = { spec: null, distance: 0, x: 0, yaw: 0, heading: null, slip: 0, crashed: false };
  function sweepSteps(car, rotation, travel, course, sweep) {
    const ratio = course.ratio,
      size = car.spec?.size ?? [1, 1, 1];
    const pieces = Math.max(1, Math.min(12, Math.ceil(Math.abs(travel) / ratio / PIECE)));
    probe.spec = car.spec;
    probe.slip = car.slip;
    probe.distance = car.distance;
    probe.x = car.x ?? car.lane;
    probe.yaw = car.yaw;
    probe.heading = car.heading ?? null;
    let move,
      impact = null;
    for (let i = 0; i < pieces && !impact; i++) {
      const from = probe.distance,
        lane = probe.x;
      const was = cornersPast(course.fence, size, from, lane * 5, ((probe.yaw ?? 0) * Math.PI) / 180, ratio),
        tight = Math.max(was.left, was.right);
      move = sweep(probe, rotation / pieces, travel / pieces);
      impact = move.impact;
      const angle = (move.yaw * Math.PI) / 180,
        past = cornersPast(course.fence, size, move.distance, move.x * 5, angle, ratio);
      const over = Math.max(past.left, past.right);
      if (over > 0) {
        const side = past.right > past.left ? 1 : -1;
        if (over < 0.45 || tight > 0.3) {
          // Alongside the fence: slide back in. A car that starts outside comes back gradually.
          move.x -= (side * Math.min(over, tight > 0.3 ? 0.06 : over)) / 5;
          impact ??= {
            id: 'fence-' + side,
            type: course.fence(move.distance) < 8 ? 'bridge' : 'fence',
            nx: -side * Math.cos(angle),
            nz: -side * Math.sin(angle),
            t: 1,
            offset: 0
          };
        } else {
          // The way ahead narrows to a bridge or a cutting: its end stops the car.
          const back = -(Math.sign(travel) || 1);
          move.distance = from;
          move.x = lane;
          move.yaw = probe.yaw;
          move.heading = probe.heading;
          impact = { id: 'narrow', type: 'bridge', nx: -Math.sin(angle) * back, nz: Math.cos(angle) * back, t: 0, offset: 0 };
        }
      }
      probe.distance = move.distance;
      probe.x = move.x;
      probe.yaw = move.yaw;
      probe.heading = move.heading;
    }
    move.impact = impact;
    return move;
  }

  // Earliest swept contact of a moving vehicle footprint with a trunk or rock.
  // Allow the car to steer away if it already begins touching the surface.
  function sweepObstacle(start, end, obstacles, padding, until = 1) {
    const dx = end[0] - start[0],
      dz = end[1] - start[1];
    const a = dx * dx + dz * dz;
    if (a < 1e-10) return null;
    let contact = null,
      bestBox = null;
    for (const obstacle of obstacles) {
      if (obstacle.wide != null) {
        const contact = sweepBox(start, end, obstacle, padding, until);
        if (contact) {
          until = contact.t;
          contact.id = obstacle.id;
          contact.type = obstacle.type;
          bestBox = contact;
        }
        continue;
      }
      const x = start[0] - obstacle.x,
        z = start[1] - obstacle.z;
      const b = x * dx + z * dz;
      if (b >= 0) continue;
      const r = obstacle.radius + padding;
      const c = x * x + z * z - r * r;
      const discriminant = b * b - a * c;
      if (discriminant < 0) continue;
      const t = c <= 0 ? 0 : (-b - Math.sqrt(discriminant)) / a;
      if (t < 0 || t > until) continue;
      const nx = x + dx * t,
        nz = z + dz * t,
        m = Math.hypot(nx, nz);
      if (m < 1e-5) continue;
      until = t;
      contact = { t, nx: nx / m, nz: nz / m, id: obstacle.id, type: obstacle.type, penetration: t === 0 ? Math.max(0, r - m) : 0 };
    }
    return bestBox && (!contact || bestBox.t < contact.t) ? bestBox : contact;
  }

  function sweepBox(start, end, box, radius, until) {
    const c = Math.cos(box.yaw ?? 0),
      s = Math.sin(box.yaw ?? 0);
    const px = start[0] - box.x,
      pz = start[1] - box.z;
    const dx = end[0] - start[0],
      dz = end[1] - start[1];
    const p = [px * c - pz * s, px * s + pz * c],
      v = [dx * c - dz * s, dx * s + dz * c];
    const bounds = [box.wide + radius, box.long + radius];
    let entry = -Infinity,
      exit = until,
      axis = 0,
      sign = 0;
    for (let i = 0; i < 2; i++) {
      if (Math.abs(v[i]) < 1e-10) {
        if (Math.abs(p[i]) > bounds[i]) return null;
        continue;
      }
      const a = (-bounds[i] - p[i]) / v[i],
        b = (bounds[i] - p[i]) / v[i];
      if (Math.min(a, b) > entry) {
        entry = Math.min(a, b);
        axis = i;
        sign = v[i] < 0 ? 1 : -1;
      }
      exit = Math.min(exit, Math.max(a, b));
      if (entry > exit) return null;
    }
    if (exit < 0 || entry > until || !sign) return null;
    if (entry < 0) {
      axis = bounds[0] - Math.abs(p[0]) < bounds[1] - Math.abs(p[1]) ? 0 : 1;
      sign = Math.sign(p[axis]) || 1;
      if (v[axis] * sign >= 0) return null;
    }
    return {
      t: Math.max(0, entry),
      nx: axis === 0 ? c * sign : s * sign,
      nz: axis === 0 ? -s * sign : c * sign,
      penetration: entry < 0 ? Math.max(0, bounds[axis] - Math.abs(p[axis])) : 0
    };
  }

  function impactResponse(speed, slip, nx, nz, type, mass = 1) {
    const x = Math.sin(slip) * speed,
      z = Math.cos(slip) * speed;
    const approach = -(x * nx + z * nz);
    if (approach <= 0) return null;
    const bounce = type === 'snowbank' ? 0.015 : type === 'fence' ? 0.07 : type === 'building' || type === 'bridge' ? 0.08 : 0.12;
    const deflectedX = x + nx * approach * (1 + bounce);
    const deflectedZ = z + nz * approach * (1 + bounce);
    const direction = Math.sign(deflectedZ) || Math.sign(speed);
    const angle = Math.atan2(deflectedX * direction, Math.abs(deflectedZ));
    return {
      approach,
      impact: approach * Math.sqrt(mass),
      speed: direction * Math.hypot(deflectedX, deflectedZ) * (type === 'snowbank' ? 0.74 : 0.92),
      slip: clamp(angle, -0.7, 0.7)
    };
  }

  function redlineSpeed(car, gear) {
    return gear > 0 ? ((car.spec?.cap ?? MAX_SPEED) * 0.78) / (gearRatios[gear] ?? 0.78) : 31;
  }
  function linkedRPM(car) {
    return 900 + Math.min(1, Math.abs(car.speed) / redlineSpeed(car, car.gear)) * 7100;
  }
  function rpm(car) {
    return Math.round(car.gear === 0 ? (car.engineRev ?? 900) : linkedRPM(car));
  }
  return {
    rawGrip,
    rpm,
    STEP,
    MAX_SPEED,
    FIELD_FENCE,
    FIELD_LIMIT,
    GATES_PER_LAP,
    RESET_PENALTY,
    makeMotion,
    step,
    sampleRoad,
    surfaceAt,
    damageForImpact,
    CAR_DAMAGE,
    contactSpeed,
    cornersPast,
    RECOIL,
    sweepSteps,
    sweepObstacle,
    impactResponse
  };
})();
