// Replays: recording, the library, saving and export, the results screen, the replay bar and pop-ups.

// Formerly tests/build14.cjs.
async function part1() {
  const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
  const { loose } = require('./support/loose.cjs');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const { pathToFileURL } = require('node:url');

  async function browser() {
    const b = await launch({ args: browserArgs });
    try {
      const p = await b.newPage({ viewport: { width: 960, height: 600 }, reducedMotion: 'reduce', acceptDownloads: true });
      const errors = [],
        glWarnings = [];
      p.on('pageerror', e => errors.push(e.message));
      p.on('console', m => {
        if (/INVALID_OPERATION|INVALID_FRAMEBUFFER|Timberline is using its Canvas renderer/.test(m.text())) glWarnings.push(m.text());
      });
      const hook = [
        '  window.qa14={',
        '    tick(s){for(let i=0;i<Math.round(s/STEP);i++)update(STEP);updateHUD();},',
        '    session(laps){',
        "      mode='quick';TOTAL_LAPS=laps;opponents=2;grid=2;selectTrack(0);weatherMode=0;startRace();",
        '      this.tick(3.4);let i=0;',
        "      while(i++<laps*15500&&state==='racing'){",
        '        const d=player.distance,aim=course.bend(d);',
        '        const tangent=course.heading(d+course.ratio*(3+player.speed*.07))-course.heading(d);',
        "        const cap=Math.min(52,Math.max(24,3.6*Math.sqrt((player.surface==='ice'?2.55:3.85)/Math.max(.006,Math.abs(aim)/18))));",
        '        const err=Math.atan2(Math.sin(tangent),Math.cos(tangent))-player.yaw*Math.PI/180-player.x*.80-player.slip*.9-player.yawRate*.13-player.steer*.085;',
        '        keys.right=err>.017;keys.left=err<-.017;keys.gas=player.speed<cap-1;keys.brake=player.speed>cap+5;',
        '        update(STEP);',
        '        if(player.distance>player.nextGate*GATE_SPACING+18)resetOnTrack();',
        '      }',
        "      for(let j=0;j<6000&&state==='classifying';j++)update(STEP);",
        '      return {state,laps:lapTimes.length,rivals:racers.filter(r=>r.finishTime!==undefined).length,',
        '        meters:latestReplay?.meta.metrics.meters,peak:latestReplay?.meta.metrics.top,clips:latestReplay?.events.length};',
        '    },',
        '    recovery(fast){',
        "      mode='quick';startRace();this.tick(3.4);options.fastTow=fast;",
        '      for(const r of racers)r.retired=true;',
        '      Object.assign(player,{distance:480,x:0,speed:0,yaw:0,heading:course.heading(480),health:39});',
        "      damageCar(player,7,{type:'tree',nx:0,nz:-1});requestTow();",
        '      const start=elapsed;',
        '      for(let i=0;i<7000&&player.recoveryRequested;i++)update(STEP);',
        '      const end=elapsed,charge=penalty;keys.gas=true;this.tick(1);keys.gas=false;',
        '      saveAbandonment();',
        '      return {duration:end-start,charge,health:player.health,events:latestReplay.events,time:latestReplay.meta.duration};',
        '    },',
        '    snapshot(){return {elapsed,penalty,d:player.distance,damage:{...player.damage},career:JSON.stringify(career),records:JSON.stringify(records)};},',
        '    library(){return openLibrary();},',
        '    replayPose(){return {mode:studioFrame?.studio.view,target:studioFrame?.player.id,recovery:studioFrame?.recovery?.phase,',
        '      speed:studioFrame?.player.speed,display:studioFrame?.elapsed};},',
        '    async saved(){return replaySystem.list();},',
        '    frameCost(level){',
        '      const gl=sceneCanvas.getContext("webgl"),pixel=new Uint8Array(4);',
        '      const opts={...options,world:level,shadow:level,detail:level,res:level===0?60:80};',
        '      const draw=()=>{scene3D.render({options:opts,now:performance.now(),renderScale:1,day:trackData.daylight[dayMode],conditions:weatherNow,',
        '        player,racers,recovery:null,roadState,state:"racing",motion:false,width:960,height:560,dt:STEP,elapsed,camera:{mode:"chase",x:0,y:0}});',
        '        gl.readPixels(gl.canvas.width>>1,gl.canvas.height>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);};',
        '      for(let i=0;i<3;i++)draw();const start=performance.now();for(let i=0;i<12;i++)draw();',
        '      return {ms:(performance.now()-start)/12,error:gl.getError()};',
        '    },',
        '    exerciseLesson(){startAcademy(1);const start=player.distance;keys.gas=true;',
        '      for(let i=0;i<1500&&player.speed<52;i++)update(STEP);keys.gas=false;keys.brake=true;',
        "      for(let i=0;i<1500&&state==='racing';i++)update(STEP);keys.brake=false;",
        '      return {done:academyComplete,meters:(player.distance-start)/course.ratio};',
        '    }',
        '  };',
        '  resize(); setupSavedRace();'
      ].join('\n');
      const source = fs.readFileSync('game.js', 'utf8').replace(loose('  resize(); setupSavedRace();'), hook);
      await p.route('**/game.js', route => route.fulfill({ contentType: 'text/javascript', body: source }));
      await p.goto(pathToFileURL(process.cwd() + '/index.html').href);
      const button = id => p.locator('[data-go="' + id + '"]');
      const action = id => p.locator('[data-studio="' + id + '"]');
      await button('settings').click();
      await button('tab-Co-driver').click();
      assert.equal(await p.locator('[role=tab][aria-selected=true]').textContent(), 'Co-driver');
      assert(await p.locator('[data-toggle=notesVisual]').isVisible());
      await button('tab-Graphics').click();
      assert.equal(await p.locator('[role=tab][aria-selected=true]').count(), 1);
      assert.equal(await p.locator('[role=tabpanel]').getAttribute('aria-label'), 'Graphics');
      assert(await p.locator('[data-option=quality]').isVisible());
      await button('back').click();
      await button('setup').click();
      await button('race').click();
      await p.evaluate(() => qa14.tick(4.35));
      const low = await p.evaluate(() => qa14.frameCost(0)),
        medium = await p.evaluate(() => qa14.frameCost(1));
      assert.equal(low.error, 0);
      assert.equal(medium.error, 0);
      console.log(
        'Chromium software WebGL at 960 × 560, synchronous sample: Low ' + low.ms.toFixed(1) + ' ms, Medium ' + medium.ms.toFixed(1) + ' ms'
      );
      await p.locator('#pause-btn').click();
      const frozen = await p.evaluate(() => qa14.snapshot());
      await button('photo-mode').click();
      await p.locator('[data-rig=pitch]').fill('0.8');
      await p.drawn(20);
      await action('exit').click();
      assert.deepEqual(await p.evaluate(() => qa14.snapshot()), frozen);
      for (const laps of [1, 3]) {
        const result = await p.evaluate(n => qa14.session(n), laps);
        assert.equal(result.state, 'finished', JSON.stringify(result));
        assert.equal(result.laps, laps);
        assert.equal(result.rivals, 2);
        assert(result.meters > 400 * laps && result.peak >= 40 && result.clips > laps * 7, JSON.stringify(result));
      }
      const before = await p.evaluate(() => qa14.snapshot());
      await button('watch-latest').click();
      for (const camera of ['cockpit', 'hood', 'trackside', 'low', 'free', 'director', 'chase']) {
        await action('pop-camera').click();
        await action('view-' + camera).click();
        await p.drawn(6);
        assert(await p.evaluate(() => qa14.replayPose().mode));
      }
      await action('pop-driver').click();
      await action('driver-1').click();
      await p.waitForFunction(() => qa14.replayPose().target === 1);
      await action('pop-more').click();
      await action('frame-next').click();
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => qa14.replayPose().display > 0);
      await action('speed').click();
      assert.equal(await action('speed').innerText(), '2×');
      await action('play').click();
      await p.waitForFunction(() => qa14.replayPose().display > 110);
      await action('play').click();
      await action('pop-more').click();
      await action('photo').click();
      await p.locator('.photo-advanced summary').click();
      if (await p.locator('[data-rig=blur]').count()) await p.locator('[data-rig=blur]').fill('0.6');
      await p.locator('[data-rig=exposure]').fill('0.45');
      await action('tone-3').click();
      const [png] = await Promise.all([p.waitForEvent('download'), action('capture').click()]);
      await png.saveAs(shot('timberline14-test-export.png'));
      const bytes = fs.readFileSync(shot('timberline14-test-export.png'));
      assert.equal(bytes.readUInt32BE(0), 0x89504e47);
      assert(bytes.readUInt32BE(16) > 1400 && bytes.length > 60000);
      await action('exit').click();
      await action('exit').click();
      assert.deepEqual(await p.evaluate(() => qa14.snapshot()), before);
      await button('result-more').click();
      await button('telemetry-latest').click();
      assert.match(await p.locator('.telemetry-stats').textContent(), /Fastest lap/);
      await p.locator('[data-chart]').selectOption('laps');
      assert.match(await p.locator('[data-telemetry-value]').textContent(), /Lap 1/);
      await button('telemetry-back').click();
      console.log(
        'PASS real one- and three-lap races with AI, eight cameras, timeline step, 2x playback, telemetry and a high-resolution PNG with no race mutations'
      );

      const normal = await p.evaluate(() => qa14.recovery(false));
      const fast = await p.evaluate(() => qa14.recovery(true));
      assert.equal(normal.charge, 4000);
      assert.equal(fast.charge, 4000);
      assert.equal(normal.duration, fast.duration);
      assert.equal(normal.health, fast.health);
      const winch = fast.events.find(e => e.type === 'recovery' && e.label.includes('winch'));
      const hit = fast.events.find(e => e.type === 'collision');
      assert(winch && hit, JSON.stringify(fast));
      await p.evaluate(() => qa14.library());
      await button('watch-latest').click();
      const seek = p.locator('[data-replay-seek]');
      const go = async t =>
        seek.evaluate((node, value) => {
          node.value = value;
          node.dispatchEvent(new Event('input', { bubbles: true }));
        }, Math.round(t));
      await go(winch.t + 400);
      await p.waitForFunction(() => qa14.replayPose().recovery === 'winch');
      await go(hit.t - 10);
      await p.waitForFunction(t => qa14.replayPose().display < t && qa14.replayPose().recovery === undefined, hit.t);
      await go(fast.time - 40);
      await p.waitForFunction(() => qa14.replayPose().recovery === undefined);
      await action('exit').click();
      await button('save-replay').click();
      await p.waitForFunction(async () => (await qa14.saved()).some(row => row.key !== 'latest'));
      const saved = (await p.evaluate(() => qa14.saved())).find(e => e.key !== 'latest');
      assert(saved);
      await p.locator('[data-rename="' + saved.key + '"]').fill('Recovery test');
      await button('rename-' + saved.key).click();
      await p.waitForFunction(async key => (await qa14.saved()).some(row => row.key === key && row.title === 'Recovery test'), saved.key);
      await p.reload();
      await button('records').click();
      await button('library').click();
      await p.getByRole('heading', { name: 'Recovery test', exact: true }).waitFor();
      await button('remove-' + saved.key).click();
      await button('delete-replay-confirm').click();
      await p.waitForFunction(async key => !(await qa14.saved()).some(row => row.key === key), saved.key);
      assert(!(await p.evaluate(() => qa14.saved())).some(row => row.key === saved.key));
      const lesson = await p.evaluate(() => qa14.exerciseLesson());
      assert(lesson.done && lesson.meters > 12 && lesson.meters < 200, JSON.stringify(lesson));
      console.log(
        'PASS collision and recovery seeks, equal recovery penalties, save/reload/rename/delete, abandonment, settings and a complete braking lesson'
      );
      assert.deepEqual(errors, []);
      assert.deepEqual(glWarnings, []);
    } finally {
      await b.close();
    }
  }

  await browser();
}

