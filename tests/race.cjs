const { args: browserArgs, shot, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch({ args: browserArgs });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', e => {
      errors.push(e);
      console.log(e);
    });
    await page.addInitScript(() => {
      window.gains = [];
      const gain = AudioContext.prototype.createGain;
      AudioContext.prototype.createGain = function () {
        const node = gain.call(this);
        gains.push(node);
        return node;
      };
      const original = WebGLRenderingContext.prototype.drawArrays;
      window.lights = {};
      WebGLRenderingContext.prototype.drawArrays = function (...args) {
        const name = this.getParameter(this.ARRAY_BUFFER_BINDING)?.name;
        if (name) lights[name] = (lights[name] || 0) + 1;
        return original.apply(this, args);
      };
    });
    await page.route('**/timberline-3d.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs
          .readFileSync('timberline-3d.js', 'utf8')
          .replace(
            loose('    playerMesh={'),
            "    for(const [net,name] of [[brakeLights,'brake'],[reverseLights,'reverse']])(net.normalBuffer??net.buffer).name=name;playerMesh={"
          )
      })
    );
    const test = `
 window.qa={
 get info(){return {state,screen,options,sceneActive,camera,turns:course.turns,binds,elapsed,penalty,lapTimes,records,rank:player.rank,health:player.health,distance:player.distance,x:player.x,yaw:player.yaw,field:racers.length+1,nextGate:player.nextGate}},
 run(n){for(let i=0;i<n;i++)update(STEP);updateHUD()},
 set(p){Object.assign(player,p)},
 damage(){damageCar(player,50)},
 scale(value){options.hud=value;apply()},
 
 drive(){
   const notes=new Set();
   let maxLane=0;
   for(let i=0;i<120000&&state==='racing';i++){
     const d=player.distance, h=scene3D.heading(d+55)-scene3D.heading(d);
     const error=Math.atan2(Math.sin(h),Math.cos(h))-player.yaw*Math.PI/180-player.x*.80-player.yawRate*.13-player.slip*.9-player.steer*.068;
     keys.right=error>.009;keys.left=error<-.009;keys.gas=player.speed<49;
     update(STEP);maxLane=Math.max(maxLane,Math.abs(player.x));
     if(i%60===0){updateHUD();if(turnBox.textContent)notes.add(turnBox.textContent.split(' ·')[0]);}
     if(player.distance>=player.nextGate*GATE_SPACING+12)break;
   }
   return [maxLane,[...notes],this.info];
 },
 obstacles(){
   const hits=new Set();
   for(let d=20;d<6200;d+=41)for(const side of [-1,1]){
     const v={distance:d,x:side*1.53,yaw:side*81,speed:108,slip:0};
     for(let i=0;i<70;i++){
       const move=scene3D.movePlayer(v,0,2);Object.assign(v,move);
       if(Math.abs(v.x)>FIELD_LIMIT+.001)throw Error('fence');
       if(move.impact){hits.add(move.impact.type);break;}
     }
   }
   return [...hits];
 }
 };
 `;
    await page.route('**/game.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs.readFileSync('game.js', 'utf8').replace(loose('  resize(); setupSavedRace();'), test + '  resize(); setupSavedRace();')
      })
    );
    const click = id => page.click('[data-go="' + id + '"]');
    const choose = (id, i) => page.selectOption('[data-option="' + id + '"]', { value: String(i) });
    const info = () => page.evaluate(() => qa.info);
    const key = k => page.keyboard.press(k);
    const wait = () => page.drawn(18);
    await page.goto('file://' + process.cwd() + '/index.html');
    await wait();
    assert((await info()).sceneActive);
    console.log('Turns', (await info()).turns);
    const hits = await page.evaluate(() => qa.obstacles());
    console.log(hits);
    assert(hits.includes('tree') && hits.includes('fence'));
    await key('Enter');
    await choose('laps', 0);
    await choose('opponents', 0);
    await click('race');
    await page.evaluate(() => qa.run(400));
    assert.equal((await info()).field, 2);
    await page.evaluate(() => qa.set({ x: 1.23, yaw: 67 }));
    await key('r');
    assert.equal((await info()).penalty, 4000);
    assert([0, 0.26].includes(Math.abs((await info()).x)), 'reset uses a clear lane');
    const [lane, notes, r] = await page.evaluate(() => qa.drive());
    console.log({ lane, notes, state: r.state, times: r.lapTimes, d: r.distance, x: r.x, yaw: r.yaw, rank: r.rank, gate: r.nextGate });
    assert.equal(r.state, 'finished');
    assert.equal(r.records.length, 1);
    assert(r.lapTimes[0] <= r.elapsed + 4000);
    assert(notes.some(note => /hairpin left/i.test(note)));
    assert.equal(r.nextGate, 9);
    assert(r.rank >= 1 && r.rank <= r.field);
    await page.screenshot({ path: shot('results.jpg') });
    await click('race');
    await key('Escape');
    await click('settings');
    // A busy computer lowers the resolution by itself; this check is about the quality setting alone.
    await page.evaluate(() => {
      qa.info.options.adaptive = false;
    });
    await choose('quality', 0);
    await wait();
    assert.equal(await page.evaluate(() => document.querySelector('#game-3d').width), 768);
    await click('fullscreen');
    await wait();
    assert(await page.evaluate(() => !!document.fullscreenElement));
    await click('fullscreen');
    await wait();
    assert(!(await page.evaluate(() => !!document.fullscreenElement)));
    await click('tab-Audio');
    for (const k of ['engine', 'sfx', 'wind', 'master']) await page.locator('[data-range=' + k + ']').press('Home');
    await wait();
    const volumes = await page.evaluate(() => gains.slice(0, 5).map(g => g.gain.value));
    console.log('Audio', volumes);
    assert.equal(volumes.length, 5);
    assert(volumes.every(v => v < 0.01));
    await click('tab-Gameplay');
    await choose('units', 1);
    await page.locator('[data-range=steer]').press('End');
    await choose('view', 1);
    await click('tab-Controls');
    await click('key-gas');
    await key('s');
    assert.equal((await info()).binds.gas, 'w');
    await key('z');
    assert.equal((await info()).binds.gas, 'z');
    assert.equal((await info()).state, 'paused');
    await click('back');
    await click('resume');
    await key('c');
    assert.equal((await info()).camera.mode, 'cockpit');
    await page.click('#camera-btn');
    assert.equal((await info()).camera.mode, 'chase');
    await key('c');
    await key('c');
    await key('m');
    await page.reload();
    await wait();
    const saved = await info();
    console.log('Reload', saved.options, saved.camera.mode);
    assert.equal(saved.camera.mode, 'cockpit');
    assert.equal(saved.options.steer, 150);
    assert(saved.options.mute);
    assert.equal(saved.options.master, 0);
    assert.equal(saved.binds.gas, 'z');
    await click('records');
    await wait();
    assert(/best lap/i.test(await page.innerText('.panel')));
    await click('back');
    await click('settings');
    await click('defaults');
    await click('back');
    await click('setup');
    await choose('laps', 1);
    await click('race');
    await page.evaluate(() => qa.run(400));
    await page.evaluate(() => qa.set({ speed: 65, gear: 2 }));
    await page.keyboard.down('s');
    await wait();
    await wait();
    await page.evaluate(() => qa.run(360));
    await wait();
    await page.keyboard.up('s');
    const lights = await page.evaluate(() => lights);
    console.log('Lights', lights);
    assert(lights.brake && lights.reverse);
    await key('Escape');
    await click('race');
    await page.evaluate(() => qa.run(400));
    for (const width of [1920, 1366, 1280, 1152, 1024, 800, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : Math.max(600, Math.round(width * 0.56)) });
      const boxes = await page.evaluate(() => {
        qa.scale(125);
        return ['.position-box', '.race-meta', '.race-actions', '.tachometer', '.minimap'].map(s =>
          document.querySelector(s).getBoundingClientRect().toJSON()
        );
      });
      for (const [i, a] of boxes.entries()) {
        assert(a.left >= 0 && a.right <= width, width + ' bounds');
        for (const b of boxes.slice(i + 1))
          assert(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom, width + ' overlap ' + i);
      }
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => qa.scale(100));
    await key('Escape');
    await click('race');
    await page.evaluate(() => qa.run(410));
    const three = (await page.evaluate(() => qa.drive()))[2];
    console.log('3L', three.lapTimes, three.distance, three.health);
    assert.equal(three.lapTimes.length, 3);
    await click('race');
    await key('Escape');
    await click('help');
    await key('Escape');
    await click('confirm');
    await click('home');
    await click('setup');
    await choose('laps', 2);
    await click('race');
    await page.evaluate(() => qa.run(410));
    const [max, turns, five] = await page.evaluate(() => qa.drive());
    console.log('5L', five.lapTimes, max, turns, five.distance);
    assert.equal(five.lapTimes.length, 5);
    assert.equal(five.records.filter(r => !['Abandoned', 'DNF', 'Eliminated'].includes(r.status)).length, 3);
    await click('race');
    await page.evaluate(() => {
      qa.run(400);
      qa.damage();
      qa.run(90);
      qa.damage();
      qa.run(9000);
    });
    if (await page.locator('#recovery-alternative').isVisible()) await page.locator('#recovery-alternative').click();
    const dnf = await info();
    assert.equal(dnf.health, 0);
    assert.equal(dnf.state, 'finished');
    assert.equal(dnf.records.filter(r => !['Abandoned', 'DNF', 'Eliminated'].includes(r.status)).length, 3);
    await page.evaluate(() => {
      localStorage.setItem('timberline.options', '{"hud":-10,"snow":34}');
      localStorage.setItem('timberline.records', 'not json');
      localStorage.setItem('timberline.keys', 'null');
    });
    await page.reload();
    await wait();
    const fresh = await info();
    assert.equal(fresh.options.hud, 100);
    assert.equal(fresh.records.length, 0);
    console.log('PASS: races, HUD, camera, storage, fullscreen, controls, damage and retirement');
    await page.addInitScript(() => {
      const ctx = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (k, ...args) {
        return k === 'webgl' ? null : ctx.call(this, k, ...args);
      };
    });
    await page.reload();
    await wait();
    assert(!(await info()).sceneActive);
    await click('setup');
    await click('race');
    assert.equal((await info()).camera.mode, 'chase');
    await key('c');
    assert.equal((await info()).camera.mode, 'hood');
    await key('c');
    assert.equal((await info()).camera.mode, 'chase');
    assert.equal(errors.length, 0);
  } finally {
    await browser.close();
  }
})();
