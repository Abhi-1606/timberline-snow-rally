// @ts-check
// Image-based lighting from real skies (Poly Haven, CC0), made by tools/sky.mjs into raw RGBA8 KTX2 files.
// A sky is chosen for the time of day and blended towards the overcast sky as cloud and fog build. The picture's
// sun is turned to where the game's sun is. The picture sets the colours and where light comes from; the game
// sets the brightness, from its own procedural sky, so exposure and tuning stay as they were.

/** Which sky picture goes with each time of day. Night keeps the procedural sky: no CC0 night sky without towns. */
export const SKY_FOR_DAY = {
  Morning: 'sky-morning',
  Midday: 'sky-midday',
  Sunset: 'sky-sunset',
  'Blue twilight': 'sky-twilight',
  Night: null
};
export const OVERCAST_SKY = 'sky-overcast';

/**
 * Reads a raw RGBA8 KTX2 file (one level, no supercompression).
 * @param {ArrayBuffer} buffer
 */
export function readRawKTX2(buffer) {
  const bytes = new Uint8Array(buffer),
    view = new DataView(buffer);
  const id = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 104 || id.some((v, i) => bytes[i] !== v)) throw new Error('not a KTX2 file');
  if (view.getUint32(12, true) !== 37 || view.getUint32(44, true) !== 0) throw new Error('KTX2 sky must be raw RGBA8');
  const width = view.getUint32(20, true),
    height = view.getUint32(24, true),
    offset = Number(view.getBigUint64(80, true)),
    length = Number(view.getBigUint64(88, true));
  if (length !== width * height * 4 || offset + length > bytes.length) throw new Error('KTX2 sky has the wrong size');
  return { width, height, data: bytes.subarray(offset, offset + length) };
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How far towards the overcast sky the weather is: 0 for a clear sky, 1 under heavy snow or fog.
 * @param {{ cover?: number, fog?: number }} conditions
 */
export function overcastAmount(conditions) {
  return Math.max(smooth(0.15, 0.45, conditions?.cover ?? 0), smooth(0.008, 0.02, conditions?.fog ?? 0));
}

/**
 * The angle that turns the game's directions into the picture's, so the picture's sun sits under the game's.
 * @param {number[] | null} pictureSun
 * @param {ArrayLike<number>} gameSun
 */
export function skyYaw(pictureSun, gameSun) {
  if (!pictureSun) return 0;
  return Math.atan2(pictureSun[0], pictureSun[2]) - Math.atan2(gameSun[0], gameSun[2]);
}

/** Irradiance from nine SH numbers per colour (tools/sky.mjs) towards n. */
export function evalSky(sh, [x, y, z]) {
  const basis = [
    0.282095,
    0.488603 * y,
    0.488603 * z,
    0.488603 * x,
    1.092548 * x * y,
    1.092548 * y * z,
    0.315392 * (3 * z * z - 1),
    1.092548 * x * z,
    0.546274 * (x * x - y * y)
  ];
  return [0, 1, 2].map(c => basis.reduce((sum, b, i) => sum + b * sh[i * 3 + c], 0));
}

const luma = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const mixv = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const stepS = (a, b, x) => smooth(a, b, x);

/**
 * The procedural environment's average brightness (the shader's environment() without the sun), so a sky picture
 * whose mean is 1 can be scaled to it.
 * @param {{ top: number[], mid: number[], low: number[], ambient: number[], bounce: number[], fog: number[], sun: number[] }} air
 * @param {ArrayLike<number>} sun
 */
export function proceduralMean(air, sun) {
  let total = 0,
    weight = 0;
  for (let i = 0; i < 24; i++) {
    const y = -1 + (i + 0.5) / 12;
    let sky = mixv(air.low, air.mid, stepS(0, 0.34, y));
    sky = mixv(sky, air.top, stepS(0.24, 0.92, y)).map(v => v * v * 1.55);
    const trees = air.ambient.map((v, k) => v * [0.055, 0.075, 0.08][k] + air.fog[k] * air.fog[k] * 0.18);
    const snow = air.bounce.map((v, k) => v * 0.85 + air.sun[k] * 0.22 * Math.max(0, sun[1]));
    let c = mixv(snow, trees, stepS(-0.1 - 0.29, -0.02 + 0.29, y) * 0.7);
    c = mixv(c, sky, stepS(0.07 - 0.29, 0.07 + 0.29, y));
    total += luma(c);
    weight++;
  }
  return total / weight;
}

/**
 * Everything the shader needs for one frame, or strength 0 to keep the procedural sky.
 * @param {{ name?: string } | null | undefined} day
 * @param {{ cover?: number, fog?: number }} conditions
 * @param {Map<string, { sky: { sun: number[] | null, sh: number[] } }>} skies loaded skies by id
 * @param {any} air
 * @param {ArrayLike<number>} sun
 * @param {{ detail: number, night: number, tunnel?: boolean }} options
 */
export function skyLighting(day, conditions, skies, air, sun, { detail, night, tunnel = false }) {
  const clearId = day?.name ? (SKY_FOR_DAY[day.name] ?? null) : null;
  const clear = clearId ? skies.get(clearId) : null,
    overcast = skies.get(OVERCAST_SKY);
  const off = { strength: 0, a: null, b: null, mix: 0, yaw: 0, sh: null, reflect: 0, diffuse: [0, 0, 0] };
  if (detail === 0 || night > 0.5 || tunnel || !clear || !overcast) return off;
  const mix = overcastAmount(conditions);
  const sh = clear.sky.sh.map((v, i) => v + (overcast.sky.sh[i] - v) * mix);
  const up = evalSky(sh, [0, 1, 0]);
  // Diffuse: the picture's colour and direction, with the brightness from above the game already uses.
  const scale = luma(air.ambient) / Math.max(1e-4, luma(up));
  return {
    strength: 1,
    a: clearId,
    b: OVERCAST_SKY,
    mix,
    yaw: skyYaw(clear.sky.sun, sun),
    sh,
    reflect: proceduralMean(air, sun),
    diffuse: [scale, scale, scale]
  };
}
