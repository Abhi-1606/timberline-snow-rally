const { args: browserArgs, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
// Build 19: rendering switches, wheel trails, spray, forest detail and rival heading. Run from the folder that holds index.html.
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const modules = require('./support/modules.cjs');

// Trails sit under the drawn wheel hubs, stop in the air, and spray grows with speed and wheel slip.
// Damage decides whether the engine steams or smokes, so it is loaded first.
const box = { window: {} };
for (const f of ['rally-damage.js', 'rally-effects.js']) Object.assign(box.window, modules(f));
const hash = n => (((Math.sin(n) * 1000) % 1) + 1) % 1;
function effects(car, steps = 12) {
  const system = box.window.createTimberlineEffects(hash);
  let out;
  const pivots = [
    [-0.9, 1.2],
    [0.9, 1.2],
    [-0.9, -1.2],
    [0.9, -1.2]
  ].map(([x, z], i) => ({ x, z, front: i < 2 }));
  const player = { throttle: 1, brake: 0, slip: 0, recoveryStamp: 0, distance: 0, surface: 'snow', ...car };
  for (let i = 0; i < steps; i++) {
    player.distance = i * 9;
    out = system.update(
      {
        player,
        pivots,
        dt: 0.05,
        time: i * 200,
        state: 'racing',
        motion: true,
        eye: [0, 2, 0],
        position: [0, 0, i],
        right: [1, 0, 0],
        forward: [0, 0, 1],
        ground: () => 0,
        unitsPerMeter: 9
      },
      (x, y, z) => [x, y, z + i]
    );
  }
  return { tracks: Array.from(out.tracks), spray: out.plume.length / 6 };
}
const wheels = (slip = 0, contact = 1) => Array.from({ length: 4 }, () => ({ surface: 'snow', grip: 0.79, contact, load: 0.25, slip }));
const roll = effects({ speed: 90, wheels: wheels() });
const sides = roll.tracks.filter((_, i) => i % 6 === 0);
assert(
  sides.every(x => Math.abs(Math.abs(x) - 0.9) < 0.13),
  'trails stay under the hubs'
);
assert.equal(roll.tracks.length / 36, 44, 'four wheels each leave a ribbon');
assert.equal(effects({ speed: 90, wheels: wheels(0, 0) }).tracks.length, 0, 'airborne wheels leave no trail');
assert(effects({ speed: 90, wheels: wheels(0.6) }).spray > roll.spray * 1.4, 'wheelspin throws more snow');
assert(effects({ speed: 25, wheels: wheels() }).spray < roll.spray * 0.6, 'slow wheels throw less snow');
assert(
  effects({ speed: 90, surface: 'asphalt', wheels: wheels().map(w => ({ ...w, surface: 'asphalt' })) }).spray < roll.spray * 0.4,
  'asphalt throws little snow'
);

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
      assert(changed > Math.max(0.5, repeat * 3), id + ' ' + repeat + ' ' + changed);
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
verify().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
