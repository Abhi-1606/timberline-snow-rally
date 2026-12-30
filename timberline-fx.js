// Terrain detail, seamless normal/track textures, and the 12 live FX switches.
// Filled when the renderer starts; empty without WebGL.
export let FX_EFFECTS = [];

export const createTimberlineFX = function () {
  const hash2 = (x, y) => {
    const n = Math.imul(x + 374761393, 668265263) + Math.imul(y + 11, 2147483647);
    const m = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((m ^ (m >>> 16)) >>> 0) / 4294967295;
  };
  const wrap = (v, p) => ((v % p) + p) % p;
  const smooth = t => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;

  function noise(x, y, period = 0) {
    const ix = Math.floor(x),
      iy = Math.floor(y);
    const fx = smooth(x - ix),
      fy = smooth(y - iy);
    const sx = a => (period ? wrap(a, period) : a);
    const a = hash2(sx(ix), sx(iy));
    const b = hash2(sx(ix + 1), sx(iy));
    const c = hash2(sx(ix), sx(iy + 1));
    const d = hash2(sx(ix + 1), sx(iy + 1));
    return mix(mix(a, b, fx), mix(c, d, fx), fy);
  }

  // 4-octave fractal Brownian motion, optionally tileable with base period.
  function fbm(x, y, basePeriod = 0) {
    let sum = 0,
      amp = 0.5,
      freq = 1,
      norm = 0;
    for (let i = 0; i < 4; i++) {
      sum += amp * noise(x * freq, y * freq, basePeriod ? basePeriod * freq : 0);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  function buildNormalTexture(size, heightFn, strength = 3.2, storeHeight = false) {
    const h = new Float32Array(size * size);
    const mask = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const res = heightFn(x / size, y / size);
        const i = y * size + x;
        if (typeof res === 'number') {
          h[i] = res;
          mask[i] = 0;
        } else {
          h[i] = res[0];
          mask[i] = res[1];
        }
      }
    }
    const img = { data: new Uint8Array(size * size * 4) };
    const at = (x, y) => h[wrap(y, size) * size + wrap(x, size)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
        const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
        const len = Math.hypot(dx, dy, 1);
        const i = (y * size + x) * 4;
        img.data[i] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
        img.data[i + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
        img.data[i + 2] = Math.round((storeHeight ? Math.max(0, Math.min(1, at(x, y))) : (1 / len) * 0.5 + 0.5) * 255);
        img.data[i + 3] = Math.round(Math.max(0, Math.min(1, mask[y * size + x])) * 255);
      }
    }
    // Raw pixels keep a canvas from premultiplying the normal by its mask.
    return { data: img.data, size };
  }

  // Snow tile (2.9 m): soft wind crust, sastrugi ridges and crystalline grain.
  function createSnowNormal() {
    return buildNormalTexture(
      256,
      (u, v) => {
        const drift = fbm(u * 4, v * 4, 4);
        const ridge = 1 - Math.abs(Math.sin((u * 2 + v + drift * 1.15) * Math.PI * 2));
        const lumps = fbm(u * 10, v * 10, 10);
        const grit = noise(u * 64, v * 64, 64);
        return [drift * 0.85 + ridge * ridge * 0.16 + lumps * 0.42 + grit * 0.11, lumps];
      },
      4.2
    );
  }

  // Road tile (10.24 m square). RG holds the normal, B the height and A the compaction.
  // Several wandering wheel paths overlap so the lane never reads as one stamped strip.
  function createRoadNormal() {
    const paths = [
      { x: 0, sway: 0.05, phase: 0, press: 1, tread: 1 },
      { x: 0.37, sway: 0.07, phase: 2.1, press: 0.7, tread: 0.75 },
      { x: -0.52, sway: 0.06, phase: 4.4, press: 0.62, tread: 0.85 },
      { x: 1.86, sway: 0.1, phase: 1.2, press: 0.44, tread: 0.55 },
      { x: -2.05, sway: 0.11, phase: 3.3, press: 0.4, tread: 0.6 }
    ];
    const size = 512;
    return buildNormalTexture(
      size,
      (u, v) => {
        const x = (u - 0.5) * 10.24,
          z = v * 10.24;
        const clods = fbm(u * 24, v * 24, 24),
          broad = fbm(u * 5, v * 5, 5);
        const crumbs = noise(u * 90, v * 90, 90);
        let height = 0.5 + (broad - 0.5) * 0.3 + (clods - 0.5) * 0.26 + (crumbs - 0.5) * 0.1,
          press = 0;
        for (const path of paths) {
          const middle = path.x + path.sway * Math.sin(v * Math.PI * 2 + path.phase) + (broad - 0.5) * 0.07;
          for (const side of [-0.8, 0.8]) {
            const offset = x - middle - side,
              across = Math.abs(offset);
            if (across > 0.3) continue;
            const bed = smooth(Math.max(0, Math.min(1, (0.175 - across) / 0.06)));
            const ridge = Math.exp(-Math.pow((across - 0.205) / 0.036, 2)) * (0.5 + clods);
            // Directional lugs: a V in the middle and square blocks on the shoulders.
            const lug = Math.sin((z * 9.96 + across * 9.5) * Math.PI * 2);
            const block = across > 0.115 ? Math.sin((z * 9.96 + 0.3) * Math.PI * 2) : lug;
            const wear = smooth(Math.max(0, Math.min(1, (noise(u * 9 + path.phase, v * 9, 9) - 0.2) * 1.9)));
            const cut = smooth(Math.max(0, Math.min(1, block * 1.3 + 0.5))) * 0.15 * path.tread * wear;
            height = mix(height, 0.27 + cut + crumbs * 0.05, bed * path.press);
            height += ridge * 0.17 * path.press;
            press = Math.max(press, bed * path.press * (0.8 + 0.2 * wear));
          }
        }
        return [height, press];
      },
      5.2,
      true
    );
  }

  // Tileable noise channels: broad fbm, fine fbm, ridged cracks and clumps.
  function createNoiseAtlas() {
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = x / size,
          v = y / size,
          i = (y * size + x) * 4;
        const broad = fbm(u * 6, v * 6, 6),
          fine = fbm(u * 26 + 3, v * 26, 26);
        const warp = fbm(u * 5 + 9, v * 5, 5);
        const line = 1 - Math.abs(noise(u * 9 + warp * 1.6, v * 9 + warp * 1.6, 9) * 2 - 1);
        const clump = fbm(u * 13 + 5, v * 13 + 7, 13);
        const stretch = (n, a, b) => 255 * Math.max(0, Math.min(1, (n - a) / (b - a)));
        data[i] = stretch(broad, 0.22, 0.78);
        data[i + 1] = stretch(fine, 0.22, 0.78);
        data[i + 2] = stretch(Math.pow(line, 7), 0, 1);
        data[i + 3] = stretch(clump, 0.28, 0.72);
      }
    return { data, size };
  }

  // Eight tileable materials. RGBA packs albedo variation, roughness, metalness and cavity.
  function createMaterialAtlas() {
    const size = 64,
      canvas = document.createElement('canvas');
    canvas.width = size * 8;
    canvas.height = size;
    const ctx = canvas.getContext('2d'),
      image = ctx.createImageData(canvas.width, size);
    const surfaces = [
      [0.9, 0],
      [0.59, 0],
      [0.13, 0],
      [0.84, 0.02],
      [0.93, 0],
      [0.32, 0.83],
      [0.89, 0],
      [0.2, 0.16]
    ];
    surfaces.forEach(([rough, metal], tile) => {
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const n = fbm((x / size) * 8, (y / size) * 8, 8);
          const grain = tile === 4 ? 0.5 + 0.5 * Math.sin(x * 0.69 + 6 * n) : n;
          const i = (y * canvas.width + tile * size + x) * 4;
          image.data.set([177 + grain * 76, 255 * Math.min(1, rough * (0.77 + 0.4 * n)), 255 * metal, 255 * (0.78 + 0.22 * grain)], i);
        }
    });
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
  // The 12 live feature toggles exposed for UI and automated comparison.
  const state = {
    noise: true,
    normals: true,
    roughness: true,
    ao: true,
    hdri: true,
    shadows: true,
    reflection: true,
    sss: true,
    particles: true,
    volumetric: true,
    motionBlur: true,
    grade: true
  };

  const WORDS = [
    ['noise', 'Terrain detail'],
    ['normals', 'Normal maps'],
    ['roughness', 'Roughness & ice'],
    ['ao', 'Ambient occlusion'],
    ['hdri', 'Procedural sky lighting'],
    ['shadows', 'Soft shadows'],
    ['reflection', 'Ice reflection'],
    ['sss', 'Subsurface glow'],
    ['particles', 'Enhanced particles'],
    ['volumetric', 'Volumetric light'],
    ['motionBlur', 'Motion blur'],
    ['grade', 'Color grade']
  ].map(([id, name]) => ({
    id,
    name,
    get on() {
      return state[id];
    },
    set on(value) {
      state[id] = Boolean(value);
    },
    set(value) {
      state[id] = Boolean(value);
    }
  }));

  FX_EFFECTS = WORDS;

  return { noise, fbm, state, WORDS, createSnowNormal, createRoadNormal, createNoiseAtlas, createMaterialAtlas };
};
