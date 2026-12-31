// @ts-check
export const rallyTesting = (() => {
  /**
   * @typedef {{ surface?: string, weather?: string, day?: string, tire?: string, grip: number }} TestConditions
   * @typedef {{ peak: number, speed: number, stamp: number, launch: any, acceleration: any, braking: any, stop: any,
   *   launchStart?: string, accelerationConditions?: string, brakeStart?: string, stopConditions?: string }} TestRun
   */
  /** @returns {TestRun} */
  const create = () => ({ peak: 0, speed: 0, stamp: 0, launch: null, acceleration: null, braking: null, stop: null });
  /**
   * Updates a test-drive run with one step of the car.
   * @param {TestRun} run
   * @param {any} car
   * @param {any} input
   * @param {number} meters
   * @param {number} elapsed
   * @param {number} dt
   * @param {TestConditions | null} [conditions]
   */
  function measure(run, car, input, meters, elapsed, dt, conditions = null) {
    const note = conditions
      ? [conditions.surface, conditions.weather, conditions.day, conditions.tire, 'Grip ' + conditions.grip.toFixed(2)]
          .filter(Boolean)
          .join(' · ')
      : '';
    const speed = Math.max(0, car.speed),
      before = run.speed;
    const stamp = car.recoveryStamp ?? 0;
    run.speed = speed;
    if (stamp !== run.stamp || car.crashed) {
      run.stamp = stamp;
      run.launch = null;
      run.braking = null;
      return;
    }
    run.peak = Math.max(run.peak, Math.abs(car.speed));
    if (before < 1 && input.gas > 0.05 && car.speed >= 0 && run.launch === null) {
      run.launch = elapsed - dt * 1000;
      run.launchStart = note;
    }
    if (run.launch !== null && (input.brake > 0.25 || car.speed < 0)) run.launch = null;
    if (run.launch !== null && before < 100 && speed >= 100) {
      run.acceleration = Math.max(0, elapsed - (1 - (100 - before) / (speed - before)) * dt * 1000 - run.launch);
      run.accelerationConditions = run.launchStart === note ? note : run.launchStart + ' → ' + note;
      run.launch = null;
    }
    if (input.handbrake || input.gas > 0.12 || car.speed < -0.2) {
      run.braking = null;
      return;
    }
    if (before >= 100 && speed < 100 && input.brake > 0.1) {
      run.braking = (meters * (100 - speed)) / Math.max(0.01, before - speed);
      run.brakeStart = note;
    } else if (run.braking !== null) run.braking += meters;
    if (run.braking !== null && speed < 0.35) {
      run.stop = run.braking;
      run.stopConditions = run.brakeStart === note ? note : run.brakeStart + ' → ' + note;
      run.braking = null;
    }
  }
  const boards = [
    [8, 'ACCEL'],
    [110, '100 M'],
    [164, 'BRAKE'],
    [222, 'BRAKE'],
    [275, 'END']
  ];
  return { create, measure, boards };
})();
