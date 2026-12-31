// People (task 28): spectators, marshals, the recovery crew and the driver are drawn from the people kit once its
// models load, dressed per role, with no WebGL errors; and the built copy loads them when opened from disk.
const { args, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const { existsSync, readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

(async () => {
  const browser = await launch({ args });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    const source = readFileSync('game.js', 'utf8').replace(
      loose('  resize(); setupSavedRace();'),
      `
    pacing.advance=()=>0;
    window.qaPeople={
      ready:()=>scene3D.people.ready(),
      look:(role,seed)=>scene3D.people.look(role,seed),
      crowd(){
        selectTrack(1);resetRace();
        Object.assign(player,{distance:course.length*.0175,x:1.6,yaw:100,speed:0});
        let drawn;
        for(let i=0;i<8;i++){
          scene3D.render({player,racers,recovery:null,state:'racing',options:{...options,world:2,res:100,snow:0,shadow:0,detail:2},width:960,height:540,dt:1/30,
            elapsed:40000+i*33,now:40000+i*33,day:trackData.daylight[1],conditions:weatherNow,roadState,cameraCut:i===0,motion:true,shake:0,camera,steering:0,renderScale:1});
          drawn=scene3D.people.drawn();
        }
        const gl=sceneCanvas.getContext('webgl');
        return {...drawn,error:gl.getError()};
      },
      tick(s){for(let i=0;i<Math.round(s/STEP);i++)update(STEP);},
      crash(){Object.assign(player,{health:6,distance:490,x:0,heading:course.heading(490),yaw:0});damageCar(player,10);update(STEP);},
      phase(name){for(let i=0;i<11000&&recovery?.phase!==name&&state==='racing';i++)update(STEP);return recovery?.phase;},
      drawn:()=>scene3D.people.drawn()
    };
    resize(); setupSavedRace();`
    );
    await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
    await page.goto(pathToFileURL(process.cwd() + '/index.html').href + '?dev');
    await page.waitForFunction(() => qaPeople.ready());

    // Spectators and a marshal at the first timing point of Glacier Pass.
    const crowd = await page.evaluate(() => qaPeople.crowd());
    assert.equal(crowd.error, 0, 'no WebGL error');
    assert(crowd.crowd >= 3, 'spectators drawn from the kit: ' + crowd.crowd);
    // Roles are dressed for their job.
    const marshal = await page.evaluate(() => qaPeople.look('marshal', 0.4));
    assert(marshal.torso[0] > 0.7 && marshal.hat, 'marshals wear hi-vis and a hat');
    const driver = await page.evaluate(() => qaPeople.look('driver', 3));
    assert(driver.helmet?.visor, 'drivers wear helmets');

    // The tow: two crew and the driver walk out, then the crew work on the car.
    for (const id of ['modes', 'mode-trial', 'race']) await page.locator('[data-go="' + id + '"]').click();
    await page.evaluate(() => qaPeople.tick(3.5));
    await page.evaluate(() => qaPeople.crash());
    assert.equal(await page.evaluate(() => qaPeople.phase('walk')), 'walk');
    await page.evaluate(() => qaPeople.tick(1.2));
    await page.drawn(6);
    assert.equal((await page.evaluate(() => qaPeople.drawn())).crew, 3, 'two crew and the driver are drawn');
    assert.equal(await page.evaluate(() => qaPeople.phase('attach')), 'attach');
    await page.drawn(6);
    assert((await page.evaluate(() => qaPeople.drawn())).crew >= 2, 'the crew are drawn while they hook up the car');
    assert.deepEqual(errors, []);
    await page.close();

    // The built copy, opened straight from disk, loads the people through its script copies of the models.
    if (existsSync('dist/index.html')) {
      const { chromium } = require('playwright');
      const raw = await chromium.launch({ args });
      try {
        const disk = await raw.newPage();
        const diskErrors = [];
        disk.on('pageerror', e => diskErrors.push(e.message));
        await disk.goto(pathToFileURL(process.cwd() + '/dist/index.html').href);
        await disk.waitForFunction(() => document.documentElement.dataset.ready === 'yes', null, { timeout: 120000 });
        // The menu draws people in the background scene only on some screens, so ask the loader directly.
        // Two people with three levels of detail each, and the clips.
        await disk.waitForFunction(() => globalThis.timberlineFilesRead >= 7, null, { timeout: 60000 });
        assert.deepEqual(diskErrors, []);
      } finally {
        await raw.close();
      }
    } else console.log('dist/ is missing (npm run build): the from-disk check was skipped');
    console.log('PASS spectators, marshal, crew and driver drawn from the people kit; roles dressed; built copy loads them from disk');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
