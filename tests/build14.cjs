const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const modules = require('./support/modules.cjs');
const { pathToFileURL } = require('node:url');

function logic() {
  const context = { window: {} };
  for (const name of ['rally-damage', 'rally-garage', 'rally-replay']) {
    Object.assign(context.window, modules(name + '.js'));
  }
  const { rallyReplay: replay, rallyGarage: garage } = context.window;
  const car = {
    id: 0,
    distance: 18,
    x: 0,
    yaw: 170,
    speed: 100,
    gear: 3,
    health: 100,
    throttle: 0.75,
    wheels: Array.from({ length: 4 }, () => ({ compression: 0.12 }))
  };
  const weather = { snow: 0.1, wind: 2, fog: 0.004, grip: 0.99, cover: 0.4, name: 'Clear winter' };
  const road = { cover: 0.2, pixels: new Uint8Array(4096) };
  const start = replay.recorder({ track: 'whiteout', cars: [{ vehicle: { index: 0, build: garage.defaults(0) }, tire: 0 }] });
  const snap = (t, recovery = null) => start.sample({ t, day: 1, penalty: 0, checkpoint: 1, weather, road, cars: [car], recovery }, true);
  snap(0);
  start.integrate([car], 0.1, 100 / 36, 'snow');
  car.distance = 98;
  car.yaw = -170;
  car.health = 65;
  car.damage = { engine: 0.34 };
  car.gear = 2;
  car.wheels[0].compression = 0.18;
  const job = {
    target: car,
    phase: 'winch',
    clock: 4,
    truck: { x: 10, z: 20, yaw: 2 },
    wreck: { x: 20, z: 23, yaw: 2 },
    world: { overturned: false },
    plan: { end: 1 },
    size: { long: 2 },
    cable: true
  };
  start.mark(100, 'collision', 'Player hit tree');
  start.mark(100, 'recovery', 'Winching');
  snap(100, job);
  car.recoveryStamp = 1;
  car.distance = 30;
  car.speed = 0;
  snap(200);
  const record = start.end({ status: 'Abandoned' });
  assert(replay.valid(record));
  const read = replay.player(record);
  let frame = read.seek(50);
  assert.equal(frame.cars[0].distance, 58);
  assert.equal(Math.abs(frame.cars[0].yaw), 180);
  assert.equal(frame.cars[0].gear, 3);
  assert(Math.abs(frame.cars[0].wheels[0].compression - 0.15) < 0.00001);
  frame = read.seek(140);
  assert.equal(frame.cars[0].distance, 98, 'Do not interpolate resets across the track');
  assert.equal(frame.recovery.truck.x, 10);
  assert.equal(frame.recovery.cable, true);
  assert(Math.abs(frame.cars[0].damage.engine - 0.34) < 0.00001);
  assert.equal(read.seek(200).recovery, null);
  assert.equal(read.step(80, 1), 100);
  assert.equal(read.step(100, -1), 0);
  assert.equal(record.meta.metrics.average, 100);
  assert.equal(record.meta.metrics.meters, 100 / 36);
  assert.equal(record.events.length, 2);
  console.log('PASS timestamp interpolation, circular angles, cut-safe reset, exact recovery data and telemetry units');
}

