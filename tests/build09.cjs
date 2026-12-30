const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const modules = require('./support/modules.cjs');

function testWorkshop() {
  const context = { window: {} };
  for (const name of ['rally-damage', 'rally-garage', 'rally-physics', 'rally-career'])
    Object.assign(context.window, modules(name + '.js'));
  const { rallyCareer: career, rallyGarage: garage, timberlinePhysics: physics } = context.window;
  const save = career.validate(null);
  assert.deepEqual(Array.from(save.owned), [true, false, false, false]);
  assert(!career.open(save, 1));
  assert(!career.buyCar(save, 1));
  const run = (spec, initial, input, surface, done, max = 20) => {
    const car = { ...physics.makeMotion(), speed: initial, spec, tire: garage.tires[spec.tire] };
    let t = 0,
      d = 0;
    while (t < max && !done(car)) {
      physics.step(car, input, surface, physics.STEP);
      t += physics.STEP;
      d += (car.speed / 3.6) * physics.STEP;
    }
    return { time: t, distance: d, speed: car.speed, rate: car.yawRate };
  };
  const base = career.spec(save, 0, []);
  const ecu = career.spec(save, 0, ['engine']),
    brakes = career.spec(save, 0, ['brakes']),
    gearbox = career.spec(save, 0, ['transmission']);
  const accelerate = spec => run(spec, 0, { gas: true }, 'snow', car => car.speed >= 100);
  const stop = (spec, surface) => run(spec, 100, { brake: true }, surface, car => car.speed <= 0);
  assert(accelerate(ecu).time < accelerate(base).time);
  assert(accelerate(gearbox).time < accelerate(base).time && gearbox.cap < base.cap);
  assert(stop(brakes, 'snow').distance < stop(base, 'snow').distance);
  assert(stop(career.spec(save, 0, ['tires']), 'ice').distance < stop(base, 'ice').distance);
  assert(
    run(career.spec(save, 0, ['suspension', 'deep']), 0, { gas: true }, 'offroad', () => false, 5).speed >
      run(base, 0, { gas: true }, 'offroad', () => false, 5).speed
  );
  assert.equal(Math.round(stop(base, 'snow').distance) + ' m', garage.stats(0, 0, null, base)[2][1]);
  const before = save.tc;
  assert(career.install(save, 'engine'));
  assert.equal(save.tc, before - career.parts.engine.cost);
  assert(career.install(save, 'engine') && career.install(save, 'engine'));
  assert.equal(save.tc, before - career.parts.engine.cost);
  assert.equal(career.validate({ version: 1, tc: -25, parts: [{ includes: 1 }], tunes: [{ steer: 400 }] }).tunes[0].steer, 100);
  const outcome = {
    attempt: ++save.attempt,
    finished: true,
    valid: false,
    eligibleBest: true,
    round: 0,
    best: 55000,
    place: 1,
    health: 100,
    recoveries: 0,
    drift: 0
  };
  assert.equal(career.settle(save, 0, outcome), null);
  assert(career.settle(save, 0, { ...outcome, valid: true }).xp > 0);
  assert.equal(career.settle(save, 0, { ...outcome, valid: true }), null);
  console.log('PASS controlled acceleration, braking, ice tires, deep-snow suspension, gearing, workshop prices and save validation');
}

