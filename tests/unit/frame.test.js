import { describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { rallyFrame as frame } from '../../rally-frame.js';

const STEP = 1 / 120;
// A clock that does not move, so the time budget never runs out.
const still = () => 0;

describe('frame pacing', () => {
  test('uneven refreshes give the same number of physics steps per second', () => {
    for (const hz of [30, 50, 60, 75, 144, 240]) {
      const pace = frame.pacer(STEP);
      let steps = 0;
      for (let i = 0; i < hz * 4; i++) steps += pace.advance(1 / hz, () => {}, still);
      assert(Math.abs(steps - 480) <= 1, hz + ' Hz ran ' + steps + ' steps in 4 s');
    }
  });

  test('the last step of a frame is marked, and alpha is the share of a step left over', () => {
    const pace = frame.pacer(STEP),
      marks = [];
    assert.equal(
      pace.advance(1 / 60, last => marks.push(last), still),
      2
    );
    assert.deepEqual(marks, [false, true]);
    assert(pace.alpha < 1e-6);
    assert.equal(
      pace.advance(STEP / 2, () => {}, still),
      0
    );
    assert(Math.abs(pace.alpha - 0.5) < 1e-6);
  });

  test('a long pause is not replayed as a burst of steps', () => {
    const pace = frame.pacer(STEP);
    assert.equal(
      pace.advance(5, () => {}, still),
      40
    );
    assert.equal(pace.behind, 0, 'a pause is not a slow computer');
  });

  test('a computer that cannot keep up stops early and says how far behind it is', () => {
    const pace = frame.pacer(STEP);
    let now = 0;
    const slow = () => (now += 10);
    const steps = pace.advance(0.3, () => {}, slow);
    assert(steps < 36 && steps >= 4, steps + ' steps');
    assert(pace.behind > 0.1);
    pace.reset();
    assert.equal(pace.behind, 0);
    assert.equal(pace.alpha, 0);
  });
});

describe('drawing between steps', () => {
  test('cars are drawn part way, the short way round, and get their exact values back', () => {
    const smooth = frame.smoother(1);
    const car = { distance: 10, x: 0, yaw: 350, wheels: [0, 1, 2, 3].map(() => ({ compression: 0, angle: 3 })) };
    smooth.remember(car);
    Object.assign(car, { distance: 11, x: 2, yaw: 10 });
    car.wheels[0].angle = -3;
    smooth.show(car, 0.5);
    assert.equal(car.distance, 10.5);
    assert.equal(car.x, 1);
    assert.equal(car.yaw, 360, 'yaw turns 20 degrees through north, not 340 back');
    assert(Math.abs(car.wheels[0].angle - Math.PI) < 1e-9, 'wheel angles take the short way round too');
    smooth.restore();
    assert.deepEqual([car.distance, car.x, car.yaw, car.wheels[0].angle], [11, 2, 10, -3]);
  });

  test('a reset or a big jump is drawn as a cut', () => {
    const smooth = frame.smoother(1);
    const car = { distance: 10, x: 0 };
    smooth.remember(car);
    car.recoveryStamp = 1;
    car.distance = 11;
    smooth.show(car, 0.5);
    assert.equal(car.distance, 11);
    smooth.remember(car);
    car.distance = 20;
    smooth.show(car, 0.5);
    assert.equal(car.distance, 20);
  });
});

describe('resolution', () => {
  test('a steady 60 Hz keeps full sharpness', () => {
    const scale = frame.scaler();
    let s = 1;
    for (let t = 0; t < 20000; t += 16.7) s = scale.next(t, 16.7, s, 0.5);
    assert.equal(s, 1);
  });

  test('slow frames lower it in small steps, and it returns only after a calm spell', () => {
    const scale = frame.scaler();
    let s = 1,
      t = 0;
    const run = (ms, period) => {
      for (const end = t + ms; t < end; t += period) s = scale.next(t, period, s, 0.5);
    };
    run(3000, 40);
    assert(s < 1 && s >= 0.76, 'lowered to ' + s);
    const lowered = s;
    run(4000, 16.7);
    assert.equal(s, lowered, 'no change straight after the slow spell');
    run(60000, 16.7);
    assert(s > lowered, 'sharpness came back');
    // Long pauses and tab switches do not count.
    const before = s;
    s = scale.next(t + 10, 5000, s, 0.5);
    assert.equal(s, before);
  });
});
