const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await launch({ args: browserArgs });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    const fallback = process.argv.includes('--canvas');
    if (fallback)
      await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type === 'webgl' ? null : getContext.call(this, type, ...args);
        };
      });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/game.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs
          .readFileSync('game.js', 'utf8')
          .replace(
            loose('  resize(); setupSavedRace();'),
            `
      // Drawing goes on, but only tick() and phase() move the race.
      pacing.advance=()=>0;
      window.recoveryQA={
        tick(seconds){for(let i=0;i<Math.round(seconds/STEP);i++)update(STEP);updateHUD();},
        phase(name){
          for(let i=0;i<11000&&recovery?.phase!==name&&recovery?.phase!=='blocked'&&state==='racing';i++)update(STEP);
          return this.info();
        },
        crash(blocked=false){
          Object.assign(player,{health:6,distance:490,x:0,heading:course.heading(490),yaw:0});
          if(blocked){
            const previous=scene3D.recoveryObstacles;
            scene3D.recoveryObstacles=wreck=>[
              ...previous(wreck),
              ...Array.from({length:12},(_,i)=>({...winch.offset({...wreck,yaw:i*Math.PI/6},0,2.75),radius:.7}))
            ];
          }
          damageCar(player,10);update(STEP);
        },
        info(){return {state,gear:player.gear,handbrake:player.handbrake,phase:recovery?.phase,travel:recovery?.travel,
          retire:player.retired,blocked:player.recoveryBlocked,end:recovery?.plan?.end,worker:!!recovery?.worker,tension:recovery?.tension,health:player.health};}
      };
      resize(); setupSavedRace();`
          )
          .replace(loose("if(state==='racing'&&recovery?.condensed"), 'if(false')
      })
    );
    // The 2D view lives in game-canvas.js.
    await page.route('**/game-canvas.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs
          .readFileSync('game-canvas.js', 'utf8')
          .replace(
            loose('        drawFlatbed({x,y,scale},car);'),
            '        drawFlatbed({x,y,scale},car); (window.truckDrawn??=new Set()).add(car.phase);'
          )
      })
    );
    await page.route('**/timberline-3d.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs
          .readFileSync('timberline-3d.js', 'utf8')
          .replace(
            loose('    draw(rescue.truck,truck,right,vertical,forward);'),
            '    draw(rescue.truck,truck,right,vertical,forward);(window.truckDrawn??=new Set()).add(job.phase);'
          )
          .replace(
            loose('    draw(cockpit.brakeLever,'),
            '    window.cockpitRender={gear,selectorOffset,leverAngle};draw(cockpit.brakeLever,'
          )
      })
    );
    const click = id => page.locator('[data-go="' + id + '"]').click();
    const key = name => page.keyboard.press(name);
    const tick = seconds => page.evaluate(seconds => recoveryQA.tick(seconds), seconds);
    const info = () => page.evaluate(() => recoveryQA.info());
    const seek = name => page.evaluate(name => recoveryQA.phase(name), name);
    const rendered = name => page.waitForFunction(name => window.truckDrawn?.has(name), name);
    await page.goto('file://' + process.cwd() + '/index.html');
    await click('modes');
    await click('mode-trial');
    await click('assists-screen');
    await page.locator('[data-assist=manual]').check();
    await click('back');
    await click('race');
    await tick(3.5);
    if (!fallback) {
      // Chase, Hood, Cockpit.
      await key('c');
      await key('c');
      await page.waitForFunction(() => window.cockpitRender);
      await page.keyboard.down('w');
      await tick(1.1);
      await key('e');
      await tick(0.55);
      await page.keyboard.up('w');
      await page.waitForFunction(() => window.cockpitRender?.gear === 2 && window.cockpitRender.selectorOffset[0] < -0.045);
      await page.keyboard.down('Space');
      await tick(0.5);
      await page.waitForFunction(() => window.cockpitRender?.leverAngle > 0.68);
      await page.screenshot({ path: shot('timberline-cockpit-recovery.jpg') });
      await page.keyboard.up('Space');
      await tick(0.55);
      await page.waitForFunction(() => window.cockpitRender?.leverAngle < 0.3);
    }
    await page.evaluate(() => recoveryQA.crash());
    let step = await seek('approach');
    assert.equal(step.phase, 'approach', 'a scoutable crash gets a rescue route');
    await rendered('approach');
    for (const viewport of [
      { width: 1280, height: 720 },
      { width: 896, height: 520 },
      { width: 390, height: 844 }
    ]) {
      await page.setViewportSize(viewport);
      const box = await page.locator('#recovery-panel').boundingBox();
      assert(Math.abs(box.x + box.width / 2 - viewport.width / 2) < 1);
      assert(Math.abs(box.y + box.height / 2 - viewport.height / 2) < 1);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    step = await seek('attach');
    assert.equal(step.phase, 'attach');
    assert(step.worker);
    await rendered('attach');
    step = await seek('winch');
    assert.equal(step.phase, 'winch');
    assert(!step.worker);
    await tick(1.2);
    step = await info();
    assert.equal(step.gear, 0);
    assert.equal(step.handbrake, 0);
    assert(step.tension > 0);
    await rendered('winch');
    await page.screenshot({ path: shot('timberline-winch-recovery.jpg') });
    step = await seek('secure');
    assert.equal(step.phase, 'secure');
    assert.equal(step.handbrake, 1);
    assert(step.travel > 1);
    step = await seek('depart');
    assert.equal(step.phase, 'depart');
    await rendered('depart');
    await seek('complete');
    assert.equal((await info()).state, 'finished');
    await click('race');
    await tick(3.5);
    if (fallback) {
      assert.deepEqual(errors, []);
      console.log('PASS Canvas recovery through departure');
      return;
    }
    await page.evaluate(() => recoveryQA.crash(true));
    step = await seek('blocked');
    assert(step.blocked && step.retire, 'an unreachable destroyed car is retired');
    assert.equal((await info()).state, 'finished');
    assert.deepEqual(errors, []);
    console.log('PASS cockpit mechanics, full live recovery, safe retirement, and viewport-centered overlays');
  } finally {
    await browser.close();
  }
})();
