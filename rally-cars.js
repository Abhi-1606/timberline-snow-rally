// Detailed WebGL bodywork, lofted from the same section data as the original hatchbacks.
// Every face keeps the {color, points, wheelPart, wheelPivot} layout used by damage and replay code.
// `kind` selects the renderer's surface: paint, glass, trim, metal, rubber, lens or tail.
import { rallyGarage } from './rally-garage.js';

/**
 * Blender-built bodies (task 30), by car index: faces in the same layout and units as the procedural body (before
 * the car's size is applied), each with `material` (its glTF material name) and `part` (its node name). The game
 * registers them when a car's model loads; without one a car keeps its procedural body.
 * `simple` is the far LOD, used where the game draws the simple body.
 * @type {Map<number, { faces: any[], simple: any[] | null }>}
 */
export const rallyCarModels = new Map();

export const createRallyBodywork = function ({ car, paint, dark, accent, number, config, model, simple = false }) {
  const { rear, nose, roof, roofBack, width, lamp, frontRoof = 0.47 } = car;
  const wing = config?.spoiler === 1 ? 1.2 : config?.spoiler === 2 ? 1.94 : car.wing;
  const spoiler = config?.spoiler ?? 0,
    roofStyle = config?.roof || 0,
    livery = config?.livery || 0;
  const ink = '#101924',
    carbon = '#1b2128',
    metal = '#546576',
    white = '#f6fcff',
    lensBlue = '#ccf6ff',
    glass = '#192e40',
    red = '#ff4652';
  const TAU = Math.PI * 2,
    mix = (a, b, t) => a + (b - a) * t,
    clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const faces = [];
  let wheelPart = false,
    wheelPivot = null,
    // What the faces being made belong to: '' (the body), 'decal', 'wing' or 'roof'. A Blender body keeps its own
    // shell and takes the decals, and the wing, roof kit or wheels when the Garage picks other ones.
    group = '';
  // Bumpers and hood bow around the corners. Applying the curve to every point keeps the
  // lamps, grilles and trim seated on the body.
  const bow = ([x, y, z]) => {
    const k = Math.min(1.1, Math.abs(x)),
      curve = k * k * k * 0.16 + k * k * 0.05;
    const lift = z > 0 ? ease(nose - 0.62, nose, z) * curve : -ease(rear + 0.5, rear, z) * curve * 0.62;
    return [x, y, z - lift];
  };
  function face(color, points, kind = 'paint') {
    faces.push({ color, points: wheelPart ? points : points.map(bow), wheelPart, wheelPivot: wheelPart ? wheelPivot : null, kind, group });
  }
  const quad = (color, a, b, c, d, kind) => face(color, [a, b, c, d], kind);
  const grid = (color, kind, nu, nv, point, skip) => {
    let last = Array.from({ length: nu + 1 }, (_, i) => point(i / nu, 0));
    for (let j = 1; j <= nv; j++) {
      const row = Array.from({ length: nu + 1 }, (_, i) => point(i / nu, j / nv));
      for (let i = 0; i < nu; i++) {
        if (skip?.((i + 0.5) / nu, (j - 0.5) / nv)) continue;
        quad(
          typeof color === 'function' ? color((i + 0.5) / nu, (j - 0.5) / nv) : color,
          last[i],
          last[i + 1],
          row[i + 1],
          row[i],
          typeof kind === 'function' ? kind((i + 0.5) / nu, (j - 0.5) / nv) : kind
        );
      }
      last = row;
    }
  };
  // Boxes have bevelled long edges and split across the width so they follow the bumper bow.
  const box = (color, x, y, z, a, b, c, kind = 'trim', bevel = 0.22) => {
    const e = Math.min(a, b, c) * bevel,
      cuts = simple ? 1 : Math.max(1, Math.ceil(a / 0.26));
    const ring = [
      [-b / 2 + e, -c / 2],
      [b / 2 - e, -c / 2],
      [b / 2, -c / 2 + e],
      [b / 2, c / 2 - e],
      [b / 2 - e, c / 2],
      [-b / 2 + e, c / 2],
      [-b / 2, c / 2 - e],
      [-b / 2, -c / 2 + e]
    ];
    const section = t => ring.map(([v, w]) => [x - a / 2 + a * t, y + v, z + w]);
    let last = section(0);
    face(color, last, kind);
    for (let i = 1; i <= cuts; i++) {
      const next = section(i / cuts);
      last.forEach((p, k) => quad(color, p, last[(k + 1) % 8], next[(k + 1) % 8], next[k], kind));
      last = next;
    }
    face(color, last, kind);
  };
  const tube = (color, a, b, ra, rb = ra, sides = 8, kind = 'metal', caps = true) => {
    const d = b.map((v, i) => v - a[i]),
      l = Math.hypot(...d) || 1,
      n = d.map(v => v / l);
    const s = Math.abs(n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0];
    let u = [n[1] * s[2] - n[2] * s[1], n[2] * s[0] - n[0] * s[2], n[0] * s[1] - n[1] * s[0]];
    const ul = Math.hypot(...u);
    u = u.map(v => v / ul);
    const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const ring = (p, r) =>
      Array.from({ length: sides }, (_, i) => {
        const t = (i * TAU) / sides;
        return p.map((v, k) => v + r * (u[k] * Math.cos(t) + w[k] * Math.sin(t)));
      });
    const A = ring(a, ra),
      B = ring(b, rb);
    A.forEach((p, i) => quad(color, p, A[(i + 1) % sides], B[(i + 1) % sides], B[i], kind));
    if (caps) {
      face(color, A, kind);
      face(color, B, kind);
    }
  };

  /* ---- Lower body ---- */
  const axles = [rear + 0.75, nose - 0.83],
    ARCH = 0.435;
  const stationKeys = [
    [rear, model === 2 ? 0.92 : 0.84, model === 3 ? 1.03 : 0.89],
    [rear + 0.19, 0.99, model === 3 ? 1.1 : 1.01],
    [rear + 0.73, 1.01, 1.025],
    [0.18, 0.98, 0.99],
    [1.18, 1, 0.94],
    [nose - 0.21, 0.98, 0.83],
    [nose, model === 1 ? 0.73 : model === 3 ? 0.91 : 0.8, model === 3 ? 0.85 : 0.75]
  ];
  // Monotone cubic interpolation keeps the shoulder line fair without overshoot.
  const track = index => {
    const p = stationKeys,
      n = p.length,
      s = p.slice(1).map((q, i) => (q[index] - p[i][index]) / (q[0] - p[i][0]));
    const m = p.map((_, i) =>
      i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i])
    );
    return z => {
      let i = 0;
      while (i < n - 2 && z > p[i + 1][0]) i++;
      const h = p[i + 1][0] - p[i][0],
        t = clamp((z - p[i][0]) / h, 0, 1),
        t2 = t * t,
        t3 = t2 * t;
      return (
        p[i][index] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + p[i + 1][index] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2)
      );
    };
  };
  const widthAt = track(1),
    beltAt = track(2);
  const control = h => [
    [0.84, 0.18],
    [0.985, 0.29],
    [1, 0.56],
    [0.992, h - 0.15],
    [0.9, h - 0.012],
    [0.53, h + 0.023],
    [0, h + 0.03]
  ];
  const splits = simple ? 1 : 3;
  const profiles = new Map();
  function profile(z) {
    if (!profiles.has(z)) profiles.set(z, section(z));
    return profiles.get(z);
  }
  function section(z) {
    const w = widthAt(z),
      h = beltAt(z),
      keys = control(h),
      out = [];
    for (let i = 0; i < keys.length - 1; i++)
      for (let k = 0; k < splits; k++) {
        const t = k / splits,
          a = keys[Math.max(0, i - 1)],
          b = keys[i],
          c = keys[i + 1],
          d = keys[Math.min(keys.length - 1, i + 2)];
        const f = j =>
          0.5 *
          (2 * b[j] +
            (c[j] - a[j]) * t +
            (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
            (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * t * t * t);
        // Blend the spline with the straight section to hold the hatchback's flat panels.
        const x = mix(b[0] + (c[0] - b[0]) * t, f(0), i > 2 ? 0.85 : 0.45),
          y = b[1] + (c[1] - b[1]) * t;
        out.push([x * w, y]);
      }
    out.push([0, h + 0.03]);
    return out.map(([x, y]) => [x + flare(y, z), y]);
  }
  // Blistered arches swell out of the flanks.
  function flare(y, z) {
    let out = 0;
    for (const axle of axles) {
      const d = Math.hypot(z - axle, (y - 0.34) * 0.92);
      out = Math.max(out, 0.062 * ease(0.74, 0.47, d) * ease(1.02, 0.8, y));
    }
    return out;
  }
  const sideX = (z, y) => {
    const row = profile(z);
    for (let i = 1; i < row.length; i++)
      if (row[i][1] >= y && row[i][1] > row[i - 1][1]) {
        const t = clamp((y - row[i - 1][1]) / (row[i][1] - row[i - 1][1]), 0, 1);
        return mix(row[i - 1][0], row[i][0], t);
      }
    return row.at(-1)[0];
  };
  const topY = (x, z) => {
    const row = profile(z),
      v = Math.abs(x);
    for (let i = row.length - 1; i > 0; i--)
      if (row[i - 1][0] >= v) {
        return mix(row[i][1], row[i - 1][1], clamp((v - row[i][0]) / (row[i - 1][0] - row[i][0] || 1), 0, 1));
      }
    return row[0][1];
  };
  const archTop = z => {
    let y = 0;
    for (const axle of axles) {
      const d = Math.abs(z - axle);
      if (d < ARCH) y = Math.max(y, 0.34 + Math.sqrt(ARCH * ARCH - d * d));
    }
    return y;
  };
  const stations = (() => {
    const list = [],
      step = simple ? 0.34 : 0.105;
    for (let z = rear; z < nose; z += step) list.push(z);
    list.push(nose, nose - 0.06, nose - 0.14, rear + 0.05, rear + 0.11);
    for (const axle of axles) for (let i = 0, n = simple ? 6 : 16; i <= n; i++) list.push(axle - Math.cos((i * Math.PI) / n) * ARCH);
    return list.sort((a, b) => a - b).filter((z, i, all) => i === 0 || z - all[i - 1] > (simple ? 0.05 : 0.018) || z === nose);
  })();
  for (const s of [-1, 1]) {
    const rows = stations.map(z => {
      const floor = archTop(z);
      return profile(z).map(([x, y]) => (y < floor ? [s * sideX(z, floor), floor, z] : [s * x, y, z]));
    });
    for (let i = 1; i < rows.length; i++)
      for (let j = 1; j < rows[i].length; j++) {
        const band = Math.floor((j - 1) / splits),
          a = rows[i - 1][j - 1],
          b = rows[i][j - 1],
          c = rows[i][j],
          d = rows[i - 1][j];
        if (Math.abs(a[1] - d[1]) + Math.abs(b[1] - c[1]) < 0.0005 && Math.abs(a[0] - d[0]) + Math.abs(b[0] - c[0]) < 0.0005) continue;
        quad(band === 0 ? carbon : band === 1 ? dark : paint, a, b, c, d, band === 0 ? 'trim' : 'paint');
      }
    // Rounded end caps close the shell.
    for (const [row, z, out] of [
      [rows[0], rear, -1],
      [rows.at(-1), nose, 1]
    ]) {
      const flat = row.map(p => [p[0], p[1], z]);
      for (let i = 1; i < flat.length; i++)
        for (let k = 0; k < (simple ? 1 : 4); k++) {
          const n = simple ? 1 : 4,
            at = (p, t) => [p[0] * (1 - t), p[1], z + out * 0.012 * Math.sin((t * Math.PI) / 2)];
          quad(
            flat[i][1] < 0.3 ? carbon : paint,
            at(flat[i - 1], k / n),
            at(flat[i], k / n),
            at(flat[i], (k + 1) / n),
            at(flat[i - 1], (k + 1) / n),
            flat[i][1] < 0.3 ? 'trim' : 'paint'
          );
        }
    }
    // Dark liners, lips and fixed suspension behind each wheel.
    for (const axle of axles) {
      const n = simple ? 6 : 16,
        point = (i, r, x) => {
          const a = (i * Math.PI) / n;
          return [s * x, 0.34 + Math.sin(a) * r, axle + Math.cos(a) * r];
        };
      for (let i = 0; i < n; i++) {
        const zi = axle + Math.cos(((i + 0.5) * Math.PI) / n) * ARCH,
          edge = sideX(zi, 0.34 + Math.sin(((i + 0.5) * Math.PI) / n) * ARCH);
        quad(
          '#0b1015',
          point(i, ARCH, edge - 0.004),
          point(i + 1, ARCH, edge - 0.004),
          point(i + 1, ARCH, 0.55),
          point(i, ARCH, 0.55),
          'trim'
        );
        if (!simple) {
          quad(
            carbon,
            point(i, ARCH - 0.004, edge + 0.008),
            point(i + 1, ARCH - 0.004, edge + 0.008),
            point(i + 1, ARCH + 0.034, edge + 0.012),
            point(i, ARCH + 0.034, edge + 0.012),
            'trim'
          );
          quad(
            carbon,
            point(i, ARCH - 0.004, edge + 0.008),
            point(i + 1, ARCH - 0.004, edge + 0.008),
            point(i + 1, ARCH - 0.004, edge - 0.05),
            point(i, ARCH - 0.004, edge - 0.05),
            'trim'
          );
        }
      }
      if (!simple) {
        const hub = [s * (width - 0.27), 0.34, axle];
        tube('#3a444d', [s * 0.58, 0.3, axle - 0.16], hub, 0.022, 0.026, 6);
        tube('#3a444d', [s * 0.58, 0.3, axle + 0.16], hub, 0.022, 0.026, 6);
        tube('#59636b', hub, [s * 0.64, 0.86, axle], 0.028, 0.034, 8);
        tube(accent, [s * (width - 0.3), 0.47, axle], [s * 0.655, 0.8, axle], 0.052, 0.056, 10, 'trim');
        // Hanging mudflap behind the tire.
        const fz = axle - ARCH - 0.015;
        grid('#0d1217', 'trim', 2, 3, (u, v) => [
          s * mix(0.74, sideX(fz - 0.02, 0.34) + 0.006, u),
          mix(0.36, 0.085, v),
          fz - 0.012 - 0.045 * v * v
        ]);
        // Fixed caliper seen through the spokes.
        box(accent, s * (width - 0.135), 0.435, axle - 0.105, 0.055, 0.125, 0.072, 'trim');
      }
    }
  }
  if (simple) box(carbon, 0, 0.24, (rear + nose) / 2, 1.2, 0.1, nose - rear - 0.3);
  else quad('#0b1015', [-0.8, 0.185, rear + 0.1], [0.8, 0.185, rear + 0.1], [0.8, 0.185, nose - 0.1], [-0.8, 0.185, nose - 0.1], 'trim');

  /* ---- Cabin glass and roof ---- */
  const zBase = [rear + 0.24, 1.24],
    zRoof = [roofBack, frontRoof],
    roofY = z =>
      roof - 0.04 * ease(roofBack, frontRoof, z) + 0.03 * Math.sin(Math.PI * clamp((z - roofBack) / (frontRoof - roofBack), 0, 1));
  const cabinSide = (s, u, t) => {
    const z = mix(mix(zBase[0], zRoof[0], t), mix(zBase[1], zRoof[1], t), u);
    const low = topY(0.9, clamp(z, rear + 0.2, 1.26)) - 0.012,
      top = roofY(clamp(z, roofBack, frontRoof));
    return [s * (mix(0.905, 0.672, t) + 0.03 * Math.sin(Math.PI * t)), mix(low, top, t), z];
  };
  // Rows and columns land on the window seals and pillars.
  const cols = simple
    ? [0, 0.07, 0.47, 0.53, 0.93, 1]
    : [0, 0.025, 0.05, 0.085, 0.16, 0.26, 0.37, 0.455, 0.475, 0.525, 0.545, 0.65, 0.76, 0.86, 0.915, 0.95, 0.975, 1];
  const lines = simple ? [0, 0.08, 0.9, 1] : [0, 0.045, 0.095, 0.24, 0.42, 0.6, 0.76, 0.875, 0.93, 1];
  for (const s of [-1, 1]) {
    for (let j = 1; j < lines.length; j++)
      for (let i = 1; i < cols.length; i++) {
        const u = (cols[i] + cols[i - 1]) / 2,
          t = (lines[j] + lines[j - 1]) / 2;
        const pillar = u < 0.05 || u > 0.95 || t > 0.93,
          open = u > 0.085 && u < 0.915 && t > 0.095 && t < 0.875 && !(u > 0.455 && u < 0.545);
        const p = (a, b) => {
          const q = cabinSide(s, a, b);
          return [q[0] - s * (open ? 0.01 : 0), q[1], q[2]];
        };
        quad(
          open ? glass : pillar ? paint : ink,
          p(cols[i - 1], lines[j - 1]),
          p(cols[i], lines[j - 1]),
          p(cols[i], lines[j]),
          p(cols[i - 1], lines[j]),
          open ? 'glass' : pillar ? 'paint' : 'trim'
        );
      }
  }
  const roofPoint = (u, v) => {
    const x = u * 2 - 1,
      z = mix(roofBack, frontRoof, v),
      y = roofY(z);
    return [x * 0.672, y + 0.034 * (1 - Math.pow(Math.abs(x), 2.6)), z];
  };
  const minimal = config && livery === 5;
  grid(u => (!minimal && Math.abs(u - 0.5) < (simple ? 0.17 : 0.15) ? dark : paint), 'paint', simple ? 6 : 20, simple ? 2 : 10, roofPoint);
  const screen = (front, inset, lift) => (u, v) => {
    const x = (u * 2 - 1) * (1 - inset),
      t = inset * 0.5 + v * (1 - inset);
    const half = front ? mix(0.672, 0.905, t) : mix(0.672, 0.9, t),
      z = front ? mix(frontRoof, 1.25, t) : mix(roofBack, rear + 0.215, t);
    const low = topY(x * 0.88, front ? 1.25 : rear + 0.215) + 0.002,
      top = roofY(front ? frontRoof : roofBack) + 0.034 * (1 - Math.pow(Math.abs(x), 2.6));
    const out = 0.055 * (1 - x * x) * Math.sin(Math.PI * clamp(t * 0.8 + 0.12, 0, 1));
    return [x * half, mix(top, low, t) + out * 0.6 + lift, z + (front ? out : -out)];
  };
  const screenKind = (u, v) => Math.min(u, 1 - u) < 0.055 || v < (simple ? 0.3 : 0.085) || v > 0.93;
  for (const front of [true, false]) {
    if (simple) grid(glass, 'glass', 4, 2, screen(front, 0, 0));
    else {
      grid(ink, 'trim', 18, 12, screen(front, 0, 0), (u, v) => !screenKind(u, v));
      grid(glass, 'glass', 18, 12, screen(front, 0.02, -0.004));
    }
  }

  /* ---- Decals that follow the bodywork ---- */
  const decal = (color, z0, y0, z1, y1, skew = 0, lift = 0.004, kind = 'paint', side = 0) => {
    const was = group;
    group = 'decal';
    lift += 0.0035;
    const nz = simple ? 1 : Math.max(1, Math.ceil(Math.abs(z1 - z0) / 0.055)),
      ny = simple ? 1 : Math.max(1, Math.ceil(Math.abs(y1 - y0) / 0.045));
    for (const s of side ? [side] : [-1, 1])
      grid(
        color,
        kind,
        nz,
        ny,
        (u, v) => {
          const y = mix(y0, y1, v),
            z = clamp(mix(z0, z1, u) - skew * v, rear + 0.02, nose - 0.02);
          return [s * (sideX(z, y) + lift), y, z];
        },
        (u, v) => {
          const y = mix(y0, y1, v),
            z = mix(z0, z1, u) - skew * v;
          return axles.some(a => Math.hypot(z - a, y - 0.34) < ARCH + 0.045);
        }
      );
    group = was;
  };
  const stripe = (color, z, w, lift) => decal(color, z, 0.3, z + w, 0.885, 0.66, lift);
  switch (livery) {
    case 0:
      if (model === 1) {
        decal(dark, -1.72, 0.375, 1.72, 0.545, 0, 0.003);
        stripe(accent, -0.5, 0.13, 0.006);
      } else if (model === 2) {
        stripe(dark, -0.88, 1.38, 0.003);
        stripe(accent, 0.54, 0.11, 0.005);
        stripe(accent, 0.7, 0.08, 0.005);
      } else if (model === 3) {
        decal(dark, -1.75, 0.335, 1.75, 0.525, 0, 0.003);
        decal(accent, -1.73, 0.533, 1.73, 0.567, 0, 0.004);
      } else {
        stripe(dark, -0.35, 0.89, 0.003);
        stripe(accent, -0.54, 0.18, 0.005);
        stripe(accent, 0.59, 0.095, 0.005);
      }
      break;
    case 1:
      stripe(dark, 0.31, 0.65, 0.003);
      stripe(accent, 0.92, 0.18, 0.005);
      break;
    case 2:
      for (let j = 0; j < 4; j++) stripe(j % 2 ? accent : dark, -0.8 + j * 0.32, 0.19, 0.004);
      break;
    case 3:
      stripe(dark, -0.9, 1.94, 0.003);
      stripe(accent, 1.14, 0.06, 0.005);
      break;
    case 4:
      decal(accent, -1.55, 0.437, 1.55, 0.522, 0, 0.004);
      break;
  }
  decal(ink, 0.02, 0.475, 0.54, 0.885, 0, 0.007, 'trim');
  const segments = ['012345', '12', '01643', '01623', '5612', '05623', '056432', '012', '0123456', '012356'];
  for (const s of [-1, 1])
    [...String(number)].forEach((n, k) => {
      for (const idx of segments[n] ?? '') {
        const [u, v] = [
          [0, 1],
          [1, 0.5],
          [1, -0.5],
          [0, -1],
          [-1, -0.5],
          [-1, 0.5],
          [0, 0]
        ][idx];
        const y = 0.675 + v * 0.128,
          z = 0.28 + s * ((k - 0.5) * 0.194 + u * 0.068),
          h = u ? 0.081 : 0.018,
          l = u ? 0.0195 : 0.0635;
        decal(white, z - l, y - h, z + l, y + h, 0, 0.01, 'paint', s);
      }
    });

  if (!simple) {
    /* Panel gaps, handles, sills and badges. */
    const gap = (points, lift = 0.0035) => {
      for (const s of [-1, 1])
        for (let i = 1; i < points.length; i++) {
          const [az, ay] = points[i - 1],
            [bz, by] = points[i],
            n = Math.max(1, Math.ceil(Math.hypot(bz - az, by - ay) / 0.07));
          const l = Math.hypot(bz - az, by - ay),
            nz = ((by - ay) / l) * 0.0042,
            ny = (-(bz - az) / l) * 0.0042;
          for (let k = 0; k < n; k++) {
            const p = (t, q) => {
              const z = mix(az, bz, t) + nz * q,
                y = mix(ay, by, t) + ny * q;
              return [s * (sideX(z, y) + lift + 0.0045), y, z];
            };
            quad('#0a0e12', p(k / n, -1), p((k + 1) / n, -1), p((k + 1) / n, 1), p(k / n, 1), 'trim');
          }
        }
    };
    gap([
      [-0.27, 0.95],
      [-0.29, 0.7],
      [-0.27, 0.33],
      [0.82, 0.31],
      [0.86, 0.6],
      [0.79, 0.925]
    ]);
    gap([
      [-0.27, 0.33],
      [-0.62, 0.34]
    ]);
    gap([
      [-0.7, 0.6],
      [-0.8, 0.97]
    ]);
    gap([
      [nose - 0.46, 0.73],
      [nose - 0.26, 0.7],
      [nose - 0.2, 0.52]
    ]);
    gap([
      [rear + 0.36, 0.74],
      [rear + 0.17, 0.7],
      [rear + 0.14, 0.5]
    ]);
    const seam = points => {
      for (const s of [-1, 1])
        for (let i = 1; i < points.length; i++) {
          const [ax, az] = points[i - 1],
            [bx, bz] = points[i],
            l = Math.hypot(bx - ax, bz - az),
            nx = ((bz - az) / l) * 0.0042,
            nz = (-(bx - ax) / l) * 0.0042,
            n = Math.ceil(l / 0.09);
          for (let k = 0; k < n; k++) {
            const p = (t, q) => {
              const x = mix(ax, bx, t) + nx * q,
                z = mix(az, bz, t) + nz * q;
              return [s * x, topY(x, z) + 0.0045, z];
            };
            quad('#0a0e12', p(k / n, -1), p((k + 1) / n, -1), p((k + 1) / n, 1), p(k / n, 1), 'trim');
          }
        }
    };
    seam([
      [0.86, 1.3],
      [0.83, nose - 0.3],
      [0.72, nose - 0.13],
      [0, nose - 0.085]
    ]);
    for (const s of [-1, 1]) {
      const handle = sideX(-0.13, 0.845) + 0.012;
      box(carbon, s * handle, 0.845, -0.13, 0.02, 0.03, 0.165, 'trim', 0.3);
      box(carbon, s * (sideX(-0.8, 0.8) + 0.001), 0.8, -0.84, 0.006, 0.115, 0.125, 'trim');
      // Side skirt with a flared blade.
      grid(carbon, 'trim', 12, 3, (u, v) => {
        const z = mix(axles[0] + ARCH + 0.02, axles[1] - ARCH - 0.02, u);
        return [s * (sideX(z, 0.3) + [0.0, 0.04, 0.046, -0.02][Math.round(v * 3)]), [0.3, 0.255, 0.2, 0.165][Math.round(v * 3)], z];
      });
      grid(accent, 'paint', 12, 1, (u, v) => {
        const z = mix(axles[0] + ARCH + 0.04, axles[1] - ARCH - 0.04, u);
        return [s * (sideX(z, 0.3) + 0.047), mix(0.252, 0.222, v), z];
      });
      // Aerodynamic mirrors on a short stalk.
      tube(carbon, [s * 0.905, 1.03, 0.83], [s * 1.045, 1.075, 0.8], 0.018, 0.014, 6, 'trim');
      const shell = (a, b) => {
        const t = a * TAU,
          k = Math.sin(b * Math.PI * 0.5);
        return [s * (1.1 + Math.cos(t) * 0.118 * k), 1.105 + Math.sin(t) * 0.066 * k, 0.845 + 0.085 * Math.cos(b * Math.PI * 0.5) - 0.055];
      };
      grid(dark, 'paint', 12, 5, (u, v) => shell(u, v));
      face(
        '#8fb0c4',
        Array.from({ length: 12 }, (_, i) => {
          const t = (i * TAU) / 12;
          return [s * (1.1 + Math.cos(t) * 0.106), 1.105 + Math.sin(t) * 0.056, 0.787];
        }),
        'metal'
      );
      box(accent, s * 1.1, 1.165, 0.855, 0.15, 0.01, 0.03, 'paint');
    }
    // Hood louvres, latches and stripe sit on the curved bonnet.
    const hood = (x, z, lift = 0.006) => [x, topY(x, z) + lift, z];
    for (const s of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const z = 1.36 + j * 0.078;
        grid('#0a0e12', 'trim', 3, 1, (u, v) => hood(s * mix(0.32, 0.56, u), z + v * 0.04));
        grid(paint, 'paint', 3, 1, (u, v) => hood(s * mix(0.32, 0.56, u), z + 0.04 + v * 0.024, 0.007 + (1 - v) * 0.016));
      }
      grid(accent, 'paint', 2, 9, (u, v) => {
        const z = mix(1.27, nose - 0.1, v);
        return hood(s * (mix(0.19, 0.125, v) + u * 0.065), z);
      });
      tube(metal, hood(s * 0.7, nose - 0.235, 0.002), hood(s * 0.7, nose - 0.235, 0.016), 0.021, 0.018, 8);
    }
    if (!minimal)
      grid(dark, 'paint', 4, 9, (u, v) => {
        const z = mix(1.27, nose - 0.1, v);
        return hood((u * 2 - 1) * mix(0.185, 0.118, v), z, 0.0052);
      });
    // Wipers rest at the base of the screen.
    for (const [x, l] of [
      [-0.5, 0.5],
      [0.12, 0.47]
    ]) {
      const at = screen(true, 0.02, 0.014),
        a = at(0.5 + x * 0.5, 0.965),
        b = at(0.5 + (x + l) * 0.5, 0.885);
      tube('#0d1217', a, b, 0.0075, 0.006, 5, 'trim');
    }
  }

  /* ---- Wing ---- */
  group = 'wing';
  if (spoiler !== 3) {
    const span = (model === 1 ? 1.65 : 1.83) / 2,
      chord = model === 2 ? 0.41 : 0.29,
      base = spoiler === 1 ? 0.99 : 1.12;
    const foil = (y, z, half, c, color, camber = 0.16) => {
      const section = t => {
        const a = t * TAU,
          x = Math.cos(a),
          k = Math.sin(a);
        return [0.5 * x, k * 0.055 * (1.12 + x * 0.55) - camber * (0.25 - 0.25 * x * x)];
      };
      grid(color, 'trim', simple ? 2 : 14, simple ? 6 : 14, (u, v) => {
        const [p, q] = section(v),
          k = u * 2 - 1;
        return [k * half, y + q * c + 0.01 * k * k, z + p * c];
      });
    };
    foil(wing, rear + 0.105, span, chord, carbon);
    if (!simple && spoiler !== 1) foil(wing + 0.075, rear - 0.045, span * 0.985, chord * 0.46, carbon, 0.24);
    grid(accent, 'paint', simple ? 1 : 12, 1, (u, v) => {
      const k = u * 2 - 1;
      return [k * span * 0.975, wing + 0.022 + v * 0.03 + 0.01 * k * k, rear + 0.105 - chord * 0.5 - 0.004];
    });
    for (const s of [-1, 1]) {
      const plate = [
        [-0.24, -0.095],
        [0.2, -0.095],
        [0.24, -0.03],
        [0.2, 0.062],
        [-0.1, 0.105],
        [-0.27, 0.125]
      ];
      for (const x of [span + 0.004, span + 0.02])
        face(
          carbon,
          plate.map(([z, y]) => [s * x, wing + y, rear + 0.1 + z]),
          'trim'
        );
      plate.forEach((p, i) => {
        const q = plate[(i + 1) % plate.length];
        quad(
          carbon,
          [s * (span + 0.004), wing + p[1], rear + 0.1 + p[0]],
          [s * (span + 0.004), wing + q[1], rear + 0.1 + q[0]],
          [s * (span + 0.02), wing + q[1], rear + 0.1 + q[0]],
          [s * (span + 0.02), wing + p[1], rear + 0.1 + p[0]],
          'trim'
        );
      });
      box(accent, s * (span + 0.023), wing + 0.065, rear + 0.05, 0.005, 0.018, 0.26, 'paint');
      const strut = [
        [0.545, base - 0.02, rear + 0.34, 0.2],
        [0.545, (wing + base) / 2, rear + 0.2, 0.15],
        [0.555, wing - 0.012, rear + 0.115, 0.13]
      ];
      for (let i = 1; i < strut.length; i++) {
        const [ax, ay, az, aw] = strut[i - 1],
          [bx, by, bz, bw] = strut[i],
          t = 0.013;
        const ring = (x, y, z, w) => [
          [s * (x - t), y, z - w / 2],
          [s * (x + t), y, z - w / 2 + 0.02],
          [s * (x + t), y, z + w / 2 - 0.02],
          [s * (x - t), y, z + w / 2]
        ];
        const a = ring(ax, ay, az, aw),
          b = ring(bx, by, bz, bw);
        a.forEach((p, k) => quad(carbon, p, a[(k + 1) % 4], b[(k + 1) % 4], b[k], 'trim'));
      }
    }
  }

  /* ---- Lamps, intakes and bumpers ---- */
  group = '';
  const dish = (color, x, y, z, rx, ry, kind, sides = 18) =>
    face(
      color,
      Array.from({ length: sides }, (_, i) => [x + Math.cos((i * TAU) / sides) * rx, y + Math.sin((i * TAU) / sides) * ry, z]),
      kind
    );
  const reflector = (x, y, z, r, color = white) => {
    dish('#1a232b', x, y, z + 0.004, r * 1.22, r * 1.22, 'trim');
    for (let i = 0; i < 14; i++) {
      const a = (i * TAU) / 14,
        b = ((i + 1) * TAU) / 14,
        p = (t, k, d) => [x + Math.cos(t) * r * k, y + Math.sin(t) * r * k, z + d];
      quad('#c9d6de', p(a, 1.05, 0.016), p(b, 1.05, 0.016), p(b, 0.62, 0.007), p(a, 0.62, 0.007), 'metal');
    }
    dish(color, x, y, z + 0.01, r * 0.62, r * 0.62, 'lens', 12);
  };
  for (const s of [-1, 1]) {
    const f = (x, y, z = 0.018) => [s * x, y, nose + z];
    if (model === 1) {
      dish(ink, s * 0.58, 0.635, nose + 0.022, 0.178, 0.11, 'trim', 22);
      if (simple) dish(white, s * 0.58, 0.635, nose + 0.03, 0.133, 0.08, 'lens', 12);
      else {
        for (let i = 0; i < 20; i++) {
          const a = (i * TAU) / 20,
            b = ((i + 1) * TAU) / 20,
            p = (t, k) => [s * 0.58 + Math.cos(t) * 0.158 * k, 0.635 + Math.sin(t) * 0.094 * k, nose + 0.028];
          quad(white, p(a, 1), p(b, 1), p(b, 0.86), p(a, 0.86), 'lens');
        }
        reflector(s * 0.575, 0.635, nose + 0.024, 0.066);
      }
    } else if (model === 2) {
      quad(ink, f(0.3, 0.712, 0.024), f(0.842, 0.752, 0.024), f(0.812, 0.612, 0.024), f(0.36, 0.622, 0.024), 'trim');
      quad(white, f(0.32, 0.702, 0.03), f(0.831, 0.742, 0.03), f(0.806, 0.716, 0.03), f(0.33, 0.68, 0.03), 'lens');
      if (!simple) for (const x of [0.47, 0.6, 0.72]) reflector(s * x, 0.655 + (x - 0.47) * 0.05, nose + 0.022, 0.036);
    } else if (model === 3) {
      box(ink, s * 0.59, 0.7, nose + 0.012, 0.47, 0.205, 0.05);
      for (let j = 0; j < 2; j++)
        simple
          ? box(white, s * (0.49 + j * 0.2), 0.7, nose + 0.045, 0.15, 0.128, 0.02, 'lens')
          : reflector(s * (0.49 + j * 0.2), 0.7, nose + 0.036, 0.066);
      if (!simple) box(white, s * 0.59, 0.788, nose + 0.04, 0.4, 0.014, 0.012, 'lens');
    } else {
      quad(ink, f(0.28, 0.712), f(0.795, 0.694), f(0.768, 0.54), f(0.402, 0.552), 'trim');
      quad(white, f(0.32, 0.7, 0.026), f(0.765, 0.68, 0.026), f(0.763, 0.66, 0.026), f(0.345, 0.677, 0.026), 'lens');
      if (!simple) for (let j = 0; j < 3; j++) reflector(s * (0.475 + j * 0.104), 0.612, nose + 0.02, 0.037, lensBlue);
    }
    // Fog lamp pods in ducted corners.
    box(ink, s * 0.673, 0.396, nose + 0.006, 0.232, 0.226, 0.052);
    box(accent, s * 0.8, 0.39, nose + 0.012, 0.022, 0.238, 0.044, 'paint');
    if (!simple) {
      for (let j = 0; j < 4; j++) box('#2b353d', s * 0.672, 0.318 + j * 0.036, nose + 0.034, 0.19, 0.008, 0.01);
      reflector(s * 0.655, 0.432, nose + 0.034, 0.036);
    }
    // Rear lamps: housing, stacked light guides and a lit outer blade.
    box(ink, s * 0.552, 0.768, rear - 0.012, 0.56, 0.162, 0.062);
    const inner = lamp === 'bar' ? 0.094 : lamp === 'hook' ? 0.36 : 0.47,
      tail = (x, y, z = -0.046) => [s * x, y, rear + z];
    const strip = (x0, x1, y0, y1, color, z) => {
      const n = simple ? 1 : 5;
      for (let i = 0; i < n; i++) {
        const a = mix(x0, x1, i / n),
          b = mix(x0, x1, (i + 1) / n);
        quad(color, tail(a, y0, z), tail(b, y0, z), tail(b, y1, z), tail(a, y1, z), 'tail');
      }
    };
    strip(inner, 0.812, 0.8, 0.826, red);
    strip(Math.max(inner + 0.08, 0.46), 0.8, 0.762, 0.78, red);
    strip(0.755, 0.8, 0.708, 0.762, red);
    if (!simple) {
      strip(inner + 0.02, 0.79, 0.786, 0.794, '#8c1f2c', -0.045);
      for (let j = 0; j < 5; j++) strip(0.5 + j * 0.045, 0.532 + j * 0.045, 0.722, 0.746, '#992338', -0.046);
      strip(0.42, 0.49, 0.716, 0.748, '#d98a3a', -0.046);
      box(red, s * 0.74, 0.505, rear - 0.035, 0.13, 0.03, 0.014, 'tail');
    }
    // Exhausts, diffuser strakes and tow eyes.
    const pipe = s * 0.56;
    if (simple) box(metal, pipe, 0.27, rear - 0.07, 0.15, 0.09, 0.09, 'metal');
    else {
      for (let i = 0; i < 16; i++) {
        const a = (i * TAU) / 16,
          b = ((i + 1) * TAU) / 16,
          p = (t, r, z) => [pipe + Math.cos(t) * r * 1.35, 0.27 + Math.sin(t) * r, rear + z];
        quad('#8b98a2', p(a, 0.052, -0.115), p(b, 0.052, -0.115), p(b, 0.052, 0.06), p(a, 0.052, 0.06), 'metal');
        quad('#a9b5bd', p(a, 0.052, -0.115), p(b, 0.052, -0.115), p(b, 0.041, -0.112), p(a, 0.041, -0.112), 'metal');
        quad('#0a0c0f', p(a, 0.041, -0.112), p(b, 0.041, -0.112), p(b, 0.034, -0.02), p(a, 0.034, -0.02), 'trim');
      }
      dish('#050607', pipe, 0.27, rear - 0.02, 0.046, 0.034, 'trim', 12);
      for (let j = 0; j < 3; j++) {
        const x = s * (0.095 + j * 0.135);
        for (const e of [-0.006, 0.006])
          face(
            carbon,
            [
              [x + e, 0.32, rear + 0.06],
              [x + e, 0.3, rear - 0.055],
              [x + e, 0.15, rear - 0.085],
              [x + e, 0.135, rear + 0.12]
            ],
            'trim'
          );
        quad(
          carbon,
          [x - 0.006, 0.3, rear - 0.055],
          [x + 0.006, 0.3, rear - 0.055],
          [x + 0.006, 0.15, rear - 0.085],
          [x - 0.006, 0.15, rear - 0.085],
          'trim'
        );
      }
    }
  }
  // Full-width bumper structure.
  const front = (color, x, y, w, h, z, d, kind) => box(color, x, y, nose + z, w, h, d, kind);
  if (model === 3) front('#465662', 0, 0.262, 1.94, 0.144, -0.012, 0.2, 'metal');
  else if (model === 2) front(carbon, 0, 0.195, 1.94, 0.044, -0.012, 0.25);
  else front(carbon, 0, 0.214, model === 1 ? 1.64 : 1.84, 0.05, -0.012, 0.19);
  front(accent, 0, model === 3 ? 0.338 : 0.243, 1.8, 0.016, 0.055, 0.02, 'paint');
  // Grille aperture with a woven mesh and a slim badge bar.
  const grille = [
    [-0.53, 0.296],
    [0.53, 0.296],
    [0.46, 0.47],
    [0.351, 0.59],
    [-0.351, 0.59],
    [-0.46, 0.47]
  ];
  face(
    '#070b0f',
    grille.map(([x, y]) => [x, y, nose + 0.02]),
    'trim'
  );
  if (!simple) {
    grille.forEach((p, i) => {
      const q = grille[(i + 1) % 6],
        o = (v, k) => [v[0] * k, 0.443 + (v[1] - 0.443) * k, nose + (k > 1.01 ? 0.02 : 0.04)];
      quad(carbon, o(p, 1), o(q, 1), o(q, 1.055), o(p, 1.055), 'trim');
      quad(carbon, o(p, 1), o(q, 1), o(q, 0.97), o(p, 0.97), 'trim');
    });
    const half = y => (y < 0.47 ? mix(0.53, 0.46, (y - 0.296) / 0.174) : mix(0.46, 0.351, (y - 0.47) / 0.12));
    for (let j = 0; j < 9; j++) {
      const y = 0.318 + j * 0.031;
      box('#2a343d', 0, y, nose + 0.028, half(y) * 1.95, 0.0065, 0.008);
    }
    for (let i = -7; i <= 7; i++) {
      const x = i * 0.062,
        top = Math.abs(x) < 0.351 ? 0.585 : mix(0.585, 0.47, (Math.abs(x) - 0.351) / 0.11);
      box('#2a343d', x, (0.3 + top) / 2, nose + 0.027, 0.006, top - 0.3, 0.007);
    }
    for (const s of [-1, 1]) tube('#d8342c', [s * 0.4, 0.275, nose - 0.02], [s * 0.4, 0.275, nose + 0.085], 0.013, 0.013, 8, 'trim');
  }
  front(ink, 0, 0.652, 0.56, 0.07, 0.01, 0.02);
  front(accent, 0, 0.652, 0.101, 0.034, 0.024, 0.012, 'paint');
  const back = (color, x, y, w, h, z, d, kind) => box(color, x, y, rear + z, w, h, d, kind);
  back(dark, 0, 0.513, 1.6, 0.215, -0.004, 0.055, 'paint');
  back(accent, 0, 0.411, 1.61, 0.03, -0.03, 0.016, 'paint');
  back(carbon, 0, 0.299, 1.42, 0.165, -0.008, 0.075);
  back(ink, 0, 0.546, 0.512, 0.15, -0.032, 0.014);
  back(white, 0, 0.546, 0.409, 0.112, -0.041, 0.008, 'paint');
  back(dark, 0, 0.547, 0.316, 0.05, -0.047, 0.005, 'paint');
  back(dark, 0, 0.764, 0.172, 0.08, -0.03, 0.042, 'paint');
  back(accent, 0, 0.764, 0.11, 0.026, -0.054, 0.01, 'paint');
  if (!simple) {
    back('#0a0e12', 0, 0.872, 1.34, 0.009, -0.01, 0.012);
    back(lensBlue, 0, 0.64, 0.2, 0.016, -0.034, 0.014, 'metal');
    tube('#d8342c', [0.31, 0.372, rear + 0.02], [0.31, 0.372, rear - 0.085], 0.013, 0.013, 8, 'trim');
  }

  /* ---- Roof equipment ---- */
  group = 'roof';
  const roofTop = roofY(-0.075) + 0.034;
  if (roofStyle === 0) {
    // Tapered intake scoop.
    const n = simple ? 1 : 5;
    grid(dark, 'paint', 8, n, (u, v) => {
      const x = u * 2 - 1,
        k = 1 - Math.pow(Math.abs(x), 4) * 0.9;
      return [x * mix(0.235, 0.16, v), roofY(mix(0.13, -0.32, v)) + 0.03 + mix(0.088, 0.004, v * v) * k, mix(0.13, -0.32, v)];
    });
    face(
      '#07090c',
      Array.from({ length: 9 }, (_, i) => {
        const x = i / 4 - 1,
          k = 1 - Math.pow(Math.abs(x), 4) * 0.9;
        return [x * 0.222, roofY(0.13) + 0.032 + 0.078 * k, 0.122];
      }).concat([
        [0.222, roofY(0.13) + 0.028, 0.122],
        [-0.222, roofY(0.13) + 0.028, 0.122]
      ]),
      'trim'
    );
  }
  if (roofStyle === 1)
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.205,
        y = roofTop + 0.055;
      if (simple) {
        box(ink, x, y, 0.345, 0.18, 0.124, 0.2);
        continue;
      }
      tube(ink, [x, y, 0.25], [x, y, 0.44], 0.058, 0.08, 14, 'trim');
      for (let k = 0; k < 14; k++) {
        const a = (k * TAU) / 14,
          b = ((k + 1) * TAU) / 14,
          p = (t, r, z) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z];
        quad('#c9d6de', p(a, 0.074, 0.444), p(b, 0.074, 0.444), p(b, 0.04, 0.441), p(a, 0.04, 0.441), 'metal');
      }
      dish(white, x, y, 0.4425, 0.04, 0.04, 'lens', 12);
      if (i < 2) box(ink, x + 0.1025, roofTop + 0.012, 0.32, 0.2, 0.018, 0.03);
    }
  if (roofStyle === 2) {
    const y0 = roofTop - 0.012,
      ring = [
        [0.34, 0],
        [0.355, 0.05],
        [0.355, 0.13],
        [0.335, 0.178],
        [0.26, 0.186],
        [0.215, 0.15],
        [0.1, 0.142],
        [0.05, 0.155]
      ],
      n = simple ? 12 : 28;
    for (let j = 1; j < ring.length; j++)
      for (let i = 0; i < n; i++) {
        const p = ([r, h], k) => [Math.cos((k * TAU) / n) * r, y0 + h, -0.17 + Math.sin((k * TAU) / n) * r];
        quad(
          j < 5 ? '#1c2227' : '#8b98a2',
          p(ring[j - 1], i),
          p(ring[j - 1], i + 1),
          p(ring[j], i + 1),
          p(ring[j], i),
          j < 5 ? 'trim' : 'metal'
        );
      }
    face(
      '#333c49',
      Array.from({ length: 12 }, (_, k) => [Math.cos((k * TAU) / 12) * 0.05, y0 + 0.155, -0.17 + Math.sin((k * TAU) / 12) * 0.05]),
      'metal'
    );
    if (!simple) for (const s of [-1, 1]) box('#c7402f', s * 0.19, y0 + 0.19, -0.17, 0.035, 0.012, 0.74);
  }
  if (roofStyle !== 3) {
    box(ink, 0, roofTop + 0.004, roofBack + 0.1, 0.05, 0.03, 0.09);
    if (!simple) tube('#0d1217', [0, roofTop + 0.01, roofBack + 0.1], [0, roofTop + 0.34, roofBack - 0.02], 0.0055, 0.003, 5, 'trim');
  }

  /* ---- Wheels ---- */
  group = '';
  const wheelStyle = config?.wheels || 0,
    tire = config?.tire || 0;
  const spokes = [model === 1 ? 6 : model === 2 ? 12 : model === 3 ? 5 : 10, 7, 5, 8][wheelStyle];
  const rim = wheelStyle ? ['', '#f9f8ee', '#6d7780', '#ddb66a'][wheelStyle] : '#d9e2e7';
  const treadColor = tire === 1 ? '#2b353a' : tire === 2 ? '#141b22' : '#222b31';
  wheelPart = true;
  for (const s of [-1, 1])
    for (const axle of axles) {
      wheelPivot = { x: s * (width - 0.13), z: axle, front: axle > 0 };
      const n = simple ? 14 : 36,
        lip = wheelStyle === 2 ? 0.196 : 0.226;
      const at = (x, r, a) => [s * (width - x), 0.34 + Math.cos(a) * r, axle + Math.sin(a) * r];
      const lathe = (rings, color, kind, sides = n) => {
        for (let j = 1; j < rings.length; j++)
          for (let i = 0; i < sides; i++) {
            const a = (i * TAU) / sides,
              b = ((i + 1) * TAU) / sides;
            quad(color, at(...rings[j - 1], a), at(...rings[j - 1], b), at(...rings[j], b), at(...rings[j], a), kind);
          }
      };
      // Carcass with bulged sidewalls and rounded shoulders.
      lathe(
        simple
          ? [
              [0.025, lip],
              [0.012, 0.3],
              [0.05, 0.345],
              [0.28, 0.345],
              [0.31, 0.25]
            ]
          : [
              [0.03, lip - 0.004],
              [0.014, lip + 0.022],
              [0.004, 0.286],
              [0.01, 0.316],
              [0.032, 0.334],
              [0.07, 0.3405],
              [0.165, 0.3425],
              [0.255, 0.3405],
              [0.29, 0.333],
              [0.312, 0.308],
              [0.315, 0.27],
              [0.29, 0.235]
            ],
        '#141b22',
        'rubber'
      );
      if (simple) {
        face(
          rim,
          Array.from({ length: 12 }, (_, i) => at(0.015, lip, (i * TAU) / 12)),
          'metal'
        );
        continue;
      }
      // Directional tread. Snow tires get deeper blocks and studded tires carry metal pins.
      const blocks = tire === 2 ? 22 : 30,
        depth = tire === 2 ? 0.351 : 0.3495,
        arc = TAU / blocks;
      for (let i = 0; i < blocks; i++)
        for (const [x0, x1, shift, twist] of [
          [0.02, 0.082, 0, 0.1],
          [0.094, 0.156, 0.45, 0.34],
          [0.174, 0.236, 0.45, -0.34],
          [0.248, 0.3, 0, -0.1]
        ]) {
          const a = (i + shift) * arc,
            w = arc * (tire === 2 ? 0.56 : 0.64),
            low = x0 < 0.03 || x1 > 0.29 ? 0.33 : 0.338,
            high = x => depth - (x < 0.03 || x > 0.29 ? 0.01 : 0);
          const t = [
            at(x0, high(x0), a),
            at(x1, high(x1), a + twist * arc),
            at(x1, high(x1), a + w + twist * arc),
            at(x0, high(x0), a + w)
          ];
          const b = [at(x0, low, a), at(x1, low, a + twist * arc), at(x1, low, a + w + twist * arc), at(x0, low, a + w)];
          quad(treadColor, ...t, 'rubber');
          for (let k = 0; k < 4; k++) quad(treadColor, t[k], t[(k + 1) % 4], b[(k + 1) % 4], b[k], 'rubber');
          if (tire === 1 && x0 < 0.03) {
            const m = a + w / 2,
              c = at(0.05, 0.3515, m);
            quad(
              '#c4ced4',
              [c[0] - 0.006, c[1], c[2]],
              at(0.05, 0.3515, m + 0.018),
              [c[0] + 0.006, c[1], c[2]],
              at(0.05, 0.3515, m - 0.018),
              'brake'
            );
          }
        }
      // Rim barrel, stepped lip, drilled disc and hub.
      lathe(
        [
          [0.022, lip],
          [0.012, lip - 0.006],
          [0.012, lip - 0.016],
          [0.034, lip - 0.022],
          [0.105, lip - 0.034],
          [0.2, lip - 0.03]
        ],
        rim,
        'metal'
      );
      lathe(
        [
          [0.088, 0.158],
          [0.088, 0.07],
          [0.11, 0.07]
        ],
        '#7d8b95',
        'brake',
        28
      );
      lathe(
        [
          [0.088, 0.158],
          [0.108, 0.158]
        ],
        '#59656e',
        'brake',
        28
      );
      for (let i = 0; i < 24; i++) {
        const a = (i * TAU) / 24,
          r = i % 2 ? 0.135 : 0.105;
        face(
          '#171d22',
          Array.from({ length: 5 }, (_, k) => {
            const t = (k * TAU) / 5,
              p = at(0.0865, r, a);
            return [p[0], p[1] + Math.cos(t) * 0.0058, p[2] + Math.sin(t) * 0.0058];
          }),
          'brake'
        );
      }
      lathe(
        [
          [0.205, lip - 0.02],
          [0.205, 0.02]
        ],
        '#0b0f13',
        'brake',
        20
      );
      const outer = lip - 0.013,
        root = 0.052,
        wide = wheelStyle === 2 ? 0.19 : (0.3 / Math.sqrt(spokes)) * 0.78;
      for (let k = 0; k < spokes; k++) {
        const a = (k * TAU) / spokes,
          twin = wheelStyle === 1 || (wheelStyle === 0 && model === 1);
        for (const split of twin ? [-1, 1] : [0]) {
          const cut = 5,
            row = j => {
              const t = j / cut,
                r = mix(root, outer, t),
                half = mix(0.022, twin ? 0.011 : wide * 0.115 + 0.008, t) * (1 - 0.22 * Math.sin(Math.PI * t));
              const x = 0.012 + 0.03 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.04)) + (1 - t) * 0.01,
                c = a + split * mix(0.02, 0.3 / Math.sqrt(spokes), t);
              const q = half / r;
              return [
                at(x + 0.004, r, c - q),
                at(x, r, c - q * 0.7),
                at(x, r, c + q * 0.7),
                at(x + 0.004, r, c + q),
                at(x + 0.034, r, c + q * 0.8),
                at(x + 0.034, r, c - q * 0.8)
              ];
            };
          let last = row(0);
          for (let j = 1; j <= cut; j++) {
            const next = row(j);
            for (let e = 0; e < 6; e++) quad(rim, last[e], last[(e + 1) % 6], next[(e + 1) % 6], next[e], 'metal');
            last = next;
          }
        }
      }
      lathe(
        [
          [0.07, 0.062],
          [0.022, 0.06],
          [0.016, 0.052],
          [0.016, 0.034],
          [0.006, 0.028],
          [0.004, 0.001]
        ],
        rim,
        'metal',
        20
      );
      face(
        accent,
        Array.from({ length: 12 }, (_, i) => at(0.0035, 0.019, (i * TAU) / 12)),
        'brake'
      );
      for (let k = 0; k < 5; k++) {
        const p = at(0.013, 0.043, (k * TAU) / 5 + 0.3);
        face(
          '#39434b',
          Array.from({ length: 6 }, (_, i) => [p[0], p[1] + Math.cos((i * TAU) / 6) * 0.0062, p[2] + Math.sin((i * TAU) / 6) * 0.0062]),
          'brake'
        );
      }
    }
  const entry = config ? rallyCarModels.get(model) : null,
    built = entry && (simple ? entry.simple : entry.faces);
  return built ? modelBody(built, faces, { paint, dark, accent, livery, spoiler, roofStyle, config }) : faces;
};

