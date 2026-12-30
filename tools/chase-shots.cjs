// Chase camera at standstill, ~100 km/h, in a corner and drifting. The same scripted drive runs on any build.
// node tools/chase-shots.cjs <game folder> <output folder> [name filter]
const { readFileSync, mkdirSync } = require('node:fs');
const { loose } = require('../tests/support/loose.cjs');
const { resolve, join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { args, launch } = require('../tests/support/browser.cjs');
const root = resolve(process.argv[2] ?? '.'),
  out = resolve(process.argv[3] ?? 'shots'),
  filter = process.argv[4] ?? '';
mkdirSync(out, { recursive: true });
const wide = { width: 1280, height: 720 },
  tall = { width: 390, height: 844 };
const shots = [];
for (const [track, name] of [
  [0, 'whiteout'],
  [1, 'frostpine']
]) {
  shots.push(
    [name + '-1-standstill', { track, at: 0.06, speed: 0, seconds: 0.5 }],
    [name + '-2-100kmh', { track, at: 0.045, speed: 98, hold: 100, seconds: 1.6 }],
    [name + '-3-corner', { track, corner: true, speed: 62, hold: 62, seconds: 2.4 }],
    [name + '-4-drift', { track, corner: true, speed: 84, hold: 84, seconds: 2.4, drift: true }]
  );
}
shots.push(
  ['extra-topspeed', { track: 0, at: 0.03, speed: 215, hold: 230, seconds: 1 }],
  ['extra-near', { track: 0, at: 0.06, speed: 0, seconds: 0.5, distance: 0 }],
  ['extra-far', { track: 0, at: 0.06, speed: 0, seconds: 0.5, distance: 2 }],
  ['extra-portrait', { track: 1, at: 0.06, speed: 60, hold: 60, seconds: 1, size: tall }],
  ['extra-night', { track: 4, at: 0.06, speed: 60, hold: 60, seconds: 1, day: 3 }],
  ['extra-fence', { track: 0, at: 0.06, speed: 0, seconds: 0.6, x: -2.6, yaw: 80 }],
  ['extra-car1', { track: 0, at: 0.06, speed: 0, seconds: 0.5, car: 1 }],
  ['extra-car2', { track: 0, at: 0.06, speed: 0, seconds: 0.5, car: 2 }],
  ['extra-car3', { track: 0, at: 0.06, speed: 0, seconds: 0.5, car: 3 }]
);
(async () => {
  const browser = await launch({ args });
  try {
    const source = readFileSync(join(root, 'game.js'), 'utf8').replace(
      loose('  resize(); setupSavedRace();'),
      `
    window.chaseShot=v=>new Promise(done=>{
      mode='practice';opponents=0;selectTrack(v.track);weatherMode=0;dayMode=v.day??0;syncEnvironment();
      Object.assign(options,presets[2],{adaptive:false,damage:0,shake:true});if('chaseDistance' in options)options.chaseDistance=v.distance??1;
      garageSave.selected=v.car??0;apply();startRace();camera.mode='chase';syncCameraControls();
      let start=course.length*(v.at??0);
      if(v.corner){
        // First medium corner after the start area, entered from the straight before it.
        const turn=course.turns.find(t=>t.d>course.length*.12&&/2|3|HAIRPIN/i.test(String(t.severity)))??course.turns[1];
        start=turn.d-course.ratio*(v.speed/3.6*(v.seconds-.75));
      }
      Object.assign(player,{distance:start,x:v.x??0,yaw:v.yaw??0,heading:null,speed:v.speed,gear:v.speed?3:0});
      elapsed=6000;
      const live=update;let time=0;
      update=dt=>{
        if(time>=v.seconds)return;
        time+=dt;
        const d=player.distance,h=course.heading(d+course.ratio*(3+player.speed*.09))-course.heading(d);
        const error=Math.atan2(Math.sin(h),Math.cos(h))-player.yaw*Math.PI/180-player.x*.7-player.yawRate*.13-player.slip*.9;
        if(v.speed){
          keys.right=error>.012;keys.left=error<-.012;keys.gas=player.speed<v.hold;keys.brake=player.speed>v.hold+8;
          if(v.drift&&time>v.seconds-.85){keys.handbrake=time<v.seconds-.15;const s=Math.sign(course.bend(d+course.ratio*8))||1;keys.right=s>0;keys.left=s<0;keys.gas=true;}
        }
        live(dt);
        if(time>=v.seconds)setTimeout(()=>{loop=()=>{};setTimeout(()=>done({speed:player.speed,slip:player.slip,x:player.x,yaw:player.yaw}),120);},40);
      };
    });
    resize(); setupSavedRace();`
    );
    const context = await browser.newContext();
    await Promise.all(
      [0, 1, 2].map(async lane => {
        const page = await context.newPage();
        page.on('pageerror', e => console.log('page error', e.message));
        await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
        for (const [name, view] of shots.filter(s => s[0].includes(filter)).filter((_, i) => i % 3 === lane)) {
          await page.setViewportSize(view.size ?? wide);
          await page.goto(pathToFileURL(join(root, 'index.html')).href);
          const info = await page.evaluate(v => chaseShot(v), view);
          await page.screenshot({ path: join(out, name + '.jpg'), quality: 86, type: 'jpeg' });
          console.log(name, JSON.stringify(info));
        }
      })
    );
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
