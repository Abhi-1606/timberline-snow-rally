// Takes the same set of screenshots from any build, for before/after comparisons.
// node tools/screenshots.cjs <game folder> <output folder> [name filter]
const { readFileSync, mkdirSync } = require('node:fs');
const { loose } = require('../tests/support/loose.cjs');
const { resolve, join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { args, launch } = require('../tests/support/browser.cjs');
const root = resolve(process.argv[2] ?? '.'),
  out = resolve(process.argv[3] ?? 'shots'),
  filter = process.argv[4] ?? '';
mkdirSync(out, { recursive: true });
const views = [
  ['race-chase-view', { track: 0, at: 0.07, weather: 0, day: 0, mode: 'chase' }],
  ['hood-view', { track: 0, at: 0.07, weather: 0, day: 0, mode: 'hood' }],
  ['cockpit-view', { track: 0, at: 0.07, weather: 0, day: 0, mode: 'cockpit' }],
  ['forest-day', { track: 1, at: 0.3, weather: 0, day: 0, mode: 'chase' }],
  ['glacier-day', { track: 2, at: 0.17, weather: 0, day: 0, mode: 'chase' }],
  ['ridge-sunset', { track: 3, at: 0.22, weather: 0, day: 2, mode: 'chase' }],
  ['village-night', { track: 4, at: 0.1, weather: 0, day: 3, mode: 'chase' }],
  ['forest-snowfall', { track: 1, at: 0.3, weather: 3, day: 0, mode: 'chase' }],
  [
    'damage-front',
    {
      track: 0,
      at: 0.07,
      weather: 0,
      day: 0,
      mode: 'chase',
      damage: { front: 0.9, left: 0.7, right: 0.4, glass: 0.7, lampLeft: 1, lampRight: 0.2, engine: 0.8, rear: 0.5 },
      health: 18,
      orbit: Math.PI - 0.55
    }
  ],
  [
    'damage-rear',
    {
      track: 0,
      at: 0.07,
      weather: 0,
      day: 0,
      mode: 'chase',
      damage: { front: 0.6, left: 0.7, right: 0.4, glass: 0.7, rear: 0.9, engine: 0.8 },
      health: 18
    }
  ]
];
(async () => {
  const browser = await launch({ args });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', e => console.log('page error', e.message));
    const source = readFileSync(join(root, 'game.js'), 'utf8').replace(
      loose('  resize(); setupSavedRace();'),
      `
    window.shots={
      set(v){
        mode='quick';opponents=5;grid=null;selectTrack(v.track);weatherMode=v.weather;dayMode=v.day;syncEnvironment();
        Object.assign(options,presets[Math.min(2,presets.length-1)],{adaptive:false,damage:2});apply();
        startRace();state='racing';countdown=0;ui.countdown.textContent='';delete ui.countdown.dataset.lights;
        camera.mode=v.mode;camera.x=camera.y=0;
        Object.assign(player,{distance:course.length*v.at,x:.05,yaw:0,heading:null,speed:92,gear:3,throttle:.8});
        racers.forEach((r,i)=>Object.assign(r,{distance:player.distance+course.ratio*(14+i*11),lane:i%2?.3:-.3,yaw:0,launchAt:0,speed:92}));
        if(v.damage){Object.assign(player.damage??={},damageModel.clean(),v.damage);player.damageFactors=damageModel.factors(player.damage,2);player.health=v.health;}
        elapsed=9000;keys.gas=true;
        const live=update;let n=0;update=dt=>{if(++n<150)live(dt);};
        syncCameraControls();
      }
    };
    resize(); setupSavedRace();`
    );
    await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
    const url = pathToFileURL(join(root, 'index.html')).href;
    await page.goto(url);
    await page.waitForTimeout(1500);
    if ('main-menu'.includes(filter)) await page.screenshot({ path: join(out, 'main-menu.jpg'), quality: 86, type: 'jpeg' });
    for (const [name, view] of views.filter(v => v[0].includes(filter))) {
      await page.goto(url);
      await page.waitForFunction(() => window.shots);
      await page.evaluate(v => shots.set(v), view);
      await page.waitForTimeout(1700);
      await page.screenshot({ path: join(out, name + '.jpg'), quality: 86, type: 'jpeg' });
      console.log(name);
    }
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