async function browser() {
  const b = await launch({ args: browserArgs });
  try {
    const p = await b.newPage({ viewport: { width: 960, height: 600 }, reducedMotion: 'reduce', acceptDownloads: true });
    const errors = [],
      glWarnings = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => {
      if (/INVALID_OPERATION|INVALID_FRAMEBUFFER|Timberline is using its Canvas renderer/.test(m.text())) glWarnings.push(m.text());
    });
    const hook = [
      '  window.qa14={',
      '    tick(s){for(let i=0;i<Math.round(s/STEP);i++)update(STEP);updateHUD();},',
      '    session(laps){',
      "      mode='quick';TOTAL_LAPS=laps;opponents=2;grid=2;selectTrack(0);weatherMode=0;startRace();",
      '      this.tick(3.4);let i=0;',
      "      while(i++<laps*15500&&state==='racing'){",
      '        const d=player.distance,aim=course.bend(d);',
      '        const tangent=course.heading(d+course.ratio*(3+player.speed*.07))-course.heading(d);',
      "        const cap=Math.min(52,Math.max(24,3.6*Math.sqrt((player.surface==='ice'?2.55:3.85)/Math.max(.006,Math.abs(aim)/18))));",
      '        const err=Math.atan2(Math.sin(tangent),Math.cos(tangent))-player.yaw*Math.PI/180-player.x*.80-player.slip*.9-player.yawRate*.13-player.steer*.085;',
      '        keys.right=err>.017;keys.left=err<-.017;keys.gas=player.speed<cap-1;keys.brake=player.speed>cap+5;',
      '        update(STEP);',
      '        if(player.distance>player.nextGate*GATE_SPACING+18)resetOnTrack();',
      '      }',
      "      for(let j=0;j<6000&&state==='classifying';j++)update(STEP);",
      '      return {state,laps:lapTimes.length,rivals:racers.filter(r=>r.finishTime!==undefined).length,',
      '        meters:latestReplay?.meta.metrics.meters,peak:latestReplay?.meta.metrics.top,clips:latestReplay?.events.length};',
      '    },',
      '    recovery(fast){',
      "      mode='quick';startRace();this.tick(3.4);options.fastTow=fast;",
      '      for(const r of racers)r.retired=true;',
      '      Object.assign(player,{distance:480,x:0,speed:0,yaw:0,heading:course.heading(480),health:39});',
      "      damageCar(player,7,{type:'tree',nx:0,nz:-1});requestTow();",
      '      const start=elapsed;',
      '      for(let i=0;i<7000&&player.recoveryRequested;i++)update(STEP);',
      '      const end=elapsed,charge=penalty;keys.gas=true;this.tick(1);keys.gas=false;',
      '      saveAbandonment();',
      '      return {duration:end-start,charge,health:player.health,events:latestReplay.events,time:latestReplay.meta.duration};',
      '    },',
      '    snapshot(){return {elapsed,penalty,d:player.distance,damage:{...player.damage},career:JSON.stringify(career),records:JSON.stringify(records)};},',
      '    library(){return openLibrary();},',
      '    replayPose(){return {mode:studioFrame?.studio.view,target:studioFrame?.player.id,recovery:studioFrame?.recovery?.phase,',
      '      speed:studioFrame?.player.speed,display:studioFrame?.elapsed};},',
      '    async saved(){return replaySystem.list();},',
      '    frameCost(level){',
      '      const gl=sceneCanvas.getContext("webgl"),pixel=new Uint8Array(4);',
      '      const opts={...options,world:level,shadow:level,detail:level,res:level===0?60:80};',
      '      const draw=()=>{scene3D.render({options:opts,now:performance.now(),renderScale:1,day:trackData.daylight[dayMode],conditions:weatherNow,',
      '        player,racers,recovery:null,roadState,state:"racing",motion:false,width:960,height:560,dt:STEP,elapsed,camera:{mode:"chase",x:0,y:0}});',
      '        gl.readPixels(gl.canvas.width>>1,gl.canvas.height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);};',
      '      for(let i=0;i<3;i++)draw();const start=performance.now();for(let i=0;i<12;i++)draw();',
      '      return {ms:(performance.now()-start)/12,error:gl.getError()};',
      '    },',
      '    exerciseLesson(){startAcademy(1);const start=player.distance;keys.gas=true;',
      '      for(let i=0;i<1500&&player.speed<52;i++)update(STEP);keys.gas=false;keys.brake=true;',
      "      for(let i=0;i<1500&&state==='racing';i++)update(STEP);keys.brake=false;",
      '      return {done:academyComplete,meters:(player.distance-start)/course.ratio};',
      '    }',
      '  };',
      '  resize(); setupSavedRace();'
    ].join('\n');
    const source = fs.readFileSync('game.js', 'utf8').replace(loose('  resize(); setupSavedRace();'), hook);
    await p.route('**/game.js', route => route.fulfill({ contentType: 'text/javascript', body: source }));
    await p.goto(pathToFileURL(process.cwd() + '/index.html').href);
    const button = id => p.locator('[data-go="' + id + '"]');
    const action = id => p.locator('[data-studio="' + id + '"]');
    await button('settings').click();
    await button('tab-Co-driver').click();
    assert.equal(await p.locator('[role=tab][aria-selected=true]').textContent(), 'Co-driver');
    assert(await p.locator('[data-toggle=notesVisual]').isVisible());
    await button('tab-Graphics').click();
    assert.equal(await p.locator('[role=tab][aria-selected=true]').count(), 1);
    assert.equal(await p.locator('[role=tabpanel]').getAttribute('aria-label'), 'Graphics');
    assert(await p.locator('[data-option=quality]').isVisible());
    await button('back').click();
    await button('setup').click();
    await button('race').click();
    await p.evaluate(() => qa14.tick(4.35));
    const low = await p.evaluate(() => qa14.frameCost(0)),
      medium = await p.evaluate(() => qa14.frameCost(1));
    assert.equal(low.error, 0);
    assert.equal(medium.error, 0);
    console.log(
      'Chromium software WebGL at 960 × 560, synchronous sample: Low ' + low.ms.toFixed(1) + ' ms, Medium ' + medium.ms.toFixed(1) + ' ms'
    );
    await p.locator('#pause-btn').click();
    const frozen = await p.evaluate(() => qa14.snapshot());
    await button('photo-mode').click();
    await p.locator('[data-rig=pitch]').fill('0.8');
    await p.drawn(20);
    await action('exit').click();
    assert.deepEqual(await p.evaluate(() => qa14.snapshot()), frozen);
    for (const laps of [1, 3]) {
      const result = await p.evaluate(n => qa14.session(n), laps);
      assert.equal(result.state, 'finished', JSON.stringify(result));
      assert.equal(result.laps, laps);
      assert.equal(result.rivals, 2);
      assert(result.meters > 400 * laps && result.peak >= 40 && result.clips > laps * 7, JSON.stringify(result));
    }
    const before = await p.evaluate(() => qa14.snapshot());
    await button('watch-latest').click();
    for (const camera of ['cockpit', 'hood', 'trackside', 'low', 'free', 'director', 'chase']) {
      await action('pop-camera').click();
      await action('view-' + camera).click();
      await p.drawn(6);
      assert(await p.evaluate(() => qa14.replayPose().mode));
    }
    await action('pop-driver').click();
    await action('driver-1').click();
    await p.waitForFunction(() => qa14.replayPose().target === 1);
    await action('pop-more').click();
    await action('frame-next').click();
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => qa14.replayPose().display > 0);
    await action('speed').click();
    assert.equal(await action('speed').innerText(), '2×');
    await action('play').click();
    await p.waitForFunction(() => qa14.replayPose().display > 110);
    await action('play').click();
    await action('pop-more').click();
    await action('photo').click();
    await p.locator('.photo-advanced summary').click();
    if (await p.locator('[data-rig=blur]').count()) await p.locator('[data-rig=blur]').fill('0.6');
    await p.locator('[data-rig=exposure]').fill('0.45');
    await action('tone-3').click();
    const [png] = await Promise.all([p.waitForEvent('download'), action('capture').click()]);
    await png.saveAs(shot('timberline14-test-export.png'));
    const bytes = fs.readFileSync(shot('timberline14-test-export.png'));
    assert.equal(bytes.readUInt32BE(0), 0x89504e47);
    assert(bytes.readUInt32BE(16) > 1400 && bytes.length > 60000);
    await action('exit').click();
    await action('exit').click();
    assert.deepEqual(await p.evaluate(() => qa14.snapshot()), before);
    await button('result-more').click();
    await button('telemetry-latest').click();
    assert.match(await p.locator('.telemetry-stats').textContent(), /Fastest lap/);
    await p.locator('[data-chart]').selectOption('laps');
    assert.match(await p.locator('[data-telemetry-value]').textContent(), /Lap 1/);
    await button('telemetry-back').click();
    console.log(
      'PASS real one- and three-lap races with AI, eight cameras, timeline step, 2x playback, telemetry and a high-resolution PNG with no race mutations'
    );

    const normal = await p.evaluate(() => qa14.recovery(false));
    const fast = await p.evaluate(() => qa14.recovery(true));
    assert.equal(normal.charge, 4000);
    assert.equal(fast.charge, 4000);
    assert.equal(normal.duration, fast.duration);
    assert.equal(normal.health, fast.health);
    const winch = fast.events.find(e => e.type === 'recovery' && e.label.includes('winch'));
    const hit = fast.events.find(e => e.type === 'collision');
    assert(winch && hit, JSON.stringify(fast));
    await p.evaluate(() => qa14.library());
    await button('watch-latest').click();
    const seek = p.locator('[data-replay-seek]');
    const go = async t =>
      seek.evaluate((node, value) => {
        node.value = value;
        node.dispatchEvent(new Event('input', { bubbles: true }));
      }, Math.round(t));
    await go(winch.t + 400);
    await p.waitForFunction(() => qa14.replayPose().recovery === 'winch');
    await go(hit.t - 10);
    await p.waitForFunction(t => qa14.replayPose().display < t && qa14.replayPose().recovery === undefined, hit.t);
    await go(fast.time - 40);
    await p.waitForFunction(() => qa14.replayPose().recovery === undefined);
    await action('exit').click();
    await button('save-replay').click();
    await p.waitForFunction(async () => (await qa14.saved()).some(row => row.key !== 'latest'));
    const saved = (await p.evaluate(() => qa14.saved())).find(e => e.key !== 'latest');
    assert(saved);
    await p.locator('[data-rename="' + saved.key + '"]').fill('Recovery test');
    await button('rename-' + saved.key).click();
    await p.waitForFunction(async key => (await qa14.saved()).some(row => row.key === key && row.title === 'Recovery test'), saved.key);
    await p.reload();
    await button('records').click();
    await button('library').click();
    await p.getByRole('heading', { name: 'Recovery test', exact: true }).waitFor();
    await button('remove-' + saved.key).click();
    await button('delete-replay-confirm').click();
    await p.waitForFunction(async key => !(await qa14.saved()).some(row => row.key === key), saved.key);
    assert(!(await p.evaluate(() => qa14.saved())).some(row => row.key === saved.key));
    const lesson = await p.evaluate(() => qa14.exerciseLesson());
    assert(lesson.done && lesson.meters > 12 && lesson.meters < 200, JSON.stringify(lesson));
    console.log(
      'PASS collision and recovery seeks, equal recovery penalties, save/reload/rename/delete, abandonment, settings and a complete braking lesson'
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(glWarnings, []);
  } finally {
    await b.close();
  }
}
logic();
if (!process.argv.includes('--logic'))
  browser().catch(e => {
    console.error(e);
    process.exitCode = 1;
  });
