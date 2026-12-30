// Racing views and looking around: three views on every input, movement-based look that eases back by itself.
const { args, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch({ args });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } }),
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      if (!localStorage.getItem('timberline.camera')) localStorage.setItem('timberline.camera', 'passenger');
    });
    await page.route('**/game.js', r =>
      r.fulfill({
        contentType: 'text/javascript',
        body: readFileSync('game.js', 'utf8').replace(
          loose('  resize(); setupSavedRace();'),
          `
    window.look={
      get mode(){return camera.mode;},get state(){return state;},get at(){return [camera.x,camera.y];},
      go(){mode='quick';opponents=0;options.mute=true;startRace();countdown=0;state='racing';elapsed=5000;window.requestAnimationFrame=()=>0;this.time=performance.now();performance.now=()=>this.time;},
      view(v){while(camera.mode!==v)cycleCamera();this.run(1);},
      run(seconds){for(let i=0;i<Math.round(seconds*60);i++){this.time+=1000/60;player.speed=0;loop(this.time);}return this.at;},
      // Real pointer events, as the browser sends them.
      move(dx,dy){const e=new PointerEvent('pointermove',{pointerType:'mouse',movementX:dx,movementY:dy,bubbles:true});canvas.dispatchEvent(e);return this.at;},
      drag(dx,dy){const at=(type,x,y)=>canvas.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:7,clientX:x,clientY:y,bubbles:true}));
        canvas.setPointerCapture=()=>{};at('pointerdown',200,200);for(let i=1;i<=10;i++)at('pointermove',200+dx*i/10,200+dy*i/10);const held=this.at;at('pointerup',200+dx,200+dy);return held;},
      stick(x,y,seconds){useInput('controller');const own=pollController;navigator.getGamepads=()=>[{connected:true,mapping:'standard',index:0,axes:[0,0,x,y],buttons:Array.from({length:17},()=>({value:0,pressed:false}))}];focused=true;const out=this.run(seconds);return out;},
      angles(){const v=scene3D.viewState();return [v.yaw*180/Math.PI,v.pitch*180/Math.PI];},
      blur(){window.dispatchEvent(new Event('blur'));return [this.at,state];},
      options
    };
    resize(); setupSavedRace();`
        )
      })
    );
    await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
    const on = fn => page.evaluate(fn);
    assert.equal(await on(() => look.mode), 'chase', 'a saved view that was removed becomes Chase');
    await on(() => look.go());
    const order = await on(() => {
      const seen = [];
      for (let i = 0; i < 4; i++) {
        seen.push(look.mode);
        document.querySelector('#camera-btn').click();
      }
      while (look.mode !== 'chase') document.querySelector('#camera-btn').click();
      return seen;
    });
    assert.deepEqual(order, ['chase', 'hood', 'cockpit', 'chase']);
    for (const view of ['chase', 'hood', 'cockpit']) {
      await on(`look.view('${view}')`);
      assert.deepEqual(await on(() => look.move(2, 0)), [0, 0], view + ' ignores a bump');
      await on(() => look.run(1));
      const turned = await on(() => {
        for (let i = 0; i < 40; i++) look.move(30, 0);
        return look.at;
      });
      assert.equal(turned[0], 1, view + ' turns to its limit');
      const held = await on(() => look.run(0.25));
      assert.equal(held[0], 1, view + ' holds while the hand rests briefly');
      const angle = await on(() => look.angles());
      const back = await on(() => look.run(0.75));
      assert(Math.abs(back[0]) < 0.06, view + ' eases back ' + back);
      assert.deepEqual(await on(() => look.run(0.5)), [0, 0]);
      const up = await on(() => {
        for (let i = 0; i < 40; i++) look.move(0, -30);
        return look.at;
      });
      assert.equal(up[1], 1, view + ' looks up');
      if (view === 'cockpit') assert(angle[0] > 80 && angle[0] <= 90.1, 'the head turns 90 degrees: ' + angle);
      const dropped = await on(() => {
        look.move(20, 0);
        document.querySelector('#camera-btn').click();
        return look.at;
      });
      assert.deepEqual(dropped, [0, 0], 'changing view looks ahead again');
      await on(() => look.run(1));
    }
    const drag = await on(() => {
      look.view('cockpit');
      return look.drag(150, -60);
    });
    assert(drag[0] > 0.2 && drag[1] > 0.1, 'a finger turns the view ' + drag);
    assert.deepEqual(await on(() => look.run(1.4)), [0, 0], 'and it returns when lifted');
    const stick = await on(() => look.stick(1, 0, 1.2));
    assert(stick[0] > 0.97, 'the right stick turns the view ' + stick);
    assert.deepEqual(await on(() => look.stick(0, 0, 1.5)), [0, 0]);
    const slow = await on(() => {
      look.options.lookReturn = 50;
      look.view('chase');
      look.run(1);
      for (let i = 0; i < 40; i++) look.move(30, 0);
      return look.run(0.75);
    });
    assert(slow[0] > 0.15, 'return speed setting ' + slow);
    const blurred = await on(() => {
      look.move(60, 0);
      return look.blur();
    });
    assert.deepEqual(blurred, [[0, 0], 'paused'], 'losing focus looks ahead and pauses');
    assert.deepEqual(errors, []);
    console.log('PASS three views, movement-based look, touch, right stick, dead zone and reset');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
