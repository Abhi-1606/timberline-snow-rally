// Continuous winter terrain: road embankments, valley floors, foothills and ridged mountains.
// The surface always stays below the drivable ribbon, so routes and collision limits are unchanged.
export const buildTimberlineTerrain = function ({ course, rows, noise, fbm, hash }) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const profile = {
    alpine: { peak: 165, scale: 0.005, hills: 13, forest: 0.55, snow: 0.1 },
    forest: { peak: 105, scale: 0.0046, hills: 16, forest: 1, snow: 0.06 },
    ice: { peak: 150, scale: 0.0058, hills: 7, forest: 0.05, snow: 0.2 },
    ridge: { peak: 205, scale: 0.0056, hills: 18, forest: 0.45, snow: -0.03 },
    village: { peak: 125, scale: 0.0044, hills: 12, forest: 0.85, snow: 0.06 }
  }[course.kind];
  const seed = Array.from(course.id).reduce((n, c) => n + c.charCodeAt(0) * 1.7, 0);
  const points = rows.filter((_, i) => i % 2 === 0);
  const xs = rows.map(p => p[0]),
    zs = rows.map(p => p[2]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minZ = Math.min(...zs),
    maxZ = Math.max(...zs);

  function ridged(x, z) {
    let sum = 0,
      amp = 0.56,
      freq = 1,
      carry = 1;
    for (let i = 0; i < 5; i++) {
      const n = 1 - Math.abs(noise(x * freq + i * 17.3 + seed, z * freq - i * 9.1) * 2 - 1);
      const sharp = n * n * carry;
      sum += sharp * amp;
      carry = clamp(sharp * 1.7, 0, 1);
      amp *= 0.48;
      freq *= 2.13;
    }
    return sum;
  }
  function height(x, z) {
    let nearest = Infinity,
      weight = 0,
      level = 0,
      cap = Infinity;
    for (const p of points) {
      const dx = x - p[0],
        dz = z - p[2],
        q = dx * dx + dz * dz;
      if (q < nearest) nearest = q;
      const w = 1 / ((q + 90) * (q + 90));
      weight += w;
      level += w * p[1];
      const limit = p[1] - 3.5 + Math.max(0, Math.sqrt(q) - 50) * 0.8;
      if (limit < cap) cap = limit;
    }
    const d = Math.sqrt(nearest),
      open = smooth(52, 135, d),
      rise = smooth(85, 360, d);
    let y = level / weight - 4.2;
    y += open * (fbm(x * 0.017 + seed, z * 0.017) - 0.47) * profile.hills * 2 + open * (noise(x * 0.09, z * 0.09) - 0.5) * 1.3;
    if (rise > 0) {
      const wx = x + (fbm(x * 0.006, z * 0.006 + seed) - 0.5) * 90,
        wz = z + (fbm(x * 0.006 + 31, z * 0.006) - 0.5) * 90;
      const range = ridged(wx * profile.scale, wz * profile.scale),
        mass = fbm(x * 0.0021 + seed, z * 0.0021 + 4);
      y += rise * profile.peak * (0.12 + 0.34 * mass + 1.02 * range) + rise * smooth(420, 900, d) * 70;
    }
    return Math.min(y, cap);
  }
  // Fine cells cover the course. Rows widen toward the horizon.
  function axis(low, high) {
    const middle = (low + high) / 2,
      half = (high - low) / 2 + 70,
      out = [0];
    for (let at = 0, step = 8; at < half + 640;) {
      if (at > half) step *= 1.105;
      at += step;
      out.push(at);
    }
    return [
      ...out
        .slice(1)
        .reverse()
        .map(v => -v),
      ...out
    ].map(v => v + middle);
  }
  const gx = axis(minX, maxX),
    gz = axis(minZ, maxZ),
    nx = gx.length,
    nz = gz.length;
  const field = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) field[j * nx + i] = height(gx[i], gz[j]);
  const at = (i, j) => field[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  const cell = (axis, v) => {
    let a = 0,
      b = axis.length - 2;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (axis[m] <= v) a = m;
      else b = m - 1;
    }
    return a;
  };
  // Interpolate the triangles that are drawn so trunks meet the mesh.
  function ground(x, z) {
    const i = cell(gx, x),
      j = cell(gz, z),
      u = clamp((x - gx[i]) / (gx[i + 1] - gx[i]), 0, 1),
      v = clamp((z - gz[j]) / (gz[j + 1] - gz[j]), 0, 1);
    const a = at(i, j),
      b = at(i + 1, j),
      c = at(i + 1, j + 1),
      d = at(i, j + 1);
    return u > v ? a + (b - a) * u + (c - b) * v : a + (c - d) * u + (d - a) * v;
  }
  const normal = (i, j) => {
    const l = Math.max(0, i - 1),
      r = Math.min(nx - 1, i + 1),
      b = Math.max(0, j - 1),
      t = Math.min(nz - 1, j + 1);
    const x = -(at(r, j) - at(l, j)) / (gx[r] - gx[l]),
      z = -(at(i, t) - at(i, b)) / (gz[t] - gz[b]),
      s = Math.hypot(x, 1, z);
    return [x / s, 1 / s, z / s];
  };
  const middle = rows.reduce((sum, p) => sum + p[1] / rows.length, 0);
  function wooded(x, z, y, slope) {
    const groves = fbm(x * 0.011 + 7, z * 0.011 + seed);
    return (
      profile.forest *
      smooth(0.36, 0.6, groves + profile.forest * 0.1) *
      smooth(0.6, 0.78, slope) *
      (1 - smooth(middle + 55, middle + 105, y))
    );
  }
  const tiles = [],
    size = 12;
  for (let tz = 0; tz < nz - 1; tz += size)
    for (let tx = 0; tx < nx - 1; tx += size) {
      const w = Math.min(size, nx - 1 - tx),
        h = Math.min(size, nz - 1 - tz);
      const data = new Float32Array(w * h * 36),
        normals = new Float32Array(w * h * 18);
      let o = 0,
        k = 0;
      const push = (i, j) => {
        const n = normal(i, j),
          x = gx[i],
          z = gz[j],
          y = at(i, j);
        data[o++] = x;
        data[o++] = y;
        data[o++] = z;
        // Class 8 surfaces read green as woodland cover and blue as a snow-line offset.
        data[o++] = 16.9;
        data[o++] = wooded(x, z, y, n[1]);
        data[o++] = 0.5 + profile.snow;
        normals[k++] = n[0];
        normals[k++] = n[1];
        normals[k++] = n[2];
      };
      for (let j = tz; j < tz + h; j++)
        for (let i = tx; i < tx + w; i++) {
          push(i, j);
          push(i + 1, j + 1);
          push(i + 1, j);
          push(i, j);
          push(i, j + 1);
          push(i + 1, j + 1);
        }
      tiles.push({ data, normals });
    }
  return { tiles, ground, wooded, bounds: { minX, maxX, minZ, maxZ } };
};
