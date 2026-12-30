const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const modules = require('./support/modules.cjs');
const { pathToFileURL } = require('node:url');

function weatherTest() {
  const context = { window: {} };
  for (const name of ['rally-weather', 'rally-tracks', 'rally-physics']) {
    Object.assign(context.window, modules(name + '.js'));
  }
  const { rallyWeather, rallyTracks, timberlinePhysics } = context.window;
  for (const course of rallyTracks.courses) {
    const seed = rallyWeather.seedFor(course.id);
    for (let i = 0; i < 8; i++) {
      const t = 28000 * i;
      const a = rallyTracks.conditions(5, t - 1, {}, seed),
        b = rallyTracks.conditions(5, t + 1, {}, seed);
      assert(Math.abs(a.grip - b.grip) < 0.0001);
      assert.deepEqual(b, rallyTracks.conditions(5, t + 1, {}, seed));
    }
    const road = rallyWeather.create(course);
    road.advance(rallyTracks.weather[3], 90000);
    assert(road.cover > 0.5 && road.pixels.length === 4096);
    const car = { x: 0, yaw: 0, distance: course.length * 0.03 };
    const fresh = timberlinePhysics.sampleRoad(car, course, road).samples[0].roadGrip;
    for (let i = -12; i < 13; i++) road.stamp(car.distance + i * course.ratio, -0.865, 38, 0.25);
    const packed = timberlinePhysics.sampleRoad(car, course, road).samples[0].roadGrip;
    assert(packed > fresh + 0.05 && road.revision > 0, course.name);
    const uniform = timberlinePhysics.sampleRoad(car, course, road, 'ice').samples;
    assert(uniform.every(sample => sample.surface === 'ice' && sample.roadGrip === 1));
    road.advance(rallyTracks.weather[0], 340000);
    assert(road.cover < 0.11);
  }
  console.log('PASS deterministic, continuous weather, snow accumulation, compacted grip and controlled ice on all five tracks');
}