async function testBrowser() {
  const browser = await launch({ args: [...browserArgs, '--enable-precise-memory-info'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (msg.type() === 'error' || /INVALID_|feedback loop/.test(msg.text())) errors.push(msg.text());
    });
    const source = fs.readFileSync('game.js', 'utf8');
    await page.route('**/game.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: source.replace(
          loose('  resize(); setupSavedRace();'),
          `window.qa09={
        get info(){return {state,mode,keys:{...keys},sceneActive,track:course.id,stage:careerRound,spec:player.spec,condition:player.damage,
          health:player.health,tire:player.tire.name,penalty,ghost:!!ghost,career,lap:player.lap,elapsed};},
        tick(t){for(let i=0;i<Math.round(t/STEP);i++)update(STEP);updateHUD();},
        damage(){damageCar(player,36,{type:'tree',nz:-1});},
        move(properties){Object.assign(player,properties);},
        duplicate(){finishRace();},
        finish(losing=false){
          const stride=GATE_SPACING;
          if(losing)racers.slice(0,3).forEach((r,i)=>{r.finished=true;r.finishTime=5000+i*500;});
          let steps=GATES_PER_LAP*raceLaps()+1;
          while(state==='racing'&&steps-->0){
            const d=player.nextGate*stride;elapsed+=6200;player.distance=d+.1;player.x=0;player.yaw=0;player.speed=93;
            sampleTrial();checkGate(d-.3);
          }
          if(state==='racing')throw new Error('Checkpoint progression stalled at '+mode+' gate '+player.nextGate);
          updateHUD();
        }
      };
      resize(); setupSavedRace();`
        )
      })
    );
    const click = id => page.locator(`[data-go="${id}"]`).click();
    const info = () => page.evaluate(() => qa09.info);
    const tick = time => page.evaluate(t => qa09.tick(t), time);
    const finish = losing => page.evaluate(flag => qa09.finish(flag), losing);
    const storage = () => page.evaluate(() => JSON.parse(localStorage.getItem('timberline.career')));
    await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
    assert((await info()).sceneActive);
    await click('career');
    assert(await page.locator('[data-go=career-race-1]').isDisabled());
    await click('career-tab:profile');
    await page.locator('[name=name]').fill('Avery < Snow');
    await page.locator('[name=team]').fill('Pine Works');
    await page.locator('[name=number]').fill('42');
    await click('career-profile');
    assert.match(await page.locator('.career-header').innerText(), /Avery < Snow · #42/);
    await click('career-tab:workshop');
    await click('career-install');
    assert((await storage()).installed[0].includes('engine'));
    await click('career-tab:tuning');
    await click('career-preset:Snow');
    assert.equal((await storage()).tunes[0].height, 113);
    await click('career-tab:events');
    await click('career-race-0');
    await tick(3.4);
    assert((await info()).spec.power > 1);
    await page.keyboard.down('w');
    await page.keyboard.down('d');
    await tick(0.3);
    assert((await info()).keys.gas && (await info()).keys.right);
    await page.keyboard.up('w');
    await page.keyboard.up('d');
    assert(!(await info()).keys.gas && !(await info()).keys.right);
    await page.keyboard.down('w');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.equal((await info()).state, 'paused');
    assert(!(await info()).keys.gas);
    await page.keyboard.up('w');
    await click('race');
    await tick(3.4);
    assert.equal((await storage()).xp, 0);
    await page.evaluate(() => qa09.move({ distance: 25, x: 1.35, yaw: 55 }));
    await page.keyboard.press('r');
    assert.equal((await info()).penalty, 4000);
    await tick(0.7);
    await page.evaluate(() => qa09.damage());
    await finish();
    const first = await storage();
    assert(first.scores[0].completed && first.xp > 0 && first.stats.recovered === 1);
    await page.evaluate(() => qa09.duplicate());
    assert.equal((await storage()).xp, first.xp);
    await click('result-more');
    await click('career-service');
    assert.match(await page.locator('.career-service').innerText(), /Mechanical/i);
    const engine = page.locator('[data-go="career-repair:engine"]');
    assert(await engine.isEnabled());
    await engine.click();
    const afterRepair = await storage();
    assert.equal(afterRepair.service.cars[0].condition.engine, 0);
    assert(afterRepair.service.cars[0].condition.front > 0 && afterRepair.tc < first.tc);
    console.log('PASS Rookie event, input release, pause, restart, reset penalty and selective service');
    await page.setViewportSize({ width: 850, height: 530 });
    await click('career-repair:all');
    assert.equal((await storage()).service.cars[0].health, 100);
    await page.setViewportSize({ width: 390, height: 740 });
    assert(await page.locator('.career-sticky button').last().isVisible());
    assert(await page.locator('.career .panel').evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.reload();
    await click('career');
    assert.match(await page.locator('.career-header').innerText(), /Avery < Snow/);
    await page.screenshot({ path: shot('timberline09-career.jpg') });
    await click('career-race-1');
    await tick(3.4);
    await finish(true);
    assert(!(await storage()).scores[1].completed);
    await click('career');
    for (let i = 1; i <= 4; i++) {
      await click('career-race-' + i);
      await tick(3.4);
      await finish();
      assert((await storage()).scores[i].completed);
      await click('career');
    }
    console.log('PASS four qualifying events and Midnight Endurance unlock the championship');
    await click('career-tab:vehicles');
    await click('career-car:1');
    assert((await storage()).owned[1] && (await storage()).selected === 1);
    await click('career-tab:events');
    await click('career-race-5');
    const trackIDs = ['whiteout', 'frostpine', 'glacier', 'summit', 'midnight'];
    for (let i = 0; i < 5; i++) {
      assert.equal((await info()).track, trackIDs[i]);
      await tick(3.4);
      await finish();
      assert.equal((await storage()).rounds.length, i + 1);
      if (i < 4) await click('career-race-5');
    }
    const champion = await storage();
    assert(champion.stats.champions === 1 && champion.stats.completed === 6);
    assert(champion.claims.includes('achievement:9'));
    await click('result-more');
    await click('home');
    await click('modes');
    for (const name of ['quick', 'trial', 'practice', 'championship', 'elimination'])
      assert(await page.locator(`[data-go=mode-${name}]`).isVisible());
    await click('mode-championship');
    await click('series-new');
    await tick(3.4);
    await finish();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('timberline.championship')).rounds.length), 1);
    await click('result-more');
    await click('home');
    await click('modes');
    await click('mode-trial');
    await click('race');
    await tick(3.4);
    await finish();
    await click('race');
    assert((await info()).ghost);
    const cdp = await page.context().newCDPSession(page);
    const frame = await page.evaluate(
      () =>
        new Promise(resolve => {
          const times = [];
          function sample(t) {
            times.push(t);
            if (times.length < 36) requestAnimationFrame(sample);
            else resolve((times.at(-1) - times[0]) / 35);
          }
          requestAnimationFrame(sample);
        })
    );
    // Memory steps up once as assets load and single readings swing, so the lowest of the last three
    // restarts is held against the highest of the first three. A steady leak of 5 MB per restart still fails.
    const heap = [];
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Escape');
      await click('race');
      await tick(3.4);
      await cdp.send('HeapProfiler.collectGarbage');
      heap.push((await cdp.send('Runtime.getHeapUsage')).usedSize);
    }
    const baseline = Math.max(...heap.slice(0, 3)),
      used = Math.min(...heap.slice(-3));
    assert(used - baseline < 15 * 1024 * 1024);
    assert.deepEqual(errors, []);
    console.log(
      `PASS all six career events, rewards, repairs, persistence, career championship, existing championship and Time Trial ghost. Headless averaged ${frame.toFixed(1)} ms/frame. JS heap ${(baseline / 1048576).toFixed(1)} → ${(used / 1048576).toFixed(1)} MiB over eight restarts.`
    );
  } finally {
    await browser.close();
  }
}

testWorkshop();
if (!process.argv.includes('--workshop'))
  testBrowser().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
