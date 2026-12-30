// Detailed WebGL bodywork, lofted from the same section data as the original hatchbacks.
// Every face keeps the {color, points, wheelPart, wheelPivot} layout used by damage and replay code.
// `kind` selects the renderer's surface: paint, glass, trim, metal, rubber, lens or tail.
import { rallyGarage } from './rally-garage.js';

export const createRallyBodywork = function ({car, paint, dark, accent, number, config, model, simple = false}) {
  const {rear, nose, roof, roofBack, width, lamp, frontRoof = .47} = car;
  const wing = config?.spoiler === 1 ? 1.2 : config?.spoiler === 2 ? 1.94 : car.wing;
  const spoiler = config?.spoiler ?? 0, roofStyle = config?.roof || 0, livery = config?.livery || 0;
  const ink = '#101924', carbon = '#1b2128', metal = '#546576', white = '#f6fcff', lensBlue = '#ccf6ff', glass = '#192e40', red = '#ff4652';
  const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const faces = [];
  let wheelPart = false, wheelPivot = null;
  // Bumpers and hood bow around the corners. Applying the curve to every point keeps the
  // lamps, grilles and trim seated on the body.
  const bow = ([x, y, z]) => {
    const k = Math.min(1.1, Math.abs(x)), curve = k * k * k * .16 + k * k * .05;
    const lift = z > 0 ? ease(nose - .62, nose, z) * curve : -ease(rear + .50, rear, z) * curve * .62;
    return [x, y, z - lift];
  };
  function face(color, points, kind = 'paint') {
    faces.push({color, points: wheelPart ? points : points.map(bow), wheelPart, wheelPivot: wheelPart ? wheelPivot : null, kind});
  }
  const quad = (color, a, b, c, d, kind) => face(color, [a, b, c, d], kind);
  const grid = (color, kind, nu, nv, point, skip) => {
    let last = Array.from({length: nu + 1}, (_, i) => point(i / nu, 0));
    for (let j = 1; j <= nv; j++) {
      const row = Array.from({length: nu + 1}, (_, i) => point(i / nu, j / nv));
      for (let i = 0; i < nu; i++) {
        if (skip?.((i + .5) / nu, (j - .5) / nv)) continue;
        quad(typeof color === 'function' ? color((i + .5) / nu, (j - .5) / nv) : color, last[i], last[i + 1], row[i + 1], row[i], typeof kind === 'function' ? kind((i + .5) / nu, (j - .5) / nv) : kind);
      }
      last = row;
    }
  };
  // Boxes have bevelled long edges and split across the width so they follow the bumper bow.
  const box = (color, x, y, z, a, b, c, kind = 'trim', bevel = .22) => {
    const e = Math.min(a, b, c) * bevel, cuts = simple ? 1 : Math.max(1, Math.ceil(a / .26));
    const ring = [[-b / 2 + e, -c / 2], [b / 2 - e, -c / 2], [b / 2, -c / 2 + e], [b / 2, c / 2 - e], [b / 2 - e, c / 2], [-b / 2 + e, c / 2], [-b / 2, c / 2 - e], [-b / 2, -c / 2 + e]];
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
    const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d) || 1, n = d.map(v => v / l);
    const s = Math.abs(n[1]) > .8 ? [1, 0, 0] : [0, 1, 0];
    let u = [n[1] * s[2] - n[2] * s[1], n[2] * s[0] - n[0] * s[2], n[0] * s[1] - n[1] * s[0]];
    const ul = Math.hypot(...u); u = u.map(v => v / ul);
    const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const ring = (p, r) => Array.from({length: sides}, (_, i) => { const t = i * TAU / sides; return p.map((v, k) => v + r * (u[k] * Math.cos(t) + w[k] * Math.sin(t))); });
    const A = ring(a, ra), B = ring(b, rb);
    A.forEach((p, i) => quad(color, p, A[(i + 1) % sides], B[(i + 1) % sides], B[i], kind));
    if (caps) { face(color, A, kind); face(color, B, kind); }
  };

  /* ---- Lower body ---- */
  const axles = [rear + .75, nose - .83], ARCH = .435;
  const stationKeys = [[rear, model === 2 ? .92 : .84, model === 3 ? 1.03 : .89], [rear + .19, .99, model === 3 ? 1.10 : 1.01], [rear + .73, 1.01, 1.025],
    [.18, .98, .99], [1.18, 1, .94], [nose - .21, .98, .83], [nose, model === 1 ? .73 : model === 3 ? .91 : .80, model === 3 ? .85 : .75]];
  // Monotone cubic interpolation keeps the shoulder line fair without overshoot.
  const track = index => {
    const p = stationKeys, n = p.length, s = p.slice(1).map((q, i) => (q[index] - p[i][index]) / (q[0] - p[i][0]));
    const m = p.map((_, i) => i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : 2 * s[i - 1] * s[i] / (s[i - 1] + s[i]));
    return z => {
      let i = 0; while (i < n - 2 && z > p[i + 1][0]) i++;
      const h = p[i + 1][0] - p[i][0], t = clamp((z - p[i][0]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
      return p[i][index] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + p[i + 1][index] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
    };
  };
  const widthAt = track(1), beltAt = track(2);
  const control = h => [[.84, .18], [.985, .29], [1, .56], [.992, h - .15], [.90, h - .012], [.53, h + .023], [0, h + .030]];
  const splits = simple ? 1 : 3;
  const profiles = new Map();
  function profile(z) {
    if (!profiles.has(z)) profiles.set(z, section(z));
    return profiles.get(z);
  }
  function section(z) {
    const w = widthAt(z), h = beltAt(z), keys = control(h), out = [];
    for (let i = 0; i < keys.length - 1; i++) for (let k = 0; k < splits; k++) {
      const t = k / splits, a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(keys.length - 1, i + 2)];
      const f = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * t * t * t);
      // Blend the spline with the straight section to hold the hatchback's flat panels.
      const x = mix(b[0] + (c[0] - b[0]) * t, f(0), i > 2 ? .85 : .45), y = b[1] + (c[1] - b[1]) * t;
      out.push([x * w, y]);
    }
    out.push([0, h + .030]);
    return out.map(([x, y]) => [x + flare(y, z), y]);
  }
  // Blistered arches swell out of the flanks.
  function flare(y, z) {
    let out = 0;
    for (const axle of axles) {
      const d = Math.hypot(z - axle, (y - .34) * .92);
      out = Math.max(out, .062 * ease(.74, .47, d) * ease(1.02, .80, y));
    }
    return out;
  }
  const sideX = (z, y) => {
    const row = profile(z);
    for (let i = 1; i < row.length; i++) if (row[i][1] >= y && row[i][1] > row[i - 1][1]) {
      const t = clamp((y - row[i - 1][1]) / (row[i][1] - row[i - 1][1]), 0, 1);
      return mix(row[i - 1][0], row[i][0], t);
    }
    return row.at(-1)[0];
  };
  const topY = (x, z) => {
    const row = profile(z), v = Math.abs(x);
    for (let i = row.length - 1; i > 0; i--) if (row[i - 1][0] >= v) {
      return mix(row[i][1], row[i - 1][1], clamp((v - row[i][0]) / (row[i - 1][0] - row[i][0] || 1), 0, 1));
    }
    return row[0][1];
  };
  const archTop = z => {
    let y = 0;
    for (const axle of axles) { const d = Math.abs(z - axle); if (d < ARCH) y = Math.max(y, .34 + Math.sqrt(ARCH * ARCH - d * d)); }
    return y;
  };
  const stations = (() => {
    const list = [], step = simple ? .34 : .105;
    for (let z = rear; z < nose; z += step) list.push(z);
    list.push(nose, nose - .06, nose - .14, rear + .05, rear + .11);
    for (const axle of axles) for (let i = 0, n = simple ? 6 : 16; i <= n; i++) list.push(axle - Math.cos(i * Math.PI / n) * ARCH);
    return list.sort((a, b) => a - b).filter((z, i, all) => i === 0 || z - all[i - 1] > (simple ? .05 : .018) || z === nose);
  })();
  for (const s of [-1, 1]) {
    const rows = stations.map(z => {
      const floor = archTop(z);
      return profile(z).map(([x, y]) => y < floor ? [s * sideX(z, floor), floor, z] : [s * x, y, z]);
    });
    for (let i = 1; i < rows.length; i++) for (let j = 1; j < rows[i].length; j++) {
      const band = Math.floor((j - 1) / splits), a = rows[i - 1][j - 1], b = rows[i][j - 1], c = rows[i][j], d = rows[i - 1][j];
      if (Math.abs(a[1] - d[1]) + Math.abs(b[1] - c[1]) < .0005 && Math.abs(a[0] - d[0]) + Math.abs(b[0] - c[0]) < .0005) continue;
      quad(band === 0 ? carbon : band === 1 ? dark : paint, a, b, c, d, band === 0 ? 'trim' : 'paint');
    }
    // Rounded end caps close the shell.
    for (const [row, z, out] of [[rows[0], rear, -1], [rows.at(-1), nose, 1]]) {
      const flat = row.map(p => [p[0], p[1], z]);
      for (let i = 1; i < flat.length; i++) for (let k = 0; k < (simple ? 1 : 4); k++) {
        const n = simple ? 1 : 4, at = (p, t) => [p[0] * (1 - t), p[1], z + out * .012 * Math.sin(t * Math.PI / 2)];
        quad(flat[i][1] < .30 ? carbon : paint, at(flat[i - 1], k / n), at(flat[i], k / n), at(flat[i], (k + 1) / n), at(flat[i - 1], (k + 1) / n), flat[i][1] < .30 ? 'trim' : 'paint');
      }
    }
    // Dark liners, lips and fixed suspension behind each wheel.
    for (const axle of axles) {
      const n = simple ? 6 : 16, point = (i, r, x) => { const a = i * Math.PI / n; return [s * x, .34 + Math.sin(a) * r, axle + Math.cos(a) * r]; };
      for (let i = 0; i < n; i++) {
        const zi = axle + Math.cos((i + .5) * Math.PI / n) * ARCH, edge = sideX(zi, .34 + Math.sin((i + .5) * Math.PI / n) * ARCH);
        quad('#0b1015', point(i, ARCH, edge - .004), point(i + 1, ARCH, edge - .004), point(i + 1, ARCH, .55), point(i, ARCH, .55), 'trim');
        if (!simple) {
          quad(carbon, point(i, ARCH - .004, edge + .008), point(i + 1, ARCH - .004, edge + .008), point(i + 1, ARCH + .034, edge + .012), point(i, ARCH + .034, edge + .012), 'trim');
          quad(carbon, point(i, ARCH - .004, edge + .008), point(i + 1, ARCH - .004, edge + .008), point(i + 1, ARCH - .004, edge - .05), point(i, ARCH - .004, edge - .05), 'trim');
        }
      }
      if (!simple) {
        const hub = [s * (width - .27), .34, axle];
        tube('#3a444d', [s * .58, .30, axle - .16], hub, .022, .026, 6);
        tube('#3a444d', [s * .58, .30, axle + .16], hub, .022, .026, 6);
        tube('#59636b', hub, [s * .64, .86, axle], .028, .034, 8);
        tube(accent, [s * (width - .30), .47, axle], [s * .655, .80, axle], .052, .056, 10, 'trim');
        // Hanging mudflap behind the tire.
        const fz = axle - ARCH - .015;
        grid('#0d1217', 'trim', 2, 3, (u, v) => [s * mix(.74, sideX(fz - .02, .34) + .006, u), mix(.36, .085, v), fz - .012 - .045 * v * v]);
        // Fixed caliper seen through the spokes.
        box(accent, s * (width - .135), .435, axle - .105, .055, .125, .072, 'trim');
      }
    }
  }
  if (simple) box(carbon, 0, .24, (rear + nose) / 2, 1.2, .10, nose - rear - .3);
  else quad('#0b1015', [-.80, .185, rear + .1], [.80, .185, rear + .1], [.80, .185, nose - .1], [-.80, .185, nose - .1], 'trim');

  /* ---- Cabin glass and roof ---- */
  const zBase = [rear + .24, 1.24], zRoof = [roofBack, frontRoof], roofY = z => roof - .04 * ease(roofBack, frontRoof, z) + .030 * Math.sin(Math.PI * clamp((z - roofBack) / (frontRoof - roofBack), 0, 1));
  const cabinSide = (s, u, t) => {
    const z = mix(mix(zBase[0], zRoof[0], t), mix(zBase[1], zRoof[1], t), u);
    const low = topY(.90, clamp(z, rear + .2, 1.26)) - .012, top = roofY(clamp(z, roofBack, frontRoof));
    return [s * (mix(.905, .672, t) + .030 * Math.sin(Math.PI * t)), mix(low, top, t), z];
  };
  // Rows and columns land on the window seals and pillars.
  const cols = simple ? [0, .07, .47, .53, .93, 1] : [0, .025, .05, .085, .16, .26, .37, .455, .475, .525, .545, .65, .76, .86, .915, .95, .975, 1];
  const lines = simple ? [0, .08, .90, 1] : [0, .045, .095, .24, .42, .60, .76, .875, .93, 1];
  for (const s of [-1, 1]) {
    for (let j = 1; j < lines.length; j++) for (let i = 1; i < cols.length; i++) {
      const u = (cols[i] + cols[i - 1]) / 2, t = (lines[j] + lines[j - 1]) / 2;
      const pillar = u < .05 || u > .95 || t > .93, open = u > .085 && u < .915 && t > .095 && t < .875 && !(u > .455 && u < .545);
      const p = (a, b) => { const q = cabinSide(s, a, b); return [q[0] - s * (open ? .010 : 0), q[1], q[2]]; };
      quad(open ? glass : pillar ? paint : ink, p(cols[i - 1], lines[j - 1]), p(cols[i], lines[j - 1]), p(cols[i], lines[j]), p(cols[i - 1], lines[j]), open ? 'glass' : pillar ? 'paint' : 'trim');
    }
  }
  const roofPoint = (u, v) => {
    const x = (u * 2 - 1), z = mix(roofBack, frontRoof, v), y = roofY(z);
    return [x * .672, y + .034 * (1 - Math.pow(Math.abs(x), 2.6)), z];
  };
  const minimal = config && livery === 5;
  grid((u) => !minimal && Math.abs(u - .5) < (simple ? .17 : .15) ? dark : paint, 'paint', simple ? 6 : 20, simple ? 2 : 10, roofPoint);
  const screen = (front, inset, lift) => (u, v) => {
    const x = (u * 2 - 1) * (1 - inset), t = inset * .5 + v * (1 - inset);
    const half = front ? mix(.672, .905, t) : mix(.672, .900, t), z = front ? mix(frontRoof, 1.25, t) : mix(roofBack, rear + .215, t);
    const low = topY(x * .88, front ? 1.25 : rear + .215) + .002, top = roofY(front ? frontRoof : roofBack) + .034 * (1 - Math.pow(Math.abs(x), 2.6));
    const out = .055 * (1 - x * x) * Math.sin(Math.PI * clamp(t * .8 + .12, 0, 1));
    return [x * half, mix(top, low, t) + out * .6 + lift, z + (front ? out : -out)];
  };
  const screenKind = (u, v) => Math.min(u, 1 - u) < .055 || v < (simple ? .3 : .085) || v > .93;
  for (const front of [true, false]) {
    if (simple) grid(glass, 'glass', 4, 2, screen(front, 0, 0));
    else {
      grid(ink, 'trim', 18, 12, screen(front, 0, 0), (u, v) => !screenKind(u, v));
      grid(glass, 'glass', 18, 12, screen(front, .02, -.004));
    }
  }

  /* ---- Decals that follow the bodywork ---- */
  const decal = (color, z0, y0, z1, y1, skew = 0, lift = .004, kind = 'paint', side = 0) => {
    lift += .0035;
    const nz = simple ? 1 : Math.max(1, Math.ceil(Math.abs(z1 - z0) / .055)), ny = simple ? 1 : Math.max(1, Math.ceil(Math.abs(y1 - y0) / .045));
    for (const s of side ? [side] : [-1, 1]) grid(color, kind, nz, ny, (u, v) => {
      const y = mix(y0, y1, v), z = clamp(mix(z0, z1, u) - skew * v, rear + .02, nose - .02);
      return [s * (sideX(z, y) + lift), y, z];
    }, (u, v) => { const y = mix(y0, y1, v), z = mix(z0, z1, u) - skew * v; return axles.some(a => Math.hypot(z - a, y - .34) < ARCH + .045); });
  };
  const stripe = (color, z, w, lift) => decal(color, z, .30, z + w, .885, .66, lift);
  switch (livery) {
    case 0:
      if (model === 1) { decal(dark, -1.72, .375, 1.72, .545, 0, .003); stripe(accent, -.50, .13, .006); }
      else if (model === 2) { stripe(dark, -.88, 1.38, .003); stripe(accent, .54, .11, .005); stripe(accent, .70, .08, .005); }
      else if (model === 3) { decal(dark, -1.75, .335, 1.75, .525, 0, .003); decal(accent, -1.73, .533, 1.73, .567, 0, .004); }
      else { stripe(dark, -.35, .89, .003); stripe(accent, -.54, .18, .005); stripe(accent, .59, .095, .005); }
      break;
    case 1: stripe(dark, .31, .65, .003); stripe(accent, .92, .18, .005); break;
    case 2: for (let j = 0; j < 4; j++) stripe(j % 2 ? accent : dark, -.8 + j * .32, .19, .004); break;
    case 3: stripe(dark, -.9, 1.94, .003); stripe(accent, 1.14, .06, .005); break;
    case 4: decal(accent, -1.55, .437, 1.55, .522, 0, .004); break;
  }
  decal(ink, .02, .475, .54, .885, 0, .007, 'trim');
  const segments = ['012345', '12', '01643', '01623', '5612', '05623', '056432', '012', '0123456', '012356'];
  for (const s of [-1, 1]) [...String(number)].forEach((n, k) => {
    for (const idx of segments[n] ?? '') {
      const [u, v] = [[0, 1], [1, .5], [1, -.5], [0, -1], [-1, -.5], [-1, .5], [0, 0]][idx];
      const y = .675 + v * .128, z = .28 + s * ((k - .5) * .194 + u * .068), h = u ? .081 : .018, l = u ? .0195 : .0635;
      decal(white, z - l, y - h, z + l, y + h, 0, .010, 'paint', s);
    }
  });

  if (!simple) {
    /* Panel gaps, handles, sills and badges. */
    const gap = (points, lift = .0035) => {
      for (const s of [-1, 1]) for (let i = 1; i < points.length; i++) {
        const [az, ay] = points[i - 1], [bz, by] = points[i], n = Math.max(1, Math.ceil(Math.hypot(bz - az, by - ay) / .07));
        const l = Math.hypot(bz - az, by - ay), nz = (by - ay) / l * .0042, ny = -(bz - az) / l * .0042;
        for (let k = 0; k < n; k++) {
          const p = (t, q) => { const z = mix(az, bz, t) + nz * q, y = mix(ay, by, t) + ny * q; return [s * (sideX(z, y) + lift + .0045), y, z]; };
          quad('#0a0e12', p(k / n, -1), p((k + 1) / n, -1), p((k + 1) / n, 1), p(k / n, 1), 'trim');
        }
      }
    };
    gap([[-.27, .95], [-.29, .70], [-.27, .33], [.82, .31], [.86, .60], [.79, .925]]);
    gap([[-.27, .33], [-.62, .34]]); gap([[-.70, .60], [-.80, .97]]);
    gap([[nose - .46, .73], [nose - .26, .70], [nose - .20, .52]]); gap([[rear + .36, .74], [rear + .17, .70], [rear + .14, .50]]);
    const seam = (points) => {
      for (const s of [-1, 1]) for (let i = 1; i < points.length; i++) {
        const [ax, az] = points[i - 1], [bx, bz] = points[i], l = Math.hypot(bx - ax, bz - az), nx = (bz - az) / l * .0042, nz = -(bx - ax) / l * .0042, n = Math.ceil(l / .09);
        for (let k = 0; k < n; k++) {
          const p = (t, q) => { const x = mix(ax, bx, t) + nx * q, z = mix(az, bz, t) + nz * q; return [s * x, topY(x, z) + .0045, z]; };
          quad('#0a0e12', p(k / n, -1), p((k + 1) / n, -1), p((k + 1) / n, 1), p(k / n, 1), 'trim');
        }
      }
    };
    seam([[.86, 1.30], [.83, nose - .30], [.72, nose - .13], [0, nose - .085]]);
    for (const s of [-1, 1]) {
      const handle = sideX(-.13, .845) + .012;
      box(carbon, s * handle, .845, -.13, .020, .030, .165, 'trim', .3);
      box(carbon, s * (sideX(-.8, .80) + .001), .80, -.84, .006, .115, .125, 'trim');
      // Side skirt with a flared blade.
      grid(carbon, 'trim', 12, 3, (u, v) => { const z = mix(axles[0] + ARCH + .02, axles[1] - ARCH - .02, u); return [s * (sideX(z, .30) + [.0, .040, .046, -.02][Math.round(v * 3)]), [.30, .255, .20, .165][Math.round(v * 3)], z]; });
      grid(accent, 'paint', 12, 1, (u, v) => { const z = mix(axles[0] + ARCH + .04, axles[1] - ARCH - .04, u); return [s * (sideX(z, .30) + .047), mix(.252, .222, v), z]; });
      // Aerodynamic mirrors on a short stalk.
      tube(carbon, [s * .905, 1.03, .83], [s * 1.045, 1.075, .80], .018, .014, 6, 'trim');
      const shell = (a, b) => { const t = a * TAU, k = Math.sin(b * Math.PI * .5); return [s * (1.10 + Math.cos(t) * .118 * k), 1.105 + Math.sin(t) * .066 * k, .845 + .085 * Math.cos(b * Math.PI * .5) - .055]; };
      grid(dark, 'paint', 12, 5, (u, v) => shell(u, v));
      face('#8fb0c4', Array.from({length: 12}, (_, i) => { const t = i * TAU / 12; return [s * (1.10 + Math.cos(t) * .106), 1.105 + Math.sin(t) * .056, .787]; }), 'metal');
      box(accent, s * 1.10, 1.165, .855, .15, .010, .030, 'paint');
    }
    // Hood louvres, latches and stripe sit on the curved bonnet.
    const hood = (x, z, lift = .006) => [x, topY(x, z) + lift, z];
    for (const s of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const z = 1.36 + j * .078;
        grid('#0a0e12', 'trim', 3, 1, (u, v) => hood(s * mix(.32, .56, u), z + v * .040));
        grid(paint, 'paint', 3, 1, (u, v) => hood(s * mix(.32, .56, u), z + .040 + v * .024, .007 + (1 - v) * .016));
      }
      grid(accent, 'paint', 2, 9, (u, v) => { const z = mix(1.27, nose - .10, v); return hood(s * (mix(.19, .125, v) + u * .065), z); });
      tube(metal, hood(s * .70, nose - .235, .002), hood(s * .70, nose - .235, .016), .021, .018, 8);
    }
    if (!minimal) grid(dark, 'paint', 4, 9, (u, v) => { const z = mix(1.27, nose - .10, v); return hood((u * 2 - 1) * mix(.185, .118, v), z, .0052); });
    // Wipers rest at the base of the screen.
    for (const [x, l] of [[-.50, .50], [.12, .47]]) {
      const at = screen(true, .02, .014), a = at(.5 + x * .5, .965), b = at(.5 + (x + l) * .5, .885);
      tube('#0d1217', a, b, .0075, .006, 5, 'trim');
    }
  }

  /* ---- Wing ---- */
  if (spoiler !== 3) {
    const span = (model === 1 ? 1.65 : 1.83) / 2, chord = model === 2 ? .41 : .29, base = spoiler === 1 ? .99 : 1.12;
    const foil = (y, z, half, c, color, camber = .16) => {
      const section = t => { const a = t * TAU, x = Math.cos(a), k = Math.sin(a); return [.5 * x, k * .055 * (1.12 + x * .55) - camber * (.25 - .25 * x * x)]; };
      grid(color, 'trim', simple ? 2 : 14, simple ? 6 : 14, (u, v) => { const [p, q] = section(v), k = u * 2 - 1; return [k * half, y + q * c + .010 * k * k, z + p * c]; });
    };
    foil(wing, rear + .105, span, chord, carbon);
    if (!simple && spoiler !== 1) foil(wing + .075, rear - .045, span * .985, chord * .46, carbon, .24);
    grid(accent, 'paint', simple ? 1 : 12, 1, (u, v) => { const k = u * 2 - 1; return [k * span * .975, wing + .022 + v * .030 + .010 * k * k, rear + .105 - chord * .5 - .004]; });
    for (const s of [-1, 1]) {
      const plate = [[-.24, -.095], [.20, -.095], [.24, -.03], [.20, .062], [-.10, .105], [-.27, .125]];
      for (const x of [span + .004, span + .020]) face(carbon, plate.map(([z, y]) => [s * x, wing + y, rear + .10 + z]), 'trim');
      plate.forEach((p, i) => { const q = plate[(i + 1) % plate.length]; quad(carbon, [s * (span + .004), wing + p[1], rear + .10 + p[0]], [s * (span + .004), wing + q[1], rear + .10 + q[0]], [s * (span + .020), wing + q[1], rear + .10 + q[0]], [s * (span + .020), wing + p[1], rear + .10 + p[0]], 'trim'); });
      box(accent, s * (span + .023), wing + .065, rear + .05, .005, .018, .26, 'paint');
      const strut = [[.545, base - .02, rear + .34, .20], [.545, (wing + base) / 2, rear + .20, .15], [.555, wing - .012, rear + .115, .13]];
      for (let i = 1; i < strut.length; i++) {
        const [ax, ay, az, aw] = strut[i - 1], [bx, by, bz, bw] = strut[i], t = .013;
        const ring = (x, y, z, w) => [[s * (x - t), y, z - w / 2], [s * (x + t), y, z - w / 2 + .02], [s * (x + t), y, z + w / 2 - .02], [s * (x - t), y, z + w / 2]];
        const a = ring(ax, ay, az, aw), b = ring(bx, by, bz, bw);
        a.forEach((p, k) => quad(carbon, p, a[(k + 1) % 4], b[(k + 1) % 4], b[k], 'trim'));
      }
    }
  }

  /* ---- Lamps, intakes and bumpers ---- */
  const dish = (color, x, y, z, rx, ry, kind, sides = 18) => face(color, Array.from({length: sides}, (_, i) => [x + Math.cos(i * TAU / sides) * rx, y + Math.sin(i * TAU / sides) * ry, z]), kind);
  const reflector = (x, y, z, r, color = white) => {
    dish('#1a232b', x, y, z + .004, r * 1.22, r * 1.22, 'trim');
    for (let i = 0; i < 14; i++) {
      const a = i * TAU / 14, b = (i + 1) * TAU / 14, p = (t, k, d) => [x + Math.cos(t) * r * k, y + Math.sin(t) * r * k, z + d];
      quad('#c9d6de', p(a, 1.05, .016), p(b, 1.05, .016), p(b, .62, .007), p(a, .62, .007), 'metal');
    }
    dish(color, x, y, z + .010, r * .62, r * .62, 'lens', 12);
  };
  for (const s of [-1, 1]) {
    const f = (x, y, z = .018) => [s * x, y, nose + z];
    if (model === 1) {
      dish(ink, s * .58, .635, nose + .022, .178, .110, 'trim', 22);
      if (simple) dish(white, s * .58, .635, nose + .03, .133, .08, 'lens', 12);
      else {
        for (let i = 0; i < 20; i++) { const a = i * TAU / 20, b = (i + 1) * TAU / 20, p = (t, k) => [s * .58 + Math.cos(t) * .158 * k, .635 + Math.sin(t) * .094 * k, nose + .028]; quad(white, p(a, 1), p(b, 1), p(b, .86), p(a, .86), 'lens'); }
        reflector(s * .575, .635, nose + .024, .066);
      }
    } else if (model === 2) {
      quad(ink, f(.30, .712, .024), f(.842, .752, .024), f(.812, .612, .024), f(.36, .622, .024), 'trim');
      quad(white, f(.32, .702, .030), f(.831, .742, .030), f(.806, .716, .030), f(.33, .680, .030), 'lens');
      if (!simple) for (const x of [.47, .60, .72]) reflector(s * x, .655 + (x - .47) * .05, nose + .022, .036);
    } else if (model === 3) {
      box(ink, s * .59, .70, nose + .012, .47, .205, .05);
      for (let j = 0; j < 2; j++) simple ? box(white, s * (.49 + j * .20), .70, nose + .045, .15, .128, .02, 'lens') : reflector(s * (.49 + j * .20), .70, nose + .036, .066);
      if (!simple) box(white, s * .59, .788, nose + .040, .40, .014, .012, 'lens');
    } else {
      quad(ink, f(.28, .712), f(.795, .694), f(.768, .540), f(.402, .552), 'trim');
      quad(white, f(.32, .700, .026), f(.765, .680, .026), f(.763, .660, .026), f(.345, .677, .026), 'lens');
      if (!simple) for (let j = 0; j < 3; j++) reflector(s * (.475 + j * .104), .612, nose + .020, .037, lensBlue);
    }
    // Fog lamp pods in ducted corners.
    box(ink, s * .673, .396, nose + .006, .232, .226, .052);
    box(accent, s * .800, .39, nose + .012, .022, .238, .044, 'paint');
    if (!simple) {
      for (let j = 0; j < 4; j++) box('#2b353d', s * .672, .318 + j * .036, nose + .034, .19, .008, .010);
      reflector(s * .655, .432, nose + .034, .036);
    }
    // Rear lamps: housing, stacked light guides and a lit outer blade.
    box(ink, s * .552, .768, rear - .012, .56, .162, .062);
    const inner = lamp === 'bar' ? .094 : lamp === 'hook' ? .36 : .47, tail = (x, y, z = -.046) => [s * x, y, rear + z];
    const strip = (x0, x1, y0, y1, color, z) => { const n = simple ? 1 : 5; for (let i = 0; i < n; i++) { const a = mix(x0, x1, i / n), b = mix(x0, x1, (i + 1) / n); quad(color, tail(a, y0, z), tail(b, y0, z), tail(b, y1, z), tail(a, y1, z), 'tail'); } };
    strip(inner, .812, .800, .826, red);
    strip(Math.max(inner + .08, .46), .800, .762, .780, red);
    strip(.755, .800, .708, .762, red);
    if (!simple) {
      strip(inner + .02, .79, .786, .794, '#8c1f2c', -.045);
      for (let j = 0; j < 5; j++) strip(.50 + j * .045, .532 + j * .045, .722, .746, '#992338', -.046);
      strip(.42, .49, .716, .748, '#d98a3a', -.046);
      box(red, s * .74, .505, rear - .035, .13, .030, .014, 'tail');
    }
    // Exhausts, diffuser strakes and tow eyes.
    const pipe = s * .56;
    if (simple) box(metal, pipe, .27, rear - .07, .15, .09, .09, 'metal');
    else {
      for (let i = 0; i < 16; i++) {
        const a = i * TAU / 16, b = (i + 1) * TAU / 16, p = (t, r, z) => [pipe + Math.cos(t) * r * 1.35, .270 + Math.sin(t) * r, rear + z];
        quad('#8b98a2', p(a, .052, -.115), p(b, .052, -.115), p(b, .052, .06), p(a, .052, .06), 'metal');
        quad('#a9b5bd', p(a, .052, -.115), p(b, .052, -.115), p(b, .041, -.112), p(a, .041, -.112), 'metal');
        quad('#0a0c0f', p(a, .041, -.112), p(b, .041, -.112), p(b, .034, -.02), p(a, .034, -.02), 'trim');
      }
      dish('#050607', pipe, .270, rear - .02, .046, .034, 'trim', 12);
      for (let j = 0; j < 3; j++) {
        const x = s * (.095 + j * .135);
        for (const e of [-.006, .006]) face(carbon, [[x + e, .32, rear + .06], [x + e, .30, rear - .055], [x + e, .150, rear - .085], [x + e, .135, rear + .12]], 'trim');
        quad(carbon, [x - .006, .30, rear - .055], [x + .006, .30, rear - .055], [x + .006, .150, rear - .085], [x - .006, .150, rear - .085], 'trim');
      }
    }
  }
  // Full-width bumper structure.
  const front = (color, x, y, w, h, z, d, kind) => box(color, x, y, nose + z, w, h, d, kind);
  if (model === 3) front('#465662', 0, .262, 1.94, .144, -.012, .20, 'metal');
  else if (model === 2) front(carbon, 0, .195, 1.94, .044, -.012, .25);
  else front(carbon, 0, .214, model === 1 ? 1.64 : 1.84, .050, -.012, .19);
  front(accent, 0, model === 3 ? .338 : .243, 1.80, .016, .055, .02, 'paint');
  // Grille aperture with a woven mesh and a slim badge bar.
  const grille = [[-.53, .296], [.53, .296], [.46, .47], [.351, .59], [-.351, .59], [-.46, .47]];
  face('#070b0f', grille.map(([x, y]) => [x, y, nose + .020]), 'trim');
  if (!simple) {
    grille.forEach((p, i) => { const q = grille[(i + 1) % 6], o = (v, k) => [v[0] * k, .443 + (v[1] - .443) * k, nose + (k > 1.01 ? .020 : .040)]; quad(carbon, o(p, 1), o(q, 1), o(q, 1.055), o(p, 1.055), 'trim'); quad(carbon, o(p, 1), o(q, 1), o(q, .97), o(p, .97), 'trim'); });
    const half = y => y < .47 ? mix(.53, .46, (y - .296) / .174) : mix(.46, .351, (y - .47) / .12);
    for (let j = 0; j < 9; j++) { const y = .318 + j * .031; box('#2a343d', 0, y, nose + .028, half(y) * 1.95, .0065, .008); }
    for (let i = -7; i <= 7; i++) { const x = i * .062, top = Math.abs(x) < .351 ? .585 : mix(.585, .47, (Math.abs(x) - .351) / .11); box('#2a343d', x, (.30 + top) / 2, nose + .027, .006, top - .30, .007); }
    for (const s of [-1, 1]) tube('#d8342c', [s * .40, .275, nose - .02], [s * .40, .275, nose + .085], .013, .013, 8, 'trim');
  }
  front(ink, 0, .652, .56, .070, .010, .020);
  front(accent, 0, .652, .101, .034, .024, .012, 'paint');
  const back = (color, x, y, w, h, z, d, kind) => box(color, x, y, rear + z, w, h, d, kind);
  back(dark, 0, .513, 1.60, .215, -.004, .055, 'paint');
  back(accent, 0, .411, 1.61, .030, -.030, .016, 'paint');
  back(carbon, 0, .299, 1.42, .165, -.008, .075);
  back(ink, 0, .546, .512, .150, -.032, .014);
  back(white, 0, .546, .409, .112, -.041, .008, 'paint');
  back(dark, 0, .547, .316, .050, -.047, .005, 'paint');
  back(dark, 0, .764, .172, .080, -.030, .042, 'paint');
  back(accent, 0, .764, .11, .026, -.054, .010, 'paint');
  if (!simple) {
    back('#0a0e12', 0, .872, 1.34, .009, -.010, .012);
    back(lensBlue, 0, .640, .20, .016, -.034, .014, 'metal');
    tube('#d8342c', [.31, .372, rear + .02], [.31, .372, rear - .085], .013, .013, 8, 'trim');
  }

  /* ---- Roof equipment ---- */
  const roofTop = roofY(-.075) + .034;
  if (roofStyle === 0) {
    // Tapered intake scoop.
    const n = simple ? 1 : 5;
    grid(dark, 'paint', 8, n, (u, v) => { const x = u * 2 - 1, k = 1 - Math.pow(Math.abs(x), 4) * .9; return [x * mix(.235, .16, v), roofY(mix(.13, -.32, v)) + .030 + mix(.088, .004, v * v) * k, mix(.13, -.32, v)]; });
    face('#07090c', Array.from({length: 9}, (_, i) => { const x = i / 4 - 1, k = 1 - Math.pow(Math.abs(x), 4) * .9; return [x * .222, roofY(.13) + .032 + .078 * k, .122]; }).concat([[.222, roofY(.13) + .028, .122], [-.222, roofY(.13) + .028, .122]]), 'trim');
  }
  if (roofStyle === 1) for (let i = -2; i <= 2; i++) {
    const x = i * .205, y = roofTop + .055;
    if (simple) { box(ink, x, y, .345, .18, .124, .2); continue; }
    tube(ink, [x, y, .25], [x, y, .44], .058, .080, 14, 'trim');
    for (let k = 0; k < 14; k++) { const a = k * TAU / 14, b = (k + 1) * TAU / 14, p = (t, r, z) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z]; quad('#c9d6de', p(a, .074, .444), p(b, .074, .444), p(b, .040, .441), p(a, .040, .441), 'metal'); }
    dish(white, x, y, .4425, .040, .040, 'lens', 12);
    if (i < 2) box(ink, x + .1025, roofTop + .012, .32, .20, .018, .03);
  }
  if (roofStyle === 2) {
    const y0 = roofTop - .012, ring = [[.34, 0], [.355, .05], [.355, .13], [.335, .178], [.26, .186], [.215, .150], [.10, .142], [.05, .155]], n = simple ? 12 : 28;
    for (let j = 1; j < ring.length; j++) for (let i = 0; i < n; i++) {
      const p = ([r, h], k) => [Math.cos(k * TAU / n) * r, y0 + h, -.17 + Math.sin(k * TAU / n) * r];
      quad(j < 5 ? '#1c2227' : '#8b98a2', p(ring[j - 1], i), p(ring[j - 1], i + 1), p(ring[j], i + 1), p(ring[j], i), j < 5 ? 'trim' : 'metal');
    }
    face('#333c49', Array.from({length: 12}, (_, k) => [Math.cos(k * TAU / 12) * .05, y0 + .155, -.17 + Math.sin(k * TAU / 12) * .05]), 'metal');
    if (!simple) for (const s of [-1, 1]) box('#c7402f', s * .19, y0 + .19, -.17, .035, .012, .74);
  }
  if (roofStyle !== 3) {
    box(ink, 0, roofTop + .004, roofBack + .10, .05, .030, .09);
    if (!simple) tube('#0d1217', [0, roofTop + .01, roofBack + .10], [0, roofTop + .34, roofBack - .02], .0055, .003, 5, 'trim');
  }

  /* ---- Wheels ---- */
  const wheelStyle = config?.wheels || 0, tire = config?.tire || 0;
  const spokes = [model === 1 ? 6 : model === 2 ? 12 : model === 3 ? 5 : 10, 7, 5, 8][wheelStyle];
  const rim = wheelStyle ? ['', '#f9f8ee', '#6d7780', '#ddb66a'][wheelStyle] : '#d9e2e7';
  const treadColor = tire === 1 ? '#2b353a' : tire === 2 ? '#141b22' : '#222b31';
  wheelPart = true;
  for (const s of [-1, 1]) for (const axle of axles) {
    wheelPivot = {x: s * (width - .13), z: axle, front: axle > 0};
    const n = simple ? 14 : 36, lip = wheelStyle === 2 ? .196 : .226;
    const at = (x, r, a) => [s * (width - x), .34 + Math.cos(a) * r, axle + Math.sin(a) * r];
    const lathe = (rings, color, kind, sides = n) => {
      for (let j = 1; j < rings.length; j++) for (let i = 0; i < sides; i++) {
        const a = i * TAU / sides, b = (i + 1) * TAU / sides;
        quad(color, at(...rings[j - 1], a), at(...rings[j - 1], b), at(...rings[j], b), at(...rings[j], a), kind);
      }
    };
    // Carcass with bulged sidewalls and rounded shoulders.
    lathe(simple ? [[.025, lip], [.012, .30], [.05, .345], [.28, .345], [.31, .25]] :
      [[.030, lip - .004], [.014, lip + .022], [.004, .286], [.010, .316], [.032, .334], [.070, .3405], [.165, .3425], [.255, .3405], [.290, .333], [.312, .308], [.315, .27], [.290, .235]], '#141b22', 'rubber');
    if (simple) {
      face(rim, Array.from({length: 12}, (_, i) => at(.015, lip, i * TAU / 12)), 'metal');
      continue;
    }
    // Directional tread. Snow tires get deeper blocks and studded tires carry metal pins.
    const blocks = tire === 2 ? 22 : 30, depth = tire === 2 ? .351 : .3495, arc = TAU / blocks;
    for (let i = 0; i < blocks; i++) for (const [x0, x1, shift, twist] of [[.020, .082, 0, .10], [.094, .156, .45, .34], [.174, .236, .45, -.34], [.248, .300, 0, -.10]]) {
      const a = (i + shift) * arc, w = arc * (tire === 2 ? .56 : .64), low = x0 < .03 || x1 > .29 ? .330 : .338, high = x => depth - (x < .03 || x > .29 ? .010 : 0);
      const t = [at(x0, high(x0), a), at(x1, high(x1), a + twist * arc), at(x1, high(x1), a + w + twist * arc), at(x0, high(x0), a + w)];
      const b = [at(x0, low, a), at(x1, low, a + twist * arc), at(x1, low, a + w + twist * arc), at(x0, low, a + w)];
      quad(treadColor, ...t, 'rubber');
      for (let k = 0; k < 4; k++) quad(treadColor, t[k], t[(k + 1) % 4], b[(k + 1) % 4], b[k], 'rubber');
      if (tire === 1 && x0 < .03) { const m = a + w / 2, c = at(.05, .3515, m); quad('#c4ced4', [c[0] - .006, c[1], c[2]], at(.05, .3515, m + .018), [c[0] + .006, c[1], c[2]], at(.05, .3515, m - .018), 'brake'); }
    }
    // Rim barrel, stepped lip, drilled disc and hub.
    lathe([[.022, lip], [.012, lip - .006], [.012, lip - .016], [.034, lip - .022], [.105, lip - .034], [.20, lip - .030]], rim, 'metal');
    lathe([[.088, .158], [.088, .070], [.110, .070]], '#7d8b95', 'brake', 28);
    lathe([[.088, .158], [.108, .158]], '#59656e', 'brake', 28);
    for (let i = 0; i < 24; i++) { const a = i * TAU / 24, r = i % 2 ? .135 : .105; face('#171d22', Array.from({length: 5}, (_, k) => { const t = k * TAU / 5, p = at(.0865, r, a); return [p[0], p[1] + Math.cos(t) * .0058, p[2] + Math.sin(t) * .0058]; }), 'brake'); }
    lathe([[.205, lip - .02], [.205, .02]], '#0b0f13', 'brake', 20);
    const outer = lip - .013, root = .052, wide = wheelStyle === 2 ? .19 : .30 / Math.sqrt(spokes) * .78;
    for (let k = 0; k < spokes; k++) {
      const a = k * TAU / spokes, twin = wheelStyle === 1 || (wheelStyle === 0 && model === 1);
      for (const split of twin ? [-1, 1] : [0]) {
        const cut = 5, row = j => {
          const t = j / cut, r = mix(root, outer, t), half = mix(.022, twin ? .011 : wide * .115 + .008, t) * (1 - .22 * Math.sin(Math.PI * t));
          const x = .012 + .030 * Math.sin(Math.PI * Math.min(1, t * .9 + .04)) + (1 - t) * .010, c = a + split * mix(.02, .30 / Math.sqrt(spokes), t);
          const q = half / r;
          return [at(x + .004, r, c - q), at(x, r, c - q * .7), at(x, r, c + q * .7), at(x + .004, r, c + q), at(x + .034, r, c + q * .8), at(x + .034, r, c - q * .8)];
        };
        let last = row(0);
        for (let j = 1; j <= cut; j++) { const next = row(j); for (let e = 0; e < 6; e++) quad(rim, last[e], last[(e + 1) % 6], next[(e + 1) % 6], next[e], 'metal'); last = next; }
      }
    }
    lathe([[.070, .062], [.022, .060], [.016, .052], [.016, .034], [.006, .028], [.004, .001]], rim, 'metal', 20);
    face(accent, Array.from({length: 12}, (_, i) => at(.0035, .019, i * TAU / 12)), 'brake');
    for (let k = 0; k < 5; k++) { const p = at(.013, .043, k * TAU / 5 + .3); face('#39434b', Array.from({length: 6}, (_, i) => [p[0], p[1] + Math.cos(i * TAU / 6) * .0062, p[2] + Math.sin(i * TAU / 6) * .0062]), 'brake'); }
  }
  return faces;
};

