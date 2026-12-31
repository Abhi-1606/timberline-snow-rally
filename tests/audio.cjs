// Sound: the generated engines and textures on their own, then the live mixer in a browser.
const { args, launch } = require('./support/browser.cjs');
const { pathToFileURL } = require('node:url');
const modules = require('./support/modules.cjs');
const assert = require('node:assert/strict');

function samples() {
  const box = { window: {}, Math, Float32Array, Array, Object, Map, console };
  Object.assign(box.window, modules('rally-engine-sound.js'));
  const s = box.window.rallyEngineSound,
    R = s.RATE,
    TAU = Math.PI * 2;
  const rms = d => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
  // Energy of one frequency that fits the loop a whole number of times.
  const power = (d, k) => {
    let re = 0,
      im = 0;
    for (let i = 0; i < d.length; i++) {
      re += d[i] * Math.cos((TAU * k * i) / d.length);
      im += d[i] * Math.sin((TAU * k * i) / d.length);
    }
    return (2 * (re * re + im * im)) / d.length / d.length;
  };
  // Loudness-weighted middle of the spectrum, from the sample-to-sample slope.
  const colour = d => {
    let a = 0,
      b = 0;
    for (let i = 1; i < d.length; i++) {
      a += (d[i] - d[i - 1]) ** 2;
      b += d[i] ** 2;
    }
    return (Math.sqrt(a / b) * R) / TAU;
  };
  const notes = [];
  for (const engine of s.engines) {
    const line = [];
    for (const rpm of s.RPMS) {
      const on = s.engineLoop(engine, rpm, 1),
        off = s.engineLoop(engine, rpm, 0);
      for (const [name, l] of [
        ['on', on],
        ['off', off]
      ]) {
        const d = l.samples,
          label = engine.name + ' ' + rpm + ' ' + name;
        assert(d.every(Number.isFinite) && Math.max(...d.map(Math.abs)) <= 1, label + ' range');
        assert(Math.abs(l.rpm - rpm) / rpm < 0.01, label + ' speed');
        // The join is no rougher than the loudest step inside the loop.
        let step = 0;
        for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
        assert(Math.abs(d[0] - d[d.length - 1]) <= step, label + ' joins cleanly');
        // Never a single tone: no engine order holds more than about a fifth of the energy.
        const total = rms(d) ** 2;
        let top = 0;
        for (let order = 1; order <= 24; order++) top = Math.max(top, power(d, l.cycles * order) / total);
        assert(top < 0.27, label + ' sounds like a tone: ' + top.toFixed(2));
      }
      // Firing frequency is rpm / 60 x cylinders / 2, and it stands out from the notes beside it.
      const fire = on.cycles * engine.cylinders;
      assert(Math.abs((fire * R) / on.samples.length - ((on.rpm / 60) * engine.cylinders) / 2) < 0.01);
      const beside = [-3, 3, -5, 5].map(o => power(on.samples, fire + o)).reduce((a, b) => a + b) / 4;
      const harmonic = [1, 2, 3].reduce((a, m) => a + power(on.samples, fire * m), 0);
      assert(harmonic > beside * 4, engine.name + ' ' + rpm + ' has no firing note');
      assert(rms(on.samples) > rms(off.samples) * 1.2, 'louder on the throttle');
      line.push(Math.round(colour(on.samples)));
    }
    notes.push([engine.name, ...line]);
    for (let i = 1; i < line.length; i++)
      assert(line[i] > line[i - 1] * 0.95 && line[i] < line[i - 1] * 1.35, engine.name + ' changes tone smoothly ' + line);
    assert(line.at(-1) > line[0] * 1.2, engine.name + ' gets brighter with revs');
  }
  console.log('brightness (Hz) by rpm', notes);
  const mid = notes.map(n => (n[3] + n[4] + n[5]) / 3);
  assert(mid[1] === Math.max(...mid), 'Frost RS is the lightest and brightest');
  assert(new Set(s.engines.map(e => JSON.stringify(e.ring))).size === 4);
  for (const [name, make] of Object.entries(s.loops)) {
    const d = make();
    assert(d.every(Number.isFinite) && rms(d) > 0.03, name);
    let step = 0;
    for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
    assert(Math.abs(d[0] - d[d.length - 1]) <= step, name + ' joins cleanly');
  }
  for (const [name, make] of Object.entries(s.shots)) {
    const d = make(0);
    assert(d.every(Number.isFinite) && rms(d) > 0.008 && Math.abs(d.at(-1)) < 0.02, name + ' ends quietly');
  }
}

