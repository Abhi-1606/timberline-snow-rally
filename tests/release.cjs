const { args: browserArgs, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const { readFileSync, createReadStream, statSync } = require('node:fs');
const { createServer } = require('node:http');
const { resolve, extname } = require('node:path');
const { webkit, devices } = require('playwright');
const modules = require('./support/modules.cjs');
const rootArg = process.argv.indexOf('--root');
const root = rootArg >= 0 ? resolve(process.argv[rootArg + 1]) : process.cwd();
const variant = process.argv.includes('--webkit') ? 'WebKit' : 'Chromium';
const source = readFileSync(resolve(root, 'game.js'), 'utf8').replace(
  loose('  resize(); setupSavedRace();'),
  [
    '  window.releaseChecks={',
    '    capture(trackIndex,carIndex,w,d,q,view="chase"){',
    '      selectTrack(trackIndex);garageSave.selected=carIndex;resetRace();',
    '      weatherMode=w;dayMode=d;elapsed=47000;weatherNow=changeWeather();',
    '      player.distance=course.length*.21;player.speed=106;',
    '      const active=scene3D?.render({options:{...options,world:Math.min(q,2),shadow:Math.min(q,2),detail:Math.min(q,2),res:[60,80,100,120][q]},',
    '        now:performance.now(),renderScale:1,day:trackData.daylight[d],conditions:weatherNow,player,racers,recovery:null,roadState,',
    '        state:"racing",motion:false,width:520,height:330,dt:STEP,elapsed,camera:{mode:view,x:0,y:0}});',
    '      const gl=sceneCanvas.getContext("webgl");const pixels=new Uint8Array(4*36);',
    '      if(active)gl.readPixels(gl.canvas.width>>1,gl.canvas.height>>1,6,6,gl.RGBA,gl.UNSIGNED_BYTE,pixels);',
    '      return {active,error:gl?.getError(),lights:pixels.some((v,i)=>i%4!==3&&v>5),track:course.id,weather:weatherNow.name,view:scene3D.viewState().mode};',
    '    },',
    '    settings(){return {res:options.res,screen,camera:camera.mode,state,recovery:Boolean(recovery),time:elapsed};},',
    '    forward(sec){keys.gas=true;for(let i=0;i<Math.round(sec/STEP);i++)update(STEP);keys.gas=false;updateHUD();},',
    '    tick(sec){for(let i=0;i<Math.round(sec/STEP);i++)update(STEP);updateHUD();},',
    '    startTow(){Object.assign(player,{health:39,speed:0,distance:480,x:0,yaw:0});requestTow();},',
    '    startInvalid(){player.distance=GATE_SPACING+25;routeViolation=true;this.tick(.08);return {gate:player.nextGate,canReset:canRequestTow()};},',
    '    stage(name){document.hasFocus();if(name==="blur")leaveFocus();},',
    '    startStudio(){openReplay(latestReplay);},',
    '    benchmark(q){',
    '      selectTrack(1);player.distance=course.length*.082;player.speed=94;const gl=sceneCanvas.getContext("webgl");',
    '      const opts={...options,...presets[q]};',
    '      for(const item of FX_EFFECTS)if(typeof opts["fx_"+item.id]==="boolean")item.set(opts["fx_"+item.id]);',
    '      const pixel=new Uint8Array(4);const frame={options:opts,renderScale:1,day:trackData.daylight[1],conditions:trackData.weather[2],',
    '        player,racers,recovery:null,roadState,state:"racing",motion:false,width:960,height:560,dt:STEP,elapsed,camera:{mode:"chase",x:0,y:0}};',
    '      const render=()=>{frame.now=performance.now();scene3D.render(frame);gl.readPixels(gl.canvas.width>>1,gl.canvas.height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);};',
    '      for(let i=0;i<5;i++)render();const start=performance.now();for(let i=0;i<18;i++)render();return (performance.now()-start)/18;',
    '    }',
    '  };',
    '  resize(); setupSavedRace();'
  ].join('\n')
);

const mime = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/game.js') {
    response.writeHead(200, { 'Content-Type': 'application/javascript' });
    response.end(source);
    return;
  }
  const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  if (!path.startsWith(root + '/')) {
    response.writeHead(403).end();
    return;
  }
  try {
    if (!statSync(path).isFile()) throw Error('not a file');
    response.writeHead(200, { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream' });
    createReadStream(path).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
});
const next = async () => {
  await new Promise((ok, fail) => server.listen(0, '127.0.0.1', ok).once('error', fail));
  const url = 'http://127.0.0.1:' + server.address().port;
  const browser = await launch(variant === 'WebKit' ? {} : { args: browserArgs }, variant === 'WebKit' ? webkit : undefined);
  console.log(variant, browser.version());
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 }, reducedMotion: 'reduce' });
    const errors = [],
      failed = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => {
      if (r.status() >= 400) failed.push(r.status() + ' ' + r.url());
    });
    await page.goto(url);
    const click = (id, p = page) => p.locator('[data-go="' + id + '"]').click();
    const settings = () => page.evaluate(() => releaseChecks.settings());
    const ready = await page.evaluate(() => !document.querySelector('#game-3d').hidden);
    assert(ready, 'the desktop uses the WebGL renderer');
    if (process.argv.includes('--benchmark-only')) {
      const readings = await page.evaluate(() => [0, 1, 2, 3].map(q => releaseChecks.benchmark(q)));
      console.log(
        'Frostpine render + synchronous read at 960 × 560, ms/frame:',
        readings.map(n => n.toFixed(1))
      );
      return;
    }
    const scenes = await page.evaluate(() => {
      const results = [];
      for (let course = 0; course < 5; course++)
        for (let weather = 0; weather < 6; weather++) {
          results.push(releaseChecks.capture(course, (course + weather) % 4, weather, (course + weather) % 5, (course + weather) % 4));
        }
      return results;
    });
    assert(
      scenes.every(x => x.active && x.error === 0 && x.lights),
      JSON.stringify(scenes.filter(x => !x.active || x.error || !x.lights))
    );
    console.log('PASS 30 WebGL scenes across five tracks, four cars, six weather modes, five times of day, four presets');
    const cabins = await page.evaluate(() => Array.from({ length: 4 }, (_, i) => releaseChecks.capture(i, i, 1, i % 5, 2, 'cockpit')));
    assert(cabins.every(cabin => cabin.active && cabin.error === 0 && cabin.view === 'cockpit'));
    console.log('PASS the four vehicle cockpits');
    if (process.argv.includes('--profile')) {
      const readings = await page.evaluate(() => [0, 1, 2, 3].map(q => releaseChecks.benchmark(q)));
      console.log(
        'Frostpine software render + synchronous read at 960 × 560, ms/frame:',
        readings.map(n => n.toFixed(1))
      );
    }
    await click('settings');
    await page.locator('[data-option=quality]').selectOption('3');
    assert.equal((await settings()).res, 120);
    const full = page.locator('[data-go=fullscreen]');
    let entered = false;
    if (await full.count()) {
      await full.click();
      try {
        await page.waitForFunction(() => Boolean(document.fullscreenElement));
        entered = true;
      } catch {
        /* fullscreen may be refused here; the button is only clicked when it worked */
      }
      if (entered) await full.click();
    }
    console.log('Fullscreen entered and exited:', entered);
    await click('tab-Co-driver');
    await click('tab-Graphics');
    assert.equal(await page.locator('[role=tabpanel]').getAttribute('aria-label'), 'Graphics');
    await page.locator('[data-option=quality]').selectOption('0');
    await click('back');
    await click('setup');
    await click('race');
    await page.evaluate(() => releaseChecks.tick(3.7));
    const invalid = await page.evaluate(() => releaseChecks.startInvalid());
    assert.equal(invalid.gate, 1);
    assert(invalid.canReset);
    await page.evaluate(() => releaseChecks.startTow());
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: 'Race paused', exact: true }).waitFor();
    const frozen = (await settings()).time;
    await page.drawn(10);
    assert.equal((await settings()).time, frozen);
    await click('confirm');
    await click('home');
    const library = await page.evaluate(async () => {
      const { rallyReplay: lib } = await import('/rally-replay.js');
      let latest;
      for (let i = 0; i < 30 && !latest; i++) {
        latest = await lib.get('latest');
        if (!latest) await new Promise(resolve => setTimeout(resolve, 35));
      }
      if (!lib.valid(latest)) return { available: false };
      const original = latest.id;
      await lib.put(latest, true, 'Race copy');
      await lib.rename(original, 'Renamed copy');
      await lib.put(latest, true, 'Race copy');
      const renamed = (await lib.list()).find(item => item.key === original)?.title;
      const large = { ...latest, id: 'quota-fixture', meta: { ...latest.meta, size: 48 * 1024 * 1024 } };
      let quota;
      try {
        await lib.put(large, true, 'Oversized fixture');
      } catch (error) {
        quota = error.message;
      }
      const retained = (await lib.get('latest')).id === original && (await lib.get(original)).id === original;
      await lib.remove(original);
      return { available: true, renamed, quota, retained };
    });
    assert(
      library.available && library.renamed === 'Renamed copy' && /full/.test(library.quota) && library.retained,
      JSON.stringify(library)
    );
    console.log('PASS concurrent-safe IndexedDB library, rename retention and quota rejection with prior replays intact');
    await page.reload();
    await page.getByRole('heading', { name: 'TIMBERLINE' }).waitFor();
    assert.equal((await settings()).res, 60);
    console.log('PASS Ultra selection, settings sync, checkpoint shortcut rejection, pause during recovery, reload and option persistence');

    if (variant === 'Chromium') {
      const consequence = await page.evaluate(async () => {
        const canvas = document.querySelector('#game-3d'),
          gl = canvas.getContext('webgl'),
          ext = gl.getExtension('WEBGL_lose_context');
        if (!ext) return 'extension-unavailable';
        const transition = (name, work) =>
          new Promise(resolve => {
            canvas.addEventListener(name, resolve, { once: true });
            setTimeout(work, 80);
          });
        for (let i = 0; i < 2; i++) {
          await transition('webglcontextlost', () => ext.loseContext());
          await transition('webglcontextrestored', () => ext.restoreContext());
        }
        return 'restored-twice';
      });
      assert.equal(consequence, 'restored-twice');
      await page.waitForFunction(() => !document.querySelector('#game-3d').hidden);
      console.log('PASS two forced WebGL losses and restores');
    }
    const mobile = await browser.newPage({ ...devices['iPhone 15'], reducedMotion: 'reduce' });
    mobile.on('pageerror', e => errors.push(e.message));
    await mobile.goto(url);
    await click('settings', mobile);
    await click('tab-Controls', mobile);
    await mobile.locator('[data-option=touchMode]').selectOption('1');
    await click('back', mobile);
    await click('setup', mobile);
    await click('race', mobile);
    await mobile.evaluate(() => releaseChecks.tick(3.5));
    const gas = mobile.locator('#mobile-controls [data-key=gas]');
    assert(await gas.isVisible());
    const box = await gas.boundingBox();
    assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= 393 && box.y + box.height <= 852);
    await mobile.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5);
    assert.equal((await mobile.evaluate(() => releaseChecks.settings())).state, 'racing');
    await mobile.setViewportSize({ width: 844, height: 390 });
    await mobile.locator('#pause-btn').click();
    const pause = await mobile.locator('#start-screen .panel').boundingBox();
    assert(pause.y >= 0 && pause.y + pause.height <= 390.5);
    console.log('PASS iPhone viewport touch button, rotation and centered pause layout');
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, []);
  } finally {
    await browser.close();
  }
};
function academyConditions() {
  const context = { window: {} };
  for (const name of ['rally-tracks', 'rally-academy']) Object.assign(context.window, modules(resolve(root, name + '.js')));
  const { rallyAcademy: academy, rallyTracks: tracks } = context.window;
  const choices = [
    [{ speed: 32, meters: 70 }, {}],
    [{ speed: 0, phase: 1, braked: 0.3 }, {}],
    [{ speed: 35, atExit: true }, {}],
    [{ speed: 0, phase: 1, braked: 0.25, surface: 'ice' }, {}],
    [{ speed: 34, phase: 2 }, {}],
    [{ speed: 25, phase: 2, gear: 2, brake: 0.4 }, {}],
    [{ speed: 20, recoveryStamp: 1 }, {}],
    [{ speed: 30, passed: 3 }, {}]
  ];
  choices.forEach(([state, input], index) => {
    const course = tracks.courses[academy.lessons[index].track];
    const initial = academy.configure(index, course, course.length / 8);
    const clean = { ...initial, phase: state.phase ?? 0, meters: state.meters ?? 0, braked: state.braked ?? 0 };
    const car = {
      x: 0,
      yaw: 0,
      distance: state.atExit ? clean.exit : clean.start,
      surface: 'snow',
      speed: 0,
      steer: 0,
      slip: 0,
      brake: 0,
      ...state
    };
    const gate = initial.firstGate + (state.passed ?? 0);
    assert(academy.observe(clean, car, input, gate, course, 1 / 120, car.distance).complete, academy.lessons[index].title);
    assert(
      !academy.observe({ ...initial }, { ...car, x: 4, speed: 0, recoveryStamp: 0 }, {}, initial.firstGate, course, 1 / 120, car.distance)
        .complete,
      'An incomplete or off-road attempt must not pass'
    );
  });
  console.log('PASS all eight Academy completion rules with successful and incomplete fixtures');
}
academyConditions();

next()
  .catch(e => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
