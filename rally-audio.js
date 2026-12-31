// Mixes the race: engines, turbo, tyres, impacts, wind and rivals. Recordings listed in assets/audio/sounds.js
// are used when they load; everything else comes from rally-engine-sound.js.
import { rallySoundFiles } from './assets/audio/sounds.js';
import { rallyEngineSound } from './rally-engine-sound.js';
import { rallyLog } from './rally-log.js';
import './assets/audio/four-cylinder-6300-on.js';

export const createRallyAudio = function () {
  const synth = rallyEngineSound,
    files = rallySoundFiles ?? {};
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const levels = { master: 85, engine: 85, sfx: 90, wind: 70, ambience: 85, rivals: 75, interior: 85 };
  let context = null,
    muted = false,
    buses = null,
    voice = null,
    running = false;
  const buffers = new Map(),
    wanted = new Set(),
    shots = new Set(),
    rivalVoices = new Map(),
    textures = new Map();

  // --- Sound store -------------------------------------------------------------------------------
  const variants = {
    pop: 5,
    shift: 3,
    blowoff: 3,
    stone: 6,
    clump: 4,
    thump: 4,
    creak: 4,
    glass: 2,
    debris: 3,
    fence: 2,
    tree: 2,
    rock: 2,
    vehicle: 3,
    snowbank: 2
  };
  const surfaceNames = [
    'snow',
    'fresh',
    'ice',
    'gravel',
    'mud',
    'wood',
    'asphalt',
    'squeal',
    'brake',
    'wind',
    'spool',
    'gears',
    'rattle',
    'winch',
    'siren'
  ];
  const store = (key, samples, extra = {}) => {
    const buffer = context.createBuffer(1, samples.length, synth.RATE);
    buffer.copyToChannel(samples, 0);
    buffers.set(key, { buffer, ...extra });
  };
  let render = null;
  const early = new Map();
  function request(key, task) {
    if (wanted.has(key)) return;
    wanted.add(key);
    render ??= synth.renderer((finished, result) => {
      if (!context) {
        early.set(finished.key, result);
        return;
      }
      if (buffers.get(finished.key)?.recorded) return;
      store(finished.key, result.samples, { rpm: result.rpm });
    });
    render({ ...task, key });
  }
  async function decode(name) {
    // Sounds stored in a script need no download, so they also work without a web server.
    if (name.startsWith('data:'))
      return context.decodeAudioData(Uint8Array.from(atob(name.slice(name.indexOf(',') + 1)), c => c.charCodeAt(0)).buffer);
    const response = await fetch((files.folder ?? '') + name);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return context.decodeAudioData(await response.arrayBuffer());
  }
  const recordings = new Map();
  // A single recorded loop takes the place of one generated loop. It is prepared to share its firing phase.
  function loadPoints(car) {
    for (const [rpm, point] of Object.entries(files.points?.[car] ?? {}))
      for (const [load, name] of [
        [1, point.on],
        [0, point.off]
      ]) {
        const key = 'point/' + car + '/' + rpm + '/' + load;
        if (!name || wanted.has(key) || points.has(key)) continue;
        wanted.add(key);
        decode(name)
          .then(buffer => {
            buffers.set(key, { buffer, rpm: point.rpm });
            if (voice?.car === car) voice.stale = true;
          })
          .catch(error => {
            wanted.delete(key);
            points.add(key);
            console.warn('Timberline: a recorded engine loop is unavailable, using the generated one.', error?.message);
          });
      }
  }
  const points = new Set();
  function loadRecordings(car) {
    loadPoints(car);
    const set = files.engines?.[car];
    if (!set || recordings.has(car)) return;
    recordings.set(car, null);
    const load = list => Promise.all((list ?? []).map(async ([rpm, name]) => ({ rpm, buffer: await decode(name) })));
    Promise.all([load(set.on), load(set.off), load(set.interiorOn), load(set.interiorOff)])
      .then(([on, off, inOn, inOff]) => {
        if (on.length < 2) throw new Error('an engine needs at least two RPM loops');
        const pair = (a, b) => a.map((item, i) => ({ rpm: item.rpm, on: item.buffer, off: b[i]?.buffer ?? item.buffer }));
        recordings.set(car, { exterior: pair(on, off), interior: inOn.length > 1 ? pair(inOn, inOff) : null });
        if (voice?.car === car) voice.stale = true;
      })
      .catch(error =>
        console.warn('Timberline: engine recordings for car ' + car + ' are unavailable, using the generated engine.', error.message)
      );
  }
  function loadFiles() {
    const get = (key, name) =>
      decode(name)
        .then(buffer => buffers.set(key, { buffer, recorded: true }))
        .catch(error => console.warn('Timberline: ' + name + ' is unavailable, using the generated sound.', error.message));
    for (const [name, file] of Object.entries(files.surfaces ?? {})) get('loop/' + name, file);
    for (const [name, list] of Object.entries(files.shots ?? {})) [list].flat().forEach((file, i) => get('shot/' + name + '/' + i, file));
  }
  const engineKey = (car, rpm, load) => 'engine/' + car + '/' + rpm + '/' + load;
  function prepareEngine(car, full = true) {
    loadRecordings(car);
    for (const rpm of full ? synth.RPMS : synth.RPMS.filter((_, i) => i % 2))
      for (const load of full ? [1, 0] : [1]) request(engineKey(car, rpm, load), { kind: 'engine', car, rpm, load });
  }
  function bankOf(car, full = true) {
    const recorded = recordings.get(car);
    if (recorded) return { layers: recorded.exterior, interior: recorded.interior, recorded: true };
    const layers = (full ? synth.RPMS : synth.RPMS.filter((_, i) => i % 2)).map(rpm => {
      const on = buffers.get(engineKey(car, rpm, 1)),
        off = full ? buffers.get(engineKey(car, rpm, 0)) : null;
      if (!on || (full && !off)) return null;
      const real = [1, 0].map(load => (full ? buffers.get('point/' + car + '/' + rpm + '/' + load) : null));
      const side = (item, plain) =>
        item ? { buffer: item.buffer, rpm: item.rpm } : plain ? { buffer: plain.buffer, rpm: plain.rpm } : null;
      return { rpm: on.rpm, on: side(real[0], on), off: side(real[1], off) };
    });
    return layers.every(Boolean) ? { layers } : null;
  }
  function prepareWorld() {
    for (const name of surfaceNames) request('loop/' + name, { kind: 'loop', name });
    for (const name of Object.keys(synth.shots))
      for (let take = 0; take < (variants[name] ?? 1); take++) request('shot/' + name + '/' + take, { kind: 'shot', name, take });
  }

  // --- Graph -------------------------------------------------------------------------------------
  const gain = (value, ...to) => {
    const node = context.createGain();
    node.gain.value = value;
    for (const target of to) node.connect(target);
    return node;
  };
  const filter = (type, frequency, q, to, boost) => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    if (q != null) node.Q.value = q;
    if (boost != null) node.gain.value = boost;
    if (to) node.connect(to);
    return node;
  };
  const ease = (param, value, time = 0.05) => param.setTargetAtTime(value, context.currentTime, time);
  const panner = to => {
    if (!context.createStereoPanner) return { node: to, pan: null };
    const node = context.createStereoPanner();
    node.connect(to);
    return { node, pan: node.pan };
  };
  function build() {
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 8;
    limiter.ratio.value = 9;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.16;
    limiter.connect(context.destination);
    const master = gain(muted ? 0 : masterLevel(), limiter);
    const engine = gain(levels.engine / 100, master),
      effects = gain(levels.sfx / 100, master);
    const wind = gain(levels.wind / 100, master),
      cabin = gain(0, effects),
      rivals = gain(levels.rivals / 100, engine),
      ambience = gain(levels.ambience / 100, master);
    // Tyres, stones and thumps come through the floor: duller inside the car.
    const road = filter('lowpass', 15000, 0.5, effects);
    buses = { master, engine, effects, wind, cabin, rivals, ambience, road };
  }
  const masterLevel = () => 0.0098 * levels.master;

  // One engine: on and off loops at every RPM point. All loops start together and share crank phase,
  // so the blend between neighbours stays in step and never beats.
  function engineVoice(car, bank, rival = false) {
    const now = context.currentTime + 0.02,
      out = gain(0),
      parts = [];
    const add = (layers, target) => {
      const list = layers.map(layer => {
        const make = item => {
          if (!item) return null;
          const buffer = item.buffer ?? item,
            own = item.rpm ?? layer.rpm;
          const source = context.createBufferSource(),
            level = gain(0, target);
          source.buffer = buffer;
          source.loop = true;
          source.playbackRate.value = 900 / own;
          source.connect(level);
          source.start(now);
          return { source, level, rpm: own };
        };
        return { rpm: layer.rpm, on: make(layer.on), off: make(layer.off) };
      });
      parts.push(list);
      return list;
    };
    const exterior = gain(1),
      interior = gain(0),
      heart = gain(1);
    if (rival) heart.connect(out);
    else {
      // Outside: open exhaust. Inside: muffled exhaust, body boom and more induction noise.
      exterior.connect(filter('highshelf', 2600, null, out, 2.5));
      const boom = filter('peaking', 116, 1.1, out, 4.5),
        induction = filter('peaking', 840, 0.9, boom, 3),
        wall = filter('lowpass', 1500, 0.6, induction);
      interior.connect(wall);
      if (!bank.interior) {
        heart.connect(exterior);
        heart.connect(interior);
      } else heart.connect(exterior);
    }
    const inside = bank.interior ? gain(1) : null;
    if (inside) inside.connect(interior);
    add(bank.layers, heart);
    if (inside) add(bank.interior, inside);
    let current = 900;
    return {
      car,
      out,
      exterior,
      interior,
      set(rpm, load, quick, shift = 1) {
        current = rpm;
        for (const list of parts) {
          const top = list.length - 1;
          let k = 0;
          while (k < top - 1 && rpm > list[k + 1].rpm) k++;
          const mix = clamp((rpm - list[k].rpm) / (list[k + 1].rpm - list[k].rpm), 0, 1);
          list.forEach((layer, i) => {
            const share = i === k ? 1 - mix : i === k + 1 ? mix : 0,
              weight = bank.recorded ? Math.sin((share * Math.PI) / 2) : share;
            const drive = layer.off ? load : 1;
            for (const [part, w] of [
              [layer.on, drive],
              [layer.off, 1 - drive]
            ])
              if (part) {
                ease(part.source.playbackRate, (rpm / part.rpm) * shift, quick);
                ease(part.level.gain, weight * w, 0.035);
              }
          });
        }
      },
      get rpm() {
        return current;
      },
      stop() {
        ease(out.gain, 0, 0.03);
        for (const list of parts)
          for (const layer of list) for (const part of [layer.on, layer.off]) part?.source.stop(context.currentTime + 0.25);
        setTimeout(() => out.disconnect(), 400);
      }
    };
  }
  // A looping texture whose level, pitch and colour follow the car.
  function texture(name, bus) {
    let item = textures.get(name);
    if (item) return item;
    const data = buffers.get('loop/' + name);
    if (!data) return null;
    const source = context.createBufferSource(),
      level = gain(0, bus);
    source.buffer = data.buffer;
    source.loop = true;
    source.connect(level);
    source.start(0, Math.random() * data.buffer.duration);
    item = { source, level };
    textures.set(name, item);
    return item;
  }
  function hold(name, bus, value, rate = 1, time = 0.08) {
    const item = value > 0.0005 || textures.has(name) ? texture(name, bus) : null;
    if (!item) return;
    ease(item.level.gain, value, time);
    ease(item.source.playbackRate, rate, time);
  }
  function play(name, volume, { bus = buses.effects, rate = 1, pan = 0, delay = 0, take } = {}) {
    if (!ready() || muted || volume <= 0.004) return;
    const count = variants[name] ?? 1;
    const data = buffers.get('shot/' + name + '/' + (take ?? Math.floor(Math.random() * count))) ?? buffers.get('shot/' + name + '/0');
    if (!data) return;
    // A crash can start many sounds at once; the quiet ones give way.
    if (shots.size > 26 && volume < 0.3) return;
    const now = context.currentTime + delay,
      source = context.createBufferSource();
    const side = panner(bus),
      level = gain(volume, side.node);
    if (side.pan) side.pan.value = clamp(pan, -1, 1);
    source.buffer = data.buffer;
    source.playbackRate.value = rate;
    source.connect(level);
    shots.add(source);
    source.onended = () => {
      shots.delete(source);
      level.disconnect();
      if (side.pan) side.node.disconnect();
    };
    source.start(now);
  }
  const ready = () => Boolean(context && context.state === 'running');

  function configure(options) {
    for (const key of Object.keys(levels)) if (Number.isFinite(options[key])) levels[key] = options[key];
    muted = Boolean(options.mute);
    if (!buses) return;
    ease(buses.master.gain, muted ? 0 : masterLevel(), 0.02);
    ease(buses.engine.gain, levels.engine / 100, 0.02);
    ease(buses.effects.gain, levels.sfx / 100, 0.02);
    ease(buses.wind.gain, levels.wind / 100, 0.02);
    ease(buses.ambience.gain, levels.ambience / 100, 0.02);
    ease(buses.rivals.gain, levels.rivals / 100, 0.02);
  }
  function setMuted(value) {
    muted = value;
    if (buses) ease(buses.master.gain, muted ? 0 : masterLevel(), 0.02);
  }
  function unlock(car = 0) {
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try {
        context = new Audio();
      } catch (error) {
        console.warn('Timberline: audio is unavailable.', error?.message);
        return;
      }
      build();
      loadFiles();
      for (const [key, result] of early) if (!buffers.has(key)) store(key, result.samples, { rpm: result.rpm });
      early.clear();
    }
    request('shot/starter/0', { kind: 'shot', name: 'starter', take: 0 });
    prepareEngine(car);
    prepareWorld();
    if (context.state !== 'running' && context.state !== 'closed') context.resume().catch(error => rallyLog?.quiet('audio resume', error));
  }
  // While the game loads: make the generated sounds a first race needs. Nothing is played or decoded yet.
  function preload(car = 0) {
    request('shot/starter/0', { kind: 'shot', name: 'starter', take: 0 });
    for (const rpm of synth.RPMS) for (const load of [1, 0]) request(engineKey(car, rpm, load), { kind: 'engine', car, rpm, load });
    prepareWorld();
  }
  const progress = () => ({
    done: early.size + buffers.size,
    total: wanted.size,
    engine: synth.RPMS.every(rpm =>
      [1, 0].every(load => {
        const key = engineKey(voiceCar, rpm, load);
        return early.has(key) || buffers.has(key);
      })
    )
  });
  let voiceCar = 0;
  function silence() {
    resetState();
    if (!context) return;
    running = false;
    if (voice) ease(voice.out.gain, 0, 0.025);
    for (const rival of rivalVoices.values()) rival.stop();
    rivalVoices.clear();
    for (const item of textures.values()) ease(item.level.gain, 0, 0.025);
    ease(buses.cabin.gain, 0, 0.025);
    for (const source of shots) source.stop(context.currentTime + 0.02);
    if (truckVoice) {
      truckVoice.stop();
      truckVoice = null;
    }
  }

  // --- Driving state -----------------------------------------------------------------------------
  let gear = 0,
    cutUntil = 0,
    blipUntil = 0,
    pedal = 0,
    boost = 0,
    popsLeft = 0,
    popAt = 0,
    flame = 0,
    lever = false,
    crowdNear = false,
    board = null,
    clock = 0;
  let compression = [0, 0, 0, 0],
    thumpAt = 0,
    revs = 900,
    limiter = 0,
    truckVoice = null,
    creakAt = 0;
  let nextBeep = 0;
  function resetState() {
    gear = 0;
    cutUntil = blipUntil = popAt = thumpAt = creakAt = 0;
    pedal = boost = popsLeft = flame = limiter = 0;
    lever = crowdNear = false;
    board = null;
    compression = [0, 0, 0, 0];
  }
  function fire(volume, bus) {
    play('pop', volume, { bus, rate: 0.86 + Math.random() * 0.34 });
    flame = Math.max(flame, 0.55 + Math.random() * 0.45);
  }

  function update(car) {
    const dt = clamp(car.dt ?? 0.016, 0, 0.1);
    clock += dt;
    flame *= Math.exp(-dt * 17);
    const active = Boolean(car.active);
    const speed = Math.abs(car.speed ?? 0),
      character = synth.engines[car.vehicle] ?? synth.engines[0];
    const throttle = clamp(car.throttle ?? 0, 0, 1),
      brake = clamp(car.brake ?? 0, 0, 1);
    const wheels = car.wheels ?? [];
    if (!active) {
      if (running || gear) {
        running = false;
        resetState();
      }
      if (context && voice) ease(voice.out.gain, 0, 0.1);
      if (!ready()) return;
    }
    if (active && context && !running) {
      running = true;
      gear = car.gear;
      revs = car.rpm ?? 900;
    }

    // Revs: clutch slip off the line and spinning wheels let the engine run ahead of the road.
    const spin = Math.max(0, ...wheels.map(w => w.slip ?? 0));
    let target = Number.isFinite(car.rpm) ? car.rpm : 900;
    if (car.gear === 1 && !car.staged) target = Math.max(target, 1200 + throttle * 3300 * clamp(1 - speed / 42, 0, 1));
    target = clamp(target * (1 + Math.min(0.22, spin * 0.24) * throttle), 820, 8150);

    // Gear changes: ignition cut going up, throttle blip going down.
    const shifted = active && car.gear !== gear && gear !== 0 && car.gear !== 0;
    if (shifted) {
      const up = car.gear > gear && gear > 0;
      if (up && throttle > 0.12) {
        cutUntil = clock + 0.095;
        if (character.pops * Math.random() > 0.45 && revs > 4200) popsLeft = Math.max(popsLeft, 1);
      }
      if (!up && car.gear > 0) {
        blipUntil = clock + 0.17;
        if (revs > 3300) popsLeft = Math.max(popsLeft, 1 + Math.floor(Math.random() * 2.4 * character.pops));
      }
      play('shift', car.interior ? 0.62 : 0.26);
    } else if (active && car.gear !== gear && gear === 0 && car.gear === 1 && speed < 2) play('shift', car.interior ? 0.4 : 0.16);
    gear = active ? car.gear : 0;
    const cut = clock < cutUntil,
      blip = clock < blipUntil;
    if (blip) target = Math.min(8000, target * 1.09 + 160);

    // Rev limiter: the ignition drops out about fourteen times a second.
    const onLimit = target > 7850 && throttle > 0.6 && !cut;
    limiter = onLimit ? limiter + dt : 0;
    const bounce = onLimit && (limiter * 14) % 1 < 0.42;
    revs += (target - revs) * (1 - Math.exp(-dt * (cut ? 22 : blip ? 26 : 16)));

    // Lifting off dumps the turbo and lights unburned fuel in the exhaust.
    const lifted = pedal > 0.55 && throttle < 0.3;
    if (lifted && revs > 3000) {
      if (boost > 0.34)
        play('blowoff', (0.16 + boost * 0.42) * character.turbo * (car.interior ? 0.85 : 1), { rate: 0.9 + Math.random() * 0.2 });
      if (revs > 3600)
        popsLeft = Math.max(popsLeft, Math.round((1.5 + Math.random() * 3.4) * character.pops * clamp((revs - 2600) / 3600, 0.4, 1.3)));
      boost *= 0.25;
    }
    pedal += (throttle - pedal) * (1 - Math.exp(-dt * 9));
    if (lifted) pedal = throttle;
    const spool = throttle * clamp((revs - 1800) / 3600, 0, 1);
    boost += (spool - boost) * (1 - Math.exp(-dt * (spool > boost ? 2.7 : 7)));
    if (active && throttle < 0.15 && revs > 4700 && !popsLeft && Math.random() < dt * 1.6 * character.pops) popsLeft = 1;
    if (popsLeft > 0 && clock >= popAt) {
      popsLeft--;
      popAt = clock + 0.035 + Math.random() * 0.13;
      if (ready()) fire((car.interior ? 0.3 : 0.58) * (0.55 + Math.random() * 0.6), buses.engine);
      else flame = 1;
    }
    if (!ready()) return;

    const duck = car.coDriver ? 0.58 : 1,
      cabin = car.interior ? 1 : 0;
    // Engine.
    if (active && (!voice || voice.car !== car.vehicle || voice.stale)) {
      const bank = bankOf(car.vehicle);
      if (bank) {
        voice?.stop();
        voice = engineVoice(car.vehicle, bank);
        voice.out.connect(buses.engine);
      } else prepareEngine(car.vehicle);
    }
    const load = blip ? 0.8 : clamp(throttle * 1.15, 0, 1) * (car.gear < 0 ? 0.8 : 1);
    if (voice) {
      const rough = (car.damage ?? 0) * 0.05 * Math.sin(clock * 53) * Math.sin(clock * 17);
      const drift =
        1 +
        0.004 * Math.sin(clock * 7.3) +
        0.003 * Math.sin(clock * 12.9) +
        (revs < 1300 ? 0.016 * Math.sin(clock * 9.7) * Math.sin(clock * 4.1) : 0);
      voice.set(revs * drift * (1 + rough) * (bounce ? 0.975 : 1), load, 0.022);
      const misfire = (car.damage ?? 0) > 0.35 && Math.random() < dt * 7 * car.damage ? 0.35 : 1;
      const strength = (0.62 + 0.52 * load + (0.16 * revs) / 8000) * (cut ? 0.16 : 1) * (bounce ? 0.3 : 1) * misfire;
      ease(voice.out.gain, active ? strength * duck : 0, cut || bounce || misfire < 1 ? 0.01 : 0.045);
      ease(voice.exterior.gain, 1 - cabin, 0.07);
      ease(voice.interior.gain, cabin * 0.92, 0.07);
    }
    const drive = active ? 1 : 0;
    hold(
      'spool',
      buses.engine,
      drive * boost * boost * 0.2 * character.turbo * (cabin ? 1.25 : 0.75) * duck,
      0.7 + boost * 0.95 + revs / 16000,
      0.07
    );

    // Cabin: gearbox whine, rattles and creaks.
    ease(buses.cabin.gain, (cabin * levels.interior) / 100, 0.07);
    hold(
      'gears',
      buses.cabin,
      drive * Math.min(1, speed / 70) * (0.1 + 0.24 * load + 0.1 * brake) * duck,
      0.25 + (speed / Math.max(1, [62, 62, 107, 153, 204, 260, 327][Math.max(0, car.gear)] ?? 90)) * 0.55 + speed / 260,
      0.05
    );
    let shake = 0;
    wheels.forEach((w, i) => {
      const now = w.compression ?? 0,
        delta = Math.abs(now - compression[i]) / Math.max(0.004, dt);
      compression[i] = now;
      shake = Math.max(shake, delta);
    });
    hold('rattle', buses.cabin, drive * clamp(shake * 0.9, 0, 0.8) * Math.min(1, speed / 40) * duck, 1, 0.06);
    ease(buses.road.frequency, cabin ? 1250 : 15000, 0.07);
    if (active && shake > 1.25 && speed > 14 && clock > thumpAt) {
      thumpAt = clock + 0.16;
      play('thump', clamp(shake * 0.13, 0.08, 0.55), { bus: buses.road, rate: 0.9 + Math.random() * 0.25, pan: Math.random() * 0.4 - 0.2 });
      if (cabin && clock > creakAt) {
        creakAt = clock + 0.7 + Math.random();
        play('creak', 0.22, { bus: buses.cabin, rate: 0.8 + Math.random() * 0.5 });
      }
    }

    // Tyres: every wheel adds its own surface.
    const mix = { snow: 0, fresh: 0, ice: 0, gravel: 0, mud: 0, wood: 0, asphalt: 0 };
    const slide = Math.min(1, Math.abs(car.slip ?? 0) * 2.1),
      pace = Math.pow(clamp(speed / 150, 0, 1.2), 0.75);
    const bed = {
      snow: 'snow',
      loose: 'fresh',
      offroad: 'fresh',
      ice: 'ice',
      gravel: 'gravel',
      mud: 'mud',
      wood: 'wood',
      asphalt: 'asphalt'
    };
    let hardSlip = 0,
      iceSlip = 0,
      looseStone = 0;
    const four = wheels.length ? wheels : [{ surface: car.surface, contact: 1, slip: 0 }];
    for (const w of four) {
      const surface = w.surface ?? car.surface ?? 'snow',
        contact = w.contact ?? 1,
        work = Math.min(1.3, Math.abs(w.slip ?? 0) * 1.2 + slide + brake * 0.25 + (car.handbrake ?? 0) * 0.35);
      const name = bed[surface] ?? 'snow',
        share = contact / four.length;
      mix[name] += share * pace * (0.55 + work * 1.15);
      if (name === 'snow') mix.fresh += share * pace * work * 0.5;
      if (surface === 'asphalt') hardSlip += share * work;
      if (surface === 'ice') iceSlip += share * Math.max(0, work - 0.35);
      looseStone += share * ({ gravel: 1, snow: 0.1, loose: 0.22, offroad: 0.35, mud: 0.4, ice: 0.07 }[surface] ?? 0.03);
    }
    const volume = { snow: 0.62, fresh: 0.55, ice: 0.4, gravel: 0.85, mud: 0.72, wood: 0.72, asphalt: 0.5 };
    for (const name in mix) hold(name, buses.road, drive * Math.min(1.1, mix[name]) * volume[name] * duck, 0.72 + pace * 0.42);
    hold(
      'squeal',
      buses.road,
      drive * clamp(hardSlip * 0.55 + iceSlip * 0.16, 0, 0.6) * clamp(speed / 25, 0, 1) * duck,
      0.82 + speed / 420 + slide * 0.1,
      0.05
    );
    hold(
      'brake',
      buses.effects,
      drive *
        clamp((brake - 0.72) * 1.6, 0, 0.42) *
        clamp(speed / 18, 0, 1) *
        clamp((165 - speed) / 90, 0.2, 1) *
        (cabin ? 0.7 : 0.45) *
        duck,
      0.86 + speed / 600,
      0.07
    );
    if (active && speed > 18 && Math.random() < dt * looseStone * speed * 0.16) {
      const soft = looseStone < 0.3;
      play(soft ? 'clump' : 'stone', (0.06 + Math.random() * 0.2) * (cabin ? 1.5 : 0.8), {
        bus: buses.road,
        rate: 0.75 + Math.random() * 0.6,
        pan: Math.random() * 1.4 - 0.7
      });
    }

    // Air, storm and trackside.
    const air = clamp(speed / 235, 0, 1.1),
      gusts = Math.min(15, car.windSpeed ?? 0) / 15;
    hold(
      'wind',
      buses.wind,
      drive * (0.05 + 0.85 * air * air + gusts * 0.22 + Math.max(0, (car.snowfall ?? 0) - 0.45) * gusts * 0.5) * (cabin ? 0.42 : 1) * duck,
      0.72 + air * 0.62 + gusts * 0.12,
      0.16
    );
    const plank = active && car.surface === 'wood' && speed > 13 ? Math.floor((car.roadMeters ?? 0) / 0.85) : null;
    if (plank !== null && plank !== board) play('thump', 0.14, { bus: buses.road, rate: 1.7 + Math.random() * 0.2 });
    board = plank;
    if (active && car.crowd && !crowdNear && speed > 10) play('crowd', 0.55, { bus: buses.ambience });
    crowdNear = active && Boolean(car.crowd);
    const pulled = (car.handbrake ?? 0) > 0.35;
    if (active && pulled && !lever) play('lever', cabin ? 0.42 : 0.14);
    lever = pulled;

    updateRivals(active ? (car.rivals ?? []) : [], cabin, duck);
    updateTruck(car, duck);
  }

  // Nearby rivals play their own engine with distance, direction and Doppler shift.
  function updateRivals(rivals, cabin, duck) {
    const near = rivals
      .filter(r => r.distance < 150)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 4);
    const keep = new Set(near.map(r => r.id));
    for (const [id, item] of rivalVoices)
      if (!keep.has(id)) {
        item.stop();
        rivalVoices.delete(id);
      }
    for (const rival of near) {
      let item = rivalVoices.get(rival.id);
      if (!item) {
        prepareEngine(rival.vehicle, false);
        const bank = bankOf(rival.vehicle, false);
        if (!bank) continue;
        const sound = engineVoice(rival.vehicle, bank, true),
          side = panner(buses.rivals),
          air = filter('lowpass', 9000, 0.5, side.node);
        sound.out.connect(air);
        item = {
          sound,
          side,
          air,
          stop() {
            sound.stop();
            setTimeout(() => {
              air.disconnect();
              if (side.pan) side.node.disconnect();
            }, 420);
          }
        };
        rivalVoices.set(rival.id, item);
      }
      // closing > 0 means the gap is shrinking, which raises the pitch.
      const doppler = clamp(343 / (343 - clamp(rival.closing, -95, 95)), 0.78, 1.32);
      item.sound.set(clamp(rival.rpm, 900, 8000), 1, 0.045, doppler);
      const loud = 1 / (1 + Math.pow(rival.distance / 9.5, 1.55));
      ease(item.sound.out.gain, (0.42 + 0.42 * rival.throttle) * loud * (rival.ahead ? 1.15 : 0.85) * (cabin ? 0.55 : 1) * duck, 0.06);
      if (item.side.pan) ease(item.side.pan, clamp((rival.x / Math.max(3, rival.distance)) * 0.92, -0.92, 0.92), 0.05);
      ease(item.air.frequency, clamp((cabin ? 1500 : 12000) / (1 + rival.distance / 38), 380, 14000), 0.08);
    }
  }
  function updateTruck(car, duck) {
    const moving = car.recovery === 'approach' || car.recovery === 'depart',
      busy = Boolean(car.recovery) && car.recovery !== 'survey' && car.recovery !== 'blocked';
    if (busy && !truckVoice) {
      request('truck', { kind: 'engine', car: -1, rpm: 1400, load: 1 });
      const data = buffers.get('truck');
      if (data) {
        truckVoice = engineVoice(
          -1,
          {
            layers: [
              { rpm: data.rpm, on: data.buffer },
              { rpm: data.rpm * 3, on: data.buffer }
            ]
          },
          true
        );
        truckVoice.out.connect(buses.effects);
      }
    }
    if (truckVoice) {
      if (!busy && !car.recovery) {
        truckVoice.stop();
        truckVoice = null;
      } else {
        truckVoice.set(clamp(760 + (moving ? (car.truckSpeed ?? 0) * 135 : 0) + (car.recovery === 'winch' ? 420 : 0), 700, 2100), 1, 0.18);
        ease(truckVoice.out.gain, 0.34 * duck, 0.2);
      }
    }
    // The usual reversing warning, about once a second.
    if (car.truckReversing && context.currentTime >= nextBeep) {
      nextBeep = context.currentTime + 0.95;
      tone(1180, 0.42, 0.05 * duck, 0, 'square');
    }
    hold('winch', buses.effects, car.recovery === 'winch' ? 0.24 * duck : 0, 0.92, 0.14);
    // The rescue run comes with its siren on until it reaches the car.
    const racing = (car.recovery === 'dispatch' || car.recovery === 'approach') && !car.truckReversing;
    hold('siren', buses.effects, racing ? 0.11 * duck * (car.interior ? 0.5 : 1) : 0, 1, racing ? 0.4 : 1.2);
  }

  // --- Single events -----------------------------------------------------------------------------
  function tone(frequency, length, volume, delay = 0, type = 'sine') {
    const now = context.currentTime + delay,
      source = context.createOscillator(),
      level = gain(0.001, buses.effects);
    source.type = type;
    source.frequency.value = frequency;
    level.gain.setValueAtTime(0.001, now);
    level.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    level.gain.exponentialRampToValueAtTime(0.001, now + length);
    source.connect(level);
    shots.add(source);
    source.onended = () => {
      shots.delete(source);
      level.disconnect();
    };
    source.start(now);
    source.stop(now + length + 0.02);
  }
  // Menu clicks, countdown beeps and result chimes stay as clean interface tones.
  function beep(go, menu = false) {
    if (!ready() || muted) return;
    tone(menu ? 620 : go ? 720 : 430, menu ? 0.055 : go ? 0.37 : 0.17, menu ? 0.05 : 0.15);
  }
  function event(kind) {
    if (!ready() || muted) return;
    if (kind === 'start') return play('starter', 0.55);
    const notes = kind === 'checkpoint' ? [524] : kind === 'podium' ? [392, 524, 659, 784] : [440, 554, 660];
    notes.forEach((pitch, i) => tone(pitch, 0.19, kind === 'checkpoint' ? 0.035 : 0.075, i * 0.105, 'triangle'));
  }
  function mechanical(kind) {
    if (!ready() || muted) return;
    const map = { glass: ['glass', 0.6], tire: ['tire', 0.6], wiper: ['wiper', 0.5], landing: ['thump', 0.6] };
    if (!map[kind]) return;
    play(map[kind][0], map[kind][1], { bus: kind === 'landing' ? buses.road : buses.effects, rate: kind === 'landing' ? 0.78 : 1 });
  }
  function impact(severity, type, { pan = 0, own = true } = {}) {
    if (!ready() || muted) return;
    const near = own ? 1 : 0.45,
      name =
        {
          fence: 'fence',
          building: 'fence',
          bridge: 'fence',
          tree: 'tree',
          rock: 'rock',
          vehicle: 'vehicle',
          snowbank: 'snowbank',
          landing: 'thump'
        }[type] ?? 'rock';
    const hard = clamp(severity, 0, 1);
    play(name, (0.3 + 0.7 * hard) * near, { rate: 1.12 - hard * 0.24 + Math.random() * 0.06, pan });
    if (name === 'snowbank' || name === 'thump') return;
    if (hard > 0.28) play('vehicle', hard * 0.55 * near, { rate: 0.82 + Math.random() * 0.15, delay: 0.018, pan });
    if (hard > 0.42)
      play('debris', hard * 0.75 * near, {
        delay: 0.16 + Math.random() * 0.14,
        rate: 0.85 + Math.random() * 0.3,
        pan: pan + Math.random() * 0.6 - 0.3
      });
    if (hard > 0.3 && (type === 'fence' || type === 'vehicle')) play('scrape', hard * 0.5 * near, { delay: 0.05, pan });
  }
  return {
    configure,
    unlock,
    preload(car) {
      voiceCar = car;
      preload(car);
    },
    get progress() {
      return progress();
    },
    setMuted,
    update,
    beep,
    impact,
    event,
    mechanical,
    silence,
    get flame() {
      return flame;
    },
    // Read by the tests: what is loaded and what is playing.
    get report() {
      return {
        context,
        running,
        revs,
        boost,
        popsLeft,
        voice: voice && { car: voice.car },
        rivals: rivalVoices.size,
        loaded: [...buffers.keys()],
        wanted: wanted.size,
        shots: shots.size,
        levels:
          buses &&
          Object.fromEntries(
            Object.entries(buses)
              .filter(([, b]) => b.gain?.setTargetAtTime && b.type === undefined)
              .map(([k, b]) => [k, b.gain.value])
          ),
        buses
      };
    }
  };
};
