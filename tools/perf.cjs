// Frame cost of a real race on every preset.
// node tools/perf.cjs [game folder] [presets, e.g. 0,2] [frames]
// cpu: main-thread time of one frame. total: the same plus waiting for the GPU to finish it.
const { readFileSync } = require('node:fs');
const { Worker } = require('node:worker_threads');
const { loose } = require('../tests/support/loose.cjs');
const { resolve, join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { args, software, launch } = require('../tests/support/browser.cjs');
const direct = require.main === module;
const root = resolve(direct ? (process.argv[2] ?? '.') : join(__dirname, '..')),
  wanted = ((direct && process.argv[3]) || '0,1,2,3').split(',').map(Number),
  frameCount = Number((direct && process.argv[4]) || (software ? 60 : 420));
async function measure(browser, preset, track = 1, frames = frameCount) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }),
    errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/game.js', r =>
    r.fulfill({
      contentType: 'text/javascript',
      body: readFileSync(join(root, 'game.js'), 'utf8').replace(
        loose('  resize(); setupSavedRace();'),
        `
  window.perfRace={
    prepare(preset,track){
      window.requestAnimationFrame=()=>0;
      mode='quick';opponents=5;selectTrack(track);weatherMode=0;dayMode=0;Object.assign(options,presets[preset],{adaptive:false,mute:true});apply();
      startRace();countdown=.6;camera.mode='chase';this.time=performance.now();this.gl=sceneCanvas.getContext('webgl')??sceneCanvas.getContext('webgl2');
      const gl=this.gl;this.draws=0;for(const name of ['drawArrays','drawElements']){const own=gl[name].bind(gl);gl[name]=(...a)=>{this.draws++;own(...a);};}
      const ext=gl.getExtension('ANGLE_instanced_arrays');if(ext)for(const name of ['drawArraysInstancedANGLE','drawElementsInstancedANGLE']){const own=ext[name].bind(ext);ext[name]=(...a)=>{this.draws++;own(...a);};}
    },
    steer(){
      if(state!=='racing')return;
      const d=player.distance,h=course.heading(d+course.ratio*(4+player.speed*.09))-course.heading(d);
      const error=Math.atan2(Math.sin(h),Math.cos(h))-player.yaw*Math.PI/180-player.x*.8-player.yawRate*.13-player.slip*.9;
      keys.right=error>.012;keys.left=error<-.012;keys.gas=player.speed<95;keys.brake=player.speed>105;
    },
    frame(finish){
      this.steer();this.time+=1000/60;
      const start=performance.now();loop(this.time);const cpu=performance.now()-start;
      if(finish){const p=this.pixel??=new Uint8Array(4);this.gl.readPixels(0,0,1,1,this.gl.RGBA,this.gl.UNSIGNED_BYTE,p);}
      return [cpu,performance.now()-start];
    }
  };
  resize(); setupSavedRace();`
      )
    })
  );
  await page.goto(pathToFileURL(join(root, 'index.html')).href);
  await page.evaluate(([p, t]) => perfRace.prepare(p, t), [preset, track]);
  const cdp = await page.context().newCDPSession(page);
  // Warm up: compile, build rival cars, fill caches.
  await page.evaluate(
    n => {
      for (let i = 0; i < n; i++) perfRace.frame(true);
    },
    software ? 12 : 150
  );
  const events = [];
  cdp.on('Tracing.dataCollected', e => events.push(...e.value));
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'v8'] } });
  // A graphics card frame leaves the main thread waiting ~14 ms; Apple chips then clock that core down and the
  // measured code runs at a fraction of its speed (Medium measured 3.0 ms idle, 1.3 ms with clocks held). A busy
  // helper thread holds the clocks steady while frames are timed, so the number is the code's cost. Not needed
  // without a graphics card: software drawing never waits.
  const steady = software ? null : new Worker('for (;;) {}', { eval: true });
  const run = await page.evaluate(async n => {
    const cpu = [],
      total = [];
    perfRace.draws = 0;
    for (let i = 0; i < n; i++) {
      const [a, b] = perfRace.frame(true);
      cpu.push(a);
      total.push(b);
      if (i % 60 === 59) await new Promise(r => setTimeout(r));
    }
    return { cpu, total, draws: perfRace.draws / n };
  }, frames);
  await steady?.terminate();
  const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end');
  await done;
  // Garbage is counted in a second pass, because counting it slows the frames and the collector.
  // At least 60 frames, so meshes built once as the car drives on do not count as garbage every frame.
  const sampled = Math.max(60, Math.ceil(frames / 2));
  await cdp.send('HeapProfiler.startSampling', {
    samplingInterval: 4096,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true
  });
  await page.evaluate(n => {
    for (let i = 0; i < n; i++) perfRace.frame(true);
  }, sampled);
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const sites = [];
  let bytes = 0;
  (function visit(node) {
    const own = node.selfSize;
    bytes += own;
    if (own)
      sites.push([
        node.callFrame.functionName || '(anonymous)',
        node.callFrame.url.split('/').pop() + ':' + (node.callFrame.lineNumber + 1),
        own
      ]);
    node.children.forEach(visit);
  })(profile.head);
  const merged = new Map();
  for (const [name, at, own] of sites) merged.set(name + ' ' + at, (merged.get(name + ' ' + at) ?? 0) + own);
  const gc = events.filter(e => /^(MinorGC|MajorGC)$/.test(e.name) && e.ph === 'X' && e.dur).map(e => e.dur / 1000);
  const stat = list => {
    const s = [...list].sort((a, b) => a - b);
    return {
      avg: +(s.reduce((a, b) => a + b) / s.length).toFixed(2),
      p99: +s[Math.floor(s.length * 0.99)].toFixed(2),
      worst: +s.at(-1).toFixed(2)
    };
  };
  await page.close();
  return {
    preset,
    cpu: stat(run.cpu),
    total: stat(run.total),
    draws: Math.round(run.draws),
    kbPerFrame: +(bytes / sampled / 1024).toFixed(1),
    gc: { count: gc.length, worst: +Math.max(0, ...gc).toFixed(2), sum: +gc.reduce((a, b) => a + b, 0).toFixed(1) },
    errors,
    sites: [...merged]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 28)
      .map(([k, v]) => (v / sampled / 1024).toFixed(2) + ' KB ' + k)
  };
}
module.exports = { measure };
if (require.main === module)
  (async () => {
    const browser = await launch({ args });
    try {
      for (const preset of wanted) {
        const { sites, ...r } = await measure(browser, preset);
        console.log(JSON.stringify(r));
        if (process.env.SITES) console.log(sites.join('\n'));
      }
    } finally {
      await browser.close();
    }
  })().catch(e => {
    console.error(e);
    process.exitCode = 1;
  });
