const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await launch({ args: browserArgs });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', message => {
      if (/feedback loop|INVALID_FRAMEBUFFER|GL_INVALID_OPERATION/.test(message.text())) errors.push(message.text());
    });
    await p.route('**/game.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs
          .readFileSync('game.js', 'utf8')
          .replace(
            loose('  resize(); setupSavedRace();'),
            `window.qa08={
      tick(seconds){for(let i=0;i<Math.round(seconds/STEP);i++)update(STEP);updateHUD();},
      info(){return {vehicle:player.vehicle.index,damage:player.damage,health:player.health,
        frost:player.frost,dirt:player.dirt,rain:player.rain,wiperCycle:player.wiperCycle,mode,state,elapsed,penalty,nextGate:player.nextGate,lapValid,screen,assistance,wiperSweeps:window.wiperSweeps??0}},
      impact(amount,contact){damageCar(player,amount,contact);updateHUD();},
      condition(){player.frost=.55;},
      dirty(){player.dirt=.6;player.rain=.5;return this.info();},
      reflections(on){options.fx_reflection=on;apply();},
      set(o){Object.assign(options,o);},
      view:()=>scene3D.viewState(),
      finish(){finishRace();},
      wreck(){Object.assign(player,{distance:490,x:1.06,yaw:0,heading:course.heading(490),speed:0,health:38});
        requestTow();return this.info();},
      waitTow(){for(let i=0;i<7800&&recovery?.phase!=='blocked';i++){update(STEP);if(!player.recoveryRequested)break;}
        return {...this.info(),phase:recovery?.phase};}
    };
    resize(); setupSavedRace();`
          )
          .replace(loose('player.frost *= 0.19;'), 'player.frost *= 0.19; window.wiperSweeps = (window.wiperSweeps ?? 0) + 1;')
      })
    );
    await p.route('**/timberline-3d.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs
          .readFileSync('timberline-3d.js', 'utf8')
          .replace(loose('    mirrorTime=now;'), '    mirrorTime=now;window.mirrorFrames=(window.mirrorFrames||0)+1;')
          .replace(
            loose('      gl.uniform1i(uniforms.Mirror, 2);'),
            '      gl.uniform1i(uniforms.Mirror, 2);window.mirrorGlass=(window.mirrorGlass||0)+1;'
          )
          .replace(
            loose('    gl.viewport(0,0,w,h);\n    gl.uniform3fv(uniforms.Eye,eye);'),
            '    gl.viewport(0,0,w,h);\n    window.mirrorGLError=gl.getError();gl.uniform3fv(uniforms.Eye,eye);'
          )
          .replace(
            loose('    draw(cockpit.body, position, right, vertical, forward);'),
            '    draw(cockpit.body, position, right, vertical, forward);window.interiorCar=index;'
          )
          .replace(
            loose("if (mode === 'cockpit' && frame.options.cockpitArms === false) return;"),
            "window.armsShown = !(mode === 'cockpit' && frame.options.cockpitArms === false); if (!window.armsShown) return;"
          )
          .replace(
            loose('[damage.engine > 0.38, damage.brakes > 0.38, damage.tires > 0.38, damage.glass > 0.5]'),
            '(window.damageLights = [damage.engine > 0.38, damage.brakes > 0.38, damage.tires > 0.38, damage.glass > 0.5])'
          )
      })
    );
    const click = id => p.locator('[data-go="' + id + '"]').click();
    const select = (id, value) => p.locator('[data-option="' + id + '"]').selectOption({ value: String(value) });
    const tick = seconds => p.evaluate(seconds => qa08.tick(seconds), seconds);
    const info = () => p.evaluate(() => qa08.info());
    const url = 'file://' + process.cwd() + '/index.html';
    await p.goto(url);
    await click('settings');
    await click('tab-Gameplay');
    await select('wipers', 2);
    await click('back');
    await click('setup');
    await select('laps', 2);
    await select('opponents', 3);
    await select('weather', 1);
    await click('assists-screen');
    await select('assist-preset', 1);
    assert.match(await p.locator('[data-go=back]').innerText(), /race setup/i);
    await p.locator('[data-assist=traction]').uncheck();
    assert.equal(await p.inputValue('[data-option=assist-preset]'), '3');
    await click('back');
    await click('modes');
    await click('mode-trial');
    await select('weather', 3);
    await click('race');
    await tick(3.6);
    // Chase, Hood, Cockpit.
    for (let i = 0; i < 2; i++) await p.keyboard.press('c');
    // Live mirrors need reflections, which Low (and so a computer without a graphics card) leaves off.
    await p.evaluate(() => qa08.reflections(true));
    await p.waitForFunction(() => window.mirrorFrames > 0 && window.mirrorGLError === 0);
    await p.evaluate(() => qa08.condition());
    await p.keyboard.press('v');
    await tick(0.62);
    const cleared = await info();
    assert(cleared.wiperSweeps > 0);
    assert(cleared.frost < 0.25);
    // Rain and spray on the glass: a wipe clears the rain and only smears the slush away.
    await p.evaluate(() => qa08.dirty());
    await p.keyboard.press('v');
    await tick(0.62);
    const wiped = await info();
    assert(wiped.rain < 0.1, 'rain is wiped away: ' + wiped.rain);
    assert(wiped.dirt > 0.1 && wiped.dirt < 0.45, 'slush smears away over several wipes: ' + wiped.dirt);
    // The cockpit settings: field of view, and the wheel and arms shown or hidden.
    assert(Math.abs((await p.evaluate(() => qa08.view())).fov - 72) < 1.5, 'the cockpit opens at 72°');
    await p.evaluate(() => qa08.set({ cockpitFov: 95, cockpitArms: false }));
    await tick(0.4);
    await p.drawn(20);
    assert(Math.abs((await p.evaluate(() => qa08.view())).fov - 95) < 1.5, 'the field of view follows the setting');
    assert.equal(await p.evaluate(() => window.armsShown), false, 'the wheel and arms can be hidden');
    await p.evaluate(() => qa08.set({ cockpitFov: 72, cockpitArms: true }));
    await p.drawn(4);
    assert.equal(await p.evaluate(() => window.armsShown), true);
    // Without reflections (Low) the mirrors stop rendering a second view.
    await p.evaluate(() => qa08.reflections(false));
    await p.drawn(4);
    const before = await p.evaluate(() => window.mirrorFrames);
    await p.drawn(20);
    assert.equal(await p.evaluate(() => window.mirrorFrames), before, 'no mirror views without reflections');
    // They show dark tinted glass instead, not the mirror's texture coordinates as a red-to-green strip.
    const glass = await p.evaluate(() => window.mirrorGlass ?? 0);
    await p.drawn(4);
    assert(glass > 0 && (await p.evaluate(() => window.mirrorGlass)) > glass, 'mirrors are drawn as plain glass');
    await p.evaluate(() => qa08.reflections(true));
    await p.evaluate(() => qa08.impact(42, { nx: 0, nz: -1, type: 'tree' }));
    const damage = await info();
    assert(damage.health < 100);
    assert(damage.damage.engine > 0);
    assert.equal(damage.damage.transmission, 0);
    // Each damage light answers for its own part.
    await p.drawn(4);
    const lights = await p.evaluate(() => window.damageLights);
    assert.equal(lights[0], damage.damage.engine > 0.38, 'the engine light');
    assert.equal(lights[1], damage.damage.brakes > 0.38, 'the brake light');
    await p.screenshot({ path: shot('timberline08-cabin.jpg') });
    await p.evaluate(() => qa08.finish());
    await click('home');
    await click('garage');
    await click('service');
    assert.match(await p.locator('.service').innerText(), /Engine/i);
    const condition = () => p.evaluate(() => JSON.parse(localStorage.getItem('timberline.service')).cars[0]);
    assert((await condition()).condition.engine > 0);
    await click('repair-mechanical');
    assert.equal((await condition()).condition.engine, 0);
    await click('repair-body');
    assert.equal((await condition()).condition.glass, 0);
    await click('repair-tires');
    assert.equal((await condition()).condition.tires, 0);
    await click('repair-all');
    assert.equal((await condition()).health, 100);
    await click('back');
    for (let i = 1; i < 4; i++) {
      await click('vehicle-' + i);
      await click('garage-exit');
      await click('setup');
      await click('race');
      await tick(3.6);
      for (let j = 0; j < 5 && (await p.evaluate(() => window.interiorCar)) !== i; j++) {
        await p.keyboard.press('c');
        await p.drawn(12);
      }
      await p.waitForFunction(index => window.interiorCar === index, i);
      await p.keyboard.press('Escape');
      await click('confirm');
      await click('home');
      await click('garage');
    }
    await click('garage-exit');
    await click('setup');
    assert.equal(await p.inputValue('[data-option=laps]'), '2');
    assert.equal(await p.inputValue('[data-option=opponents]'), '3');
    assert.equal(await p.inputValue('[data-option=weather]'), '1');
    await p.reload();
    await click('setup');
    assert.equal(await p.inputValue('[data-option=weather]'), '1');
    await click('modes');
    await click('mode-elimination');
    await select('opponents', 1);
    await click('race');
    await tick(48);
    let latest = await p.evaluate(() => JSON.parse(localStorage.getItem('timberline.records')).find(r => r.mode === 'elimination'));
    assert.equal(latest.status, 'Eliminated');
    assert.equal(latest.times.length, 0);
    await click('home');
    await click('modes');
    await click('mode-trial');
    await click('race');
    await tick(3.6);
    await p.evaluate(() => qa08.wreck());
    const rejoin = await p.evaluate(() => qa08.waitTow());
    if (rejoin.phase === 'blocked') await p.locator('#recovery-alternative').click();
    const after = await info();
    assert.equal(after.health, 38);
    assert.equal(after.penalty, 4000);
    assert.equal(after.nextGate, 1);
    assert(!after.lapValid);
    await p.keyboard.down('w');
    await tick(1.8);
    await p.keyboard.up('w');
    await p.keyboard.press('Escape');
    await click('confirm');
    await click('home');
    const abandoned = await p.evaluate(() => JSON.parse(localStorage.getItem('timberline.records')).find(r => r.status === 'Abandoned'));
    assert(abandoned && abandoned.times.length === 0);
    assert.deepEqual(errors, []);
    console.log(
      'PASS wipers, working mirrors, four interiors, selective repairs, mode preferences, elimination history and penalty-preserving tow'
    );
  } finally {
    await browser.close();
  }
})();
