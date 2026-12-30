const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const modules = require('./support/modules.cjs');
const { pathToFileURL } = require('node:url');

function testDynamics() {
  const context = { window: {} };
  for (const module of ['rally-tracks', 'rally-garage', 'rally-physics', 'rally-testing', 'rally-damage', 'rally-career']) {
    Object.assign(context.window, modules(module + '.js'));
  }
  const { timberlinePhysics: p, rallyGarage: g, rallyTracks: tracks, rallyTesting: testing, rallyCareer: career } = context.window;
  const driver = (spec, tire = 0) => ({ ...p.makeMotion(), spec, tire: g.tires[tire] });
  function drive(car, time, input, surface, conditions = {}) {
    let distance = 0;
    for (let i = 0; i < Math.round(time / p.STEP); i++)
      distance += p.step(car, input, surface, p.STEP, 1, { ratio: 1, ...conditions }).travel;
    return distance;
  }
  const surfaces = ['snow', 'loose', 'offroad', 'ice', 'gravel', 'wood', 'asphalt'];
  const snowTimes = [];
  for (const spec of g.cars) {
    for (const surface of surfaces) {
      for (const grip of [1, 0.84]) {
        const automatic = driver(spec),
          manual = driver(spec, 1);
        manual.manualGear = 2;
        drive(automatic, 3, { gas: 1 }, surface, { grip, assists: { traction: true, abs: true } });
        drive(manual, 3, { gas: 0.72, right: true }, surface, { grip, assists: { manual: true } });
        assert(Math.abs(automatic.speed) > 8 && Number.isFinite(manual.speed), spec.name + ' · ' + surface);
        assert.equal(manual.gear, 2);
        assert(automatic.wheels.every(wheel => wheel.contact >= 0 && Number.isFinite(wheel.slip)));
        const before = automatic.speed;
        drive(automatic, 0.45, { brake: 0.8 }, surface, { grip, assists: { abs: true } });
        assert(automatic.speed < before);
      }
    }
    const onSnow = driver(spec);
    drive(onSnow, 3, { gas: 1 }, 'snow');
    snowTimes.push(Math.round(onSnow.speed * 100) / 100);
  }
  assert.equal(new Set(snowTimes).size, 4);
  assert.equal(tracks.courses[1].surface(tracks.courses[1].length * 0.085, 0), 'wood');
  const stop = (surface, tire) => {
    const car = { ...driver(g.cars[0], tire), speed: 100 };
    let m = 0;
    for (let i = 0; car.speed > 0.1 && i < 1200; i++) m += drive(car, p.STEP, { brake: 1 }, surface, { assists: { abs: true } });
    return m;
  };
  assert(stop('asphalt', 0) < stop('wood', 0));
  assert(stop('wood', 0) < stop('ice', 0));
  assert(stop('ice', 1) < stop('ice', 0));
  assert(stop('ice', 2) > stop('ice', 0));
  const neutral = { ...driver(g.cars[0]), speed: 90, manualGear: 0 };
  const inGear = { ...driver(g.cars[0]), speed: 90, manualGear: 3 };
  drive(neutral, 2, {}, 'snow', { assists: { manual: true } });
  drive(inGear, 2, {}, 'snow', { assists: { manual: true } });
  assert(inGear.speed < neutral.speed);
  const edge = tracks.courses[0],
    split = { ...driver(g.cars[0]), distance: edge.length * 0.175, x: 0, yaw: 0, speed: 62 };
  const samples = p.sampleRoad(split, edge).samples;
  assert.deepEqual(
    Array.from(samples, w => w.surface),
    ['ice', 'ice', 'snow', 'snow']
  );
  drive(split, 0.35, { gas: 0.7, right: true }, 'ice', { samples });
  assert(split.wheels[0].grip < split.wheels[2].grip && split.wheels[0].load !== split.wheels[1].load);
  const bump = driver(g.cars[3]);
  const uneven = Array.from({ length: 4 }, (_, i) => ({ height: i === 0 ? 0.16 : 0, surface: 'snow' }));
  drive(bump, 0.35, { gas: 0.45 }, 'snow', { samples: uneven });
  assert(bump.wheels[0].compression > bump.wheels[1].compression + 0.04);
  let flight = false,
    landed = false;
  for (let i = 0; i < 160; i++) {
    const height = i < 30 ? 0 : i < 52 ? (i - 30) * -0.032 : -0.704;
    for (const wheel of uneven) wheel.height = height;
    p.step(bump, { gas: 0.5 }, 'snow', p.STEP, 1, { samples: uneven });
    flight ||= bump.airborne;
    landed ||= bump.landing > 0;
    if (bump.airborne) assert(bump.wheels.some(wheel => wheel.contact < 0.5));
  }
  assert(flight && landed, 'crest loses contact and lands');
  const fixed = fps => {
    const car = driver(g.cars[2]);
    let remainder = 0,
      n = 0;
    for (let i = 0; i < fps * 5; i++) {
      remainder += 1 / fps;
      while (remainder + 1e-9 >= p.STEP) {
        p.step(car, { gas: 0.75, right: n++ > 280 }, 'snow', p.STEP);
        remainder -= p.STEP;
      }
    }
    return [car.speed, car.slip, car.yawRate];
  };
  assert.deepEqual(fixed(30), fixed(60));
  assert.deepEqual(fixed(60), fixed(144));
  const measure = driver(g.cars[0]),
    run = testing.create();
  for (let i = 1; i <= 2000 && run.stop === null; i++) {
    const input = { gas: run.acceleration === null ? 1 : 0, brake: run.acceleration === null ? 0 : 1 };
    const { travel } = p.step(measure, input, 'snow', p.STEP, 1, { ratio: 1 });
    testing.measure(run, measure, input, Math.abs(travel), i * p.STEP * 1000, p.STEP);
  }
  assert(run.acceleration > 2500 && run.stop > 25 && run.peak >= 100);
  const saved = career.validate(null);
  saved.bests['0:0'] = 70000;
  const result = {
    attempt: ++saved.attempt,
    finished: true,
    valid: true,
    eligibleBest: true,
    place: 1,
    round: 0,
    best: 75000,
    health: 100,
    recoveries: 0,
    drift: 0,
    physics: 11
  };
  assert(!career.settle(saved, 0, result).improved);
  assert.equal(saved.bests['0:0'], 70000);
  assert.equal(saved.bests['11:0:0'], 75000);
  assert.equal(career.validate(saved).bests['11:0:0'], 75000);
  console.log(
    'PASS all four drivetrains, seven surfaces, weather and assists, split grip, tire trade-offs, suspension, flight and landing, matching fixed-step results, live test calculations and legacy career laps'
  );
}