/**
 * A Blender body in the Garage's colours, with the procedural decals (livery and number) on top, and the
 * procedural wing, roof kit or wheels in place of the model's when the Garage picked other ones.
 */
/** @param {any[]} built @param {any[]} procedural @param {any} options */
function modelBody(built, procedural, { paint, dark, accent, livery, spoiler, roofStyle, config }) {
  const swapWheels = Boolean(config?.wheels || config?.tire);
  const colour = name =>
    name === 'paint'
      ? paint
      : name === 'accent'
        ? accent
        : name === 'paint-trim'
          ? livery === 5
            ? paint
            : dark
          : name === 'trim'
            ? dark
            : null;
  const out = [];
  for (const f of built) {
    if (spoiler !== 0 && f.part === 'spoiler') continue;
    if (roofStyle !== 0 && f.part === 'roof-kit') continue;
    if (swapWheels && f.wheelPart) continue;
    // Always a copy: the fleet scales each face's points in place.
    out.push({ ...f, color: colour(f.material) ?? f.color });
  }
  for (const f of procedural)
    if (
      f.group === 'decal' ||
      (spoiler !== 0 && f.group === 'wing') ||
      (roofStyle !== 0 && f.group === 'roof') ||
      (swapWheels && f.wheelPart)
    )
      out.push(f);
  return out;
}

