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
    for (const [id, [noise, difference]] of Object.entries(result)) assert(difference > noise, id);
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
verify().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
