export const rallyAcademy = (() => {
  const lessons = [
    {
      title: 'First drive',
      track: 0,
      instructions: 'Accelerate gently, steer through the opening bend, and keep all four wheels on the road.',
      goal: 'Reach 30 km/h and cover 65 m on the road.'
    },
    {
      title: 'Acceleration and braking',
      track: 2,
      instructions:
        'Build speed on the straight. Squeeze the brake and ease off as the car stops. Releasing and reapplying a keyboard brake gives you more control.',
      goal: 'Reach 50 km/h, then stop using the brake.'
    },
    {
      title: 'Cornering on snow',
      track: 0,
      instructions: 'Brake before the bend. Steer smoothly through it and accelerate once the car is pointing toward the exit.',
      goal: 'Clear the marked bend without leaving the snow road.'
    },
    {
      title: 'Driving on ice',
      track: 2,
      instructions: 'Build speed gently on the ice. Brake in a straight line and leave extra stopping distance.',
      goal: 'Reach 34 km/h on ice, then brake to a stop on it.'
    },
    {
      title: 'Handbrake and countersteer',
      track: 0,
      instructions:
        'Build speed before the corner. Turn in, tap the handbrake, then release it and steer into the slide until the car straightens.',
      goal: 'Start a handbrake drift, countersteer, and regain grip on the road.'
    },
    {
      title: 'Manual gear shifts',
      track: 2,
      instructions:
        'Accelerate in first. Watch the revs rise, then shift up. Use third gear before braking and shifting back down to second.',
      goal: 'Drive through second and third, then downshift to second.'
    },
    {
      title: 'Recover a stuck car',
      track: 1,
      instructions: 'The car is stuck in deep snow with existing damage. Use Reset to return to the road, then drive away.',
      goal: 'Reset safely and drive at 18 km/h. Damage stays with the car.'
    },
    {
      title: 'Checkpoints and pace notes',
      track: 0,
      instructions: 'Follow the direction signs and watch the corner calls. Pass through the checkpoint markers in order.',
      goal: 'Pass three consecutive checkpoints.'
    }
  ];
  function progress(raw) {
    return { version: 1, done: lessons.map((_, i) => raw?.version === 1 && raw.done?.[i] === true) };
  }
  function configure(index, course, spacing) {
    let start = 0,
      exit = 0,
      lane = 0,
      health = 100;
    if (index === 2 || index === 4) {
      const corner =
        course.turns.find(turn => turn.d > 80 * course.ratio && turn.severity === 'MEDIUM' && course.surface(turn.d, 0) === 'snow') ||
        course.turns.find(turn => turn.d > 70 * course.ratio && course.surface(turn.d, 0) === 'snow');
      start = corner.d - (index === 4 ? 62 : 32) * course.ratio;
      exit = corner.d + 20 * course.ratio;
    }
    if (index === 3) start = course.zones.find(zone => zone[2] === 'ice')[0] * course.length + 9 * course.ratio;
    if (index === 6) {
      start = spacing * 0.38;
      lane = (course.width(start) + 1) / 5;
      health = 44;
    }
    if (index === 7) start = spacing - 16 * course.ratio;
    return { index, start, exit, lane, health, phase: 0, meters: 0, time: 0, braked: 0, firstGate: Math.floor(start / spacing) + 1 };
  }
  function observe(run, car, control, nextGate, course, dt, previous) {
    const speed = Math.max(0, car.speed);
    const road = Math.abs(car.x) * 5 < course.width(car.distance) * 0.94;
    const aligned = Math.abs(car.yaw) < 25;
    run.time += dt;
    if (road && aligned) run.meters += Math.max(0, car.distance - previous) / course.ratio;
    const speedNote = Math.floor(speed) + ' km/h';
    const answer = (text, complete) => ({ text, complete: Boolean(complete) });
    if (run.index === 0) {
      if (speed >= 30 && road) run.phase = 1;
      return answer(speedNote + ' · ' + Math.min(65, Math.floor(run.meters)) + ' / 65 m on road', run.phase && run.meters >= 65 && road);
    }
    if (run.index === 1 || run.index === 3) {
      const ice = run.index === 3;
      const target = ice ? 34 : 50;
      const onSurface = road && (!ice || car.surface === 'ice');
      if (!onSurface) {
        run.phase = 0;
        run.braked = 0;
      }
      if (speed >= target && onSurface) run.phase = 1;
      if (run.phase && car.brake > 0.1 && speed > 3) run.braked += dt;
      return answer(
        (run.phase ? 'Brake to a stop' : 'Build to ' + target + ' km/h') +
          ' · ' +
          speedNote +
          (!onSurface ? ' · Return to the ' + (ice ? 'ice' : 'road') : ''),
        run.phase && run.braked > 0.22 && onSurface && Math.abs(car.speed) < 2
      );
    }
    if (run.index === 2) {
      if (!road) run.phase = 1;
      return answer(
        run.phase ? 'Road edge crossed. Restart the lesson to retry.' : 'Stay on the road through the bend · ' + speedNote,
        !run.phase && car.distance >= run.exit && aligned && speed > 12 && speed < 80
      );
    }
    if (run.index === 4) {
      const slip = car.slip;
      if (!road) run.phase = 0;
      if (road && speed > 29 && car.handbrake > 0.23 && Math.abs(slip) > 0.13) run.phase = Math.max(1, run.phase);
      if (run.phase === 1 && !control.handbrake && car.steer * slip > 0.008) run.phase = 2;
      return answer(
        [
          'Turn and tap the handbrake above 30 km/h',
          'Release the handbrake and steer into the slide',
          'Straighten the car and recover grip'
        ][run.phase],
        run.phase === 2 && road && aligned && Math.abs(slip) < 0.075 && speed > 17
      );
    }
    if (run.index === 5) {
      if (run.phase === 0 && car.gear === 2 && speed >= 24) run.phase = 1;
      if (run.phase === 1 && car.gear === 3 && speed >= 43) run.phase = 2;
      return answer(
        ['Accelerate and shift to second', 'Accelerate and shift to third', 'Brake and downshift to second'][run.phase],
        run.phase === 2 && car.gear === 2 && speed >= 16 && car.brake > 0.08
      );
    }
    if (run.index === 6) {
      return answer(
        car.recoveryStamp ? 'Reset complete · Drive away at 18 km/h' : 'Use Reset to return to the road',
        car.recoveryStamp && speed >= 18 && road && aligned
      );
    }
    const passed = Math.max(0, nextGate - run.firstGate);
    return answer(Math.min(3, passed) + ' / 3 checkpoints · Follow the corner calls', passed >= 3);
  }
  return { lessons, progress, configure, observe };
})();
