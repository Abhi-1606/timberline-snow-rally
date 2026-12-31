// Rivals: race behaviour, overtakes and heading on every track, and the handling settings.

// Formerly tests/build13.cjs.
async function part1() {
  const { args: browserArgs, launch } = require('./support/browser.cjs');
  const { loose } = require('./support/loose.cjs');
  const fs = require('node:fs');
  const assert = require('node:assert/strict');
  const { pathToFileURL } = require('node:url');

  async function browser() {
    const b = await launch({ args: browserArgs });
    try {
      const p = await b.newPage({ viewport: { width: 960, height: 580 }, reducedMotion: 'reduce' });
      const errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.addInitScript(() => {
        window.spoken = [];
        Object.defineProperty(window, 'speechSynthesis', {
          value: {
            getVoices: () => [],
            cancel: () => {
              window.cancelled = true;
            },
            speak(word) {
              spoken.push(word.text);
              window.lastUtterance = word;
            }
          }
        });
      });
      const source = fs.readFileSync('game.js', 'utf8').replace(
        loose('  resize(); setupSavedRace();'),
        `
      window.qa13={
        session(index,level,w){
          mode='quick';opponents=5;TOTAL_LAPS=1;difficulty=level;grid=5;
          selectTrack(index);weatherMode=w;startRace();
          const sameGrid=racers.every((a,i)=>racers.slice(i+1).every(b=>Math.abs(a.distance-b.distance)/course.ratio>4||Math.abs(a.lane-b.lane)*5>2.2));
          for(let i=0;i<350;i++)update(STEP);
          const stationary=racers.every(car=>car.speed===0);
          for(let i=0;i<104;i++)update(STEP);
          const positions=new Set(racers.map(car=>Math.round(car.speed*1000)));
          player.retired=true;player.finished=false;
          const hit=new Set();
          for(let i=0;i<16000&&!racers.every(r=>r.finished||r.retired);i++){
            update(STEP);
            for(const racer of racers)if(racer.impactUntil)hit.add(racer.id+':'+Math.round(racer.impactUntil));
          }
          return {sameGrid,stationary,launch:positions.size,completed:racers.filter(r=>r.finished&&r.nextGate===9).length,
            times:racers.map(r=>r.finishTime&&Math.round(r.finishTime)),hits:hit.size};
        },
        contact(){
          mode='quick';selectTrack(0);startRace();
          const [a,b]=racers;
          Object.assign(a,{distance:52*course.ratio,lane:0,beforeLane:0,beforeDistance:50*course.ratio,speed:125});
          Object.assign(b,{distance:55*course.ratio,lane:0,beforeLane:0,beforeDistance:55*course.ratio,speed:31});
          rivalContact(a,b);
          const hit=a.health<100&&b.health<100;
          a.nextGate=2;a.distance=2*GATE_SPACING-1;a.lane=1.1;
          const before=a.distance;
          resetRival(a);
          return {hit,charge:a.adjustedTime,back:a.distance<before,gate:a.nextGate};
        },
        notes(){
          mode='practice';selectTrack(2);startRace();options.notesVoice=true;options.notesVisual=true;
          const call=notes.survey(course).find(n=>n.type==='ice');
          player.distance=call.d-30*course.ratio;player.speed=125;player.yaw=0;updateHUD();
          const text=$('#turn').textContent;updateHUD();
          player.speed=-10;updateHUD();
          return text;
        },
        live(){mode='quick';startRace();for(let i=0;i<440;i++)update(STEP);setPaused(true);}
      };
      resize(); setupSavedRace();`
      );
      await p.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
      await p.goto(pathToFileURL(process.cwd() + '/index.html').href);
      const results = await p.evaluate(() => {
        const report = [];
        for (let course = 0; course < 5; course++)
          for (let level = 0; level < 5; level++) report.push(qa13.session(course, level, (course + level) % 6));
        return report;
      });
      assert(
        results.every(r => r.sameGrid && r.stationary && r.launch > 1),
        JSON.stringify(results)
      );
      const complete = results.reduce((sum, r) => sum + r.completed, 0);
      const hits = results.reduce((sum, r) => sum + r.hits, 0);
      const times = results.flatMap(r => r.times.filter(Boolean));
      console.log(
        'AI races',
        JSON.stringify({ complete, total: 125, damageIncidents: hits, fastest: Math.min(...times), slowest: Math.max(...times) })
      );
      assert(complete >= 121, JSON.stringify(results));
      assert.deepEqual(await p.evaluate(() => qa13.contact()), { hit: true, charge: 4000, back: true, gate: 2 });
      const note = await p.evaluate(() => ({ text: qa13.notes(), spoken: window.spoken.slice(), cancelled: window.cancelled }));
      assert.match(note.text, /ice/i);
      assert.match(note.spoken[0], /ice/i);
      assert.equal(note.spoken.length, 1);
      assert(note.cancelled);
      await p.evaluate(() => qa13.live());
      await p.locator('[data-go=standings]').click();
      assert.equal(await p.locator('.race-standing').count(), 6);
      assert.match(
        await p
          .locator('.race-standing')
          .allTextContents()
          .then(rows => rows.join(' ')),
        /Mara Voss/
      );
      assert.deepEqual(errors, []);
      console.log('PASS six-entry standings, damage, four-second AI reset behind the gate, one speech call and reverse cancellation');
    } finally {
      await b.close();
    }
  }

  await browser();
}