// Vehicle catalogue and Canvas fallback sprites. Dimensions are in metres.
export const createRallyFleet = function (asGeometry = false, selection = null, simple = false) {
  const wedge = { rear: -2.04, nose: 2.18, roof: 1.61, roofBack: -.91, rearGlass: -1.86, width: 1.04, wing: 1.76, lamp: 'hook', badge: 'RALLY' };
  const hatch = { rear: -1.99, nose: 2.04, roof: 1.47, roofBack: -.88, rearGlass: -1.83, width: 1.04, wing: 1.65, lamp: 'bar', badge: 'RALLY' };
  const compact = { rear: -1.93, nose: 2.03, roof: 1.55, roofBack: -.54, rearGlass: -1.79, width: 1.08, wing: 1.79, lamp: 'boomerang', badge: 'RALLY' };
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
      {...compact,rear:-1.91,roofBack:-.69,frontRoof:.51,wing:1.52},
      {...wedge,rear:-2.13,roof:1.49,roofBack:-.22,frontRoof:.37,wing:1.83},
      {...hatch,rear:-2.12,roof:1.57,roofBack:-1.26,frontRoof:.52,wing:1.62}
    ];
    const trim = [spec.trim,'#183b65','#687f9b','#141923','#262b37',config.paint][config.livery];
    entries.splice(0,entries.length,[bodies[model],config.paint,trim,config.accent,config.number,spec.name]);
  }

  function renderFrame(ctx, angle, [car, paint, dark, accent, number, team]) {
    const {rear, nose, roof, roofBack, rearGlass, width, lamp, badge, frontRoof=.47} = car;
    const wing = config?.spoiler===1 ? 1.2 : config?.spoiler===2 ? 1.94 : car.wing;
    const wheelStyle = config?.wheels || 0;
    const spokeCount = [model===1?6:model===2?12:model===3?5:10,7,5,8][wheelStyle];
    const rim = ['#aab3b7','#f9f8ee','#242e36','#ddb66a'][wheelStyle];
    const tread = config?.tire===1?'#596573':config?.tire===2?'#354150':'#2b353a';
    if (asGeometry) {
      const faces = createRallyBodywork({car, paint, dark, accent, number, config, model, simple});
      const [sx,sy,sz] = config ? rallyGarage.cars[model].size : [1,1,1];
      const pivots = new Map();
      for (const face of faces) {
        face.points = face.points.map(([x,y,z])=>[x*sx,y*sy,z*sz]);
        const pivot = face.wheelPivot;
        if (!pivot) continue;
        if (!pivots.has(pivot)) pivots.set(pivot,config?{...pivot,x:pivot.x*sx,y:.34*sy,z:pivot.z*sz}:pivot);
        face.wheelPivot = pivots.get(pivot);
      }
      return faces;
    }
    const shapes = [];
    let wheelPart = true;
    let wheelPivot = null;
    const yaw = angle * Math.PI / 180;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    function project([x,y,z]) {
      const depth = z * cos - x * sin;
      const side = x * cos + z * sin;
      const scale = 68 / (1 + depth * .10);
      return [160 + side * scale * .90, 131 - (y + depth * .36) * scale, depth];
    }
    function face(color, points, mark) {
      if (config) {
        if (color !== 'transparent') shapes.push({color,points,wheelPart,wheelPivot:wheelPart ? wheelPivot : null});
        return;
      }
      const projected = points.map(project);
      const depth = projected.reduce((sum,p) => sum+p[2],0) / projected.length;
      shapes.push({color, points: projected, depth, mark});
    }
    function panel(color, x1, x2, y1, y2, z, mark) {
      face(color, [[x1,y1,z],[x2,y1,z],[x2,y2,z],[x1,y2,z]], mark);
    }
    function quad(color, a, b, c, d) { face(color, [a,b,c,d]); }

    for (const side of [-1,1]) {
      for (const axle of [rear + .75, nose - .83]) {
        wheelPivot = {x:side*(width-.13),z:axle,front:axle>0};
        const tire = (x, radius) => Array.from({length: 20}, (_, i) => {
          const a = i * Math.PI / 10;
          return [x, .34 + Math.cos(a)*radius, axle + Math.sin(a)*radius];
        });
        const outer = tire(side*(width-.015),.35);
        const inner = tire(side*(width-.31),.35);
        outer.forEach((p,i) => {
          const next = (i+1)%outer.length;
          quad(i%3 ? '#222b31' : tread, p, outer[next], inner[next], inner[i]);
        });
        face('#141b22', outer);
        face(rim, tire(side*width,wheelStyle===2?.185:.225));
        face('#556473', tire(side*(width+.002),wheelStyle===2?.127:.17));
        if(config) for(let spoke=0;spoke<spokeCount;spoke++){
          const a=spoke*Math.PI*2/spokeCount;
          const x=side*(width+.015);
          const point=(r,b)=>[x,.34+Math.cos(b)*r,axle+Math.sin(b)*r];
          const edge=wheelStyle===2?.17:.207;
          const spokeWidth=wheelStyle===2?.17:.072;
          quad(wheelStyle?rim:'#e8eff3',point(.051,a-.31),point(edge,a-spokeWidth),point(edge,a+spokeWidth),point(.051,a+.31));
        }
      }
    }

    wheelPart = false;
    if (config) {
      const ink='#101924', metal='#546576', white='#f6fcff', glass='#192e40';
      const box=(color,x,y,z,a,b,c)=>{
        const v=[[-1,-1],[-1,1],[1,1],[1,-1]];
        const ring=k=>v.map(([u,w])=>[x+u*a/2,y+w*b/2,z+k*c/2]);
        const l=ring(-1),r=ring(1);
        face(color,l);face(color,r);
        l.forEach((p,i)=>quad(color,p,l[(i+1)%4],r[(i+1)%4],r[i]));
      };
      // Transverse sections follow the sill, shoulder and crown of the hatch.
      const sections=[[rear,model===2?.92:.84,model===3?1.03:.89],[rear+.19,.99,model===3?1.10:1.01],[rear+.73,1.01,1.025],
        [.18,.98,.99],[1.18,1,.94],[nose-.21,.98,.83],[nose,model===1?.73:model===3?.91:.80,model===3?.85:.75]];
      const ring=([z,w,h])=>[[.84,.18],[.98,.29],[1,.56],[.99,h-.12],[.91,h],[.53,h+.023],[0,h+.028]]
        .map(([x,y])=>[x*w,y,z]);
      for(const s of [-1,1]){
        const rows=sections.map(r=>ring(r).map(([x,y,z])=>[s*x,y,z]));
        rows.slice(1).forEach((row,i)=>row.slice(1).forEach((p,j)=>{
          const color=[ink,dark,paint,paint,paint,paint][j];
          quad(color,rows[i][j],row[j],p,rows[i][j+1]);
        }));
        for(const row of [rows[0],rows.at(-1)])face(paint,[[0,.18,row[0][2]],...row]);
        const side=(z,y,x=1.018)=>[s*x,y,z];
        for(const axle of [rear+.75,nose-.83]){
          const arch=(i,r,x)=>side(axle+Math.cos(i*Math.PI/12)*r,.34+Math.sin(i*Math.PI/12)*r,x);
          for(let i=0;i<12;i++){
            quad(ink,arch(i,.36,1.026),arch(i+1,.36,1.026),arch(i+1,.39,1.047),arch(i,.39,1.047));
            quad(paint,arch(i,.39,1.047),arch(i+1,.39,1.047),arch(i+1,.49,.96),arch(i,.49,.96));
          }
          box(ink,s*.93,.225,axle-.393,.21,.30,.028);
        }
        box(ink,s*.993,.22,0,.09,.105,1.72);
        box(accent,s*1.042,.26,0,.008,.033,1.68);
        const stripe=(color,z,w,x)=>quad(color,side(z,.31,x),side(z+w,.31,x),side(z+w-.68,.942,x),side(z-.68,.942,x));
        switch(config?.livery || 0){
          case 0:
            if(model===1){
              box(dark,s*1.014,.46,0,.009,.17,3.43);
              stripe(accent,-.50,.13,1.023);
            }else if(model===2){
              stripe(dark,-.88,1.38,1.013);
              stripe(accent,.54,.11,1.015);
              stripe(accent,.70,.08,1.015);
            }else if(model===3){
              box(dark,s*1.018,.43,0,.014,.19,3.5);
              box(accent,s*1.032,.55,0,.009,.034,3.46);
            }else{
              stripe(dark,-.35,.89,1.013);
              stripe(accent,-.54,.18,1.015);
              stripe(accent,.59,.095,1.014);
            }
            break;
          case 1: stripe(dark,.31,.65,1.013);stripe(accent,.92,.18,1.015);break;
          case 2: for(let j=0;j<4;j++)stripe(j%2?accent:dark,-.8+j*.32,.19,1.015);break;
          case 3: stripe(dark,-.9,1.94,1.013);stripe(accent,1.14,.06,1.015);break;
          case 4: box(accent,s*1.025,.48,0,.01,.085,3.1);break;
          case 5: break;
        }
        box(ink,s*1.022,.672,.28,.012,.41,.48);
        // Stencilled competition numbers, read from either side.
        const segments=['012345','12','01643','01623','5612','05623','056432','012','0123456','012356'];
        [...number].forEach((n,k)=>{
          for(const idx of segments[n]){
            const [u,v]=[[0,1],[1,.5],[1,-.5],[0,-1],[-1,-.5],[-1,.5],[0,0]][idx];
            box(white,s*1.032,.67+v*.128,.28+s*((k-.5)*.194+u*.068),.005,u?.127:.039,u?.036:.162);
          }
        });
        box(metal,s*1.017,.884,-.15,.024,.028,.144);
        // Glazing, pillars, window trim and side mirrors
        const base=side(rear+.24,1,.89),aft=side(roofBack,roof,.67),fore=side(frontRoof,roof-.04,.66),foot=side(1.24,.93,.89);
        quad(ink,base,aft,fore,foot);
        const pane=(z,t)=>side(z,.994-.026*z+t*(roof-1.03),.917-t*.219);
        for(const [a,b,c,d] of [[rear+.34,roofBack+.02,-.24,-.34],[-.235,-.135,.42,1.11]]){
          quad(glass,pane(a,.05),pane(b,.93),pane(c,.93),pane(d,.05));
        }
        quad('#2b4257',pane(-.108,.91),pane(.401,.91),pane(.64,.6),pane(-.114,.75));
        box(ink,s*.958,1.046,.823,.247,.042,.072);
        box(dark,s*1.092,1.09,.826,.218,.105,.146);
        box(accent,s*1.093,1.113,.905,.20,.04,.015);
        quad(paint,base,aft,side(roofBack,roof,.57),side(rear+.24,1,.62));
        quad(paint,foot,fore,side(frontRoof,roof-.04,.59),side(1.24,.93,.80));
        if(config?.spoiler!==3){
        const spar=(x,y,z)=>[s*x,y,rear+z];
        for(const x of [.51,.58]) quad(ink,spar(x,1,.23),spar(x,wing,.04),spar(x,wing,.20),spar(x,1.16,.54));
        const mountBase=config?.spoiler===1?.99:1.12;
        box(ink,s*.545,(wing+mountBase)/2,rear+.205,.073,wing-mountBase,.085);
        box(ink,s*.916,wing,rear+.105,.032,.156,.36);
        box(accent,s*.936,wing+.047,rear+.105,.006,.018,.34);
        }
        // Swept headlamps and layered intake surrounds
        const f=(x,y,z=.018)=>[s*x,y,nose+z];
        if(model===1){
          face(ink,Array.from({length:12},(_,i)=>f(.58+Math.cos(i*Math.PI/6)*.172,.635+Math.sin(i*Math.PI/6)*.104,.039)));
          face(white,Array.from({length:12},(_,i)=>f(.58+Math.cos(i*Math.PI/6)*.133,.635+Math.sin(i*Math.PI/6)*.080,.041)));
        }else if(model===2){
          quad(white,f(.32,.694,.039),f(.831,.737,.039),f(.803,.702,.039),f(.33,.665,.039));
        }else if(model===3){
          box(ink,s*.59,.70,nose+.035,.46,.20,.05);
          for(let j=0;j<2;j++)box(white,s*(.49+j*.20),.70,nose+.068,.15,.128,.02);
        }else{
        quad(ink,f(.29,.706),f(.783,.688),f(.759,.548),f(.409,.559));
        for(let j=0;j<3;j++)box('#ccf6ff',s*(.48+j*.101),.617,nose+.028,.077,.054,.012);
        quad(white,f(.32,.697,.034),f(.758,.676,.034),f(.758,.65,.034),f(.36,.668,.034));
        }
        box(ink,s*.673,.396,nose+.023,.225,.226,.052);
        box(accent,s*.79,.39,nose+.034,.039,.243,.038);
        for(let j=0;j<3;j++)box(metal,s*.67,.337+j*.059,nose+.052,.17,.013,.008);
        box(ink,s*.552,.768,rear-.025,.55,.157,.062);
        const tail=(x,y)=>[s*x,y,rear-.061];
        const inner=lamp==='bar'?.094:lamp==='hook'?.36:.47;
        quad('#ff4652',tail(inner,.82),tail(.809,.82),tail(.79,.768),tail(inner+.06,.788));
        box('#ff4652',s*.76,.745,rear-.06,.061,.081,.019);
        box('#992338',s*.54,.737,rear-.059,.32,.018,.019);
        box(ink,s*.69,.38,rear-.044,.186,.21,.043);
        box(metal,s*.56,.27,rear-.076,.16,.098,.093);
        box('#070d16',s*.56,.27,rear-.127,.13,.076,.013);
        for(let j=0;j<3;j++)box(ink,s*(.085+j*.134),.21,rear-.065,.032,.13,.151);
        // Hood vents and racing flashes sit on the sloping bonnet.
        const bonnet=(x,z)=>[s*x,.992-(z-1.18)*(model===3?.13:.22),z];
        for(let j=0;j<4;j++){
          const z=1.38+j*.078;
          quad(ink,bonnet(.32,z),bonnet(.56,z),bonnet(.56,z+.044),bonnet(.32,z+.044));
        }
        quad(accent,bonnet(.19,1.22),bonnet(.26,1.22),bonnet(.178,nose),bonnet(.12,nose));
      }
      const band=(color,z,y,w,Z,Y,W)=>quad(color,[-w,y,z],[w,y,z],[W,Y,Z],[-W,Y,Z]);
      band('#385366',rear+.21,1.018,.90,roofBack,roof,.68);
      band(paint,roofBack,roof,.68,frontRoof,roof-.04,.67);
      if(!config || config.livery!==5)band(dark,roofBack,roof+.008,.20,frontRoof,roof-.032,.20);
      if(config?.livery===4)for(const side of [-1,1]){
        const point=(x,y,z)=>[side*x,y,z];
        quad(accent,point(.12,roof+.013,roofBack),point(.17,roof+.013,roofBack),
          point(.17,roof-.027,frontRoof),point(.12,roof-.027,frontRoof));
      }
      band('#263c52',frontRoof,roof-.04,.67,1.25,.959,.91);
      // A cool sky reflection along the top edge of the windscreen.
      const screen=(x,t)=>[x*(.67+.24*t),(roof-.04)*(1-t)+.959*t+.003,frontRoof+(1.25-frontRoof)*t];
      quad('#3c546a',screen(-.94,.12),screen(.94,.12),screen(.94,.23),screen(-.94,.43));
      quad('#344b61',screen(-.94,.48),screen(.94,.28),screen(.94,.32),screen(-.94,.54));
      band(dark,frontRoof,roof-.027,.68,.62,roof-.12,.723);
      band(dark,1.2,.992,.19,nose,.803,.117);
      const roofStyle=config?.roof || 0;
      if(roofStyle===0)box(dark,0,roof+.038,-.075,.47,.083,.39);
      if(roofStyle===1)for(let lamp=-2;lamp<=2;lamp++){
        box(ink,lamp*.205,roof+.071,.345,.18,.124,.23);
        box(white,lamp*.205,roof+.071,.48,.14,.083,.04);
      }
      if(roofStyle===2){
        const disk=(height,radius)=>Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8)*radius,height,-.17+Math.sin(i*Math.PI/8)*radius]);
        const low=disk(roof,.34),high=disk(roof+.19,.34);
        high.forEach((point,i)=>quad(ink,point,high[(i+1)%16],low[(i+1)%16],low[i]));
        face('#333c49',high);
        face(metal,disk(roof+.192,.17));
      }
      if(roofStyle!==3)box(ink,0,roof+.04,.126,.39,.051,.017);

      if(config?.spoiler!==3){
        box(ink,0,wing,rear+.105,model===1?1.65:1.83,.058,model===2?.41:.29);
        box(accent,0,wing+.012,rear-.046,model===1?1.61:1.80,.019,.014);
      }
      box(dark,0,.513,rear-.012,1.59,.217,.055);
      box(accent,0,.411,rear-.052,1.61,.039,.019);
      box(ink,0,.299,rear-.018,1.36,.16,.073);
      box(ink,0,.546,rear-.046,.512,.176,.015);
      box(white,0,.546,rear-.059,.409,.128,.015);
      box(dark,0,.547,rear-.07,.316,.061,.009);
      box(ink,0,.873,rear-.009,1.32,.021,.02);
      box(dark,0,.764,rear-.029,.172,.087,.052);
      box(accent,0,.764,rear-.061,.11,.029,.014);
      for(const s of [-1,1]){
        box(ink,s*.654,.738,rear-.035,.351,.194,.039);
        box(dark,s*.838,.871,rear+.12,.055,.073,.232);
      }
      if(model===3)box('#465662',0,.272,nose,1.94,.144,.218);
      else if(model===2)box(ink,0,.195,nose,1.94,.058,.27);
      else box(ink,0,.224,nose,model===1?1.64:1.82,.077,.174);
      box(accent,0,.256,nose+.089,1.82,.023,.012);
      band(ink,nose+.03,.296,.53,nose+.03,.59,.351);
      for(let i=0;i<5;i++)box('#34434f',0,.335+i*.05,nose+.036,.926-i*.056,.009,.004);
      box(ink,0,.659,nose+.021,.56,.083,.019);
      box(accent,0,.659,nose+.038,.101,.036,.018);
      const [sx,sy,sz] = rallyGarage.cars[model].size;
      const pivots = new Map();
      for (const shape of shapes) {
        shape.points = shape.points.map(([x,y,z])=>[x*sx,y*sy,z*sz]);
        const pivot = shape.wheelPivot;
        if (!pivot) continue;
        if (!pivots.has(pivot)) pivots.set(pivot,{...pivot,x:pivot.x*sx,y:.34*sy,z:pivot.z*sz});
        shape.wheelPivot = pivots.get(pivot);
      }
      for(const shape of shapes){
        shape.points=shape.points.map(project);
        shape.depth=shape.points.reduce((sum,point)=>sum+point[2],0)/shape.points.length;
      }
    }

    if (!config) {
    const rearWidth = width * (lamp === 'hook' ? .91 : .96);
    for (const side of [-1,1]) {
      const x = side*width, r = side*rearWidth;
      const sill = [[r,.34,rear],[x,.36,rear+.54],[x,.32,nose-.58],[x*.82,.37,nose]];
      const belt = [[r,.99,rear+.07],[x,.99,rear+.52],[x,.89,nose-.56],[x*.81,.76,nose]];
      for (let i=0; i<3; i++) {
        quad(paint,sill[i],sill[i+1],belt[i+1],belt[i]);
      }
      quad(dark,[x*1.001,.43,rear+.56],[x*1.001,.38,nose-.48],[x*1.001,.64,nose-.69],[x*1.001,.72,rear+.74]);
      face(accent,[[x*1.003,.40,rear+.57],[x*1.003,.79,rear+1.31],[x*1.003,.84,rear+1.7],[x*1.003,.43,rear+1.2]]);
      const topRear = [x*.69,roof,roofBack], topFront = [x*.67,roof*.97,.61];
      quad(paint,[r,.98,rearGlass],[x*.85,.9,1.31],topFront,topRear);
      quad('#223441',[x*.96,1.025,rearGlass+.19],[x*.86,.965,1.15],[x*.684,roof*.94,.56],[x*.715,roof*.965,roofBack+.05]);
      quad('#121b28',[x*.952,1.015,-.06],[x*.946,1.015,.05],[x*.687,roof*.964,.15],[x*.70,roof*.97,.04]);
      quad('#192634',[r,.99,rear+.12],[r,wing-.08,rear-.03],[r,wing+.03,rear+.34],[r,.99,rear+.38]);
    }
    quad(paint,[-width*.69,roof,roofBack],[width*.69,roof,roofBack],[width*.67,roof*.97,.61],[-width*.67,roof*.97,.61]);
    quad(dark,[-width*.25,roof+.004,roofBack],[width*.25,roof+.004,roofBack],[width*.21,roof*.97+.004,.61],[-width*.21,roof*.97+.004,.61]);
    quad('#415765',[-rearWidth*.88,1.006,rearGlass],[rearWidth*.88,1.006,rearGlass],
      [width*.65,roof*.985,roofBack+.012],[-width*.65,roof*.985,roofBack+.012]);
    quad(paint,[-rearWidth,.99,rear+.065],[rearWidth,.99,rear+.065],
      [rearWidth*.9,1.005,rearGlass],[-rearWidth*.9,1.005,rearGlass]);

    panel(paint,-rearWidth,rearWidth,.43,.99,rear);
    panel(dark,-rearWidth,rearWidth,.34,.56,rear-.014);
    panel('#131c23',-rearWidth*.69,rearWidth*.69,.27,.44,rear-.022);
    panel(accent,-rearWidth,rearWidth,.46,.495,rear-.028);
    for (const side of [-1,1]) {
      const p = (x,y) => [side*x,y,rear-.039];
      const tip = rearWidth*.96;
      const inner = lamp==='bar' ? .12 : rearWidth*.49;
      const edge = lamp==='boomerang' ? .96 : .915;
      const lower = lamp==='hook' ? .75 : .807;
      face('#702333',[p(inner,.90),p(tip,edge),p(tip,lower),p(inner,.81)]);
      face('#ff4652',[p(inner,.872),p(tip*.98,edge-.015),p(tip*.98,lower+.021),p(inner,.834)]);
      panel('#111b24',side*.79,side*.56,.33,.42,rear-.032);
    }
    panel('transparent',-.68,.68,.59,.80,rear-.045,[badge,dark,12]);
    panel('#f6f8ed',-.23,.23,.40,.55,rear-.053,[number,'#14202b',13]);

    quad('#171e29',[-rearWidth,wing,rear-.27],[rearWidth,wing,rear-.27],
      [rearWidth,wing+.06,rear+.23],[-rearWidth,wing+.06,rear+.23]);
    panel('#26323d',-rearWidth,rearWidth,wing-.07,wing+.005,rear-.27,[team,'#f0f5f6',6]);

    }
    if(config)return paintByDepth(ctx,angle,shapes);
    shapes.sort((a,b) => b.depth-a.depth);
    for (const shape of shapes) {
      const [first,...rest] = shape.points;
      if (shape.color !== 'transparent') {
        ctx.fillStyle = shape.color;
        ctx.beginPath();
        ctx.moveTo(first[0],first[1]);
        rest.forEach(point => ctx.lineTo(point[0],point[1]));
        ctx.closePath();
        ctx.fill();
      }
      if (shape.mark?.[0]) {
        const [label, color, size] = shape.mark;
        const x = (shape.points[0][0]+shape.points[2][0])/2;
        const y = (shape.points[0][1]+shape.points[2][1])/2;
        ctx.fillStyle = color;
        ctx.font = `bold ${size}px system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label,x,y);
      }
    }
  }

  // Sorting whole panels lets bodywork cover the bumper, so sprites resolve depth per pixel.
  // Three samples in each direction smooth the edges.
  function paintByDepth(ctx,angle,shapes){
    const n=3,w=320*n,h=200*n,near=new Float32Array(w*h),color=new Uint32Array(w*h);
    for(const shape of shapes){
      const rgb=parseInt(shape.color.slice(1),16)+1;
      const p=shape.points.map(([x,y,d])=>[x*n,y*n,1/(1+d*.10)]);
      for(let i=2;i<p.length;i++){
        const a=p[0],b=p[i-1],c=p[i],area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
        if(Math.abs(area)<1e-6)continue;
        const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0])));
        const y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1])));
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const px=x+.5-a[0],py=y+.5-a[1];
          const v=(px*(c[1]-a[1])-py*(c[0]-a[0]))/area,u=((b[0]-a[0])*py-(b[1]-a[1])*px)/area;
          if(v<0||u<0||u+v>1)continue;
          // Later panels win a tie, which keeps stripes and trim on top of the paint they lie on.
          const at=y*w+x,depth=a[2]+(b[2]-a[2])*v+(c[2]-a[2])*u;
          if(depth>near[at]-.0003){near[at]=Math.max(near[at],depth);color[at]=rgb;}
        }
      }
    }
    const image=ctx.createImageData(320,200);
    for(let y=0;y<200;y++)for(let x=0;x<320;x++){
      let r=0,g=0,b=0,hits=0;
      for(let j=0;j<n;j++)for(let i=0;i<n;i++){
        const c=color[(y*n+j)*w+x*n+i];
        if(!c)continue;
        hits++;r+=c-1>>16&255;g+=c-1>>8&255;b+=c-1&255;
      }
      if(!hits)continue;
      const at=(y*320+x)*4;
      image.data[at]=r/hits;image.data[at+1]=g/hits;image.data[at+2]=b/hits;image.data[at+3]=255*hits/(n*n);
    }
    ctx.putImageData(image,Math.round((angle+24)/6)*320,0);
  }

  if (asGeometry) return entries.map(entry => renderFrame(null, 0, entry));

  return entries.map(entry => {
    const atlas = document.createElement('canvas');
    atlas.width = 320 * 9;
    atlas.height = 200;
    const ctx = atlas.getContext('2d');
    for (let frame = 0; frame < 9; frame++) {
      ctx.setTransform(1,0,0,1,frame * 320,0);
      renderFrame(ctx,frame * 6 - 24,entry);
    }
    return atlas;
  });
};
