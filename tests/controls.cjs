const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

async function browser() {
  const browser = await launch({ args: browserArgs });
  try {
    const p = await browser.newPage({ hasTouch: true, viewport: { width: 820, height: 430 }, reducedMotion: 'reduce' });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.addInitScript(() => {
      window.mockPad = {
        index: 0,
        mapping: 'standard',
        connected: true,
        axes: [0],
        buttons: Array.from({ length: 16 }, () => ({ value: 0 }))
      };
      Object.defineProperty(navigator, 'getGamepads', { value: () => (mockPad.connected ? [mockPad] : []) });
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl' ? null : original.call(this, type, ...args);
      };
    });
    const game = fs
      .readFileSync('game.js', 'utf8')
      .replace(
        loose('    const cache=new Map();'),
        `
      if(window.boxTow)environment.push(...Array.from({length:12},(_,i)=>({...winch.offset({...wreck,yaw:i*Math.PI/6},0,2.75),radius:.7})));
      const cache=new Map();`
      )
      .replace(
        loose('  resize(); setupSavedRace();'),
        `window.qa10={
      tick(seconds){for(let i=0;i<Math.round(seconds/STEP);i++)update(STEP);updateHUD();},
      input(){pollController();},
      get status(){return {mode,state,screen,speed:player.speed,throttle:player.throttle,brake:player.brake,
        gasPedal:player.gasPedal,brakePedal:player.brakePedal,steer:player.steer,gear:player.gear,camera:camera.mode,
        health:player.health,engine:player.damage.engine,penalty,device:inputDevice,keys,wheel:wheelInput?.steer,
        academy:academyRun?.index,scale:renderScale};},
      set(values){Object.assign(player,values);},
      goHome(){state='menu';academyRun=null;mode='quick';setupSavedRace();resetRace();show('home');},
      stepToGate(){const d=player.nextGate*GATE_SPACING;Object.assign(player,{distance:d+.1,x:0,speed:35,yaw:0,heading:course.heading(d)});
        checkGate(d-.5);update(STEP);},
      recover(){window.boxTow=true;Object.assign(player,{distance:470,x:1.15,health:41,speed:0});
        player.damage.engine=.35;requestTow();},
      slow(){let now=performance.now();for(let i=0;i<130;i++){now+=44;tuneResolution(now,44);}},
      damageCar(){damageCar(player,30,{nx:0,nz:-1,type:'tree'});}
    };
    resize(); setupSavedRace();`
      );
    await p.route('**/game.js', route => route.fulfill({ contentType: 'text/javascript', body: game }));
    const url = pathToFileURL(process.cwd() + '/index.html').href;
    const click = id => p.locator(`[data-go="${id}"]`).click();
    const info = () => p.evaluate(() => qa10.status);
    const tick = s => p.evaluate(s => qa10.tick(s), s);
    const button = (index, value) =>
      p.evaluate(
        ([i, n]) => {
          mockPad.buttons[i].value = n;
          qa10.input();
        },
        [index, value]
      );
    const home = () => p.evaluate(() => qa10.goHome());
    await p.goto(url);
    await click('modes');
    await click('academy');
    assert.equal(await p.locator('.academy-grid article').count(), 8);
    await click('lesson-0');
    await p.keyboard.down('w');
    await tick(1.9);
    await p.keyboard.up('w');
    assert((await info()).speed > 30);
    await p.evaluate(() => {
      qa10.set({ distance: 530, x: 0, yaw: 0, speed: 35 });
      qa10.tick(0.04);
    });
    if ((await info()).state !== 'finished')
      await p.evaluate(() => {
        qa10.set({ distance: 540, x: 0, yaw: 0, speed: 36 });
        qa10.tick(0.1);
      });
    assert.match(await p.locator('#academy-coach').textContent(), /First drive/);
    await p.keyboard.press('Escape');
    await click('academy-skip');
    assert.equal((await info()).academy, 1);
    await p.keyboard.press('Escape');
    await click('race');
    assert.equal((await info()).academy, 1);
    await p.keyboard.press('Escape');
    await click('academy-exit');
    await click('lesson-5');
    await tick(0.08);
    await button(7, 0);
    await button(7, 0.47);
    await tick(0.5);
    let car = await info();
    assert.equal(car.device, 'controller');
    assert(car.throttle > 0.3 && car.throttle < 0.5, JSON.stringify(car));
    assert(car.gasPedal > 0.3 && car.gasPedal < 0.5);
    await p.evaluate(() => {
      mockPad.axes[0] = 0.54;
      qa10.input();
    });
    await tick(0.19);
    assert((await info()).steer > 0.15 && (await info()).steer < 0.7);
    await p.evaluate(() => {
      mockPad.axes[0] = 0;
      qa10.input();
    });
    await button(5, 1);
    await tick(0.3);
    assert.equal((await info()).gear, 2);
    await button(5, 0);
    await button(7, 0);
    await button(6, 0.6);
    await tick(0.12);
    car = await info();
    assert(car.brakePedal > 0.35 && car.brakePedal < 0.7);
    await button(6, 0);
    await button(9, 1);
    assert.equal((await info()).state, 'paused');
    await button(9, 0);
    await button(9, 1);
    assert.equal((await info()).state, 'racing');
    await button(9, 0);
    await button(7, 0.8);
    await p.evaluate(() => {
      mockPad.connected = false;
      qa10.input();
    });
    await tick(0.05);
    assert.equal((await info()).throttle, 0);
    assert.equal((await info()).device, 'keyboard');
    await home();
    await click('modes');
    await click('academy');
    await click('lesson-6');
    await p.keyboard.press('r');
    assert.equal((await info()).health, 44);
    assert((await info()).engine > 0.3);
    await p.keyboard.down('w');
    await tick(1.1);
    await p.keyboard.up('w');
    assert.equal((await info()).screen, 'academy-result');
    await click('lesson-7');
    await p.evaluate(() => {
      for (let i = 0; i < 3; i++) qa10.stepToGate();
    });
    assert.equal((await info()).screen, 'academy-result');
    console.log(
      'PASS academy navigation, actual driving, manual shifts, analog pedal feedback, pad pause and disconnect, recovery and checkpoints'
    );

    await home();
    await click('settings');
    await click('tab-Controls');
    await p.locator('[data-toggle=touchWheel]').check();
    await p.locator('[data-option=touchMode]').selectOption('1');
    await click('tab-Accessibility');
    await p.locator('[data-toggle=highContrast]').check();
    await p.locator('[data-toggle=colorSafe]').check();
    await p.locator('[data-toggle=reduced]').check();
    await p.locator('[data-range=textSize]').press('End');
    await click('back');
    await click('setup');
    await click('race');
    await tick(3.4);
    const cdp = await p.context().newCDPSession(p);
    const point = async (selector, id) => {
      const box = await p.locator(selector).boundingBox();
      assert(box && box.y >= 0 && box.y + box.height <= 430);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2, id };
    };
    const gas = await point('[data-key=gas]', 1),
      wheel = await point('#touch-wheel', 2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas, wheel] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [gas, { ...wheel, x: wheel.x + 32 }] });
    await tick(0.3);
    car = await info();
    assert(car.keys.gas && car.device === 'touch' && car.steer > 0.12);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await tick(0.2);
    assert(!(await info()).keys.gas);
    await p.evaluate(() => qa10.recover());
    await tick(3);
    car = await info();
    assert.equal(car.health, 41);
    assert.equal(car.engine, 0.35);
    assert.equal(car.penalty, 4000);
    await tick(2);
    assert.equal((await info()).penalty, 4000);
    await p.evaluate(() => qa10.slow());
    assert((await info()).scale < 1);
    await home();
    await p.evaluate(async () => {
      const { rallyCareer } = await import('/rally-career.js');
      const state = rallyCareer.validate(null);
      state.version = 1;
      state.tc = 3200;
      state.xp = 970;
      state.profile.name = 'Build Nine Driver';
      state.service.cars[0].health = 63;
      state.service.cars[0].condition.engine = 0.5;
      localStorage.setItem('timberline.career', JSON.stringify(state));
    });
    await p.reload();
    assert.equal(await p.locator('html').getAttribute('data-contrast'), 'high');
    assert.equal(await p.locator('html').getAttribute('data-palette'), 'accessible');
    await click('career');
    assert.match(await p.locator('.career-header').innerText(), /Build Nine Driver/);
    await click('career-tab:service');
    const list = p.locator('.service-scroll'),
      footer = p.locator('.career-sticky');
    assert(await list.evaluate(el => el.scrollHeight > el.clientHeight));
    assert((await list.boundingBox()).y + (await list.boundingBox()).height <= (await footer.boundingBox()).y + 1);
    await p.screenshot({ path: shot('timberline10-service.jpg') });
    await click('career-repair:engine');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('timberline.career')).version), 2);
    await click('home');
    await click('settings');
    await click('tab-Save Data');
    const [download] = await Promise.all([p.waitForEvent('download'), click('export-save')]);
    assert.equal(download.suggestedFilename(), 'timberline-save.json');
    const file = await download.path();
    await p.locator('#save-import').setInputFiles(file);
    // The game reloads itself after an import; the menu follows the loading screen.
    await click('apply-import');
    await p.waitForFunction(() => document.documentElement.dataset.ready === 'yes' && document.querySelector('[data-go=career]'));
    assert(await p.locator('[data-go=career]').isVisible());
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('timberline.career')));
    assert.equal(saved.profile.name, 'Build Nine Driver');
    assert.equal(saved.xp, 970);
    assert.deepEqual(errors, []);
    console.log(
      'PASS simultaneous landscape touch, automatic transmission, accessibility persistence, blocked tow fallback, adaptive resolution and save export/import'
    );
  } finally {
    await browser.close();
  }
}

browser().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