// Vehicle catalogue and Canvas fallback sprites. Dimensions are in metres.
export const createRallyFleet = function (asGeometry = false, selection = null, simple = false) {
  const wedge = {
    rear: -2.04,
    nose: 2.18,
    roof: 1.61,
    roofBack: -0.91,
    rearGlass: -1.86,
    width: 1.04,
    wing: 1.76,
    lamp: 'hook',
    badge: 'RALLY'
  };
  const hatch = {
    rear: -1.99,
    nose: 2.04,
    roof: 1.47,
    roofBack: -0.88,
    rearGlass: -1.83,
    width: 1.04,
    wing: 1.65,
    lamp: 'bar',
    badge: 'RALLY'
  };
  const compact = {
    rear: -1.93,
    nose: 2.03,
    roof: 1.55,
    roofBack: -0.54,
    rearGlass: -1.79,
    width: 1.08,
    wing: 1.79,
    lamp: 'boomerang',
    badge: 'RALLY'
  };
  const entries = [
    [hatch, '#eff6ff', '#183454', '#cbff31', '04', 'TIMBERLINE'],
    [compact, '#c2653d', '#112f50', '#ffad73', '08', 'TIMBERLINE'],
    [wedge, '#4849ce', '#191858', '#f6d532', '16', 'TIMBERLINE'],
    [hatch, '#f0f5f8', '#132c55', '#ee334a', '24', 'TIMBERLINE'],
    [compact, '#eff2f1', '#211f28', '#f12738', '27', 'TIMBERLINE'],
    [wedge, '#657882', '#21282e', '#ee3740', '05', 'TIMBERLINE']
  ];

  const config = selection?.build;
  const model = selection?.index ?? 0;
  if (config) {
    const spec = rallyGarage.cars[model];
    const bodies = [
      hatch,
      { ...compact, rear: -1.91, roofBack: -0.69, frontRoof: 0.51, wing: 1.52 },
      { ...wedge, rear: -2.13, roof: 1.49, roofBack: -0.22, frontRoof: 0.37, wing: 1.83 },
      { ...hatch, rear: -2.12, roof: 1.57, roofBack: -1.26, frontRoof: 0.52, wing: 1.62 }
    ];
    const trim = [spec.trim, '#183b65', '#687f9b', '#141923', '#262b37', config.paint][config.livery];
    entries.splice(0, entries.length, [bodies[model], config.paint, trim, config.accent, config.number, spec.name]);
  }

  function renderFrame(ctx, angle, [car, paint, dark, accent, number, team]) {
    const { rear, nose, roof, roofBack, rearGlass, width, lamp, badge, frontRoof = 0.47 } = car;
    const wing = config?.spoiler === 1 ? 1.2 : config?.spoiler === 2 ? 1.94 : car.wing;
    const wheelStyle = config?.wheels || 0;
    const spokeCount = [model === 1 ? 6 : model === 2 ? 12 : model === 3 ? 5 : 10, 7, 5, 8][wheelStyle];
    const rim = ['#aab3b7', '#f9f8ee', '#242e36', '#ddb66a'][wheelStyle];
    const tread = config?.tire === 1 ? '#596573' : config?.tire === 2 ? '#354150' : '#2b353a';
    if (asGeometry) {
      const faces = createRallyBodywork({ car, paint, dark, accent, number, config, model, simple });
      const [sx, sy, sz] = config ? rallyGarage.cars[model].size : [1, 1, 1];
      const pivots = new Map();
      for (const face of faces) {
        face.points = face.points.map(([x, y, z]) => [x * sx, y * sy, z * sz]);
        const pivot = face.wheelPivot;
        if (!pivot) continue;
        if (!pivots.has(pivot)) pivots.set(pivot, config ? { ...pivot, x: pivot.x * sx, y: 0.34 * sy, z: pivot.z * sz } : pivot);
        face.wheelPivot = pivots.get(pivot);
      }
      return faces;
    }
    const shapes = [];
    let wheelPart = true;
    let wheelPivot = null;
    const yaw = (angle * Math.PI) / 180;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    function project([x, y, z]) {
      const depth = z * cos - x * sin;
      const side = x * cos + z * sin;
      const scale = 68 / (1 + depth * 0.1);
      return [160 + side * scale * 0.9, 131 - (y + depth * 0.36) * scale, depth];
    }
    function face(color, points, mark) {
      if (config) {
        if (color !== 'transparent') shapes.push({ color, points, wheelPart, wheelPivot: wheelPart ? wheelPivot : null });
        return;
      }
      const projected = points.map(project);
      const depth = projected.reduce((sum, p) => sum + p[2], 0) / projected.length;
      shapes.push({ color, points: projected, depth, mark });
    }
    function panel(color, x1, x2, y1, y2, z, mark) {
      face(
        color,
        [
          [x1, y1, z],
          [x2, y1, z],
          [x2, y2, z],
          [x1, y2, z]
        ],
        mark
      );
    }
    function quad(color, a, b, c, d) {
      face(color, [a, b, c, d]);
    }

    for (const side of [-1, 1]) {
      for (const axle of [rear + 0.75, nose - 0.83]) {
        wheelPivot = { x: side * (width - 0.13), z: axle, front: axle > 0 };
        const tire = (x, radius) =>
          Array.from({ length: 20 }, (_, i) => {
            const a = (i * Math.PI) / 10;
            return [x, 0.34 + Math.cos(a) * radius, axle + Math.sin(a) * radius];
          });
        const outer = tire(side * (width - 0.015), 0.35);
        const inner = tire(side * (width - 0.31), 0.35);
        outer.forEach((p, i) => {
          const next = (i + 1) % outer.length;
          quad(i % 3 ? '#222b31' : tread, p, outer[next], inner[next], inner[i]);
        });
        face('#141b22', outer);
        face(rim, tire(side * width, wheelStyle === 2 ? 0.185 : 0.225));
        face('#556473', tire(side * (width + 0.002), wheelStyle === 2 ? 0.127 : 0.17));
        if (config)
          for (let spoke = 0; spoke < spokeCount; spoke++) {
            const a = (spoke * Math.PI * 2) / spokeCount;
            const x = side * (width + 0.015);
            const point = (r, b) => [x, 0.34 + Math.cos(b) * r, axle + Math.sin(b) * r];
            const edge = wheelStyle === 2 ? 0.17 : 0.207;
            const spokeWidth = wheelStyle === 2 ? 0.17 : 0.072;
            quad(
              wheelStyle ? rim : '#e8eff3',
              point(0.051, a - 0.31),
              point(edge, a - spokeWidth),
              point(edge, a + spokeWidth),
              point(0.051, a + 0.31)
            );
          }
      }
    }

    wheelPart = false;
    if (config) {
      const ink = '#101924',
        metal = '#546576',
        white = '#f6fcff',
        glass = '#192e40';
      const box = (color, x, y, z, a, b, c) => {
        const v = [
          [-1, -1],
          [-1, 1],
          [1, 1],
          [1, -1]
        ];
        const ring = k => v.map(([u, w]) => [x + (u * a) / 2, y + (w * b) / 2, z + (k * c) / 2]);
        const l = ring(-1),
          r = ring(1);
        face(color, l);
        face(color, r);
        l.forEach((p, i) => quad(color, p, l[(i + 1) % 4], r[(i + 1) % 4], r[i]));
      };
      // Transverse sections follow the sill, shoulder and crown of the hatch.
      const sections = [
        [rear, model === 2 ? 0.92 : 0.84, model === 3 ? 1.03 : 0.89],
        [rear + 0.19, 0.99, model === 3 ? 1.1 : 1.01],
        [rear + 0.73, 1.01, 1.025],
        [0.18, 0.98, 0.99],
        [1.18, 1, 0.94],
        [nose - 0.21, 0.98, 0.83],
        [nose, model === 1 ? 0.73 : model === 3 ? 0.91 : 0.8, model === 3 ? 0.85 : 0.75]
      ];
      const ring = ([z, w, h]) =>
        [
          [0.84, 0.18],
          [0.98, 0.29],
          [1, 0.56],
          [0.99, h - 0.12],
          [0.91, h],
          [0.53, h + 0.023],
          [0, h + 0.028]
        ].map(([x, y]) => [x * w, y, z]);
      for (const s of [-1, 1]) {
        const rows = sections.map(r => ring(r).map(([x, y, z]) => [s * x, y, z]));
        rows.slice(1).forEach((row, i) =>
          row.slice(1).forEach((p, j) => {
            const color = [ink, dark, paint, paint, paint, paint][j];
            quad(color, rows[i][j], row[j], p, rows[i][j + 1]);
          })
        );
        for (const row of [rows[0], rows.at(-1)]) face(paint, [[0, 0.18, row[0][2]], ...row]);
        const side = (z, y, x = 1.018) => [s * x, y, z];
        for (const axle of [rear + 0.75, nose - 0.83]) {
          const arch = (i, r, x) => side(axle + Math.cos((i * Math.PI) / 12) * r, 0.34 + Math.sin((i * Math.PI) / 12) * r, x);
          for (let i = 0; i < 12; i++) {
            quad(ink, arch(i, 0.36, 1.026), arch(i + 1, 0.36, 1.026), arch(i + 1, 0.39, 1.047), arch(i, 0.39, 1.047));
            quad(paint, arch(i, 0.39, 1.047), arch(i + 1, 0.39, 1.047), arch(i + 1, 0.49, 0.96), arch(i, 0.49, 0.96));
          }
          box(ink, s * 0.93, 0.225, axle - 0.393, 0.21, 0.3, 0.028);
        }
        box(ink, s * 0.993, 0.22, 0, 0.09, 0.105, 1.72);
        box(accent, s * 1.042, 0.26, 0, 0.008, 0.033, 1.68);
        const stripe = (color, z, w, x) =>
          quad(color, side(z, 0.31, x), side(z + w, 0.31, x), side(z + w - 0.68, 0.942, x), side(z - 0.68, 0.942, x));
        switch (config?.livery || 0) {
          case 0:
            if (model === 1) {
              box(dark, s * 1.014, 0.46, 0, 0.009, 0.17, 3.43);
              stripe(accent, -0.5, 0.13, 1.023);
            } else if (model === 2) {
              stripe(dark, -0.88, 1.38, 1.013);
              stripe(accent, 0.54, 0.11, 1.015);
              stripe(accent, 0.7, 0.08, 1.015);
            } else if (model === 3) {
              box(dark, s * 1.018, 0.43, 0, 0.014, 0.19, 3.5);
              box(accent, s * 1.032, 0.55, 0, 0.009, 0.034, 3.46);
            } else {
              stripe(dark, -0.35, 0.89, 1.013);
              stripe(accent, -0.54, 0.18, 1.015);
              stripe(accent, 0.59, 0.095, 1.014);
            }
            break;
          case 1:
            stripe(dark, 0.31, 0.65, 1.013);
            stripe(accent, 0.92, 0.18, 1.015);
            break;
          case 2:
            for (let j = 0; j < 4; j++) stripe(j % 2 ? accent : dark, -0.8 + j * 0.32, 0.19, 1.015);
            break;
          case 3:
            stripe(dark, -0.9, 1.94, 1.013);
            stripe(accent, 1.14, 0.06, 1.015);
            break;
          case 4:
            box(accent, s * 1.025, 0.48, 0, 0.01, 0.085, 3.1);
            break;
          case 5:
            break;
        }
        box(ink, s * 1.022, 0.672, 0.28, 0.012, 0.41, 0.48);
        // Stencilled competition numbers, read from either side.
        const segments = ['012345', '12', '01643', '01623', '5612', '05623', '056432', '012', '0123456', '012356'];
        [...number].forEach((n, k) => {
          for (const idx of segments[n]) {
            const [u, v] = [
              [0, 1],
              [1, 0.5],
              [1, -0.5],
              [0, -1],
              [-1, -0.5],
              [-1, 0.5],
              [0, 0]
            ][idx];
            box(
              white,
              s * 1.032,
              0.67 + v * 0.128,
              0.28 + s * ((k - 0.5) * 0.194 + u * 0.068),
              0.005,
              u ? 0.127 : 0.039,
              u ? 0.036 : 0.162
            );
          }
        });
        box(metal, s * 1.017, 0.884, -0.15, 0.024, 0.028, 0.144);
        // Glazing, pillars, window trim and side mirrors
        const base = side(rear + 0.24, 1, 0.89),
          aft = side(roofBack, roof, 0.67),
          fore = side(frontRoof, roof - 0.04, 0.66),
          foot = side(1.24, 0.93, 0.89);
        quad(ink, base, aft, fore, foot);
        const pane = (z, t) => side(z, 0.994 - 0.026 * z + t * (roof - 1.03), 0.917 - t * 0.219);
        for (const [a, b, c, d] of [
          [rear + 0.34, roofBack + 0.02, -0.24, -0.34],
          [-0.235, -0.135, 0.42, 1.11]
        ]) {
          quad(glass, pane(a, 0.05), pane(b, 0.93), pane(c, 0.93), pane(d, 0.05));
        }
        quad('#2b4257', pane(-0.108, 0.91), pane(0.401, 0.91), pane(0.64, 0.6), pane(-0.114, 0.75));
        box(ink, s * 0.958, 1.046, 0.823, 0.247, 0.042, 0.072);
        box(dark, s * 1.092, 1.09, 0.826, 0.218, 0.105, 0.146);
        box(accent, s * 1.093, 1.113, 0.905, 0.2, 0.04, 0.015);
        quad(paint, base, aft, side(roofBack, roof, 0.57), side(rear + 0.24, 1, 0.62));
        quad(paint, foot, fore, side(frontRoof, roof - 0.04, 0.59), side(1.24, 0.93, 0.8));
        if (config?.spoiler !== 3) {
          const spar = (x, y, z) => [s * x, y, rear + z];
          for (const x of [0.51, 0.58]) quad(ink, spar(x, 1, 0.23), spar(x, wing, 0.04), spar(x, wing, 0.2), spar(x, 1.16, 0.54));
          const mountBase = config?.spoiler === 1 ? 0.99 : 1.12;
          box(ink, s * 0.545, (wing + mountBase) / 2, rear + 0.205, 0.073, wing - mountBase, 0.085);
          box(ink, s * 0.916, wing, rear + 0.105, 0.032, 0.156, 0.36);
          box(accent, s * 0.936, wing + 0.047, rear + 0.105, 0.006, 0.018, 0.34);
        }
        // Swept headlamps and layered intake surrounds
        const f = (x, y, z = 0.018) => [s * x, y, nose + z];
        if (model === 1) {
          face(
            ink,
            Array.from({ length: 12 }, (_, i) =>
              f(0.58 + Math.cos((i * Math.PI) / 6) * 0.172, 0.635 + Math.sin((i * Math.PI) / 6) * 0.104, 0.039)
            )
          );
          face(
            white,
            Array.from({ length: 12 }, (_, i) =>
              f(0.58 + Math.cos((i * Math.PI) / 6) * 0.133, 0.635 + Math.sin((i * Math.PI) / 6) * 0.08, 0.041)
            )
          );
        } else if (model === 2) {
          quad(white, f(0.32, 0.694, 0.039), f(0.831, 0.737, 0.039), f(0.803, 0.702, 0.039), f(0.33, 0.665, 0.039));
        } else if (model === 3) {
          box(ink, s * 0.59, 0.7, nose + 0.035, 0.46, 0.2, 0.05);
          for (let j = 0; j < 2; j++) box(white, s * (0.49 + j * 0.2), 0.7, nose + 0.068, 0.15, 0.128, 0.02);
        } else {
          quad(ink, f(0.29, 0.706), f(0.783, 0.688), f(0.759, 0.548), f(0.409, 0.559));
          for (let j = 0; j < 3; j++) box('#ccf6ff', s * (0.48 + j * 0.101), 0.617, nose + 0.028, 0.077, 0.054, 0.012);
          quad(white, f(0.32, 0.697, 0.034), f(0.758, 0.676, 0.034), f(0.758, 0.65, 0.034), f(0.36, 0.668, 0.034));
        }
        box(ink, s * 0.673, 0.396, nose + 0.023, 0.225, 0.226, 0.052);
        box(accent, s * 0.79, 0.39, nose + 0.034, 0.039, 0.243, 0.038);
        for (let j = 0; j < 3; j++) box(metal, s * 0.67, 0.337 + j * 0.059, nose + 0.052, 0.17, 0.013, 0.008);
        box(ink, s * 0.552, 0.768, rear - 0.025, 0.55, 0.157, 0.062);
        const tail = (x, y) => [s * x, y, rear - 0.061];
        const inner = lamp === 'bar' ? 0.094 : lamp === 'hook' ? 0.36 : 0.47;
        quad('#ff4652', tail(inner, 0.82), tail(0.809, 0.82), tail(0.79, 0.768), tail(inner + 0.06, 0.788));
        box('#ff4652', s * 0.76, 0.745, rear - 0.06, 0.061, 0.081, 0.019);
        box('#992338', s * 0.54, 0.737, rear - 0.059, 0.32, 0.018, 0.019);
        box(ink, s * 0.69, 0.38, rear - 0.044, 0.186, 0.21, 0.043);
        box(metal, s * 0.56, 0.27, rear - 0.076, 0.16, 0.098, 0.093);
        box('#070d16', s * 0.56, 0.27, rear - 0.127, 0.13, 0.076, 0.013);
        for (let j = 0; j < 3; j++) box(ink, s * (0.085 + j * 0.134), 0.21, rear - 0.065, 0.032, 0.13, 0.151);
        // Hood vents and racing flashes sit on the sloping bonnet.
        const bonnet = (x, z) => [s * x, 0.992 - (z - 1.18) * (model === 3 ? 0.13 : 0.22), z];
        for (let j = 0; j < 4; j++) {
          const z = 1.38 + j * 0.078;
          quad(ink, bonnet(0.32, z), bonnet(0.56, z), bonnet(0.56, z + 0.044), bonnet(0.32, z + 0.044));
        }
        quad(accent, bonnet(0.19, 1.22), bonnet(0.26, 1.22), bonnet(0.178, nose), bonnet(0.12, nose));
      }
      const band = (color, z, y, w, Z, Y, W) => quad(color, [-w, y, z], [w, y, z], [W, Y, Z], [-W, Y, Z]);
      band('#385366', rear + 0.21, 1.018, 0.9, roofBack, roof, 0.68);
      band(paint, roofBack, roof, 0.68, frontRoof, roof - 0.04, 0.67);
      if (!config || config.livery !== 5) band(dark, roofBack, roof + 0.008, 0.2, frontRoof, roof - 0.032, 0.2);
      if (config?.livery === 4)
        for (const side of [-1, 1]) {
          const point = (x, y, z) => [side * x, y, z];
          quad(
            accent,
            point(0.12, roof + 0.013, roofBack),
            point(0.17, roof + 0.013, roofBack),
            point(0.17, roof - 0.027, frontRoof),
            point(0.12, roof - 0.027, frontRoof)
          );
        }
      band('#263c52', frontRoof, roof - 0.04, 0.67, 1.25, 0.959, 0.91);
      // A cool sky reflection along the top edge of the windscreen.
      const screen = (x, t) => [x * (0.67 + 0.24 * t), (roof - 0.04) * (1 - t) + 0.959 * t + 0.003, frontRoof + (1.25 - frontRoof) * t];
      quad('#3c546a', screen(-0.94, 0.12), screen(0.94, 0.12), screen(0.94, 0.23), screen(-0.94, 0.43));
      quad('#344b61', screen(-0.94, 0.48), screen(0.94, 0.28), screen(0.94, 0.32), screen(-0.94, 0.54));
      band(dark, frontRoof, roof - 0.027, 0.68, 0.62, roof - 0.12, 0.723);
      band(dark, 1.2, 0.992, 0.19, nose, 0.803, 0.117);
      const roofStyle = config?.roof || 0;
      if (roofStyle === 0) box(dark, 0, roof + 0.038, -0.075, 0.47, 0.083, 0.39);
      if (roofStyle === 1)
        for (let lamp = -2; lamp <= 2; lamp++) {
          box(ink, lamp * 0.205, roof + 0.071, 0.345, 0.18, 0.124, 0.23);
          box(white, lamp * 0.205, roof + 0.071, 0.48, 0.14, 0.083, 0.04);
        }
      if (roofStyle === 2) {
        const disk = (height, radius) =>
          Array.from({ length: 16 }, (_, i) => [
            Math.cos((i * Math.PI) / 8) * radius,
            height,
            -0.17 + Math.sin((i * Math.PI) / 8) * radius
          ]);
        const low = disk(roof, 0.34),
          high = disk(roof + 0.19, 0.34);
        high.forEach((point, i) => quad(ink, point, high[(i + 1) % 16], low[(i + 1) % 16], low[i]));
        face('#333c49', high);
        face(metal, disk(roof + 0.192, 0.17));
      }
      if (roofStyle !== 3) box(ink, 0, roof + 0.04, 0.126, 0.39, 0.051, 0.017);

      if (config?.spoiler !== 3) {
        box(ink, 0, wing, rear + 0.105, model === 1 ? 1.65 : 1.83, 0.058, model === 2 ? 0.41 : 0.29);
        box(accent, 0, wing + 0.012, rear - 0.046, model === 1 ? 1.61 : 1.8, 0.019, 0.014);
      }
      box(dark, 0, 0.513, rear - 0.012, 1.59, 0.217, 0.055);
      box(accent, 0, 0.411, rear - 0.052, 1.61, 0.039, 0.019);
      box(ink, 0, 0.299, rear - 0.018, 1.36, 0.16, 0.073);
      box(ink, 0, 0.546, rear - 0.046, 0.512, 0.176, 0.015);
      box(white, 0, 0.546, rear - 0.059, 0.409, 0.128, 0.015);
      box(dark, 0, 0.547, rear - 0.07, 0.316, 0.061, 0.009);
      box(ink, 0, 0.873, rear - 0.009, 1.32, 0.021, 0.02);
      box(dark, 0, 0.764, rear - 0.029, 0.172, 0.087, 0.052);
      box(accent, 0, 0.764, rear - 0.061, 0.11, 0.029, 0.014);
      for (const s of [-1, 1]) {
        box(ink, s * 0.654, 0.738, rear - 0.035, 0.351, 0.194, 0.039);
        box(dark, s * 0.838, 0.871, rear + 0.12, 0.055, 0.073, 0.232);
      }
      if (model === 3) box('#465662', 0, 0.272, nose, 1.94, 0.144, 0.218);
      else if (model === 2) box(ink, 0, 0.195, nose, 1.94, 0.058, 0.27);
      else box(ink, 0, 0.224, nose, model === 1 ? 1.64 : 1.82, 0.077, 0.174);
      box(accent, 0, 0.256, nose + 0.089, 1.82, 0.023, 0.012);
      band(ink, nose + 0.03, 0.296, 0.53, nose + 0.03, 0.59, 0.351);
      for (let i = 0; i < 5; i++) box('#34434f', 0, 0.335 + i * 0.05, nose + 0.036, 0.926 - i * 0.056, 0.009, 0.004);
      box(ink, 0, 0.659, nose + 0.021, 0.56, 0.083, 0.019);
      box(accent, 0, 0.659, nose + 0.038, 0.101, 0.036, 0.018);
      const [sx, sy, sz] = rallyGarage.cars[model].size;
      const pivots = new Map();
      for (const shape of shapes) {
        shape.points = shape.points.map(([x, y, z]) => [x * sx, y * sy, z * sz]);
        const pivot = shape.wheelPivot;
        if (!pivot) continue;
        if (!pivots.has(pivot)) pivots.set(pivot, { ...pivot, x: pivot.x * sx, y: 0.34 * sy, z: pivot.z * sz });
        shape.wheelPivot = pivots.get(pivot);
      }
      for (const shape of shapes) {
        shape.points = shape.points.map(project);
        shape.depth = shape.points.reduce((sum, point) => sum + point[2], 0) / shape.points.length;
      }
    }

    if (!config) {
      const rearWidth = width * (lamp === 'hook' ? 0.91 : 0.96);
      for (const side of [-1, 1]) {
        const x = side * width,
          r = side * rearWidth;
        const sill = [
          [r, 0.34, rear],
          [x, 0.36, rear + 0.54],
          [x, 0.32, nose - 0.58],
          [x * 0.82, 0.37, nose]
        ];
        const belt = [
          [r, 0.99, rear + 0.07],
          [x, 0.99, rear + 0.52],
          [x, 0.89, nose - 0.56],
          [x * 0.81, 0.76, nose]
        ];
        for (let i = 0; i < 3; i++) {
          quad(paint, sill[i], sill[i + 1], belt[i + 1], belt[i]);
        }
        quad(
          dark,
          [x * 1.001, 0.43, rear + 0.56],
          [x * 1.001, 0.38, nose - 0.48],
          [x * 1.001, 0.64, nose - 0.69],
          [x * 1.001, 0.72, rear + 0.74]
        );
        face(accent, [
          [x * 1.003, 0.4, rear + 0.57],
          [x * 1.003, 0.79, rear + 1.31],
          [x * 1.003, 0.84, rear + 1.7],
          [x * 1.003, 0.43, rear + 1.2]
        ]);
        const topRear = [x * 0.69, roof, roofBack],
          topFront = [x * 0.67, roof * 0.97, 0.61];
        quad(paint, [r, 0.98, rearGlass], [x * 0.85, 0.9, 1.31], topFront, topRear);
        quad(
          '#223441',
          [x * 0.96, 1.025, rearGlass + 0.19],
          [x * 0.86, 0.965, 1.15],
          [x * 0.684, roof * 0.94, 0.56],
          [x * 0.715, roof * 0.965, roofBack + 0.05]
        );
        quad('#121b28', [x * 0.952, 1.015, -0.06], [x * 0.946, 1.015, 0.05], [x * 0.687, roof * 0.964, 0.15], [x * 0.7, roof * 0.97, 0.04]);
        quad('#192634', [r, 0.99, rear + 0.12], [r, wing - 0.08, rear - 0.03], [r, wing + 0.03, rear + 0.34], [r, 0.99, rear + 0.38]);
      }
      quad(
        paint,
        [-width * 0.69, roof, roofBack],
        [width * 0.69, roof, roofBack],
        [width * 0.67, roof * 0.97, 0.61],
        [-width * 0.67, roof * 0.97, 0.61]
      );
      quad(
        dark,
        [-width * 0.25, roof + 0.004, roofBack],
        [width * 0.25, roof + 0.004, roofBack],
        [width * 0.21, roof * 0.97 + 0.004, 0.61],
        [-width * 0.21, roof * 0.97 + 0.004, 0.61]
      );
      quad(
        '#415765',
        [-rearWidth * 0.88, 1.006, rearGlass],
        [rearWidth * 0.88, 1.006, rearGlass],
        [width * 0.65, roof * 0.985, roofBack + 0.012],
        [-width * 0.65, roof * 0.985, roofBack + 0.012]
      );
      quad(
        paint,
        [-rearWidth, 0.99, rear + 0.065],
        [rearWidth, 0.99, rear + 0.065],
        [rearWidth * 0.9, 1.005, rearGlass],
        [-rearWidth * 0.9, 1.005, rearGlass]
      );

      panel(paint, -rearWidth, rearWidth, 0.43, 0.99, rear);
      panel(dark, -rearWidth, rearWidth, 0.34, 0.56, rear - 0.014);
      panel('#131c23', -rearWidth * 0.69, rearWidth * 0.69, 0.27, 0.44, rear - 0.022);
      panel(accent, -rearWidth, rearWidth, 0.46, 0.495, rear - 0.028);
      for (const side of [-1, 1]) {
        const p = (x, y) => [side * x, y, rear - 0.039];
        const tip = rearWidth * 0.96;
        const inner = lamp === 'bar' ? 0.12 : rearWidth * 0.49;
        const edge = lamp === 'boomerang' ? 0.96 : 0.915;
        const lower = lamp === 'hook' ? 0.75 : 0.807;
        face('#702333', [p(inner, 0.9), p(tip, edge), p(tip, lower), p(inner, 0.81)]);
        face('#ff4652', [p(inner, 0.872), p(tip * 0.98, edge - 0.015), p(tip * 0.98, lower + 0.021), p(inner, 0.834)]);
        panel('#111b24', side * 0.79, side * 0.56, 0.33, 0.42, rear - 0.032);
      }
      panel('transparent', -0.68, 0.68, 0.59, 0.8, rear - 0.045, [badge, dark, 12]);
      panel('#f6f8ed', -0.23, 0.23, 0.4, 0.55, rear - 0.053, [number, '#14202b', 13]);

      quad(
        '#171e29',
        [-rearWidth, wing, rear - 0.27],
        [rearWidth, wing, rear - 0.27],
        [rearWidth, wing + 0.06, rear + 0.23],
        [-rearWidth, wing + 0.06, rear + 0.23]
      );
      panel('#26323d', -rearWidth, rearWidth, wing - 0.07, wing + 0.005, rear - 0.27, [team, '#f0f5f6', 6]);
    }
    if (config) return paintByDepth(ctx, angle, shapes);
    shapes.sort((a, b) => b.depth - a.depth);
    for (const shape of shapes) {
      const [first, ...rest] = shape.points;
      if (shape.color !== 'transparent') {
        ctx.fillStyle = shape.color;
        ctx.beginPath();
        ctx.moveTo(first[0], first[1]);
        rest.forEach(point => ctx.lineTo(point[0], point[1]));
        ctx.closePath();
        ctx.fill();
      }
      if (shape.mark?.[0]) {
        const [label, color, size] = shape.mark;
        const x = (shape.points[0][0] + shape.points[2][0]) / 2;
        const y = (shape.points[0][1] + shape.points[2][1]) / 2;
        ctx.fillStyle = color;
        ctx.font = `bold ${size}px system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x, y);
      }
    }
  }

  // Sorting whole panels lets bodywork cover the bumper, so sprites resolve depth per pixel.
  // Three samples in each direction smooth the edges.
  function paintByDepth(ctx, angle, shapes) {
    const n = 3,
      w = 320 * n,
      h = 200 * n,
      near = new Float32Array(w * h),
      color = new Uint32Array(w * h);
    for (const shape of shapes) {
      const rgb = parseInt(shape.color.slice(1), 16) + 1;
      const p = shape.points.map(([x, y, d]) => [x * n, y * n, 1 / (1 + d * 0.1)]);
      for (let i = 2; i < p.length; i++) {
        const a = p[0],
          b = p[i - 1],
          c = p[i],
          area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-6) continue;
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
          x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
        const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
          y1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5 - a[0],
              py = y + 0.5 - a[1];
            const v = (px * (c[1] - a[1]) - py * (c[0] - a[0])) / area,
              u = ((b[0] - a[0]) * py - (b[1] - a[1]) * px) / area;
            if (v < 0 || u < 0 || u + v > 1) continue;
            // Later panels win a tie, which keeps stripes and trim on top of the paint they lie on.
            const at = y * w + x,
              depth = a[2] + (b[2] - a[2]) * v + (c[2] - a[2]) * u;
            if (depth > near[at] - 0.0003) {
              near[at] = Math.max(near[at], depth);
              color[at] = rgb;
            }
          }
      }
    }
    const image = ctx.createImageData(320, 200);
    for (let y = 0; y < 200; y++)
      for (let x = 0; x < 320; x++) {
        let r = 0,
          g = 0,
          b = 0,
          hits = 0;
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const c = color[(y * n + j) * w + x * n + i];
            if (!c) continue;
            hits++;
            r += ((c - 1) >> 16) & 255;
            g += ((c - 1) >> 8) & 255;
            b += (c - 1) & 255;
          }
        if (!hits) continue;
        const at = (y * 320 + x) * 4;
        image.data[at] = r / hits;
        image.data[at + 1] = g / hits;
        image.data[at + 2] = b / hits;
        image.data[at + 3] = (255 * hits) / (n * n);
      }
    ctx.putImageData(image, Math.round((angle + 24) / 6) * 320, 0);
  }

  if (asGeometry) return entries.map(entry => renderFrame(null, 0, entry));

  return entries.map(entry => {
    const atlas = document.createElement('canvas');
    atlas.width = 320 * 9;
    atlas.height = 200;
    const ctx = atlas.getContext('2d');
    for (let frame = 0; frame < 9; frame++) {
      ctx.setTransform(1, 0, 0, 1, frame * 320, 0);
      renderFrame(ctx, frame * 6 - 24, entry);
    }
    return atlas;
  });
};