// Formerly tests/build16.cjs.
async function part2() {
  const { args: browserArgs, launch } = require('./support/browser.cjs');
  const { loose } = require('./support/loose.cjs');
  const fs = require('node:fs');
  const assert = require('node:assert/strict');
  const { pathToFileURL } = require('node:url');

  async function browser() {
    const browser = await launch({ args: browserArgs });
    try {
      const page = await browser.newPage();
      const source = fs.readFileSync('game.js', 'utf8').replace(
        loose('  resize(); setupSavedRace();'),
        `
      window.measureRival=(index,level)=>{
        selectTrack(index);mode='quick';opponents=1;TOTAL_LAPS=1;difficulty=level;grid=1;weatherMode=0;startRace();
        player.retired=true;
        const car=racers[0],errors=[];let maxJump=0;
        for(let tick=0;tick<20000&&!car.finished;tick++){
          const before=recoveryPose(car.distance,car.lane);
          update(STEP);
          const after=recoveryPose(car.distance,car.lane);
          const dx=after.x-before.x,dz=after.z-before.z;
          maxJump=Math.max(maxJump,Math.hypot(dx,dz));
          if(car.speed<35||Math.abs(course.bend(car.distance))>.075||Math.hypot(dx,dz)<.04)continue;
          const error=Math.atan2(dx,dz)-after.yaw-car.yaw*Math.PI/180-car.slip;
          errors.push(Math.abs(Math.atan2(Math.sin(error),Math.cos(error)))*180/Math.PI);
        }
        errors.sort((a,b)=>a-b);
        return {time:car.finishTime,samples:errors.length,p95:errors[Math.floor(errors.length*.95)],maxJump,gate:car.nextGate};
      };resize(); setupSavedRace();`
      );
      await page.route('**/game.js', route => route.fulfill({ contentType: 'text/javascript', body: source }));
      await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
      await page.evaluate(() => localStorage.setItem('timberline.options', JSON.stringify({ steer: 125, units: 'MPH' })));
      await page.reload();
      async function settings() {
        await page.locator('[data-go=settings]').click();
        await page.locator('[data-go=tab-Gameplay]').click();
      }
      await settings();
      const preset = page.locator('[data-option=handling]');
      assert.equal(await preset.inputValue(), '1');
      await preset.selectOption('2');
      await page.reload();
      await settings();
      assert.equal(await preset.inputValue(), '2');
      assert.equal(await page.locator('[data-range=steer]').inputValue(), '125');
      assert.equal(await page.locator('[data-option=units]').inputValue(), '1');
      for (let course = 0; course < 5; course++) {
        const run = level => page.evaluate(([i, l]) => measureRival(i, l), [course, level]);
        const beginner = await run(0),
          legend = await run(4);
        console.log({ course, beginner, legend });
        for (const row of [beginner, legend]) assert(row.gate === 9 && row.samples > 60 && row.p95 < 3 && row.maxJump < 0.7);
        assert(legend.time < beginner.time);
      }
    } finally {
      await browser.close();
    }
  }
  await browser();
}

(async () => {
  await part1();
  await part2();
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
