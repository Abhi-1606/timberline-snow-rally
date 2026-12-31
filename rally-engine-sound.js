// Sound synthesis without an AudioContext: every function returns plain Float32Array samples.
// Engines are rendered as crank-synchronous loops. Each cylinder fires a pressure pulse into its own
// header pipe; the pulses meet in a collector and ring through the exhaust pipe and silencer.
import { rallyLog } from './rally-log.js';

export const rallyEngineSound = (() => {
  const factory = function () {
    const RATE = 32000;
    const RPMS = [900, 2000, 3500, 5000, 6500, 8000];
    const TAU = Math.PI * 2;
    const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
    function random(seed) {
      let a = seed >>> 0;
      return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    // fire: firing points in one 720° cycle. pipes: header lengths in metres (unequal lengths give a rumble).
    // exhaust: main pipe length. ring: silencer resonances [Hz, Q, level]. Order matches rally-garage.js.
    const engines = [
      {
        name: 'Alpine Works',
        cylinders: 4,
        fire: [0, 0.25, 0.5, 0.75],
        pipes: [0.62, 0.66, 0.64, 0.68],
        bank: [1, 0.95, 1, 0.93],
        exhaust: 2.45,
        reflect: 0.6,
        ring: [
          [118, 2.2, 0.9],
          [310, 2.4, 0.85],
          [760, 2.0, 0.62],
          [1750, 1.6, 0.4]
        ],
        trim: 120,
        shade: [1550, 2300],
        bright: 4300,
        drive: 2.5,
        rough: 0.08,
        air: 0.34,
        intake: 0.32,
        gain: 1,
        turbo: 1,
        pops: 1
      },
      {
        name: 'Frost RS',
        cylinders: 4,
        fire: [0, 0.25, 0.5, 0.75],
        pipes: [0.36, 0.4, 0.39, 0.43],
        bank: [1, 0.97, 0.96, 0.99],
        exhaust: 1.7,
        reflect: 0.52,
        ring: [
          [176, 2.0, 0.62],
          [470, 2.6, 0.95],
          [1180, 2.2, 0.85],
          [2600, 1.7, 0.52]
        ],
        trim: 240,
        shade: [2050, 2950],
        bright: 5600,
        drive: 2.1,
        rough: 0.075,
        air: 0.3,
        intake: 0.46,
        gain: 0.92,
        turbo: 0.72,
        pops: 0.8
      },
      {
        name: 'Blizzard GT',
        cylinders: 8,
        fire: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875],
        pipes: [0.74, 1.16, 0.79, 0.71, 1.22, 0.76, 1.12, 1.19],
        bank: [1, 0.52, 0.96, 1, 0.5, 0.95, 0.54, 0.48],
        exhaust: 3.1,
        reflect: 0.66,
        ring: [
          [74, 1.8, 1.25],
          [186, 2.0, 1.05],
          [520, 1.8, 0.66],
          [1350, 1.5, 0.4]
        ],
        trim: 45,
        shade: [1350, 1950],
        bright: 3700,
        drive: 3.6,
        rough: 0.105,
        air: 0.42,
        intake: 0.26,
        gain: 1.14,
        turbo: 0.45,
        pops: 1.35
      },
      {
        name: 'Timber X',
        cylinders: 4,
        fire: [0, 0.25, 0.5, 0.75],
        pipes: [0.58, 1.34, 0.63, 1.41],
        bank: [1, 0.7, 0.97, 0.66],
        exhaust: 2.85,
        reflect: 0.64,
        ring: [
          [92, 2.0, 1.15],
          [238, 2.2, 0.95],
          [610, 1.8, 0.6],
          [1420, 1.5, 0.32]
        ],
        trim: 80,
        shade: [1100, 1700],
        bright: 3000,
        drive: 3.0,
        rough: 0.115,
        air: 0.4,
        intake: 0.3,
        gain: 1.06,
        turbo: 0.85,
        pops: 0.9
      }
    ];
    const truck = {
      name: 'Recovery truck',
      cylinders: 6,
      fire: [0, 1 / 6, 2 / 6, 0.5, 4 / 6, 5 / 6],
      pipes: [0.8, 0.84, 0.9, 0.82, 0.88, 0.94],
      bank: [1, 0.9, 0.97, 0.92, 1, 0.88],
      exhaust: 3.6,
      reflect: 0.55,
      ring: [
        [68, 1.6, 1.2],
        [150, 1.8, 0.9],
        [420, 1.5, 0.6],
        [1900, 1.6, 0.5]
      ],
      shade: [900, 1300],
      bright: 2100,
      drive: 1.8,
      rough: 0.1,
      air: 0.3,
      intake: 0.15,
      gain: 1,
      turbo: 0.4,
      pops: 0
    };

    function lowpass(cut) {
      const k = 1 - Math.exp((-TAU * cut) / RATE);
      let y = 0;
      return x => (y += k * (x - y));
    }
    function band(freq, q) {
      const w = (TAU * Math.min(freq, RATE * 0.45)) / RATE,
        a = Math.sin(w) / (2 * q),
        n = 1 / (1 + a),
        b = a * n,
        a1 = -2 * Math.cos(w) * n,
        a2 = (1 - a) * n;
      let x1 = 0,
        x2 = 0,
        y1 = 0,
        y2 = 0;
      return x => {
        const y = b * (x - x2) - a1 * y1 - a2 * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        return y;
      };
    }
    function level(data, rms) {
      let sum = 0,
        mean = 0;
      for (const v of data) mean += v;
      mean /= data.length;
      for (let i = 0; i < data.length; i++) {
        data[i] -= mean;
        sum += data[i] * data[i];
      }
      const k = rms / Math.max(1e-9, Math.sqrt(sum / data.length));
      for (let i = 0; i < data.length; i++) {
        const v = data[i] * k;
        data[i] = Math.abs(v) < 0.7 ? v : Math.sign(v) * (0.7 + 0.3 * Math.tanh((Math.abs(v) - 0.7) / 0.3));
      }
      return data;
    }

    // When a pipe resonance lands on one engine order it would sing like an organ pipe.
    // Any order that carries more than a fifth of the energy is turned down to that share.
    // Turning one down raises the share of the others, so it repeats until nothing stands out.
    function temper(data, cycles, passes = 4) {
      const n = data.length;
      let total = 0,
        changed = false;
      for (const v of data) total += v * v;
      for (let order = 1; order <= 24; order++) {
        const step = (TAU * cycles * order) / n,
          c = Math.cos(step),
          s = Math.sin(step);
        let x = 1,
          y = 0,
          re = 0,
          im = 0;
        for (let i = 0; i < n; i++) {
          re += data[i] * x;
          im += data[i] * y;
          const t = x * c - y * s;
          y = x * s + y * c;
          x = t;
        }
        re *= 2 / n;
        im *= 2 / n;
        const share = ((re * re + im * im) * n) / 2 / total;
        if (share <= 0.21) continue;
        changed = true;
        const cut = 1 - Math.sqrt((0.2 * (1 - share)) / (0.8 * share));
        x = 1;
        y = 0;
        for (let i = 0; i < n; i++) {
          data[i] -= (re * x + im * y) * cut;
          const t = x * c - y * s;
          y = x * s + y * c;
          x = t;
        }
      }
      if (changed && passes > 1) temper(data, cycles, passes - 1);
    }

    // Pipe resonances pass through different engine orders as the revs climb, so neighbouring loops could jump in tone.
    // This tilts a loop until its average brightness (in Hz) follows the smooth curve of its engine.
    function tilt(data, target) {
      const n = data.length,
        soft = lowpass(1100),
        low = new Float32Array(n);
      for (let i = 0; i < n; i++) soft(data[i]);
      let ll = 0,
        hh = 0,
        lh = 0,
        sl = 0,
        sh = 0,
        sx = 0;
      for (let i = 0; i < n; i++) low[i] = soft(data[i]);
      for (let i = 0; i < n; i++) {
        const j = i ? i - 1 : n - 1,
          l = low[i],
          h = data[i] - l,
          dl = l - low[j],
          dh = h - (data[j] - low[j]);
        ll += l * l;
        hh += h * h;
        lh += l * h;
        sl += dl * dl;
        sh += dh * dh;
        sx += dl * dh;
      }
      const goal = ((target * TAU) / RATE) ** 2,
        colour = k => (sl + 2 * k * sx + k * k * sh) / (ll + 2 * k * lh + k * k * hh);
      let a = 0.2,
        b = 5;
      for (let i = 0; i < 24; i++) {
        const k = Math.sqrt(a * b);
        if (colour(k) < goal) a = k;
        else b = k;
      }
      const k = Math.sqrt(a * b);
      for (let i = 0; i < n; i++) data[i] = low[i] + (data[i] - low[i]) * k;
    }

    // A loop holds a whole number of engine cycles, so its ends always meet and every loop shares crank phase.
    function engineLoop(engine, rpm, load, seed = 7) {
      const noise = random(seed + Math.round(rpm) + (load ? 9001 : 0));
      const cycles = Math.max(12, Math.round((rpm * 1.7) / 120));
      const length = Math.round(((cycles * 120) / rpm) * RATE),
        period = length / cycles;
      const rev = clamp((rpm - 900) / 7100, 0, 1),
        idle = rpm < 1300;
      const rough = engine.rough * (idle ? 2.6 : load ? 2.3 + rev * 0.9 : 3.2);
      // Blowdown gets shorter with speed but never sharper than the port allows.
      const width = clamp(period * 0.028, RATE * 0.00035, RATE * 0.0021),
        stroke = period * 0.23;
      const pulse = new Float32Array(length),
        hiss = new Float32Array(length),
        intake = new Float32Array(length);
      const add = (data, at, value) => {
        const i = ((at % length) + length) % length;
        const a = Math.floor(i),
          f = i - a;
        data[a] += value * (1 - f);
        data[(a + 1) % length] += value * f;
      };
      for (let c = 0; c < cycles; c++)
        for (let j = 0; j < engine.fire.length; j++) {
          // Real combustion varies from cycle to cycle. Lifting off makes some cylinders burn weakly.
          let force = engine.bank[j] * (1 + (noise() * 2 - 1) * rough * 2.3);
          if (!load && !idle && noise() < 0.22) force *= 0.3 + noise() * 0.4;
          const wobble = (noise() * 2 - 1) * rough * period * (0.03 + rev * 0.055);
          const start = (c + engine.fire[j]) * period + (engine.pipes[j] / 515) * RATE + wobble;
          const span = Math.ceil(Math.max(width * 7, stroke));
          for (let i = 0; i < span; i++) {
            const t = i / width,
              blow = t * Math.exp(1 - t),
              push = i < stroke ? Math.sin((Math.PI * i) / stroke) * 0.16 : 0;
            const v = force * (blow + push);
            if (v < 0.0004 && i > stroke) break;
            add(pulse, start + i, v);
            if (i < width * 9) add(hiss, start + i, force * (blow + 0.18) * (noise() * 2 - 1));
          }
          // The intake stroke of the same cylinder opens half a cycle later.
          const open = (c + engine.fire[j] + 0.5) * period,
            breath = period * 0.24;
          for (let i = 0; i < breath; i++)
            add(intake, open + i, -Math.sin((Math.PI * i) / breath) * engine.bank[j] * (1 + (noise() * 2 - 1) * (load ? 0.55 : 0.3)));
        }
      let mean = 0;
      for (const v of pulse) mean += v;
      mean /= length;
      const out = new Float32Array(length);
      const delay = Math.max(8, Math.round(((engine.exhaust * 2) / 515) * RATE)),
        pipe = new Float32Array(delay);
      const second = Math.max(8, Math.round(((engine.exhaust * 0.62 * 2) / 515) * RATE)),
        box = new Float32Array(second);
      const wall = lowpass(load ? 2600 : 1500),
        tail = lowpass(engine.bright * (load ? 0.62 + rev * 0.62 : 0.4 + rev * 0.3));
      const tail2 = lowpass(engine.bright * (load ? 1.25 + rev * 0.7 : 0.8)),
        deep = lowpass(26),
        deep2 = lowpass(26);
      const ring = engine.ring.map(([f, q, g]) => [band(f, q), g]);
      const throat = band(210 + rev * 190, 1.5),
        gulp = band(620 + rev * 520, 1.3),
        valve = band(3300, 1.1),
        body = band(1250 + rev * 700, 0.8);
      const push = engine.drive * (load ? 0.82 + rev * 0.45 : 0.5);
      const roar = band(980 + rev * 900, 0.55),
        spit = band(3000 + rev * 900, 0.6),
        trim = lowpass(engine.trim ?? 60);
      let p = 0,
        q = 0,
        last = 0,
        swell = 0;
      // The filters settle on the end of the loop first, so the kept pass is periodic.
      for (let turn = -Math.min(length, Math.round(RATE * 0.35)); turn < length; turn++) {
        const n = turn < 0 ? turn + length : turn;
        const x = pulse[n] - mean,
          burst = hiss[n];
        const back = wall(pipe[p]);
        const y = x + burst * engine.air * (load ? 1 : 0.75) - back * engine.reflect;
        pipe[p] = y;
        p = (p + 1) % delay;
        const z = y + box[q] * 0.3;
        box[q] = z;
        q = (q + 1) % second;
        let v = z * 0.62;
        for (const [filter, g] of ring) v += filter(z) * g;
        // Hard-driven gas and thin steel clip unevenly, which adds the bark.
        v = Math.tanh(v * push + 0.18) - 0.177;
        v -= deep(v);
        const crisp = v - last * 0.72;
        last = v;
        const breath = throat(intake[n]) * 0.8 + gulp(intake[n]) * 0.9;
        // Exhaust gas is turbulent: its roar follows the pressure of each pulse.
        swell += (Math.abs(y) - swell) * 0.02;
        const wild = noise() * 2 - 1,
          gas = (roar(wild) * 0.95 + spit(wild) * (0.3 + rev * 0.25)) * swell * (load ? 0.5 + rev * 0.45 : 0.34);
        const metal = valve(burst + intake[n] * 0.2) * (0.1 + rev * 0.13) + body(burst) * 0.22 + gas;
        const mixed =
          tail2((tail(v) - trim(v) * 0.55) * 0.62 + crisp * (0.72 + rev * 0.35)) +
          breath * engine.intake * (load ? 1 : 0.45) +
          metal * (load ? 1 : 0.7);
        const clean = mixed - deep2(mixed);
        if (turn >= 0) out[n] = clean;
      }
      const shade = (engine.shade[0] + (engine.shade[1] - engine.shade[0]) * rev) * (load ? 1 : 0.85);
      for (let i = 0; i < 3; i++) {
        temper(out, cycles);
        tilt(out, shade);
      }
      temper(out, cycles);
      return {
        samples: level(out, (load ? 0.155 : 0.088) * (0.82 + rev * 0.42) * engine.gain),
        rpm: (cycles * 120 * RATE) / length,
        cycles
      };
    }

    function loop(seconds, fill, rms, seed) {
      const data = new Float32Array(Math.round(seconds * RATE));
      fill(data, random(seed));
      return level(data, rms);
    }
    // Short grain of filtered noise added with wrap-around, so textures loop without a seam.
    function grain(data, at, length, freq, q, strength, noise, tone = 0, fall = 0) {
      const n = Math.max(4, Math.round(length * RATE)),
        filter = band(freq, q),
        size = data.length;
      const step = (TAU * freq) / RATE;
      let phase = noise() * TAU;
      for (let i = 0; i < n; i++) {
        const t = i / n,
          shape = Math.min(1, i / (RATE * 0.0009)) * Math.exp(-5.2 * t);
        phase += step * (1 - fall * t);
        const v = filter(noise() * 2 - 1) * (1 - tone) * 1.8 + Math.sin(phase) * tone;
        data[(at + i) % size] += v * shape * strength;
      }
    }
    function bed(data, noise, filters) {
      const chain = filters.map(([f, q, g]) => [band(f, q), g]),
        size = data.length,
        fade = Math.round(RATE * 0.12);
      const run = () => {
        const x = noise() * 2 - 1;
        let v = 0;
        for (const [filter, g] of chain) v += filter(x) * g;
        return v;
      };
      for (let i = 0; i < RATE * 0.05; i++) run();
      const lead = Float32Array.from({ length: fade }, run);
      for (let i = 0; i < size; i++) data[i] += run();
      // Equal-power blend from the end back into the start.
      for (let i = 0; i < fade; i++) {
        const t = i / fade,
          j = size - fade + i;
        data[j] = data[j] * Math.cos((t * Math.PI) / 2) + lead[i] * Math.sin((t * Math.PI) / 2);
      }
    }
    const scatter = (data, noise, count, play) => {
      for (let i = 0; i < count; i++) play(Math.floor(noise() * data.length));
    };
    const loops = {
      snow: () =>
        loop(
          2.6,
          (d, r) => {
            bed(d, r, [
              [340, 0.7, 0.55],
              [1500, 0.6, 0.3]
            ]);
            scatter(d, r, 620, at => grain(d, at, 0.01 + r() * 0.028, 900 + r() * 2600, 1.6, 0.1 + r() * r() * 0.55, r));
          },
          0.12,
          11
        ),
      fresh: () =>
        loop(
          2.4,
          (d, r) => {
            bed(d, r, [
              [520, 0.5, 0.6],
              [2600, 0.4, 0.75],
              [5200, 0.6, 0.35]
            ]);
            scatter(d, r, 90, at => grain(d, at, 0.04 + r() * 0.06, 1500 + r() * 1500, 0.8, 0.12, r));
          },
          0.1,
          12
        ),
      ice: () =>
        loop(
          2.2,
          (d, r) => {
            bed(d, r, [
              [2300, 0.7, 0.3],
              [6100, 0.8, 0.35],
              [180, 0.8, 0.5]
            ]);
            scatter(d, r, 130, at => grain(d, at, 0.004 + r() * 0.006, 3800 + r() * 4200, 3, 0.1 + r() * 0.22, r, 0.25));
          },
          0.06,
          13
        ),
      gravel: () =>
        loop(
          2.8,
          (d, r) => {
            bed(d, r, [
              [260, 0.7, 0.75],
              [1100, 0.6, 0.35]
            ]);
            scatter(d, r, 900, at => grain(d, at, 0.003 + r() * 0.009, 1300 + r() * 3800, 2.2, 0.1 + Math.pow(r(), 4) * 1.5, r, 0.18));
          },
          0.13,
          14
        ),
      mud: () =>
        loop(
          2.6,
          (d, r) => {
            bed(d, r, [
              [170, 0.8, 0.9],
              [560, 0.7, 0.42]
            ]);
            scatter(d, r, 210, at => grain(d, at, 0.03 + r() * 0.06, 260 + r() * 520, 2.4, 0.18 + r() * 0.5, r, 0.45, 0.5));
          },
          0.12,
          15
        ),
      wood: () =>
        loop(
          2.2,
          (d, r) => {
            bed(d, r, [
              [120, 1.2, 1],
              [330, 1, 0.5]
            ]);
            scatter(d, r, 46, at => grain(d, at, 0.05, 150 + r() * 190, 3.4, 0.7, r, 0.5));
          },
          0.12,
          16
        ),
      asphalt: () =>
        loop(
          2.2,
          (d, r) =>
            bed(d, r, [
              [210, 0.7, 0.9],
              [880, 0.7, 0.5],
              [2400, 0.7, 0.14]
            ]),
          0.1,
          17
        ),
      // Rubber squeal: several unstable stick-slip pitches with noise, never one steady note.
      squeal: () =>
        loop(
          2.4,
          (d, r) => {
            const n = d.length;
            for (const [f, g] of [
              [812, 0.55],
              [873, 0.45],
              [1236, 0.3],
              [1689, 0.22],
              [2470, 0.12]
            ]) {
              const whole = Math.round((f * n) / RATE);
              const wander = [1, 2, 3, 5].map(k => [k, ((r() * 2 - 1) * 7) / k, r() * TAU]);
              for (let i = 0; i < n; i++) {
                let p = (TAU * whole * i) / n;
                for (const [k, a, o] of wander) p += a * Math.sin((TAU * k * i) / n + o);
                d[i] += Math.sin(p) * g * (0.72 + 0.28 * Math.sin((TAU * 31 * i) / n + f));
              }
            }
            const hiss = new Float32Array(n);
            bed(hiss, r, [
              [1500, 1.1, 1.6],
              [3300, 0.8, 0.5]
            ]);
            for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * 1.4) * 0.55 + hiss[i];
          },
          0.1,
          18
        ),
      brake: () =>
        loop(
          2.0,
          (d, r) => {
            const n = d.length;
            for (const [f, g] of [
              [2310, 0.4],
              [2388, 0.35],
              [3540, 0.2]
            ]) {
              const whole = Math.round((f * n) / RATE),
                o = r() * TAU;
              for (let i = 0; i < n; i++)
                d[i] +=
                  Math.sin((TAU * whole * i) / n + 3 * Math.sin((TAU * 3 * i) / n + o)) *
                  g *
                  (0.55 + 0.45 * Math.sin((TAU * 17 * i) / n + o));
            }
            const hiss = new Float32Array(n);
            bed(hiss, r, [[2900, 0.6, 1.4]]);
            for (let i = 0; i < n; i++) d[i] += hiss[i];
          },
          0.07,
          19
        ),
      wind: () =>
        loop(
          4,
          (d, r) => {
            bed(d, r, [
              [170, 0.6, 1],
              [430, 0.7, 0.65],
              [1050, 0.8, 0.26]
            ]);
            const n = d.length;
            for (let i = 0; i < n; i++) d[i] *= 0.78 + 0.13 * Math.sin((TAU * 2 * i) / n) + 0.09 * Math.sin((TAU * 5 * i) / n + 1);
          },
          0.12,
          20
        ),
      spool: () =>
        loop(
          2,
          (d, r) => {
            bed(d, r, [
              [3000, 9, 2.6],
              [3090, 14, 2],
              [6050, 10, 0.8],
              [2500, 1.2, 0.4]
            ]);
          },
          0.1,
          21
        ),
      // Straight-cut gears: tooth contact with uneven teeth, so it growls and whines rather than sings.
      gears: () =>
        loop(
          1.6,
          (d, r) => {
            const n = d.length;
            for (const [teeth, g] of [
              [640, 0.5],
              [1280, 0.28],
              [1920, 0.13],
              [880, 0.22]
            ]) {
              for (let i = 0; i < n; i++)
                d[i] += Math.sin((TAU * teeth * i) / n) * g * (0.74 + 0.26 * Math.sin((TAU * 32 * i) / n + teeth));
            }
            const grit = new Float32Array(n);
            bed(grit, r, [
              [900, 0.8, 1.1],
              [2200, 0.8, 0.6]
            ]);
            for (let i = 0; i < n; i++) d[i] += grit[i] * 0.7;
          },
          0.1,
          22
        ),
      rattle: () =>
        loop(
          2.8,
          (d, r) => {
            scatter(d, r, 70, at => {
              const f = 700 + r() * 2300;
              for (let k = 0; k < 1 + r() * 4; k++)
                grain(d, at + Math.floor(k * RATE * (0.018 + r() * 0.02)), 0.018, f, 5, 0.25 + r() * 0.5, r, 0.35);
            });
          },
          0.06,
          23
        ),
      winch: () =>
        loop(
          1.8,
          (d, r) => {
            const n = d.length;
            for (const [k, g] of [
              [205, 0.5],
              [410, 0.4],
              [615, 0.3],
              [1230, 0.24],
              [2050, 0.12]
            ])
              for (let i = 0; i < n; i++) d[i] += Math.sin((TAU * k * i) / n) * g * (0.8 + 0.2 * Math.sin((TAU * 22 * i) / n + k));
            const grit = new Float32Array(n);
            bed(grit, r, [[1300, 0.8, 1.2]]);
            for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i]) + grit[i];
          },
          0.09,
          24
        ),
      // Two-tone siren (hi-lo), one second each. Whole cycles in each half, so the tones and the loop join cleanly.
      siren: () =>
        loop(
          2,
          d => {
            const n = d.length,
              half = n / 2;
            for (let i = 0; i < n; i++) {
              const f = i < half ? 784 : 588,
                t = (i % half) / RATE;
              let v = 0;
              for (const [k, g] of [
                [1, 1],
                [3, 0.33],
                [5, 0.16],
                [7, 0.08]
              ])
                v += Math.sin(TAU * f * k * t) * g;
              d[i] = Math.tanh(v * 1.4) * 0.9;
            }
          },
          0.2,
          25
        )
    };

    function shot(seconds, fill, peak, seed) {
      const data = new Float32Array(Math.round(seconds * RATE)),
        noise = random(seed);
      const wide = new Float32Array(data.length + RATE);
      fill(wide, noise);
      const top = wide.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9),
        end = Math.round(RATE * 0.02);
      for (let i = 0; i < data.length; i++) data[i] = (wide[i] / top) * peak * Math.min(1, (data.length - i) / end);
      return data;
    }
    // Struck object: a set of decaying, inharmonic modes.
    function strike(data, at, modes, strength, noise) {
      for (const [f, decay, g] of modes) {
        const step = (TAU * f) / RATE,
          k = Math.exp(-1 / (decay * RATE)),
          n = Math.min(data.length - at, Math.round(decay * 7 * RATE));
        let a = g * strength,
          p = noise() * TAU;
        for (let i = 0; i < n; i++) {
          data[at + i] += Math.sin(p) * a * Math.min(1, i / 24);
          p += step;
          a *= k;
        }
      }
    }
    const sheet = (r, low, high, count, decay) =>
      Array.from({ length: count }, () => {
        const f = low * Math.pow(high / low, r());
        return [f, decay * (0.4 + r()) * Math.sqrt(low / f), 0.25 + r() * 0.5];
      });
    const thud = (d, at, f, decay, g) => {
      let p = 0;
      const n = Math.round(decay * 6 * RATE);
      for (let i = 0; i < n && at + i < d.length; i++) {
        p += (TAU * f * (1 + 1.6 * Math.exp(-i / (RATE * 0.012)))) / RATE;
        d[at + i] += Math.sin(p) * g * Math.exp(-i / (decay * RATE));
      }
    };
    const crunch = (d, r, at, time, count, low, high, g) => {
      for (let i = 0; i < count; i++) {
        const t = Math.pow(r(), 1.7);
        grain(
          d,
          at + Math.floor(t * time * RATE),
          0.012 + r() * 0.05,
          low * Math.pow(high / low, r()),
          1.5,
          g * (1 - t * 0.7) * (0.4 + r()),
          r,
          0.1
        );
      }
    };
    const ms = t => Math.round((t * RATE) / 1000);
    const shots = {
      pop: (k = 0) =>
        shot(
          0.3,
          (d, r) => {
            const pipe = [104, 131, 97, 118, 142][k % 5];
            thud(d, 0, pipe, 0.02 + r() * 0.014, 0.9);
            grain(d, 0, 0.05 + r() * 0.05, 480 + r() * 500, 0.8, 2.6, r);
            grain(d, 0, 0.016, 2100 + r() * 1600, 0.7, 2.0, r);
            if (k % 2) grain(d, ms(24 + r() * 34), 0.05, 420 + r() * 300, 0.9, 1.3, r);
          },
          0.92,
          100 + k
        ),
      shift: (k = 0) =>
        shot(
          0.2,
          (d, r) => {
            thud(d, 0, 92, 0.016, 0.7);
            strike(d, 0, sheet(r, 520, 2900, 7, 0.022), 0.35, r);
            grain(d, ms(26), 0.02, 1500, 1.4, 0.9, r);
            strike(d, ms(30), sheet(r, 700, 2400, 4, 0.014), 0.2, r);
          },
          0.7,
          120 + k
        ),
      lever: () =>
        shot(
          0.3,
          (d, r) => {
            for (let i = 0; i < 6; i++) {
              const at = ms(i * 34 + r() * 7);
              grain(d, at, 0.01, 2600 + i * 120, 2.4, 1, r, 0.2);
              strike(
                d,
                at,
                [
                  [1850, 0.006, 0.4],
                  [3300, 0.004, 0.3]
                ],
                0.6,
                r
              );
            }
          },
          0.45,
          130
        ),
      blowoff: (k = 0) =>
        shot(
          0.62,
          (d, r) => {
            const a = band(2900, 0.7),
              b = band(5200, 0.9);
            for (let i = 0; i < d.length; i++) {
              const t = i / RATE,
                x = r() * 2 - 1;
              d[i] +=
                (a(x) * 1.2 + b(x)) *
                Math.min(1, t / 0.012) *
                Math.exp(-t * 7.5) *
                (1 - (0.3 + 0.12 * (k % 3)) * Math.max(0, Math.sin(TAU * (26 - t * 18) * t)) * Math.min(1, t * 9));
            }
          },
          0.6,
          140 + k
        ),
      stone: (k = 0) =>
        shot(
          0.12,
          (d, r) => {
            grain(d, 0, 0.006, 1500 + r() * 2600, 1.6, 1.3, r);
            strike(d, 0, sheet(r, 380, 2600, 5, 0.02), 0.5, r);
          },
          0.6,
          150 + k
        ),
      clump: (k = 0) =>
        shot(
          0.18,
          (d, r) => {
            thud(d, 0, 120 + r() * 60, 0.018, 0.5);
            grain(d, 0, 0.06, 420 + r() * 500, 0.8, 1.7, r);
          },
          0.5,
          170 + k
        ),
      thump: (k = 0) =>
        shot(
          0.28,
          (d, r) => {
            thud(d, 0, 54 + r() * 16, 0.045, 1);
            grain(d, 0, 0.035, 210 + r() * 120, 1, 1.2, r);
            if (k % 2) strike(d, ms(8), sheet(r, 300, 1300, 4, 0.018), 0.18, r);
          },
          0.85,
          180 + k
        ),
      creak: (k = 0) =>
        shot(
          0.34,
          (d, r) => {
            const f = 260 + r() * 260;
            for (let i = 0; i < 9; i++) grain(d, ms(i * (17 + r() * 15)), 0.012, f * (1 + i * 0.03), 5, 0.4 + r() * 0.5, r, 0.5);
          },
          0.4,
          200 + k
        ),
      starter: () =>
        shot(
          0.95,
          (d, r) => {
            for (let i = 0; i < 9; i++) {
              const at = ms(60 + i * 86);
              thud(d, at, 72, 0.03, 0.55);
              grain(d, at, 0.075, 520, 1.1, 1.0, r);
            }
            const g = band(1350, 3),
              h = band(2500, 4);
            for (let i = 0; i < RATE * 0.84; i++) {
              const x = r() * 2 - 1,
                t = i / RATE;
              d[i] +=
                (g(x) + h(x) * 0.6) * 0.6 * (0.7 + 0.3 * Math.sin(TAU * 11.6 * t)) * Math.min(1, t / 0.03) * Math.min(1, (0.84 - t) / 0.05);
            }
          },
          0.6,
          210
        ),
      glass: (k = 0) =>
        shot(
          1.0,
          (d, r) => {
            grain(d, 0, 0.03, 3600, 0.7, 2.2, r);
            for (let i = 0; i < 38; i++)
              strike(
                d,
                ms(Math.pow(r(), 2.2) * 640),
                [
                  [2600 + r() * 6200, 0.01 + r() * 0.03, 0.4],
                  [4200 + r() * 7000, 0.008 + r() * 0.02, 0.3]
                ],
                0.2 + r() * 0.5,
                r
              );
          },
          0.7,
          220 + k
        ),
      debris: (k = 0) =>
        shot(
          1.15,
          (d, r) => {
            let t = 0;
            for (let i = 0; i < 9; i++) {
              strike(d, ms(t), sheet(r, 420, 3400, 6, 0.03), 0.6 * (1 - i * 0.085), r);
              grain(d, ms(t), 0.014, 1800, 1, 0.9 * (1 - i * 0.08), r);
              t += 60 + r() * 130;
            }
          },
          0.55,
          240 + k
        ),
      scrape: () =>
        shot(
          0.9,
          (d, r) => {
            const a = band(1700, 1.4),
              b = band(3400, 2),
              c = band(620, 2);
            for (let i = 0; i < RATE * 0.9; i++) {
              const t = i / RATE,
                x = (r() * 2 - 1) * (r() < 0.02 ? 3 : 1);
              d[i] += (a(x) + b(x) * 0.7 + c(x)) * Math.min(1, t / 0.05) * Math.exp(-t * 2.6) * (0.7 + 0.3 * Math.sin(TAU * 23 * t));
            }
          },
          0.5,
          250
        ),
      fence: (k = 0) =>
        shot(
          0.85,
          (d, r) => {
            thud(d, 0, 84, 0.04, 0.9);
            grain(d, 0, 0.05, 900, 0.7, 2, r);
            strike(d, 0, sheet(r, 210, 2900, 14, 0.075), 0.42, r);
            for (let i = 0; i < 6; i++) strike(d, ms(60 + i * 52 + r() * 30), sheet(r, 500, 2600, 3, 0.03), 0.2 * (1 - i * 0.12), r);
          },
          0.95,
          260 + k
        ),
      tree: (k = 0) =>
        shot(
          0.75,
          (d, r) => {
            thud(d, 0, 62, 0.055, 1.1);
            grain(d, 0, 0.1, 330, 0.8, 2.4, r);
            crunch(d, r, 0, 0.22, 16, 700, 3200, 0.9);
            for (let i = 0; i < 5; i++) grain(d, ms(20 + r() * 160), 0.012, 1100 + r() * 900, 3, 1.2, r, 0.2);
          },
          0.98,
          270 + k
        ),
      rock: (k = 0) =>
        shot(
          0.7,
          (d, r) => {
            thud(d, 0, 70, 0.045, 1.1);
            grain(d, 0, 0.022, 2400, 0.6, 2.8, r);
            strike(d, 0, sheet(r, 300, 3800, 12, 0.045), 0.5, r);
            crunch(d, r, ms(8), 0.24, 18, 600, 4200, 0.8);
          },
          0.98,
          280 + k
        ),
      vehicle: (k = 0) =>
        shot(
          0.7,
          (d, r) => {
            thud(d, 0, 78, 0.038, 0.9);
            grain(d, 0, 0.04, 1300, 0.6, 2.3, r);
            strike(d, 0, sheet(r, 240, 2300, 12, 0.05), 0.36, r);
            crunch(d, r, 0, 0.3, 30, 500, 4600, 1);
          },
          0.95,
          290 + k
        ),
      snowbank: (k = 0) =>
        shot(
          0.6,
          (d, r) => {
            thud(d, 0, 50, 0.07, 0.9);
            grain(d, 0, 0.3, 300, 0.6, 2.2, r);
            crunch(d, r, 0, 0.34, 24, 500, 2200, 0.5);
          },
          0.75,
          300 + k
        ),
      tire: () =>
        shot(
          0.55,
          (d, r) => {
            thud(d, 0, 66, 0.04, 1);
            grain(d, 0, 0.03, 1500, 0.6, 2.6, r);
            for (let i = 0; i < 8; i++) grain(d, ms(60 + i * 52), 0.03, 260, 1.2, 0.7, r);
          },
          0.8,
          310
        ),
      wiper: () =>
        shot(
          0.42,
          (d, r) => {
            const f = band(620, 1.2),
              g = band(1900, 2);
            for (let i = 0; i < RATE * 0.42; i++) {
              const t = i / RATE,
                x = r() * 2 - 1;
              d[i] += (f(x) + g(x) * 0.4) * Math.sin(Math.PI * Math.min(1, t / 0.42));
            }
          },
          0.24,
          320
        ),
      crowd: () =>
        shot(
          1.9,
          (d, r) => {
            for (let v = 0; v < 26; v++) {
              const f = 210 + r() * 330,
                at = r() * 0.5,
                len = 0.7 + r() * 0.6,
                a = band(f * 2.6, 3),
                b = band(1100 + r() * 900, 3);
              let p = 0;
              for (let i = 0; i < len * RATE; i++) {
                const t = i / RATE,
                  j = Math.floor((at + t) * RATE);
                p += (TAU * f * (1 + 0.16 * Math.sin((Math.PI * t) / len) + 0.012 * Math.sin(TAU * (5 + (v % 3)) * t))) / RATE;
                const s = ((p / TAU) % 1) * 2 - 1 + (r() - 0.5) * 0.6;
                d[j] += (a(s) + b(s)) * Math.sin((Math.PI * t) / len) * 0.2;
              }
            }
          },
          0.45,
          330
        )
    };
    return { RATE, RPMS, engines, truck, engineLoop, loops, shots, random };
  };
  const synth = factory();
  // Rendering runs in a worker so the race never waits for it. Without workers it runs in short slices.
  function renderer(done) {
    const make = job => {
      if (job.kind === 'engine') return synth.engineLoop(job.car < 0 ? synth.truck : synth.engines[job.car], job.rpm, job.load);
      return { samples: job.kind === 'loop' ? synth.loops[job.name]() : synth.shots[job.name](job.take) };
    };
    const queue = [];
    let timer = 0,
      worker = null;
    const slice = () => {
      timer = 0;
      const job = queue.shift();
      if (!job) return;
      done(job, make(job));
      if (queue.length) timer = setTimeout(slice, 24);
    };
    const local = job => {
      queue.push(job);
      timer ||= setTimeout(slice, 24);
    };
    const waiting = new Map();
    let id = 0;
    try {
      const url = URL.createObjectURL(
        new Blob(
          [
            'const synth=(' +
              factory +
              ')();const make=' +
              make +
              ';onmessage=e=>{const out=make(e.data.job);postMessage({id:e.data.id,out},[out.samples.buffer]);};'
          ],
          { type: 'text/javascript' }
        )
      );
      worker = new Worker(url);
      worker.onmessage = ({ data }) => {
        const job = waiting.get(data.id);
        waiting.delete(data.id);
        if (job) done(job, data.out);
      };
      worker.onerror = event => {
        event.preventDefault?.();
        worker = null;
        for (const job of waiting.values()) local(job);
        waiting.clear();
      };
    } catch (error) {
      rallyLog?.quiet('sound worker', error);
      worker = null;
    }
    return job => {
      if (!worker) return local(job);
      waiting.set(++id, job);
      worker.postMessage({ id, job });
    };
  }
  return { ...synth, renderer };
})();
