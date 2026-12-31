// @ts-check
// Frame timing: turns uneven screen refreshes into steady physics steps, and draws the world between two of them.
export const rallyFrame = (() => {
  // --- Pacing ------------------------------------------------------------------------------------
  // Physics always runs in fixed steps. A slow frame runs more of them, so the race clock keeps real time.
  // A machine that cannot keep up even so is told apart from one long pause.
  /**
   * @param {number} step seconds of game time in one physics step
   * @param {{ maxFrame?: number, maxSteps?: number, budget?: number }} [options] longest frame counted (s), most steps in one
   *   frame, and the milliseconds a frame may spend on steps
   */
  function pacer(step, { maxFrame = 0.34, maxSteps = 48, budget = 30 } = {}) {
    let saved = 0,
      behind = 0;
    return {
      get alpha() {
        return Math.max(0, Math.min(1, saved / step));
      },
      // Seconds of game time lost lately, to suggest a lighter preset.
      get behind() {
        return behind;
      },
      reset() {
        saved = 0;
        behind = 0;
      },
      /**
       * Runs as many steps as the frame's time allows and returns how many ran.
       * @param {number} seconds time since the last frame
       * @param {(last: boolean) => void} run one physics step; last is true for the final step of this frame
       * @param {() => number} [clock] milliseconds now
       */
      advance(seconds, run, clock = () => performance.now()) {
        saved += Math.max(0, Math.min(maxFrame, seconds));
        const deadline = clock() + budget;
        let steps = 0;
        while (saved + 1e-9 >= step) {
          if (steps >= maxSteps || (steps > 0 && steps % 4 === 0 && clock() > deadline)) {
            behind += saved;
            saved = 0;
            break;
          }
          saved -= step;
          steps++;
          run(saved + 1e-9 < step);
        }
        behind = Math.max(0, behind - Math.max(0, seconds) * 0.04);
        return steps;
      }
    };
  }

  // --- In-between drawing --------------------------------------------------------------------------
  // Before the last step of a frame the state of every car is noted. While drawing, cars briefly hold the values
  // between that state and the current one. Afterwards the exact physics values return, so nothing drifts.
  const keys = [
    'distance',
    'x',
    'lane',
    'yaw',
    'heave',
    'pitch',
    'roll',
    'loadPitch',
    'loadLift',
    'rollTilt',
    'rollover',
    'steer',
    'slip',
    'wiperAngle'
  ];
  const turning = new Set(['yaw']);
  const COUNT = keys.length,
    SIZE = COUNT + 8,
    TURN = Math.PI * 2;
  /**
   * @typedef {Record<string, any> & { wheels?: { compression?: number, angle?: number }[], recoveryStamp?: number }} FrameCar
   * @typedef {{ before: Float64Array, exact: Float64Array, stamp: number | null, ready: boolean }} FrameNote
   */
  /** @param {number} [ratio] game units in a metre, to tell a cut from a movement */
  function smoother(ratio = 1) {
    /** @type {WeakMap<FrameCar, FrameNote>} */
    const notes = new WeakMap(),
      /** @type {FrameCar[]} */
      held = [];
    const note = (/** @type {FrameCar} */ car) => {
      let n = notes.get(car);
      if (!n) notes.set(car, (n = { before: new Float64Array(SIZE), exact: new Float64Array(SIZE), stamp: null, ready: false }));
      return n;
    };
    /** @param {FrameCar} car @param {Float64Array} out */
    function read(car, out) {
      for (let i = 0; i < COUNT; i++) {
        const v = car[keys[i]];
        out[i] = typeof v === 'number' ? v : NaN;
      }
      for (let i = 0; i < 4; i++) {
        const w = car.wheels?.[i];
        out[COUNT + i] = w?.compression ?? NaN;
        out[COUNT + 4 + i] = w?.angle ?? NaN;
      }
    }
    /** @param {FrameCar} car @param {Float64Array} values */
    function write(car, values) {
      for (let i = 0; i < COUNT; i++) if (values[i] === values[i]) car[keys[i]] = values[i];
      const wheels = car.wheels;
      if (wheels)
        for (let i = 0; i < wheels.length && i < 4; i++) {
          if (values[COUNT + i] === values[COUNT + i]) wheels[i].compression = values[COUNT + i];
          if (values[COUNT + 4 + i] === values[COUNT + 4 + i]) wheels[i].angle = values[COUNT + 4 + i];
        }
    }
    const between = new Float64Array(SIZE);
    return {
      /** @param {number} value */
      set ratio(value) {
        ratio = value;
      },
      /** Notes a car's state before the last step of a frame. @param {FrameCar} car */
      remember(car) {
        const n = note(car);
        read(car, n.before);
        n.stamp = car.recoveryStamp ?? 0;
        n.ready = true;
      },
      forget() {
        for (const car of held) notes.delete(car);
        held.length = 0;
      },
      /**
       * Moves a car to between its noted and current state, until restore().
       * @param {FrameCar} car
       * @param {number} alpha 0 is the noted state, 1 the current one
       */
      show(car, alpha) {
        const n = note(car);
        // A reset, a new race or a big jump is a cut, not a movement.
        if (!n.ready || n.stamp !== (car.recoveryStamp ?? 0) || Math.abs(car.distance - n.before[0]) > ratio * 3) return;
        read(car, n.exact);
        for (let i = 0; i < SIZE; i++) {
          const a = n.before[i],
            b = n.exact[i];
          if (a !== a || b !== b) {
            between[i] = b;
            continue;
          }
          let d = b - a;
          if (i >= COUNT + 4) d -= Math.round(d / TURN) * TURN;
          else if (turning.has(keys[i])) d -= Math.round(d / 360) * 360;
          between[i] = a + d * alpha;
        }
        write(car, between);
        held.push(car);
      },
      restore() {
        for (let i = 0; i < held.length; i++) {
          const n = notes.get(held[i]);
          if (n) write(held[i], n.exact);
        }
        held.length = 0;
      }
    };
  }

  // --- Resolution ----------------------------------------------------------------------------------
  // Small, rare steps. Sharpness returns only after a calm spell, and a level that just proved too heavy is
  // left alone for a while, so the picture never flickers between two sizes.
  function scaler() {
    let average = 16.7,
      changedAt = 0,
      calmAt = 0,
      ceiling = 1,
      ceilingUntil = 0;
    return {
      get average() {
        return average;
      },
      reset() {
        average = 16.7;
        calmAt = changedAt = 0;
        ceiling = 1;
      },
      /**
       * The resolution scale to use next.
       * @param {number} now milliseconds
       * @param {number} period milliseconds since the last frame
       * @param {number} scale the current scale, 1 is full size
       * @param {number} minimum the lowest allowed scale
       */
      next(now, period, scale, minimum) {
        if (period <= 0 || period >= 2500) return scale;
        const crawling = period >= 120;
        average += (Math.min(period, 350) - average) * (crawling ? 0.35 : 0.05);
        if (average > 19) calmAt = now;
        if (now - changedAt < (crawling ? 900 : 1800)) return scale;
        if (average > 23 && scale > minimum) {
          ceiling = scale - 0.01;
          ceilingUntil = now + 45000;
          changedAt = calmAt = now;
          return Math.max(minimum, scale - (average > 70 ? 0.22 : average > 34 ? 0.12 : 0.06));
        }
        if (now > ceilingUntil) ceiling = 1;
        if (scale < 1 && now - calmAt > 6000) {
          const next = Math.min(1, scale + 0.06);
          if (next > ceiling) return scale;
          changedAt = calmAt = now;
          return next;
        }
        return scale;
      }
    };
  }

  // --- Overlay -------------------------------------------------------------------------------------
  /**
   * An overlay showing frame rate and frame time.
   * @param {{ textContent: string | null }} node
   * @returns {(now: number, period: number, work: number, draws?: number | null) => void}
   */
  function monitor(node) {
    const periods = new Float32Array(240);
    let count = 0,
      shownAt = 0;
    return (now, period, work, draws) => {
      periods[count++ % 240] = period;
      if (now - shownAt < 500) return;
      const n = Math.min(count, 240);
      let sum = 0,
        worst = 0;
      for (let i = 0; i < n; i++) {
        sum += periods[i];
        worst = Math.max(worst, periods[i]);
      }
      shownAt = now;
      node.textContent =
        Math.round((1000 * n) / Math.max(1, sum)) +
        ' FPS · ' +
        (sum / n).toFixed(1) +
        ' ms · worst ' +
        worst.toFixed(0) +
        ' ms · game ' +
        work.toFixed(1) +
        ' ms' +
        (draws == null ? '' : ' · ' + draws + ' draws');
    };
  }
  return { pacer, smoother, scaler, monitor };
})();
