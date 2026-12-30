const { args: browserArgs, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const fs = require('node:fs');
const modules = require('./support/modules.cjs');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');

function logic() {
  const vmContext = { window: {} };
  for (const module of [
    'rally-tracks',
    'rally-garage',
    'rally-physics',
    'rally-weather',
    'rally-competition',
    'rally-opponents',
    'rally-codriver'
  ]) {
    Object.assign(vmContext.window, modules(module + '.js'));
  }
  const {
    rallyTracks: tracks,
    rallyWeather: weather,
    rallyGarage: garage,
    rallyCompetition: competition,
    rallyOpponents: ai,
    rallyCodriver: notes
  } = vmContext.window;
  let plans = 0;
  for (const course of tracks.courses) {
    const road = weather.create(course);
    const calls = notes.survey(course);
    assert(calls.every((n, i) => !i || n.d >= calls[i - 1].d));
    for (const n of calls) {
      if (n.type === 'ice' || n.type === 'wood') assert.equal(course.surface(n.d, 0), n.type);
      if (n.type === 'turn') {
        assert(course.turns.some(t => t.d === n.d && t.side.toLowerCase() === n.side));
        assert(n.number >= 1 && n.number <= 6);
      }
    }
    const turn = calls.find(n => n.type === 'turn');
    assert(notes.lead(turn, 140, 0.8, 0, 0.01, 1) > notes.lead(turn, 50, 0.8, 0, 0.01, 1));
    assert(notes.lead(turn, 85, 0.6, -0.07, 0.02, 0) > notes.lead(turn, 85, 0.6, -0.07, 0.02, 2));
    for (const spec of garage.cars)
      for (const level of competition.levels)
        for (const conditions of tracks.weather.slice(0, 5)) {
          const car = {
            id: 1,
            distance: turn.d - course.ratio * 35,
            lane: 0,
            speed: 97,
            spec,
            tire: garage.tires[course.tire],
            driver: competition.drivers[0],
            gridLane: 0,
            damageFactors: { power: 0.83, brake: 0.79 }
          };
          ai.decide(car, course, road, conditions, level, [], 1600);
          assert(Number.isFinite(car.target) && car.target <= spec.cap && Math.abs(car.targetLane) * 5 <= course.width(car.distance) - 1);
          plans++;
        }
  }
  const course = tracks.courses[2],
    conditions = tracks.weather[0],
    road = weather.create(course);
  const car = {
    id: 1,
    distance: 42 * course.ratio,
    lane: 0,
    speed: 86,
    spec: garage.cars[0],
    tire: garage.tires[0],
    driver: competition.drivers[0],
    gridLane: 0
  };
  const lead = { distance: car.distance + 18 * course.ratio, lane: 0, speed: 32 };
  ai.decide(car, course, road, conditions, competition.levels[4], [lead], 1800);
  assert.equal(car.intent, 'passing');
  ai.decide(
    car,
    course,
    road,
    conditions,
    competition.levels[4],
    [lead, { distance: car.distance, lane: 0.55, speed: 93 }, { distance: car.distance, lane: -0.55, speed: 91 }],
    1850
  );
  assert.equal(car.intent, 'following');
  assert.equal(car.passSide, 0);
  const clear = ai.decide(car, course, road, conditions, competition.levels[4], [], 1900);
  const snow = ai.decide(car, course, road, tracks.weather[3], competition.levels[4], [], 1900);
  assert(snow < clear);
  console.log('PASS', plans, 'planning combinations, clean passing and abort, weather grip, and surveyed pace notes');
}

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
logic();
if (!process.argv.includes('--logic'))
  browser().catch(e => {
    console.error(e);
    process.exitCode = 1;
  });