async function browserTest() {
  const browser = await launch({ args: browserArgs });
  try {
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 820, height: 430 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const previous = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl' ? null : previous.call(this, kind, ...args);
      };
    });
    const source = fs
      .readFileSync('game.js', 'utf8')
      .replace(
        loose('    const cache=new Map();'),
        `
      if(window.boxed)environment.push(...Array.from({length:12},(_,i)=>({...winch.offset({...wreck,yaw:i*Math.PI/6},0,2.75),radius:.7})));
      const cache=new Map();`
      )
      .replace(
        loose('  resize(); setupSavedRace();'),
        `window.qa11={
      tick(s){for(let i=0;i<Math.round(s/STEP);i++)update(STEP);updateHUD();},
      status(){return {elapsed,state,mode,testActive,phase:recovery?.phase,progress:recovery?.progress,condensed:!!recovery?.condensed,
        health:player.health,engine:player.damage.engine,penalty,run:testRun,speed:player.speed,wheels:player.wheels,ghost:legacyGhost};},
      align(){player.yaw=0;player.heading=course.heading(player.distance);player.x=0;},
      tow(blocked){window.boxed=blocked;Object.assign(player,{distance:480,x:blocked?1.12:0,
        heading:course.heading(480),health:39,speed:0,yaw:0});player.damage.engine=.31;requestTow();},
      sampleDrive(seconds,input){for(const key of Object.keys(keys))keys[key]=false;keys[input]=true;
        for(let i=0;i<Math.round(seconds/STEP);i++){this.align();update(STEP);if(input==='brake'&&testRun?.stop!==null)break;}
        keys[input]=false;updateHUD();},
      reachRecoveryEnd(){for(let i=0;i<9000&&player.recoveryRequested;i++)update(STEP);updateHUD();}
    };
    resize(); setupSavedRace();`
      );
    await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
    const url = pathToFileURL(process.cwd() + '/index.html').href;
    const click = id => page.locator(`[data-go="${id}"]`).click();
    const tick = s => page.evaluate(s => qa11.tick(s), s);
    const info = () => page.evaluate(() => qa11.status());
    await page.goto(url);
    await click('garage');
    await click('vehicle-test');
    await page.keyboard.down('w');
    await tick(2);
    await page.keyboard.up('w');
    assert((await info()).speed > 30);
    await page.evaluate(() => qa11.sampleDrive(3.2, 'gas'));
    const launch = await info();
    assert(launch.run.acceleration > 0 && launch.run.peak >= 100, JSON.stringify(launch.run));
    await page.evaluate(() => qa11.sampleDrive(13, 'brake'));
    const braking = await info();
    assert(braking.run.stop > 15, JSON.stringify(braking.run));
    assert(await page.locator('#vehicle-test').isVisible());
    const telemetry = await page.locator('#vehicle-test').boundingBox();
    const minimap = await page.locator('.minimap').boundingBox();
    assert(telemetry.x >= minimap.x + minimap.width || telemetry.y + telemetry.height <= minimap.y);
    assert.equal(await page.locator('#test-wheels span').count(), 4);
    assert.match(await page.locator('#test-condition').textContent(), /Glacier Run/);
    const touch = await page.locator('#mobile-controls [data-key=gas]').boundingBox();
    assert(touch.y + touch.height < 395, 'touch controls stay above the toolbar reserve');
    await page.screenshot({ path: shot('timberline11-test.jpg') });
    await page.keyboard.press('Escape');
    await click('confirm');
    await click('home');
    await page.setViewportSize({ width: 390, height: 570 });
    const menu = await page.locator('.home .panel').boundingBox();
    assert(menu.y + menu.height < 537 && menu.y >= 0);
    await click('modes');
    await click('academy');
    await click('lesson-0');
    const coach = await page.locator('#academy-coach').boundingBox();
    assert(coach.height < 55);
    await page.keyboard.press('Escape');
    await click('confirm');
    await click('home');
    await click('settings');
    await click('tab-Gameplay');
    await page.locator('[data-toggle=fastTow]').check();
    await click('back');
    await click('setup');
    await click('race');
    await tick(3.4);
    await page.evaluate(() => qa11.tow(false));
    await tick(1.2);
    assert(await page.locator('#recovery-progress').isVisible());
    assert((await info()).progress >= 6);
    await tick(4);
    if ((await info()).phase && (await info()).phase !== 'blocked') assert((await info()).condensed);
    await page.evaluate(() => qa11.reachRecoveryEnd());
    let recovered = await info();
    assert.equal(recovered.penalty, 4000);
    assert.equal(recovered.health, 39);
    assert.equal(recovered.engine, 0.31);
    assert(await page.locator('#tow-request').isHidden());
    await page.keyboard.press('Escape');
    await click('race');
    await tick(3.4);
    await page.evaluate(() => qa11.tow(true));
    await tick(3);
    recovered = await info();
    assert.equal(recovered.penalty, 4000);
    assert.equal(recovered.engine, 0.31);
    await tick(2);
    assert.equal((await info()).penalty, 4000);
    assert.deepEqual(errors, []);
    console.log(
      'PASS live Glacier test drive, cockpit telemetry inputs, toolbar clearance, compact academy, tow progress, condensed presentation, single recovery penalty and damage preservation'
    );
  } finally {
    await browser.close();
  }
}

testDynamics();
if (!process.argv.includes('--logic'))
  browserTest().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
