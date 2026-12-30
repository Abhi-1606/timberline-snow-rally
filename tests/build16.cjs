const { args: browserArgs, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const fs = require('node:fs');
const modules = require('./support/modules.cjs');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');

const context = { window: {} };
Object.assign(context.window, modules('rally-physics.js'));
const physics = context.window.timberlinePhysics;
function maneuver(surface, handling, hz) {
  const car = { ...physics.makeMotion(), speed: 90 };
  let carry = 0,
    ticks = 0,
    normal,
    drift;
  for (let frame = 0; frame < hz * 2; frame++) {
    carry += 1 / hz;
    while (carry + 1e-10 >= physics.STEP) {
      const input =
        ticks < 66 ? { steer: 0.38, gas: 0.36 } : ticks < 145 ? { steer: 0.9, handbrake: true } : ticks < 175 ? { steer: -0.5 } : {};
      physics.step(car, input, surface, physics.STEP, 1, { handling });
      carry -= physics.STEP;
      if (++ticks === 66) normal = Math.abs(car.slip);
      if (ticks === 145) drift = Math.abs(car.slip);
    }
  }
  return { normal, drift, end: Math.abs(car.slip), ticks };
}
const snow = maneuver('snow', 1, 60);
assert(snow.normal < 0.06 && snow.drift > 0.3 && snow.end < 0.025);
for (const hz of [30, 144]) assert.deepEqual(maneuver('snow', 1, hz), snow);
assert(maneuver('loose', 1, 60).normal > snow.normal);
assert(maneuver('ice', 1, 60).normal > maneuver('loose', 1, 60).normal);
assert(maneuver('snow', 0, 60).normal < snow.normal && maneuver('snow', 2, 60).normal > snow.normal);
console.log('PASS normal steering, drift recovery, tire surfaces, presets and identical fixed steps at 30/60/144 Hz.');

async function browser() {
  const browser = await launch({ args: browserArgs });
  try {
    const page = await browser.newPage();
    const source = fs.readFileSync('game.js', 'utf8').replace(
      loose('  resize(); setupSavedRace();'),
      `
    window.measureRival=(index,level)=>{
      selectTrack(index);mode='quick';opponents=1;TOTAL_LAPS=1;difficulty=level;grid=1;weatherMode=0;startRace();
      player.retired=true;
      const car=racers[0],errors=[];let maxJump=0;
      for(let tick=0;tick<20000&&!car.finished;tick++){
        const before=recoveryPose(car.distance,car.lane);
        update(STEP);
        const after=recoveryPose(car.distance,car.lane);
        const dx=after.x-before.x,dz=after.z-before.z;
        maxJump=Math.max(maxJump,Math.hypot(dx,dz));
        if(car.speed<35||Math.abs(course.bend(car.distance))>.075||Math.hypot(dx,dz)<.04)continue;
        const error=Math.atan2(dx,dz)-after.yaw-car.yaw*Math.PI/180-car.slip;
        errors.push(Math.abs(Math.atan2(Math.sin(error),Math.cos(error)))*180/Math.PI);
      }
      errors.sort((a,b)=>a-b);
      return {time:car.finishTime,samples:errors.length,p95:errors[Math.floor(errors.length*.95)],maxJump,gate:car.nextGate};
    };resize(); setupSavedRace();`
    );
    await page.route('**/game.js', route => route.fulfill({ contentType: 'text/javascript', body: source }));
    await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
    await page.evaluate(() => localStorage.setItem('timberline.options', JSON.stringify({ steer: 125, units: 'MPH' })));
    await page.reload();
    async function settings() {
      await page.locator('[data-go=settings]').click();
      await page.locator('[data-go=tab-Gameplay]').click();
    }
    await settings();
    const preset = page.locator('[data-option=handling]');
    assert.equal(await preset.inputValue(), '1');
    await preset.selectOption('2');
    await page.reload();
    await settings();
    assert.equal(await preset.inputValue(), '2');
    assert.equal(await page.locator('[data-range=steer]').inputValue(), '125');
    assert.equal(await page.locator('[data-option=units]').inputValue(), '1');
    for (let course = 0; course < 5; course++) {
      const run = level => page.evaluate(([i, l]) => measureRival(i, l), [course, level]);
      const beginner = await run(0),
        legend = await run(4);
      console.log({ course, beginner, legend });
      for (const row of [beginner, legend]) assert(row.gate === 9 && row.samples > 60 && row.p95 < 3 && row.maxJump < 0.7);
      assert(legend.time < beginner.time);
    }
  } finally {
    await browser.close();
  }
}
browser().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
