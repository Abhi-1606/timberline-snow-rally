const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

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

browserTest().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