async function browserTest() {
  const browser = await launch({ args: browserArgs });
  try {
    const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, reducedMotion: 'reduce' });
    const errors = [],
      warnings = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (/Canvas renderer|WebGL.*(INVALID|ERROR)/i.test(msg.text())) warnings.push(msg.text());
    });
    await page.addInitScript(() => {
      const original = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback =>
        original(t => {
          if (!window.qaHold) callback(t);
        });
    });
    const source = fs.readFileSync('game.js', 'utf8').replace(
      loose('  resize(); setupSavedRace();'),
      `
    window.qa12={
      tick(seconds){for(let i=0;i<Math.round(seconds/STEP);i++)update(STEP);updateHUD();},
      place(f){player.distance=course.length*f;player.x=0;player.yaw=0;player.heading=scene3D.heading(player.distance);},
      capture(index,weather,day,f,quality=2,mode='chase',high=false,iterations=1,screenshot=false){
        selectTrack(index);weatherMode=weather;dayMode=day;
        state='racing';this.place(f);player.speed=95;
        const gl=sceneCanvas.getContext('webgl');
        const conditions=changeWeather();
        const data=new Uint8Array(4);
        const start=performance.now();
        for(let i=0;i<iterations;i++){
          const ok=scene3D.render({options:{...options,world:quality,detail:quality,shadow:quality,highBeam:high},
            now:performance.now()+i*120,renderScale:quality===0?.60:1,day:trackData.daylight[day],conditions,
            player,racers,recovery:null,roadState,testSurface,testActive,state,motion:false,width:960,height:560,
            dt:STEP,elapsed,camera:{mode,x:0,y:0},steering:0});
          if(!ok)throw Error('WebGL renderer did not run');
          if(iterations>1)gl.readPixels(Math.floor(gl.canvas.width*.52),Math.floor(gl.canvas.height*.55),1,1,gl.RGBA,gl.UNSIGNED_BYTE,data);
        }
        gl.finish();
        const ms=(performance.now()-start)/iterations;
        const values=[];
        for(let y=.18;y<=.83;y+=.055)for(let x=.13;x<=.89;x+=.051){
          gl.readPixels(Math.floor(x*gl.canvas.width),Math.floor(y*gl.canvas.height),1,1,gl.RGBA,gl.UNSIGNED_BYTE,data);
          if(data[3])values.push((data[0]+data[1]+data[2])/3);
        }
        const pose=scene3D.playerScreen();
        return {ms,values,glError:gl.getError(),pose,screenshot:screenshot?sceneCanvas.toDataURL('image/png'):null};
      },
      tow(useFast){
        options.fastTow=useFast;mode='quick';startRace();this.tick(3.5);
        for(const rival of racers)rival.retired=true;
        const at=480;
        Object.assign(player,{distance:at,x:0,heading:scene3D.heading(at),health:39,speed:0,yaw:0});
        player.damage.engine=.31;
        requestTow();const started=elapsed,phases=new Set();
        let condensed=false;
        for(let i=0;i<9000&&player.recoveryRequested;i++){
          update(STEP);
          if(recovery){phases.add(recovery.phase);condensed||=recovery.condensed;}
        }
        return {seconds:(elapsed-started)/1000,penalty,health:player.health,engine:player.damage.engine,
          at:player.distance,condensed,phases:[...phases]};
      },
      lane(){
        let blocked=false,overrun=false;
        for(const f of [.049,.075,.137,.51,.787]){
          this.place(f);
          player.heading+=Math.PI*.5;
          for(let step=0;step<65;step++){
            const move=scene3D.movePlayer(player,0,course.ratio*.52);
            if(move.x*5>course.width(move.distance)+.8)overrun=true;
            blocked||=Boolean(move.impact?.id?.startsWith('fence-'));
            Object.assign(player,move);
            if(move.impact&&move.impact.type!=='snowbank')break;
          }
          if(blocked&&overrun)break;
        }
        return {blocked,overrun};
      },
      weatherClock(){return {weatherMode,dayMode,testSurface,state,surface:player.surface,testRun,grip:player.grip};},
      controls(seconds,key){
        keys[key]=true;
        for(let i=0;i<Math.round(seconds/STEP);i++){
          player.x=0;player.yaw=0;player.heading=scene3D.heading(player.distance);update(STEP);
          if(key==='brake'&&testRun?.stop!==null)break;
        }
        keys[key]=false;updateHUD();
      }
    };
    resize(); setupSavedRace();`
    );
    await page.route('**/game.js', route => route.fulfill({ contentType: 'text/javascript', body: source }));
    await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
    await page.evaluate(() => (window.qaHold = true));
    const scores = [];
    const captures = [0.22, 0.082, 0.16, 0.27, 0.021];
    for (let index = 0; index < 5; index++) {
      const variants = [];
      for (const [weather, day] of [
        [0, 1],
        [2, 1],
        [3, 1],
        [4, 1],
        [1, 3]
      ]) {
        const result = await page.evaluate(args => qa12.capture(...args), [index, weather, day, captures[index]]);
        const contrast = Math.max(...result.values) - Math.min(...result.values);
        assert.equal(result.glError, 0);
        assert(result.values.length > 140 && contrast > 18, JSON.stringify({ index, weather, day, contrast }));
        assert(result.pose.y > 140 && result.pose.y < 464 && result.pose.spread > 28);
        variants.push(Math.round(result.values.reduce((a, b) => a + b) / result.values.length));
      }
      assert.notEqual(variants[0], variants[4]);
      scores.push(variants);
      if (process.argv.includes('--screenshots')) {
        const photo = await page.evaluate(
          args => qa12.capture(...args),
          [index, 0, index === 4 ? 3 : 1, captures[index], 2, 'chase', false, 1, true]
        );
        fs.writeFileSync(shot('timberline12-track-') + index + '.png', Buffer.from(photo.screenshot.split(',')[1], 'base64'));
      }
      const lane = await page.evaluate(() => qa12.lane());
      assert(lane.blocked && lane.overrun, JSON.stringify({ index, lane }));
    }
    console.log('PASS 25 WebGL scenes, chase framing and five field barriers. Mean luminance by condition:', scores);
    const low = await page.evaluate(() => qa12.capture(1, 2, 1, 0.073, 0, 'chase', false, 15));
    const high = await page.evaluate(() => qa12.capture(1, 2, 1, 0.073, 2, 'chase', false, 15));
    assert.equal(low.glError, 0);
    assert.equal(high.glError, 0);
    console.log('WebGL render plus synchronous pixel read, low/high:', low.ms.toFixed(1), high.ms.toFixed(1), 'ms');
    const normal = await page.evaluate(() => {
      qa12.capture(0, 0, 1, 0);
      return qa12.tow(false);
    });
    const fast = await page.evaluate(() => qa12.tow(true));
    for (const run of [normal, fast]) {
      assert(run.phases.includes('winch') && run.phases.includes('depart'), JSON.stringify(run));
      assert(run.seconds < 32 && run.seconds > 12, JSON.stringify(run));
      assert(run.at <= 480);
      assert.equal(run.penalty, 4000);
      assert.equal(run.health, 39);
      assert.equal(run.engine, 0.31);
    }
    assert.equal(normal.seconds, fast.seconds);
    assert(!normal.condensed && fast.condensed);
    console.log('PASS physical recovery and equal condensed timing:', normal.seconds.toFixed(2), 's');
    await page.reload();
    const click = id => page.locator('[data-go="' + id + '"]').click();
    await click('garage');
    await click('test-settings');
    await page.selectOption('[data-option=test-material]', '4');
    await page.selectOption('[data-option=test-weather]', '2');
    await page.selectOption('[data-option=test-day]', '4');
    await click('test-start');
    await page.evaluate(() => qa12.controls(10, 'gas'));
    await page.evaluate(() => qa12.controls(15, 'brake'));
    const test = await page.evaluate(() => qa12.weatherClock());
    assert.equal(test.testSurface, 'ice');
    assert.equal(test.surface, 'ice');
    assert.equal(test.weatherMode, 2);
    assert.equal(test.dayMode, 4);
    assert(test.testRun.acceleration > 0 && test.testRun.stop > 0, JSON.stringify(test.testRun));
    assert.match(await page.locator('#test-result-conditions').textContent(), /Black ice · Heavy snowfall · Blue twilight/);
    const beam = page.locator('#beam-btn');
    await beam.click();
    assert.equal(await beam.getAttribute('aria-pressed'), 'true');
    console.log('PASS controlled Black Ice test, acceleration/braking telemetry and high beam toggle');
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings, []);
  } finally {
    await browser.close();
  }
}
weatherTest();
if (!process.argv.includes('--logic'))
  browserTest().catch(e => {
    console.error(e);
    process.exitCode = 1;
  });
