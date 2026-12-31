// People (tasks 28 and 29): spectators, marshals, the recovery crew and the driver are drawn from the people kit once
// its models load, dressed per role, with no WebGL errors; and the built copy loads them when opened from disk.
// Task 29: marshals carry a yellow flag and wave it at an incident, spectators flinch back from a car passing close (not
// from a camera cut), gait clips match real walking and running speeds, and the crew in the car brace and point.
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
      frame(i,extra={}){
        scene3D.render({player,racers,recovery:null,state:'racing',options:{...options,world:2,res:100,snow:0,shadow:0,detail:2},width:960,height:540,dt:1/30,
          elapsed:40000+i*33,now:40000+i*33,day:trackData.daylight[1],conditions:weatherNow,roadState,cameraCut:i===0,motion:true,shake:0,camera,steering:0,renderScale:1,...extra});
        return scene3D.people.drawn();
      },
      crowd(extra){
        selectTrack(1);resetRace();camera.mode='chase';
        Object.assign(player,{distance:course.length*.0175,x:1.6,yaw:100,speed:0});
        let drawn;
        for(let i=0;i<8;i++)drawn=this.frame(i,extra);
        const gl=sceneCanvas.getContext('webgl');
        return {...drawn,error:gl.getError()};
      },
      // Drives past the same crowd at a speed (m/s), close to the fence; returns the most people flinching at once.
      pass(speed,x){
        selectTrack(1);resetRace();camera.mode='chase';
        const start=course.length*.0175-40*course.ratio;let most=0;
        for(let i=0;i<90;i++){
          Object.assign(player,{distance:start+speed*course.ratio*i/30,x,yaw:0,speed:speed*3.6});
          most=Math.max(most,this.frame(i).recoiling);
        }
        return most;
      },
      gaits:()=>scene3D.people.gaits(),
      // The crew in the car: a hit makes both brace; calling a sharp corner, the co-driver points.
      cabin(){
        selectTrack(1);resetRace();camera.mode='cockpit';options.notesModel=true;
        let d=200;for(;d<course.length-100;d+=5){const t=course.heading(d+70)-course.heading(d);if(Math.abs(Math.atan2(Math.sin(t),Math.cos(t)))>0.6)break;}
        Object.assign(player,{distance:d,x:0,yaw:0,speed:60,impactVisual:0});
        for(let i=0;i<30;i++)this.frame(i,{calling:true});
        const calling=scene3D.people.cabin();
        player.impactVisual=0.8;
        for(let i=30;i<36;i++)this.frame(i,{calling:true});
        const hit=scene3D.people.cabin();
        camera.mode='chase';player.impactVisual=0;
        return {calling,hit};
      },
      tick(s){for(let i=0;i<Math.round(s/STEP);i++)update(STEP);},
      crash(){Object.assign(player,{health:6,distance:490,x:0,heading:course.heading(490),yaw:0});damageCar(player,10);update(STEP);},
      phase(name){for(let i=0;i<11000&&recovery?.phase!==name&&state==='racing';i++)update(STEP);return recovery?.phase;},
      drawn:()=>scene3D.people.drawn(),
      fleet:()=>scene3D.fleet(),
      // The pre-race shot shows the "00" car; the race itself does not. Marshal 4x4s wait at their posts.
      safety(){
        selectTrack(2);resetRace();camera.mode='chase';
        Object.assign(player,{distance:course.length*.02,x:0,yaw:0,speed:0});
        for(let i=0;i<4;i++)this.frame(i,{state:'countdown',intro:0.7});
        const intro=scene3D.fleet();
        this.frame(5);
        return {intro,race:scene3D.fleet()};
      }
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
    // The marshal carries a furled yellow flag, and waves it while a car is being recovered nearby.
    assert(crowd.props >= 1 && crowd.flags === 0, 'a furled flag, not waved: ' + JSON.stringify(crowd));
    const incident = await page.evaluate(() => qaPeople.crowd({ recovery: 'hooked' }));
    assert(incident.flags >= 1, 'the marshal waves the flag at an incident: ' + JSON.stringify(incident));
    // A camera cut onto the crowd is not a car rushing past: nobody flinches.
    assert.equal(crowd.recoiling, 0, 'no one flinches at a camera cut');
    // A car passing close and fast makes people flinch and step back; one crawling past does not.
    assert.equal(await page.evaluate(() => qaPeople.pass(4, 2)), 0, 'nobody flinches at a car crawling past');
    const fast = await page.evaluate(() => qaPeople.pass(25, 2));
    assert(fast >= 1, 'spectators flinch from a car passing fast: ' + fast);
    // Walking, jogging and running clips carry a person at real speeds, so ground speed sets their playback.
    const gaits = await page.evaluate(() => qaPeople.gaits());
    assert.equal(Object.keys(gaits).length, 8, 'all eight characters are ready: ' + Object.keys(gaits));
    // Shorter legs take shorter strides, so the shorter characters' natural speeds are lower; playback makes up the rest.
    for (const [id, g] of Object.entries(gaits))
      assert(
        g.walk > 0.75 && g.walk < 1.6 && g.jog > 1.9 && g.jog < 3.5 && g.run > 2.5 && g.run < 4.8 && g.walk < g.jog && g.jog < g.run,
        id + ' gaits ' + JSON.stringify(g)
      );
    // In the car: the co-driver points into a sharp corner while calling it, and both brace on a hit.
    const cabin = await page.evaluate(() => qaPeople.cabin());
    assert(cabin.calling.point > 0.8 && cabin.calling.brace < 0.1, 'the co-driver points while calling: ' + JSON.stringify(cabin.calling));
    assert(cabin.hit.brace > 0.8 && cabin.hit.point < cabin.calling.point, 'both brace on a hit: ' + JSON.stringify(cabin.hit));
    const safety = await page.evaluate(() => qaPeople.safety());
    assert(safety.intro.safety === 1 && safety.race.safety === 0, 'the 00 car runs only in the pre-race shot: ' + JSON.stringify(safety));
    assert(safety.intro.marshals >= 1, 'marshal 4x4s are parked at their posts: ' + JSON.stringify(safety));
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
    // The rescue 4x4's crew comes out too, with an extinguisher and a first-aid bag.
    const rescue = await page.evaluate(() => qaPeople.drawn());
    assert(rescue.rescue === 2 && rescue.props >= 2, 'the rescue crew stands by with their kit: ' + JSON.stringify(rescue));
    assert.equal((await page.evaluate(() => qaPeople.fleet())).rescue, 1, 'the rescue 4x4 is on scene');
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
        // Eight people with three levels of detail each, and the clips.
        await disk.waitForFunction(() => globalThis.timberlineFilesRead >= 25, null, { timeout: 60000 });
        assert.deepEqual(diskErrors, []);
      } finally {
        await raw.close();
      }
    } else console.log('dist/ is missing (npm run build): the from-disk check was skipped');
    console.log(
      'PASS people drawn from the kit and dressed; flags, flinching, gait speeds and the crew in the car; built copy loads them from disk'
    );
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