async function live(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text());
  });
  await page.goto(pathToFileURL(process.cwd() + '/tests/support/blank.html').href);
  const out = await page.evaluate(async () => {
    const { createRallyAudio } = await import('/rally-audio.js');
    const audio = createRallyAudio();
    audio.configure({ master: 85, engine: 85, sfx: 90, wind: 70, ambience: 85, rivals: 75, interior: 85, mute: false });
    audio.update({ active: true, vehicle: 0, rpm: 3000, speed: 50, gear: 2, throttle: 1 }); // before any sound is allowed
    audio.unlock(0);
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const until = async test => {
      for (let i = 0; i < 200 && !test(); i++) await sleep(50);
      return test();
    };
    const started = performance.now(),
      loaded = await until(() => audio.report.loaded.filter(k => k.startsWith('engine/0/')).length === 12);
    const engineReady = performance.now() - started;
    await until(() => audio.report.loaded.length === audio.report.wanted);
    const r = audio.report,
      meters = {};
    for (const name of ['master', 'engine', 'effects', 'wind', 'cabin', 'rivals', 'road']) {
      const a = r.context.createAnalyser();
      a.fftSize = 8192;
      r.buses[name].connect(a);
      meters[name] = a;
    }
    const read = name => {
      const d = new Float32Array(8192);
      meters[name].getFloatTimeDomainData(d);
      return Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
    };
    const bright = name => {
      const d = new Float32Array(8192);
      meters[name].getFloatTimeDomainData(d);
      let a = 0,
        b = 0;
      for (let i = 1; i < d.length; i++) {
        a += (d[i] - d[i - 1]) ** 2;
        b += d[i] ** 2;
      }
      return (Math.sqrt(a / b) * r.context.sampleRate) / 6.283;
    };
    const wheels = (surface, slip = 0.05) => Array.from({ length: 4 }, () => ({ surface, contact: 1, slip, compression: 0 }));
    const base = {
      active: true,
      vehicle: 0,
      rpm: 5200,
      speed: 110,
      gear: 4,
      throttle: 1,
      brake: 0,
      slip: 0,
      handbrake: 0,
      wheels: wheels('snow'),
      windSpeed: 3,
      snowfall: 0,
      rivals: []
    };
    // Levels settle on the audio clock, which a busy computer runs behind the wall clock.
    const heard = () => audio.report.context.currentTime * 1000;
    const drive = async (car, ms = 420, each) => {
      const end = heard() + ms;
      let levels = [];
      while (heard() < end) {
        audio.update({ ...base, ...car, dt: 0.016 });
        each?.();
        await sleep(15);
        if (end - heard() < 200) levels.push(Object.fromEntries(Object.keys(meters).map(k => [k, read(k)])));
      }
      return Object.fromEntries(Object.keys(meters).map(k => [k, levels.reduce((a, l) => a + l[k], 0) / levels.length]));
    };
    const o = {
      loaded,
      engineReady,
      recorded: audio.report.loaded.includes('point/0/6500/1'),
      missing: audio.report.wanted - audio.report.loaded.length
    };
    o.idle = await drive({ rpm: 900, speed: 0, gear: 0, throttle: 0 });
    o.full = await drive({});
    o.outside = bright('engine');
    o.off = await drive({ throttle: 0 }, 900);
    o.inside = await drive({ interior: true });
    o.insideColour = bright('engine');
    o.sweep = [];
    for (const rpm of [5000, 5400, 5800, 6200, 6500, 6900, 7300, 7700]) o.sweep.push((await drive({ rpm }, 420)).engine);
    // Sliders.
    for (const [key, bus] of [
      ['engine', 'engine'],
      ['sfx', 'effects'],
      ['wind', 'wind'],
      ['interior', 'cabin'],
      ['rivals', 'rivals']
    ]) {
      const rivals = [{ id: 9, vehicle: 1, distance: 6, x: -5, ahead: true, closing: 0, rpm: 6000, throttle: 1 }];
      if (key === 'rivals') for (let i = 0; i < 60 && !audio.report.rivals; i++) await drive({ rivals }, 100);
      const on = await drive({ interior: key === 'interior', rivals: key === 'rivals' ? rivals : [] }, 500);
      audio.configure({ [key]: 0, mute: false });
      const off = await drive({ interior: key === 'interior', rivals: key === 'rivals' ? rivals : [] }, 700);
      audio.configure({ [key]: 80, mute: false });
      o['slider ' + key] = [on[bus], off[bus]];
    }
    o.surfaces = {};
    for (const name of ['snow', 'loose', 'ice', 'gravel', 'mud', 'wood', 'asphalt']) {
      const l = await drive({ wheels: wheels(name, 0.3) }, 480);
      o.surfaces[name] = [l.road, bright('road')];
    }
    // Rival on the left passes and leaves: pan and Doppler reach the audio graph.
    const pans = [],
      rates = [];
    const pan = Object.getOwnPropertyDescriptor(StereoPannerNode.prototype, 'pan').get;
    const make = r.context.createStereoPanner.bind(r.context);
    r.context.createStereoPanner = () => {
      const n = make();
      pans.push(n);
      return n;
    };
    const source = r.context.createBufferSource.bind(r.context);
    r.context.createBufferSource = () => {
      const n = source();
      rates.push(n);
      return n;
    };
    await drive({ rivals: [] }, 200);
    pans.length = 0;
    rates.length = 0;
    const rival = (x, closing) => [{ id: 3, vehicle: 1, distance: 12, x, ahead: true, closing, rpm: 6000, throttle: 1 }];
    await drive({ rivals: rival(-10, 40) }, 700);
    const engineRates = rates.filter(n => n.loop);
    // Any sound may make a panner first under load, so the rival's is found by where it points.
    o.panLeft = Math.min(...pans.map(n => pan.call(n).value));
    o.closing = engineRates[0].playbackRate.value;
    await drive({ rivals: rival(10, -40) }, 700);
    o.panRight = Math.max(...pans.map(n => pan.call(n).value));
    o.leaving = engineRates[0].playbackRate.value;
    // Many rivals: only the nearest four are voiced.
    o.voices = 0;
    for (let i = 0; i < 30 && (i < 2 || o.voices < 4); i++) {
      await drive(
        {
          rivals: Array.from({ length: 9 }, (_, i) => ({
            id: 20 + i,
            vehicle: i % 4,
            distance: 10 + i * 8,
            x: 3,
            ahead: false,
            closing: 0,
            rpm: 4000,
            throttle: 1
          }))
        },
        200
      );
      o.voices = Math.max(o.voices, audio.report.rivals);
    }
    // Lifting off at high revs dumps the turbo and lights the exhaust.
    o.flames = 0;
    for (let i = 0; i < 4; i++) {
      await drive({ rpm: 7000 }, 1000);
      await drive({ rpm: 6800, throttle: 0 }, 500, () => {
        o.flames = Math.max(o.flames, audio.flame);
      });
    }
    // Gear cut: revs level dips and comes back.
    await drive({ gear: 3, rpm: 7000 }, 500);
    const dips = [];
    await drive({ gear: 4, rpm: 5200 }, 260, () => dips.push(audio.report.revs));
    o.shiftTo = dips.at(-1);
    // Rev limiter flutters.
    const flutter = [];
    await drive({ rpm: 8100 }, 700, () => flutter.push(read('engine')));
    o.flutter = [Math.min(...flutter.slice(20)), Math.max(...flutter.slice(20))];
    for (const type of ['fence', 'tree', 'rock', 'vehicle', 'snowbank', 'landing', 'bridge', 'unknown'])
      for (const v of [0.1, 1]) audio.impact(v, type);
    for (const k of ['glass', 'tire', 'wiper', 'landing', 'winch']) audio.mechanical(k);
    for (const k of ['start', 'checkpoint', 'podium', 'finish']) audio.event(k);
    audio.beep(true);
    audio.beep(false, true);
    o.crash = await drive({}, 220);
    for (const recovery of ['approach', 'winch', 'depart']) await drive({ recovery, active: false, truckSpeed: 4 }, 150);
    let hot = 0;
    for (let car = 0; car < 4; car++) {
      await until(() => {
        audio.update({ ...base, vehicle: car, dt: 0.016 });
        return audio.report.voice?.car === car;
      });
      const l = await drive({ vehicle: car }, 500);
      (o.cars ??= []).push([l.engine, bright('engine')]);
      hot = Math.max(hot, l.master);
    }
    o.hot = hot;
    audio.setMuted(true);
    o.muted = (await drive({}, 700)).master;
    audio.setMuted(false);
    audio.update({ active: false, dt: 0.016 });
    audio.silence();
    await sleep(700);
    o.silent = read('master');
    // The same mixer still answers after a pause.
    o.again = (await drive({}, 500)).engine;
    return o;
  });
  console.log(JSON.stringify(out, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
  assert(out.loaded && !out.missing, 'every sound renders');
  assert(out.recorded, 'the recorded loop loads without a server');
  // Revving through the recorded loop keeps an even level.
  assert(Math.max(...out.sweep) < Math.min(...out.sweep) * 1.6, 'sweep ' + out.sweep);
  assert(out.engineReady < 8000);
  assert(
    out.idle.engine > 0.01 && out.full.engine > out.idle.engine * 1.3 && out.full.engine > out.off.engine * 1.3,
    'throttle and revs change the level'
  );
  assert(out.full.engine > out.full.effects * 1.3 && out.full.engine > out.full.wind * 1.3, 'the engine leads');
  assert(out.insideColour < out.outside * 0.85 && out.inside.cabin > 0.0005, 'the cabin is muffled and has its own noises');
  for (const key of ['engine', 'sfx', 'wind', 'interior', 'rivals']) {
    const [on, off] = out['slider ' + key];
    assert(on > 0.0005 && off < on * 0.08, 'slider ' + key + ' ' + on + ' ' + off);
  }
  for (const [name, [level]] of Object.entries(out.surfaces)) assert(level > 0.004, 'tyres on ' + name);
  assert(new Set(Object.values(out.surfaces).map(s => Math.round(s[1] / 40))).size >= 5, 'surfaces differ');
  assert(out.panLeft < -0.4 && out.panRight > 0.4, 'rivals are placed left and right');
  assert(out.closing > out.leaving * 1.12, 'Doppler');
  assert.equal(out.voices, 4);
  assert(out.flames > 0.4, 'exhaust flame');
  assert(out.shiftTo < 5700);
  assert(out.flutter[0] < out.flutter[1] * 0.9, 'limiter');
  assert(out.cars.every(c => c[0] > 0.02));
  assert(out.hot < 0.6, 'headroom');
  assert(out.muted < 0.0005 && out.silent < 0.0005, 'mute and pause are silent');
  assert(out.again > 0.02);
  assert.deepEqual(errors, []);
  await page.close();
}

// Missing or broken recordings, no worker, and no audio support at all. Each waits as long as sounds keep arriving.
async function fallbacks(browser) {
  // The recordings list is replaced by the one each case needs; the bundled recording is left out.
  const blank = pathToFileURL(process.cwd() + '/tests/support/blank.html').href;
  const run = async (setup, files, expectVoice = true) => {
    const page = await browser.newPage(),
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/assets/audio/sounds.js', route =>
      route.fulfill({ contentType: 'text/javascript', body: 'export const rallySoundFiles=' + files + ';' })
    );
    await page.route('**/assets/audio/four-cylinder-6300-on.js', route =>
      route.fulfill({ contentType: 'text/javascript', body: 'export {};' })
    );
    await page.goto(blank);
    await page.evaluate(setup);
    const got = await page.evaluate(async want => {
      const { createRallyAudio } = await import('/rally-audio.js');
      const audio = createRallyAudio();
      audio.configure({ master: 85 });
      audio.unlock(1);
      for (let i = 0, had = -1; i < 500 && (want ? !audio.report.voice : i < 20); i++) {
        if (want && audio.report.loaded.length !== had) {
          had = audio.report.loaded.length;
          i = 0;
        }
        audio.update({ active: true, vehicle: 1, rpm: 4000, speed: 60, gear: 3, throttle: 1, dt: 0.016, wheels: [] });
        await new Promise(r => setTimeout(r, 20));
      }
      audio.impact(1, 'tree');
      audio.event('start');
      audio.silence();
      return audio.report.voice?.car ?? null;
    }, expectVoice);
    assert.equal(got, expectVoice ? 1 : null);
    assert.deepEqual(errors, []);
    await page.close();
  };
  await Promise.all([
    run(
      () => {},
      JSON.stringify({
        folder: 'data:nothing/',
        points: [null, { 6500: { rpm: 6300, on: 'gone.wav' }, 5000: { rpm: 5000, on: 'data:audio/wav;base64,AAAA' } }],
        engines: [
          null,
          {
            on: [
              [900, 'a.ogg'],
              [4000, 'b.ogg']
            ]
          }
        ],
        surfaces: { snow: 'gone.ogg' },
        shots: { pop: ['x.ogg'] }
      })
    ),
    run(() => {
      window.Worker = function () {
        throw new Error('no workers');
      };
    }, 'undefined'),
    run(
      () => {
        delete window.AudioContext;
        delete window.webkitAudioContext;
      },
      'undefined',
      false
    )
  ]);
}
(async () => {
  samples();
  const browser = await launch({ args: [...args, '--autoplay-policy=no-user-gesture-required'] });
  try {
    await Promise.all([live(browser), fallbacks(browser)]);
    console.log('PASS engines, surfaces, mixer and fallbacks');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
