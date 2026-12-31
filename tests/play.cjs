// Plays a real-time Quick Race on every track with every car, with sound on, and watches for errors.
const { args, launch, software } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch({ args: [...args, '--autoplay-policy=no-user-gesture-required'] });
  try {
    const source = readFileSync('game.js', 'utf8').replace(
      loose('  resize(); setupSavedRace();'),
      `
    window.audio=audio;
    window.play={
      start(track,car,view,extra){
        mode='quick';opponents=5;weatherMode=0;dayMode=0;garageSave.selected=car;selectTrack(track);Object.assign(options,extra);apply();
        camera.mode=view;startRace();countdown=Math.min(countdown,1.2);this.grid=player.distance;
        this.seen={rms:0,quiet:0,frames:0,worst:0,rivals:0,top:0,surfaces:new Set(),voice:null};this.last=performance.now();
      },
      steer(){
        if(state!=='racing')return;
        const d=player.distance,h=course.heading(d+course.ratio*(4+player.speed*.09))-course.heading(d);
        const error=Math.atan2(Math.sin(h),Math.cos(h))-player.yaw*Math.PI/180-player.x*.8-player.yawRate*.13-player.slip*.9;
        const goal=Math.min(150,3.6*Math.sqrt(9/Math.max(.004,Math.abs(course.bend(d+course.ratio*player.speed*.35))/18)));
        keys.right=error>.012;keys.left=error<-.012;keys.gas=player.speed<goal;keys.brake=player.speed>goal+8;
      },
      watch(){
        const now=performance.now(),s=this.seen,r=audio.report;
        s.frames++;s.worst=Math.max(s.worst,now-this.last);this.last=now;
        if(r.voice&&!this.meter){this.meter=r.context.createAnalyser();this.meter.fftSize=2048;r.buses.master.connect(this.meter);this.data=new Float32Array(2048);}
        if(state==='racing'&&this.meter){this.meter.getFloatTimeDomainData(this.data);const v=Math.sqrt(this.data.reduce((a,x)=>a+x*x,0)/2048);s.rms=Math.max(s.rms,v);if(v<.003)s.quiet++;}
        s.voice=r.voice?.car;s.rivals=Math.max(s.rivals,r.rivals);s.top=Math.max(s.top,player.speed);
        for(const w of player.wheels??[])s.surfaces.add(w.surface);
      },
      get result(){return {...this.seen,surfaces:[...this.seen.surfaces],state,raced:elapsed,health:player.health,moved:(player.distance-play.grid)/course.ratio};}
    };
    {const real=loop;loop=now=>{play.steer();real(now);if(play.seen)play.watch();};}
    resize(); setupSavedRace();`
    );
    const views = ['chase', 'hood', 'cockpit', 'chase'];
    const jobs = [];
    for (let car = 0; car < 4; car++) for (let track = 0; track < 5; track++) jobs.push([track, car]);
    // Software rendering takes most of a minute for each race, so it plays every track and every car once, not every pair.
    if (software) jobs.splice(0, jobs.length, [0, 0], [1, 1], [2, 2], [3, 3], [4, 0]);
    await Promise.all(
      [0, 1, 2].map(async () => {
        const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => {
          if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) errors.push(m.text());
        });
        await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
        // A settings file from Build 19 has none of the new keys.
        await page.addInitScript(() => {
          if (!localStorage.getItem('timberline.options'))
            localStorage.setItem('timberline.options', JSON.stringify({ engine: 60, sfx: 70, wind: 50, master: 80, camera: 'close' }));
        });
        await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
        for (let job; (job = jobs.shift());) {
          const [track, car] = job;
          await page.evaluate(([t, c, v]) => play.start(t, c, v, { chaseDistance: c % 3 }), [track, car, views[(track + car) % 4]]);
          // A loaded computer needs longer to prepare the first engine; it must still arrive. Fifteen seconds without a new sound is a failure.
          const heard = await page.evaluate(async c => {
            for (let i = 0, had = -1; i < 150 && audio.report.voice?.car !== c; i++) {
              const now = audio.report.loaded.length;
              if (now !== had) {
                had = now;
                i = 0;
              }
              await new Promise(r => setTimeout(r, 100));
            }
            const r = audio.report;
            return r.voice?.car === c || r.context?.state + ', ' + r.loaded.length + ' of ' + r.wanted + ' sounds';
          }, car);
          assert.equal(heard, true, 'track ' + track + ' car ' + car + ' engine: ' + heard);
          // Five seconds on the race clock, however long that takes here.
          await page.waitForFunction(() => play.result.raced >= 5000 || play.result.state === 'finished', null, {
            timeout: software ? 300000 : 120000
          });
          const r = await page.evaluate(() => play.result),
            label = 'track ' + track + ' car ' + car;
          console.log(
            label,
            views[(track + car) % 4],
            JSON.stringify({
              top: Math.round(r.top),
              m: Math.round(r.moved),
              rms: +r.rms.toFixed(3),
              quiet: r.quiet,
              rivals: r.rivals,
              frames: r.frames,
              worst: Math.round(r.worst),
              on: r.surfaces.join('/')
            })
          );
          assert.equal(r.state, 'racing', label);
          assert(r.moved > 25, label + ' moves');
          assert.equal(r.voice, car, label + ' uses its own engine');
          assert(r.rms > 0.03, label + ' is heard');
          assert(r.quiet < 12, label + ' never goes silent');
          assert(r.rivals > 0, label + ' rivals are heard');
          assert.deepEqual(errors, [], label);
        }
        const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('timberline.options')));
        assert.equal(kept.engine, 60, 'old settings survive');
        await page.close();
      })
    );
    console.log('PASS real-time races on five tracks with four cars');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
