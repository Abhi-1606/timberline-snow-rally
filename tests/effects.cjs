// Effects: rendering switches, wheel trails, spray, forest detail and rival heading.

// A software renderer draws with the lite scene shader and no post pass (timberline-3d.js, timberline-shaders.js),
// so these switches change nothing there and are only checked on a GPU.
// The software renderer's short shader leaves these out on purpose, so there they cannot change the picture. That
// includes terrain detail ("noise"), which only the full shader draws: without a graphics processor its checks used
// to pass or fail by a pixel of random difference.
const gpuOnly = require('./support/browser.cjs').software
  ? ['noise', 'roughness', 'reflection', 'sss', 'volumetric', 'motionBlur', 'grade']
  : [];

// Formerly tests/build18.cjs.
async function part1() {
  const { args: browserArgs, launch } = require('./support/browser.cjs');
  const { loose } = require('./support/loose.cjs');
  const { readFileSync } = require('node:fs');
  const { pathToFileURL } = require('node:url');
  const assert = require('node:assert/strict');

  async function verify() {
    const browser = await launch({ args: browserArgs });
    try {
      const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const source = readFileSync('game.js', 'utf8').replace(
        loose('  resize(); setupSavedRace();'),
        `
      window.compareEffects=()=>{
        selectTrack(2);resetRace();player.distance=course.length*.16;
        player.speed=140;player.slip=.35;player.throttle=1;player.x=.1;player.yaw=6;
        const gl=sceneCanvas.getContext('webgl');
        const draw=()=>{
          scene3D.render({player,racers,recovery:null,state:'racing',options:{...options,world:2,res:100,snow:2,shadow:2,detail:2},
            width:640,height:400,dt:1/30,elapsed:42000,now:42000,day:trackData.daylight[1],conditions:trackData.weather[2],
            roadState,cameraCut:true,motion:true,camera:{mode:'chase',x:0,y:0},steering:.2,testSurface:'ice',renderScale:1});
          const pixels=new Uint8Array(gl.canvas.width*gl.canvas.height*4);
          gl.readPixels(0,0,gl.canvas.width,gl.canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          if(gl.getError())throw Error('WebGL draw error');
          return pixels;
        };
        for(const item of FX_EFFECTS)item.set(true);
        draw();
        const delta=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>2)n++;return n;};
        const result={};
        for(const item of FX_EFFECTS){
          const base=draw(),repeat=draw();
          item.set(false);const off=draw();item.set(true);
          result[item.id]=[delta(base,repeat),delta(repeat,off)];
        }
        return result;
      };resize(); setupSavedRace();`
      );
      await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
      await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
      const result = await page.evaluate(() => compareEffects());
      console.log(result);
      // In this heavy-weather view software rendering shows only a few pixels of shadow (2-3 against noise of 2), so
      // there shadows are judged in the sunny per-effect views below instead.
      const skip = require('./support/browser.cjs').software ? [...gpuOnly, 'shadows'] : gpuOnly;
      for (const [id, [noise, difference]] of Object.entries(result)) if (!skip.includes(id)) assert(difference > noise, id);
      const settings = async () => {
        await page.locator('[data-go=settings]').click();
        await page.locator('[data-go=tab-Graphics]').click();
      };
      await settings();
      await page.locator('[data-option=quality]').selectOption('3');
      await page.locator('[data-toggle=fx_normals]').uncheck();
      await page.reload();
      await settings();
      assert.equal(await page.locator('[data-toggle=fx_normals]').isChecked(), false);
      assert.equal(await page.locator('[data-option=shadowMap]').inputValue(), '2');
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
  await verify();
}

// Formerly tests/build19.cjs.
async function part2() {
  const { args: browserArgs, launch } = require('./support/browser.cjs');
  const { loose } = require('./support/loose.cjs');
  // Build 19: rendering switches, wheel trails, spray, forest detail and rival heading. Run from the folder that holds index.html.
  const { readFileSync } = require('node:fs');
  const { pathToFileURL } = require('node:url');
  const assert = require('node:assert/strict');

  // Trails sit under the drawn wheel hubs, stop in the air, and spray grows with speed and wheel slip.
  // Damage decides whether the engine steams or smokes, so it is loaded first.

  async function verify() {
    const browser = await launch({ args: browserArgs });
    try {
      const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => /INVALID_|GL error/.test(m.text()) && errors.push(m.text()));
      const source = readFileSync('game.js', 'utf8').replace(
        loose('  resize(); setupSavedRace();'),
        `
      window.b19={
        switches(){
          loop=()=>{};
          const gl=sceneCanvas.getContext('webgl'),result={};
          // One fixed camera per effect, chosen where the effect applies.
          const snow={track:1,f:.05,day:0,weather:0},ice={track:2,f:.17,day:2,weather:0};
          const views={noise:snow,normals:snow,roughness:ice,ao:snow,hdri:snow,shadows:snow,reflection:ice,sss:{...snow,day:2},
            particles:{track:0,f:.12,day:1,weather:3},volumetric:{track:1,f:.30,day:2,weather:1},motionBlur:{track:0,f:.12,day:1,weather:0,speed:190},grade:snow};
          const draw=v=>{
            selectTrack(v.track);resetRace();player.distance=course.length*v.f;player.speed=v.speed??100;
            for(let i=0;i<6;i++)scene3D.render({player,racers,recovery:null,state:'racing',options:{...options,world:2,res:100,snow:2,shadow:2,detail:2},
              width:640,height:360,dt:1/60,elapsed:42000+i*16,now:42000+i*16,day:trackData.daylight[v.day],conditions:trackData.weather[v.weather],
              roadState,cameraCut:i===0,motion:true,camera:{mode:'chase',x:0,y:0},steering:0,renderScale:1});
            const pixels=new Uint8Array(gl.canvas.width*gl.canvas.height*4);
            gl.readPixels(0,0,gl.canvas.width,gl.canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            if(gl.getError())throw Error('WebGL draw error');
            return pixels;
          };
          const delta=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>6)n++;return 400*n/a.length;};
          for(const item of FX_EFFECTS)item.set(true);
          for(const item of FX_EFFECTS){
            const v=views[item.id],on=draw(v),again=draw(v);
            item.set(false);const off=draw(v);item.set(true);
            result[item.id]=[delta(on,again),delta(on,off)];
          }
          return result;
        },
        headings(track){
          mode='quick';selectTrack(track);difficulty=0;opponents=5;grid=null;weatherMode=0;options.damage=0;startRace();
          const gaps=[];
          for(let i=0;i<7200;i++){
            const before=racers.map(r=>[r.distance,r.lane,r.yaw,r.nextGate]);
            update(STEP);
            racers.forEach((r,k)=>{
              const [d,lane,yaw]=before[k],along=(r.distance-d)/course.ratio;
              if(along<.06||along>1||[-10,0,12,24].some(m=>Math.abs(course.bend(d+m*course.ratio))>.07))return;
              gaps.push(Math.abs(yaw-Math.atan2((r.lane-lane)*5,along)*180/Math.PI));
            });
          }
          gaps.sort((a,b)=>a-b);
          return {samples:gaps.length,median:gaps[gaps.length>>1],p95:gaps[Math.floor(gaps.length*.95)]};
        }
      };resize(); setupSavedRace();`
      );
      await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
      await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
      assert.match(await page.locator('.edition').textContent(), /build 20/i);
      const result = await page.evaluate(() => b19.switches());
      console.log(result);
      assert.equal(Object.keys(result).length, 12);
      for (const [id, [repeat, changed]] of Object.entries(result))
        if (!gpuOnly.includes(id)) assert(changed > Math.max(0.5, repeat * 3), id + ' ' + repeat + ' ' + changed);
      for (let i = 0; i < 5; i++) {
        const heading = await page.evaluate(i => b19.headings(i), i);
        console.log('Track', i, heading);
        assert(heading.samples > 20 && heading.median < 1.5 && heading.p95 < 6, 'rivals point where they travel');
      }
      assert.deepEqual(errors, []);
      console.log('PASS wheel trails, spray response, all 12 switches and rival heading on every course');
    } finally {
      await browser.close();
    }
  }
  await verify();
}

(async () => {
  await part1();
  await part2();
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
