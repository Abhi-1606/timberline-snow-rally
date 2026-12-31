// @ts-check
export const rallyWeather = (() => {
  const width = 256,
    lanes = 16;
  const materials = ['snow', 'loose', 'offroad', 'ice', 'gravel', 'wood', 'asphalt'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /**
   * Snow cover and wheel wear along a track.
   * @param {{ length: number, width: (distance: number) => number }} course
   */
  function create(course) {
    const pixels = new Uint8Array(width * lanes);
    const packed = new Float32Array(pixels.length);
    let revision = 0,
      cover = 0,
      last = 0;
    const wrap = d => (((d % course.length) + course.length) % course.length) / course.length;
    const index = (x, y) => ((x + width) % width) + clamp(y, 0, lanes - 1) * width;
    const laneAt = (d, lateral) => clamp(0.5 + lateral / (course.width(d) * 2), 0, 1);
    function advance(weather, elapsed) {
      if (elapsed <= last) return;
      const seconds = (elapsed - last) * 0.001;
      last = elapsed;
      cover = clamp(cover + seconds * (weather.snow * 0.006 - (1 - weather.snow) * 0.0018), 0, 1);
    }
    /**
     * @param {number} d
     * @param {number} lateral
     * @param {string} material
     * @param {{ roadGrip?: number, roadDrag?: number, cover?: number, wear?: number }} [out]
     */
    function sample(d, lateral, material, out = {}) {
      const x = wrap(d) * width - 0.5,
        y = laneAt(d, lateral) * lanes - 0.5,
        z = Math.floor(x),
        w = Math.floor(y);
      const lx = x - z,
        ly = y - w;
      const a = packed[index(z, w)] * (1 - lx) + packed[index(z + 1, w)] * lx;
      const b = packed[index(z, w + 1)] * (1 - lx) + packed[index(z + 1, w + 1)] * lx;
      const wear = a * (1 - ly) + b * ly;
      const loose = cover * (1 - wear * 0.88);
      out.roadGrip =
        material === 'wood' ? 1 - loose * 0.11 : material === 'ice' ? 1 + loose * 0.14 - wear * 0.035 : 1 - loose * 0.24 + wear * 0.042;
      out.roadDrag = loose * (material === 'offroad' ? 1.35 : material === 'ice' ? 0.22 : 1);
      out.cover = loose;
      out.wear = wear;
      return out;
    }
    function stamp(d, lateral, meters, slip = 0) {
      if (!meters || Math.abs(lateral) >= course.width(d) * 0.99) return;
      const column = Math.floor(wrap(d) * width),
        center = clamp(Math.floor(laneAt(d, lateral) * lanes), 0, lanes - 1);
      for (let y = Math.max(0, center - 1); y <= Math.min(lanes - 1, center + 1); y++) {
        const i = y * width + column;
        packed[i] = Math.min(1, packed[i] + Math.abs(meters) * (0.07 + slip * 0.044) * (y === center ? 1 : 0.38));
        const next = Math.round(packed[i] * 255);
        if (pixels[i] !== next) {
          pixels[i] = next;
          revision++;
        }
      }
    }
    return {
      width,
      lanes,
      pixels,
      advance,
      sample,
      stamp,
      get revision() {
        return revision;
      },
      get cover() {
        return cover;
      }
    };
  }
  const seedFor = text => [...text].reduce((seed, char) => (Math.imul(seed, 31) + char.charCodeAt(0)) | 0, 211);
  return { materials, create, seedFor };
})();
