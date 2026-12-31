// @ts-check
// Turns an equirectangular Radiance .hdr sky (Poly Haven) into the game's environment map: eight 128x64 copies of
// the sky, each blurred more than the last for rougher surfaces, stacked into one 128x512 RGBA8 KTX2 file, plus the
// sun's direction and nine spherical-harmonic numbers per colour for diffuse sky light.
//
// The game draws its own sun, so the sun's disc is cut out of the picture first. The map is divided by its mean
// brightness, so the game sets how bright it is; the picture gives the colours and where the light comes from.
// Values are stored square-rooted in RGBM form (rgb * a * RANGE, then squared) to keep detail in the darks.
// Directions: y up; u = 0.5 + atan2(x, z) / 2pi, v = acos(y) / pi, with v = 0 at the zenith.

export const SKY = { width: 128, rows: 64, levels: 8, range: 4 };
/** Blur of each level, in degrees (level 0 is the downsampled picture). */
export const SKY_BLUR = [0, 4, 8, 14, 22, 32, 46, 64];

/** Decodes a Radiance RGBE file (flat or new-style run-length encoded) to linear RGB floats. */
export function decodeHDR(bytes) {
  let pos = 0;
  const line = () => {
    let s = '';
    while (pos < bytes.length && bytes[pos] !== 10) s += String.fromCharCode(bytes[pos++]);
    pos++;
    return s;
  };
  if (!line().startsWith('#?')) throw new Error('not a Radiance file');
  for (let l = line(); l !== ''; l = line()) if (l.startsWith('FORMAT=') && l !== 'FORMAT=32-bit_rle_rgbe') throw new Error(l);
  const size = line().match(/^-Y (\d+) \+X (\d+)$/);
  if (!size) throw new Error('unsupported orientation');
  const height = Number(size[1]),
    width = Number(size[2]);
  const rgbe = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    if (width >= 8 && width < 32768 && bytes[pos] === 2 && bytes[pos + 1] === 2 && !(bytes[pos + 2] & 0x80)) {
      if (((bytes[pos + 2] << 8) | bytes[pos + 3]) !== width) throw new Error('bad scanline');
      pos += 4;
      for (let c = 0; c < 4; c++)
        for (let x = 0; x < width;) {
          let count = bytes[pos++];
          if (count > 128) {
            count -= 128;
            const value = bytes[pos++];
            while (count--) rgbe[row + x++ * 4 + c] = value;
          } else while (count--) rgbe[row + x++ * 4 + c] = bytes[pos++];
        }
    } else {
      rgbe.set(bytes.subarray(pos, pos + width * 4), row);
      pos += width * 4;
    }
  }
  const rgb = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const e = rgbe[i * 4 + 3];
    const f = e ? Math.pow(2, e - 136) : 0;
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = rgbe[i * 4 + c] * f;
  }
  return { width, height, rgb };
}

const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** The direction through the centre of pixel (x, y) of a w x h equirectangular picture. */
export function texelDirection(x, y, w, h) {
  const phi = ((x + 0.5) / w - 0.5) * 2 * Math.PI,
    theta = ((y + 0.5) / h) * Math.PI;
  return [Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi)];
}

/** Box-filters a picture down to w x h. */
function shrink(src, sw, sh, w, h) {
  const out = new Float32Array(w * h * 3),
    fx = sw / w,
    fy = sh / h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let j = Math.floor(y * fy); j < Math.floor((y + 1) * fy); j++)
        for (let i = Math.floor(x * fx); i < Math.floor((x + 1) * fx); i++) {
          const k = (j * sw + i) * 3;
          r += src[k];
          g += src[k + 1];
          b += src[k + 2];
          n++;
        }
      const o = (y * w + x) * 3;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
    }
  return out;
}

/** Blurs an equirectangular picture over the sphere with a Gaussian of `degrees`. */
function blur(src, w, h, degrees) {
  if (!degrees) return src.slice();
  const dirs = [],
    area = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      dirs.push(texelDirection(x, y, w, h));
      area.push(Math.sin(((y + 0.5) / h) * Math.PI));
    }
  const s = (degrees * Math.PI) / 180,
    k = 1 / (s * s),
    reach = Math.cos(Math.min(Math.PI, 3.2 * s));
  const out = new Float32Array(src.length);
  for (let i = 0; i < dirs.length; i++) {
    const [ax, ay, az] = dirs[i];
    let r = 0,
      g = 0,
      b = 0,
      total = 0;
    for (let j = 0; j < dirs.length; j++) {
      const d = ax * dirs[j][0] + ay * dirs[j][1] + az * dirs[j][2];
      if (d < reach) continue;
      const weight = Math.exp((d - 1) * k) * area[j];
      r += src[j * 3] * weight;
      g += src[j * 3 + 1] * weight;
      b += src[j * 3 + 2] * weight;
      total += weight;
    }
    out[i * 3] = r / total;
    out[i * 3 + 1] = g / total;
    out[i * 3 + 2] = b / total;
  }
  return out;
}

