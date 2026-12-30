// Smooth motion at any refresh rate, a race clock that keeps real time, and frame costs that may not creep up.
const { args, software, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const { measure } = require('../tools/perf.cjs');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { pacer, smoother, scaler } = require('../rally-frame.js').rallyFrame,
  STEP = 1 / 120;

// A car at a steady 180 km/h must move the same distance on every drawn frame, whatever the screen's rate.
for (const hz of [30, 50, 60, 75, 90, 120, 144, 165]) {
  const pace = pacer(STEP),
    between = smoother(10),
    car = { distance: 0, x: 0, yaw: 0, wheels: Array.from({ length: 4 }, () => ({ compression: 0, angle: 0 })) };
  let last = null;
  const moves = [],
    turns = [];
  for (let i = 0; i < hz * 2; i++) {
    pace.advance(
      1 / hz,
      final => {
        if (final) between.remember(car);
        car.distance += 50 * STEP;
        for (const w of car.wheels) w.angle = (w.angle + 3 * STEP) % (Math.PI * 2);
      },
      () => 0
    );
    const exact = car.distance;
    between.show(car, pace.alpha);
    if (last) {
      moves.push(car.distance - last.d);
      turns.push(((car.wheels[0].angle - last.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    }
    last = { d: car.distance, a: car.wheels[0].angle };
    between.restore();
    assert.equal(car.distance, exact, 'drawing must not change the physics');
  }
  const steady = moves.slice(5),
    want = 50 / hz;
  assert(
    steady.every(m => Math.abs(m - want) < want * 0.02),
    hz + ' Hz: uneven motion ' + Math.min(...steady) + '–' + Math.max(...steady)
  );
  assert(
    turns.slice(5).every(t => Math.abs(t - 3 / hz) < (3 / hz) * 0.03),
    hz + ' Hz: uneven wheels'
  );
}
// Slow frames catch up; a machine that cannot keep up is reported and never spirals.
{
  const slow = pacer(STEP);
  let steps = 0;
  for (let i = 0; i < 20; i++)
    slow.advance(
      0.25,
      () => steps++,
      () => 0
    );
  assert.equal(steps, 600, '5 s of 4 fps must still be 5 s of racing');
  let clock = 0;
  const stuck = pacer(STEP);
  let most = 0;
  for (let i = 0; i < 30; i++)
    most = Math.max(
      most,
      stuck.advance(
        0.3,
        () => {
          clock += 15;
        },
        () => clock
      )
    );
  assert(most <= 8 && stuck.behind > 2.5, 'an overloaded machine drops time and says so');
  const paused = pacer(STEP);
  let after = 0;
  paused.advance(
    20,
    () => after++,
    () => 0
  );
  assert(after <= 48, 'returning from a long pause must not fast-forward');
}
// Resolution moves in small, rare steps and does not bounce.
{
  const tune = scaler();
  let scale = 1,
    changes = [],
    now = 0;
  for (let i = 0; i < 60 * 90; i++) {
    const cost = Math.max(16.7, 29 * scale * scale);
    now += cost;
    const next = tune.next(now, cost, scale, 0.56);
    if (next !== scale) {
      changes.push([now, next - scale]);
      scale = next;
    }
  }
  assert(scale < 1 && scale >= 0.56 && changes.length <= 9, 'resolution changed ' + changes.length + ' times');
  assert(changes.every(([, by]) => Math.abs(by) <= 0.13));
}
(async () => {
  const browser = await launch({ args });
  try {
    // The real loop: drawn positions are even at 75 Hz, and a 5 fps second is still a second of race.
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } }),
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/game.js', r =>
      r.fulfill({
        contentType: 'text/javascript',
        body: readFileSync('game.js', 'utf8').replace(
          loose('  resize(); setupSavedRace();'),
          `
      window.smooth=()=>{
        window.requestAnimationFrame=()=>0;mode='quick';opponents=5;selectTrack(1);weatherMode=0;Object.assign(options,presets[0],{adaptive:false,mute:true});apply();
        startRace();countdown=0;state='racing';let t=performance.now();last=t;loop(t);
        player.distance=course.ratio*40;racers.forEach(r=>r.launchAt=Infinity);const drawn=[],own=scene3D.render;scene3D.render=f=>{drawn.push(f.player.distance);return own(f);};
        for(let i=0;i<40;i++){player.speed=100;player.x=0;player.yaw=0;player.heading=null;loop(t+=1000/75);}
        const moves=drawn.slice(8).map((d,i,a)=>i?d-a[i-1]:null).slice(1),mean=moves.reduce((a,b)=>a+b)/moves.length;
        // Judged by physics steps, so a slow test machine cannot change the answer.
        const from=elapsed;for(let i=0;i<5;i++)loop(t+=200);
        return {spread:Math.max(...moves.map(m=>Math.abs(m/mean-1))),second:elapsed-from,drawn:drawn.length};
      };
      resize(); setupSavedRace();`
        )
      })
    );
    await page.goto(pathToFileURL('index.html').href);
    const real = await page.evaluate(() => smooth());
    assert(real.spread < 0.06, 'uneven drawing in the game: ' + real.spread);
    if (!software) assert(Math.abs(real.second - 1000) < 20, 'the race clock lost time: ' + real.second);
    assert.deepEqual(errors, []);
    await page.close();
    for (const preset of [0, 2]) {
      const r = await measure(browser, preset, 1, software ? 20 : 180);
      delete r.sites;
      console.log(JSON.stringify(r));
      assert.deepEqual(r.errors, []);
      // Limits sit well above today's numbers (about .7 ms, 1.6 ms and 230 KB) to allow for slower machines.
      assert(r.cpu.avg < (software ? 14 : 3), 'main thread average ' + r.cpu.avg + ' ms');
      assert(r.cpu.p99 < (software ? 60 : 9), 'main thread spikes ' + r.cpu.p99 + ' ms');
      assert(r.kbPerFrame < 700, 'garbage per frame ' + r.kbPerFrame + ' KB');
      assert(r.draws < 170, 'draw calls ' + r.draws);
    }
    console.log('PASS even motion from 30 to 165 Hz, real-time catch-up, calm resolution changes, frame and garbage budgets');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