// Formerly tests/replay.cjs.
async function part2() {
  // Build 20 results and replay screens. Results: the place and time first, one stats row, a finishing-order table.
  // Replay: one slim bar, pop-ups, event dots, shortcuts, the idle fade and phones.
  // TIMBERLINE_SHOTS=folder saves pictures of the bar.
  const { args, launch } = require('./support/browser.cjs');
  const { loose } = require('./support/loose.cjs');
  const { pathToFileURL } = require('node:url');
  const fs = require('node:fs');
  const path = require('node:path');
  const assert = require('node:assert/strict');
  const url = pathToFileURL(process.cwd() + '/index.html').href;
  const shots = process.env.TIMBERLINE_SHOTS;
  const hook = `window.qaReplay={
      race(){
        mode='quick';TOTAL_LAPS=1;opponents=2;grid=2;selectTrack(0);weatherMode=0;startRace();
        for(let i=0;i<Math.round(3.4/STEP);i++)update(STEP);
        let i=0;
        while(i++<15500&&state==='racing'){
          const d=player.distance,aim=course.bend(d);
          const tangent=course.heading(d+course.ratio*(3+player.speed*.07))-course.heading(d);
          const cap=Math.min(52,Math.max(24,3.6*Math.sqrt((player.surface==='ice'?2.55:3.85)/Math.max(.006,Math.abs(aim)/18))));
          const err=Math.atan2(Math.sin(tangent),Math.cos(tangent))-player.yaw*Math.PI/180-player.x*.80-player.slip*.9-player.yawRate*.13-player.steer*.085;
          keys.right=err>.017;keys.left=err<-.017;keys.gas=player.speed<cap-1;keys.brake=player.speed>cap+5;
          update(STEP);
          if(player.distance>player.nextGate*GATE_SPACING+18)resetOnTrack();
        }
        for(let j=0;j<6000&&state==='classifying';j++)update(STEP);
        keys.right=keys.left=keys.gas=keys.brake=false;
        return {state,events:latestReplay?.events.filter(e=>e.type!=='offroad').length,duration:latestReplay?.meta.duration,track:course.name};
      },
      get record(){return studio.replay;},
      get rig(){return {...studio.rig};},
      pose(){return {view:studioFrame?.studio.view,target:studioFrame?.player.id,display:studioFrame?.elapsed,active:studio.active,mode:studio.photo?'photo':'replay'};},
    };
    resize(); setupSavedRace();`;
  const source = fs.readFileSync('game.js', 'utf8').replace(loose('  resize(); setupSavedRace();'), hook);

  await (async () => {
    const browser = await launch({ args });
    // Boxes of the bar's visible buttons and dots, to check that nothing sits on anything else.
    const layout = page =>
      page.evaluate(() => {
        const box = e => {
          const r = e.getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom };
        };
        const shown = e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden';
        const buttons = [...document.querySelectorAll('#studio .replay-row button, #studio .replay-close')]
          .filter(shown)
          .map(e => [e.dataset.studio, box(e)]);
        const dots = [...document.querySelectorAll('#studio .replay-markers button')].map(e => box(e));
        const hit = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
        const clash = [];
        for (let i = 0; i < buttons.length; i++) {
          for (let j = i + 1; j < buttons.length; j++)
            if (hit(buttons[i][1], buttons[j][1])) clash.push(buttons[i][0] + '/' + buttons[j][0]);
          if (dots.some(d => hit(d, buttons[i][1]))) clash.push('dot/' + buttons[i][0]);
        }
        const outside = buttons.filter(([, b]) => b.l < 0 || b.t < 0 || b.r > innerWidth + 0.5 || b.b > innerHeight + 0.5).map(([n]) => n);
        const bar = document.querySelector('#studio .replay-bar').getBoundingClientRect();
        const time = document.querySelector('#studio .replay-time').getBoundingClientRect(),
          track = document.querySelector('#studio .replay-track').getBoundingClientRect();
        return {
          clash,
          outside,
          bar: Math.round(bar.height),
          timeOnTrackRow: Math.abs((time.top + time.bottom) / 2 - (track.top + track.bottom) / 2) < 8
        };
      });
    try {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await context.newPage(),
        problems = [];
      page.on('pageerror', e => problems.push(e.message));
      page.on('console', m => {
        if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) problems.push(m.text());
      });
      await page.route('**/game.js', route => route.fulfill({ contentType: 'text/javascript', body: source }));
      await page.goto(url);
      const race = await page.evaluate(() => qaReplay.race());
      assert.equal(race.state, 'finished');
      assert(race.events >= 3, JSON.stringify(race));
      const pose = () => page.evaluate(() => qaReplay.pose());

      // Results: big place and total time, best lap and penalties in one row, the field in a table.
      const head = await page.locator('.result-place strong').innerText();
      assert.match(head, /^P[1-3]$/);
      assert.match(await page.locator('.result-total strong').innerText(), /^\d+:\d\d\.\d{3}$/);
      const stats = page.locator('.result-stats > div');
      assert.equal(await stats.count(), 3);
      const tops = await stats.evaluateAll(cells => cells.map(c => Math.round(c.getBoundingClientRect().top)));
      assert.equal(new Set(tops).size, 1, 'one row');
      assert.match(await page.locator('.result-stats').innerText(), /best lap[\s\S]*penalties/i);
      assert.equal(await page.locator('.result-order tbody tr').count(), 3);
      assert.equal(await page.locator('.result-order tr.you').count(), 1);
      const placeSize = await page.locator('.result-place strong').evaluate(e => parseFloat(getComputedStyle(e).fontSize));
      assert(placeSize >= 60, 'the place is the biggest thing on the screen');
      const main = await page.locator('.result-actions button').evaluateAll(list => list.map(b => b.dataset.go));
      assert.deepEqual(main, ['home', 'race', 'watch-latest', 'result-more']);
      assert.equal(await page.locator('.result-actions button').first().innerText(), 'CONTINUE');
      assert.equal(await page.locator('#result-more').isHidden(), true);
      for (const id of ['telemetry-latest', 'save-replay'])
        assert.equal(await page.locator('[data-go="' + id + '"]').isVisible(), false, id + ' waits under More');
      await page.locator('[data-go=result-more]').click();
      assert.equal(await page.locator('[data-go=result-more]').getAttribute('aria-expanded'), 'true');
      for (const id of ['telemetry-latest', 'save-replay', 'setup']) assert(await page.locator('[data-go="' + id + '"]').isVisible(), id);
      const list = await page.locator('#result-more').boundingBox(),
        bar = await page.locator('.result-actions').boundingBox();
      assert(list.y + list.height <= bar.y + 1, 'the opened list is not hidden behind the action row');
      const actions = await page.locator('.result-actions').boundingBox();
      assert(actions.y + actions.height <= 720, 'the actions stay in view');
      if (shots) await page.screenshot({ path: path.join(shots, 'results-wide.jpg'), type: 'jpeg', quality: 82 });
      await page.setViewportSize({ width: 390, height: 844 });
      const phone = await page.locator('.result-actions').boundingBox();
      assert(phone.y + phone.height <= 844 && phone.x >= 0 && phone.x + phone.width <= 390.5, 'phone actions ' + JSON.stringify(phone));
      if (shots) await page.screenshot({ path: path.join(shots, 'results-390.jpg'), type: 'jpeg', quality: 82 });
      await page.setViewportSize({ width: 1280, height: 720 });
      const act = id => page.locator(`#studio [data-studio="${id}"]`);
      await page.locator('[data-go="watch-latest"]').click();
      await page.drawn(4);

      // The bar: slim, at the bottom, with play, time, speed, camera, driver and more.
      const first = await layout(page);
      assert(first.bar >= 70 && first.bar <= 100, 'bar height ' + first.bar);
      assert.deepEqual(first.clash, []);
      assert.deepEqual(first.outside, []);
      for (const id of ['play', 'speed', 'pop-camera', 'pop-driver', 'pop-more', 'exit']) assert(await act(id).isVisible(), id);
      assert.equal(await page.locator('#studio select').count(), 0, 'no drop-down lists in the replay bar');
      assert.match(await page.locator('#studio .replay-time').innerText(), /^0:00 \/ \d+:\d\d$/);
      const label = await page.locator('#studio .replay-label').innerText();
      assert.match(label, new RegExp(race.track, 'i'));
      assert.match(label, /lap 1 \/ 1/i);
      const close = await act('exit').boundingBox();
      assert(close.x > 1180 && close.y < 40, 'exit sits top-right');
      assert.equal(await page.evaluate(() => localStorage.getItem('timberline.replay-hints')), 'seen');
      assert(await page.locator('#studio .replay-hints').isVisible(), 'shortcuts are shown the first time');
      if (shots) await page.screenshot({ path: path.join(shots, 'replay-wide.jpg'), type: 'jpeg', quality: 82 });

      // Speed cycles 0.25×–2×.
      const seen = [];
      for (let i = 0; i < 4; i++) {
        await act('speed').click();
        seen.push(await act('speed').innerText());
      }
      assert.deepEqual(seen, ['2×', '0.25×', '0.5×', '1×']);

      // Camera and driver pop-ups.
      await act('pop-camera').click();
      assert.equal(await act('pop-camera').getAttribute('aria-expanded'), 'true');
      if (shots) await page.screenshot({ path: path.join(shots, 'replay-camera.jpg'), type: 'jpeg', quality: 82 });
      await act('view-hood').click();
      await page.waitForFunction(() => qaReplay.pose().view === 'hood');
      assert.equal(await page.locator('#studio [data-pop=camera]').isHidden(), true, 'choosing closes the pop-up');
      await act('pop-camera').click();
      await page.keyboard.press('ArrowDown');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.studio), 'view-cockpit', 'arrows move through the pop-up');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.studio), 'pop-camera', 'focus returns to its button');
      await act('pop-driver').click();
      await act('driver-1').click();
      await page.waitForFunction(() => qaReplay.pose().target === 1);
      assert.match(await act('pop-driver').innerText(), new RegExp(await page.evaluate(() => qaReplay.record.meta.cars[1].name)));

      // Shortcuts: 1–4 cameras, C next camera, Space, arrows and H.
      await page
        .locator('#studio .replay-label')
        .click({ force: true })
        .catch(() => {});
      await page.mouse.click(640, 300);
      await page.keyboard.press('3');
      await page.waitForFunction(() => qaReplay.pose().view === 'cockpit');
      await page.keyboard.press('1');
      await page.waitForFunction(() => qaReplay.pose().view === 'chase');
      await page.keyboard.press('c');
      await page.waitForFunction(() => qaReplay.pose().view === 'hood');
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => qaReplay.pose().display >= 4900);
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => qaReplay.pose().display < 100);
      await page.keyboard.press('Shift+ArrowRight');
      await page.waitForFunction(() => qaReplay.pose().display > 0 && qaReplay.pose().display < 400);
      await page.keyboard.press('Space');
      await page.waitForFunction(() => qaReplay.pose().display > 900);
      // The bar fades after three still seconds while playing and comes back on movement.
      await page.waitForFunction(() => document.querySelector('#studio').classList.contains('idle'), null, { timeout: 6000 });
      await page.mouse.move(600, 320);
      await page.mouse.move(640, 340);
      assert.equal(await page.evaluate(() => document.querySelector('#studio').classList.contains('idle')), false);
      await page.keyboard.press('Space');
      const paused = (await pose()).display;
      await page.waitForTimeout(300);
      assert(Math.abs((await pose()).display - paused) < 1, 'Space pauses');
      await page.keyboard.press('h');
      assert.equal(await page.locator('#studio .replay-bar').isHidden(), true, 'H hides the controls');
      await page.keyboard.press('h');
      assert(await page.locator('#studio .replay-bar').isVisible());

      // Event dots jump on click and carry a tooltip.
      const dot = page.locator('#studio .replay-markers button').nth(1);
      const tip = await dot.getAttribute('data-tip');
      assert.match(tip, /^\d+:\d\d · /);
      const at = await page.evaluate(() => qaReplay.record.events.filter(e => e.type !== 'offroad')[1].t);
      await dot.click();
      await page.waitForFunction(t => Math.abs(qaReplay.pose().display - t) < 40, at);

      // "More": restart, frame step, jump to event, save and photo.
      await act('pop-more').click();
      for (const id of ['restart', 'frame-back', 'frame-next', 'save', 'photo']) assert(await act(id).isVisible(), id);
      assert(await page.locator('#studio .replay-jumps [data-studio="event-0"]').isVisible());
      if (shots) await page.screenshot({ path: path.join(shots, 'replay-more.jpg'), type: 'jpeg', quality: 82 });
      await act('frame-next').click();
      assert(await act('frame-next').isVisible(), 'frame steps keep the menu open');
      await act('save').click();
      await page.waitForFunction(() => /saved/i.test(document.querySelector('#studio [data-studio-status]').textContent));
      await act('pop-more').click();
      await page.locator('#studio .replay-jumps [data-studio="event-0"]').click();
      const event0 = await page.evaluate(() => qaReplay.record.events.filter(e => e.type !== 'offroad')[0].t);
      await page.waitForFunction(t => Math.abs(qaReplay.pose().display - t) < 40, event0);
      await act('pop-more').click();
      await act('photo').click();
      await page.waitForFunction(() => qaReplay.pose().mode === 'photo');
      // Photo Mode: three sliders, a colour list and a big button; the rest waits under "Advanced".
      const visible = () =>
        page.evaluate(() => [...document.querySelectorAll('#studio [data-rig]')].filter(e => e.checkVisibility()).map(e => e.dataset.rig));
      assert.deepEqual(await visible(), ['distance', 'pitch', 'fov']);
      assert.equal(await page.locator('#studio .photo-colors [role=radio]').count(), 4);
      assert.equal(await page.locator('#studio select').count(), 0);
      const take = await page.locator('#studio .photo-take').boundingBox();
      assert(take.height >= 48, 'Take photo is the largest button');
      if (shots) await page.screenshot({ path: path.join(shots, 'photo-wide.jpg'), type: 'jpeg', quality: 82 });
      await page.locator('#studio .photo-advanced summary').click();
      const advanced = await visible();
      for (const key of ['roll', 'exposure', 'contrast', 'hud', 'grid']) assert(advanced.includes(key), key);
      await act('tone-2').click();
      assert.equal(await page.locator('#studio [data-tone="2"]').getAttribute('aria-checked'), 'true');
      assert.equal((await page.evaluate(() => qaReplay.rig)).tone, 2);
      // Drag orbits, the wheel zooms, and their sliders follow.
      const before = await page.evaluate(() => qaReplay.rig);
      await page.mouse.move(400, 300);
      await page.mouse.down();
      await page.mouse.move(470, 340, { steps: 4 });
      await page.mouse.up();
      await page.mouse.move(400, 300);
      await page.mouse.wheel(0, 300);
      const after = await page.evaluate(() => qaReplay.rig);
      assert.notEqual(after.yaw, before.yaw);
      assert(after.pitch > before.pitch);
      assert(after.distance > before.distance);
      assert.equal(Number(await page.locator('#studio [data-rig=distance]').inputValue()).toFixed(1), after.distance.toFixed(1));
      await page.keyboard.press('h');
      assert.equal(await page.locator('#studio .photo-panel').isHidden(), true, 'H hides the panel');
      await page.keyboard.press('h');
      const [png] = await Promise.all([page.waitForEvent('download'), page.locator('#studio .photo-take').click()]);
      assert.match(png.suggestedFilename(), /\.png$/);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.drawn(2);
      const sheet = await page.locator('#studio .photo-panel').boundingBox();
      assert(
        sheet.x >= 0 && sheet.x + sheet.width <= 390 && sheet.y + sheet.height <= 844 && sheet.height <= 844 * 0.5,
        'phone sheet ' + JSON.stringify(sheet)
      );
      if (shots) await page.screenshot({ path: path.join(shots, 'photo-390.jpg'), type: 'jpeg', quality: 82 });
      await page.setViewportSize({ width: 1280, height: 720 });
      await act('exit').click();
      await page.waitForFunction(() => qaReplay.pose().mode === 'replay' && qaReplay.pose().active);
      assert(await act('pop-camera').isVisible(), 'back from Photo Mode to the replay');

      // Esc closes a pop-up first, then the replay.
      await act('pop-driver').click();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#studio [data-pop=driver]').isHidden(), true);
      assert.equal((await pose()).active, true);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !qaReplay.pose().active);

      // The shortcuts show only once.
      await page.locator('[data-go="watch-latest"]').click();
      assert.equal(await page.locator('#studio .replay-hints').isHidden(), true);

      // Phones: two tidy rows, nothing on top of anything, nothing off screen.
      for (const [width, height] of [
        [390, 844],
        [844, 390],
        [1920, 1080]
      ]) {
        await page.setViewportSize({ width, height });
        await page.drawn(2);
        const fit = await layout(page);
        assert.deepEqual(fit.clash, [], width + '×' + height);
        assert.deepEqual(fit.outside, [], width + '×' + height);
        if (width === 390) {
          assert(fit.timeOnTrackRow, 'time shares the timeline row on phones');
          assert(fit.bar <= 110, 'phone bar ' + fit.bar);
        }
        if (shots) await page.screenshot({ path: path.join(shots, 'replay-' + width + '.jpg'), type: 'jpeg', quality: 82 });
      }
      await page.keyboard.press('Escape');
      assert.deepEqual(problems, []);
      console.log(
        'PASS replay bar, speed, camera and driver pop-ups, event dots, More menu, shortcuts, idle fade, Photo Mode return and phones'
      );
    } finally {
      await browser.close();
    }
  })();
}

(async () => {
  await part1();
  await part2();
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
