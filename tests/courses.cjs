const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch({ args: browserArgs });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    const hooks = `
 window.courseTest={
   info(){return {id:course.id,laps:lapTimes,penalty,state,map:mapTrack.getAttribute('d'),health:player.health,nextGate:player.nextGate,elapsed,
     d:player.distance,x:player.x,yaw:player.yaw,rank:player.rank,field:racers.length+1,
     ratios:racers.map(r=>[r.distance,r.speed,r.finishTime??null,r.crashed||false]),build:player.vehicle,
     weather:weatherNow.name,sceneActive}},
   ticks(n){for(let i=0;i<n;i++) update(STEP);updateHUD()},
   reset(){player.x=1.33;player.yaw=65;resetOnTrack();},
   photo(i){player.distance=course.length*[.054,.17,.22,.365,.07][i];camera.mode='hood';},
   race(){
     const notes=new Set(),surfaces=new Set();
     const lap=TOTAL_LAPS;
     let maxLane=0;
     let i=0;
     for(;i<48000&&state==='racing';i++){
       const d=player.distance;
       const aim=course.bend(d);
       const look=course.heading(d+course.ratio*(3+player.speed*.07));
       const h=course.heading(d);
       const tangent=Math.atan2(Math.sin(look-h),Math.cos(look-h));
       const target=Math.min(52,Math.max(24,3.6*Math.sqrt((player.surface==='ice'?2.55:3.85)/Math.max(.006,Math.abs(aim)/18))));
       const err=tangent-player.yaw*Math.PI/180-player.x*.80-player.slip*.9-player.yawRate*.13-player.steer*.085;
       keys.right=err>.017;keys.left=err<-.017;
       keys.gas=player.speed<target-1;keys.brake=player.speed>target+5;
       update(STEP);
       maxLane=Math.max(Math.abs(player.x),maxLane);
       surfaces.add(player.surface);
       if(i%90===0){updateHUD();if(turnBox.textContent)notes.add(turnBox.textContent.split(' · ')[0]);}
       if(player.distance>player.nextGate*GATE_SPACING+18){resetOnTrack();if(penalty>20000)break;}
     }
     return {notes:[...notes],surfaces:[...surfaces],i,maxLane,aim:lap,...this.info()};
   }
 };
 `;
    await page.route('**/game.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs.readFileSync('game.js', 'utf8').replace(loose('  resize(); setupSavedRace();'), hooks + '  resize(); setupSavedRace();')
      })
    );
    const click = id => page.locator('[data-go="' + id + '"]').click();
    const choose = (id, value) => page.locator('[data-option="' + id + '"]').selectOption({ value: String(value) });
    const info = () => page.evaluate(() => courseTest.info());
    const maps = new Set();
    await page.goto('file://' + process.cwd() + '/index.html');
    for (let i = 0; i < 5; i++) {
      await click('setup');
      await click('track-' + i);
      assert((await info()).sceneActive);
      assert(!maps.has((await info()).map));
      maps.add((await info()).map);
      await choose('laps', 0);
      await choose('opponents', i === 4 ? 4 : 1);
      await click('garage');
      await click('vehicle-' + (i % 4));
      await choose('garage-tire', i % 3);
      await click('garage-exit');
      await choose('weather', [5, 1, 2, 3, 4][i]);
      await choose('day', [1, 0, 1, 2, 3][i]);
      await click('race');
      if (process.argv[2] === 'photos') {
        await page.evaluate(i => {
          courseTest.ticks(400);
          courseTest.photo(i);
        }, i);
        await page.addStyleTag({ content: '#hud{visibility:hidden} #mobile-controls{display:none!important}' });
        await page.waitForTimeout(800);
        await page.screenshot({ path: shot('track06-') + i + '.jpg', quality: 83 });
        await page.keyboard.press('Escape');
        await click('confirm');
        await click('home');
        continue;
      }
      await page.evaluate(() => courseTest.ticks(400));
      if (i === 0) {
        await page.evaluate(() => courseTest.reset());
        assert([0, 0.26].includes(Math.abs((await info()).x)), 'reset uses a clear lane');
        assert.equal((await info()).penalty, 4000);
      }
      const report = await page.evaluate(() => courseTest.race());
      const summary = { ...report };
      delete summary.map;
      console.log(report.id, JSON.stringify(summary));
      assert.equal(report.state, 'finished');
      assert.equal(report.laps.length, 1);
      assert.equal(report.nextGate, 9);
      assert(report.notes.length > 0);
      assert(
        report.ratios.every(r => r[2] !== null),
        report.id + ' rivals must finish'
      );
      await click('home');
    }
    if (!process.argv[2]) {
      await page.reload();
      await click('records');
      const records = await page.evaluate(() => JSON.parse(localStorage.getItem('timberline.records')));
      assert.equal(new Set(records.map(r => r.track)).size, 5);
      assert(records.every(r => r.times.length === 1 && Number.isInteger(r.tire) && Number.isInteger(r.weather)));
    }
    assert.equal(errors.length, 0, errors.join('\n'));
  } finally {
    await browser.close();
  }
})();