/** Nine SH coefficients per colour of the irradiance (cosine-convolved, divided by pi), as 27 numbers. */
export function irradianceSH(src, w, h) {
  const sh = new Float64Array(27);
  let total = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [dx, dy, dz] = texelDirection(x, y, w, h);
      const weight = (Math.sin(((y + 0.5) / h) * Math.PI) * (2 * Math.PI * Math.PI)) / (w * h);
      total += weight;
      const basis = [
        0.282095,
        0.488603 * dy,
        0.488603 * dz,
        0.488603 * dx,
        1.092548 * dx * dy,
        1.092548 * dy * dz,
        0.315392 * (3 * dz * dz - 1),
        1.092548 * dx * dz,
        0.546274 * (dx * dx - dy * dy)
      ];
      const k = (y * w + x) * 3;
      for (let i = 0; i < 9; i++) for (let c = 0; c < 3; c++) sh[i * 3 + c] += src[k + c] * basis[i] * weight;
    }
  // Cosine lobe convolution (Ramamoorthi and Hanrahan), then divide by pi so a white sky gives 1.
  const band = [
    Math.PI,
    (2 * Math.PI) / 3,
    (2 * Math.PI) / 3,
    (2 * Math.PI) / 3,
    Math.PI / 4,
    Math.PI / 4,
    Math.PI / 4,
    Math.PI / 4,
    Math.PI / 4
  ];
  const scale = (4 * Math.PI) / total;
  return Array.from(sh, (v, i) => Number(((v * scale * band[Math.floor(i / 3)]) / Math.PI).toFixed(5)));
}

/** Irradiance from SH numbers in the direction n, as [r, g, b]. */
export function evalSH(sh, [x, y, z]) {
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

/** A raw RGBA8 KTX2 file (no supercompression), readable without a transcoder. */
export function rawKTX2(width, height, data) {
  const dfd = new DataView(new ArrayBuffer(92));
  dfd.setUint32(0, 92, true);
  dfd.setUint32(4, 0, true);
  dfd.setUint16(8, 2, true);
  dfd.setUint16(10, 88, true);
  [1, 1, 1, 0].forEach((v, i) => dfd.setUint8(12 + i, v)); // RGBSDA, BT.709, linear, straight alpha
  dfd.setUint8(20, 4); // bytes in plane 0
  [0, 1, 2, 15].forEach((channel, i) => {
    const o = 28 + i * 16;
    dfd.setUint16(o, i * 8, true);
    dfd.setUint8(o + 2, 7);
    dfd.setUint8(o + 3, channel);
    dfd.setUint32(o + 12, 255, true);
  });
  const header = new DataView(new ArrayBuffer(80 + 24));
  [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a].forEach((v, i) => header.setUint8(i, v));
  header.setUint32(12, 37, true); // VK_FORMAT_R8G8B8A8_UNORM
  header.setUint32(16, 1, true);
  header.setUint32(20, width, true);
  header.setUint32(24, height, true);
  header.setUint32(36, 1, true); // faces
  header.setUint32(40, 1, true); // levels
  const dfdOffset = 104,
    dataOffset = dfdOffset + 92 + ((8 - ((dfdOffset + 92) % 8)) % 8);
  header.setUint32(48, dfdOffset, true);
  header.setUint32(52, 92, true);
  header.setBigUint64(80, BigInt(dataOffset), true);
  header.setBigUint64(88, BigInt(data.length), true);
  header.setBigUint64(96, BigInt(data.length), true);
  const out = new Uint8Array(dataOffset + data.length);
  out.set(new Uint8Array(header.buffer), 0);
  out.set(new Uint8Array(dfd.buffer), dfdOffset);
  out.set(data, dataOffset);
  return out;
}

/**
 * The game's environment map and lighting numbers for one sky.
 * @param {Uint8Array} hdr
 */
export function buildSky(hdr) {
  const { width, height, rgb } = decodeHDR(hdr);
  // The sun: the weighted centre of the brightest pixels, if one stands out from the sky.
  let peak = 0;
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) peak = Math.max(peak, (lum[i] = luma(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2])));
  const sorted = Float32Array.from(lum).sort();
  const sky = sorted[Math.floor(sorted.length * 0.99)];
  /** @type {number[] | null} */
  let sun = null;
  if (peak > sky * 12) {
    const sum = [0, 0, 0];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const l = lum[y * width + x];
        if (l < peak * 0.25) continue;
        const d = texelDirection(x, y, width, height);
        for (let c = 0; c < 3; c++) sum[c] += d[c] * l;
      }
    const length = Math.hypot(...sum);
    sun = sum.map(v => Number((v / length).toFixed(4)));
  }
  // Cut the sun's disc (and any glare) down to the brightest sky.
  const cap = sky;
  for (let i = 0; i < lum.length; i++) if (lum[i] > cap) for (let c = 0; c < 3; c++) rgb[i * 3 + c] *= cap / lum[i];
  const small = shrink(rgb, width, height, 256, 128);
  let mean = 0,
    weights = 0;
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 256; x++) {
      const w = Math.sin(((y + 0.5) / 128) * Math.PI),
        k = (y * 256 + x) * 3;
      mean += luma(small[k], small[k + 1], small[k + 2]) * w;
      weights += w;
    }
  mean /= weights;
  for (let i = 0; i < small.length; i++) small[i] /= mean;
  const sh = irradianceSH(small, 256, 128);
  const base = shrink(small, 256, 128, SKY.width, SKY.rows);
  const data = new Uint8Array(SKY.width * SKY.rows * SKY.levels * 4);
  SKY_BLUR.forEach((degrees, level) => {
    const picture = blur(base, SKY.width, SKY.rows, degrees);
    for (let i = 0; i < SKY.width * SKY.rows; i++) {
      const w = [0, 1, 2].map(c => Math.sqrt(Math.max(0, picture[i * 3 + c])) / SKY.range);
      const m = Math.min(1, Math.max(...w, 1e-6));
      const a = Math.ceil(m * 255) / 255;
      const o = (level * SKY.width * SKY.rows + i) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = Math.round(Math.min(1, w[c] / a) * 255);
      data[o + 3] = Math.round(a * 255);
    }
  });
  return {
    bytes: rawKTX2(SKY.width, SKY.rows * SKY.levels, data),
    sky: { sun, sh, levels: SKY.levels, range: SKY.range }
  };
}
