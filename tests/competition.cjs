const { args: browserArgs, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await launch({ args: browserArgs });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    const inspect = `
 window.compQA={
   info(){return {mode,state,screen,difficulty,course:course.id,elapsed,penalty,ghost:ghostPose(),samples:ghostSamples.length,
     series,lapValid,condition:player.damage,records:records.length,assists:raceAssists,road:player.surface,x:player.x,speed:player.speed,d:player.distance,
     gear:player.gear,guidance:guidance.length,gate:player.nextGate,laps:lapTimes.length,rank:player.rank,
     racers:racers.map(r=>[r.distance,r.finishTime??null,r.nextGate,r.retired||false,r.eliminatedAt??null])}},
   tick(n){for(let i=0;i<n;i++)update(STEP);updateHUD();return this.info()},
   move(p){Object.assign(player,p)},
   damage(){damageCar(player,15,{nx:0,nz:-1,type:"tree"});},
   skip(){
     const before=player.nextGate;
     player.distance=2*GATE_SPACING+4;
     checkGate(player.distance-2);
     const skipped=before===player.nextGate;
     player.distance=0;
     checkGate(TRACK_LENGTH+2);
     return skipped&&player.nextGate===before;
   },
   finish(){
     for(let i=0;i<60000&&(state==='racing'||state==='countdown');i++){
       if(!player.finished){
         const speed=Math.abs(player.speed);
         const d=player.distance, tang=course.heading(d),ahead=course.heading(d+course.ratio*(3+speed*.07));
         const angle=Math.atan2(Math.sin(ahead-tang),Math.cos(ahead-tang));
         const goal=Math.min(49,Math.max(24,3.6*Math.sqrt((player.surface==='ice'?2.55:3.85)/Math.max(.006,Math.abs(course.bend(d))/18))));
         const error=angle-player.yaw*Math.PI/180-player.x*.80-player.slip*.9-player.yawRate*.13-player.steer*.085;
         keys.right=error>.014;keys.left=error<-.014;keys.gas=speed<goal-1;keys.brake=speed>goal+5;
         if(mode!=='trial'&&player.distance>=player.nextGate*GATE_SPACING+16)resetOnTrack();
       }
       update(STEP);
     }
     return this.info();
   }
 };
 `;
    await page.route('**/game.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs.readFileSync('game.js', 'utf8').replace(loose('  resize(); setupSavedRace();'), inspect + '  resize(); setupSavedRace();')
      })
    );
    const click = id => page.locator('[data-go="' + id + '"]').click();
    const select = (id, value) => page.locator('[data-option="' + id + '"]').selectOption({ value: String(value) });
    const info = () => page.evaluate(() => compQA.info());
    const tick = n => page.evaluate(n => compQA.tick(n), n);
    const finish = () => page.evaluate(() => compQA.finish());
    const key = k => page.keyboard.press(k);
    async function enterMode(id) {
      await click('modes');
      await click('mode-' + id);
    }
    await page.goto('file://' + process.cwd() + '/index.html');
    for (let i = 0; i < 5; i++) {
      await click('setup');
      await click('track-' + i);
      await select('difficulty', i);
      await select('laps', 0);
      await select('opponents', 1);
      await select('grid', i === 2 ? 0 : 3);
      await select('weather', i === 4 ? 5 : i === 2 ? 3 : 1);
      await click('race');
      await tick(420);
      if (i === 0) assert(await page.evaluate(() => compQA.skip()));
      const race = await finish();
      console.log('Quick', race.course, race.difficulty, race.state, race.rank, race.racers);
      assert.equal(race.state, 'finished');
      assert.equal(race.laps, 1);
      // Cars still on course after the 45 second wait are classified by an estimated time.
      assert(race.racers.every(row => row[1] != null && (row[2] === 9 || row[1] > race.racers[0][1])));
      await click('home');
    }
    await enterMode('trial');
    await click('track-0');
    await select('weather', 0);
    await select('day', 1);
    await click('race');
    await tick(390);
    assert.equal((await info()).racers.length, 0);
    const first = await finish();
    assert.equal(first.state, 'finished');
    assert(first.lapValid);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('timberline.ghosts')));
    assert(saved.laps[0].samples.length > 100);
    await click('race');
    await tick(670);
    const replay = await info();
    assert(replay.ghost.distance > 0);
    // Read in the same moment as the click, before the restarted run moves on.
    const restart = await page.evaluate(() => {
      document.querySelector('#instant-btn').click();
      return compQA.info();
    });
    assert(restart.elapsed < 400 && restart.d < 10);
    await page.evaluate(() => compQA.move({ x: 1.3 }));
    await tick(9);
    assert(!(await info()).lapValid);
    const invalid = await finish();
    assert.equal(invalid.records, first.records);
    await click('home');
    await enterMode('practice');
    await click('assists-screen');
    await select('assist-preset', 2);
    await page.locator('[data-assist=line]').check();
    await click('back');
    await click('race');
    assert.equal((await info()).state, 'racing');
    await key('e');
    await page.keyboard.down('w');
    await tick(100);
    await page.keyboard.up('w');
    const practice = await info();
    assert.equal(practice.gear, 2);
    assert(practice.guidance > 5);
    assert(!practice.racers.length);
    await page.evaluate(() => compQA.move({ x: 2, health: 18 }));
    await key('r');
    const recovered = await info();
    assert.equal(recovered.x, 0);
    assert.equal(recovered.penalty, 0);
    assert.equal(recovered.records, invalid.records);
    await key('Escape');
    const paused = await info();
    await tick(200);
    assert.equal((await info()).elapsed, paused.elapsed);
    await click('resume');
    await tick(20);
    assert((await info()).elapsed > paused.elapsed);
    await key('Escape');
    await click('confirm');
    await click('home');
    await enterMode('elimination');
    await select('opponents', 1);
    await click('assists-screen');
    await select('assist-preset', 3);
    await page.locator('[data-assist=manual]').uncheck();
    await click('back');
    await click('race');
    await tick(3800);
    const firstCut = await info();
    assert.equal(firstCut.state, 'racing');
    assert.equal(firstCut.racers.filter(row => row[4] === null).length, 2);
    await tick(1700);
    const elimination = await info();
    assert.equal(elimination.state, 'finished');
    assert.match(await page.locator('.results').innerText(), /Eliminated/i);
    assert.equal(elimination.racers.filter(row => row[1] !== null).length, 1);
    await click('home');
    await enterMode('championship');
    await select('series-difficulty', 1);
    await click('series-new');
    await page.evaluate(() => compQA.damage());
    for (let i = 0; i < 5; i++) {
      const race = await finish();
      console.log('Round', i, race.course, race.state, race.series?.rounds.length);
      assert.equal(race.state, 'finished');
      assert.equal(race.series.rounds.length, i + 1);
      const round = race.series.rounds[i];
      assert.equal(round.length, 6);
      assert.equal(
        round.reduce((sum, r) => sum + r.points, 0),
        26
      );
      if (i === 0) {
        await page.reload();
        await enterMode('championship');
        assert.match(await page.locator('.series-screen').innerText(), /Round 2 \/ 5/);
      }
      if (i === 1) {
        await click('result-more');
        await click('service');
        await click('repair-all');
        await click('back');
      }
      if (i < 4) await click('series-next');
      if (i === 0) assert((await info()).condition.engine > 0, 'Damage carries into the next round after reload');
      if (i === 1) assert.equal((await info()).condition.engine, 0, 'Championship service repairs the next round');
    }
    await page.reload();
    await click('records');
    assert.match(await page.locator('.records').innerText(), /Championship history/i);
    await select('filter-mode', 2);
    assert.match(await page.locator('.records').innerText(), /Time Trial/i);
    assert.equal(errors.length, 0, errors.join('\n'));
    console.log(
      'PASS five difficulty levels and courses, ordered sectors, trial ghost, practice, elimination, and championship persistence'
    );
  } finally {
    await browser.close();
  }
})();
