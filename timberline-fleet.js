// The safety fleet (task 32): the generic "Timberline Rally Rescue" 4x4, the "00" safety car and the marshals' 4x4s,
// all original designs built from boxes like the recovery truck, plus the block lettering on their sides. Each
// vehicle comes with separate wheels, two light-bar banks that flash in turn, and lit lamp lenses.
// Coordinates: x to the right, y up, z forward, metres, ground at y = 0.

/** 3×5 block letters, top row first. */
const FONT = {
  A: ['010', '101', '111', '101', '101'],
  B: ['110', '101', '110', '101', '110'],
  C: ['111', '100', '100', '100', '111'],
  E: ['111', '100', '110', '100', '111'],
  F: ['111', '100', '110', '100', '100'],
  H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '111', '101', '101'],
  N: ['101', '111', '111', '111', '101'],
  O: ['111', '101', '101', '101', '111'],
  R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'],
  Y: ['101', '101', '010', '010', '010'],
  0: ['111', '101', '101', '101', '111'],
  ' ': ['000', '000', '000', '000', '000']
};

/** How wide a line of block letters is, in pixels. @param {string} text */
export const textWidth = text => text.length * 4 - 1;

/**
 * Block letters on a flat face. `along` runs with the text and `up` up the letters; the face looks along
 * along × up's outward side, so the text reads left to right from outside.
 * @param {(out: number[], a: number[], b: number[], c: number[], d: number[], color: number[]) => void} quad
 * @param {number[]} out @param {string} text
 * @param {number[]} centre middle of the line @param {number[]} along @param {number[]} up
 * @param {number} pixel size of one pixel in metres @param {number[]} color
 */
export function letters(quad, out, text, centre, along, up, pixel, color) {
  const width = textWidth(text) * pixel,
    at = (u, v) => centre.map((c, i) => c + along[i] * (u - width / 2) + up[i] * (v - 2.5 * pixel));
  [...text.toUpperCase()].forEach((ch, n) => {
    const glyph = FONT[ch] ?? FONT[' '];
    for (let row = 0; row < 5; row++)
      for (let col = 0; col < 3; col++) {
        if (glyph[row][col] !== '1') continue;
        const u = (n * 4 + col) * pixel,
          v = (4 - row) * pixel;
        quad(out, at(u, v), at(u, v + pixel), at(u + pixel, v + pixel), at(u + pixel, v), color);
      }
  });
}

export function createFleetMeshes({ mesh, quad, rgb }) {
  // Lamps are drawn at full strength in their own hue: the brightest channel at 1, so colours never wash out.
  const lit = hex => {
    const c = rgb(hex),
      k = 1 / Math.max(...c, 1e-3);
    return c.map(v => v * k);
  };
  const dark = rgb('#20272e'),
    rubber = rgb('#14191e'),
    glass = rgb('#2c4452'),
    chrome = rgb('#9aa6ae'),
    lensOff = rgb('#5a6268'),
    white = rgb('#e9eef0');

  function box(out, [x, y, z], [w, h, d], color) {
    const p = [
      [x - w / 2, y - h / 2, z - d / 2],
      [x + w / 2, y - h / 2, z - d / 2],
      [x + w / 2, y + h / 2, z - d / 2],
      [x - w / 2, y + h / 2, z - d / 2],
      [x - w / 2, y - h / 2, z + d / 2],
      [x + w / 2, y - h / 2, z + d / 2],
      [x + w / 2, y + h / 2, z + d / 2],
      [x - w / 2, y + h / 2, z + d / 2]
    ];
    for (const f of [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [3, 7, 6, 2],
      [0, 1, 5, 4]
    ])
      quad(out, p[f[0]], p[f[1]], p[f[2]], p[f[3]], color);
  }
  // A sloped panel (windscreen, bonnet) from its four corners, both sides drawn.
  const panel = (out, a, b, c, d, color) => {
    quad(out, a, b, c, d, color);
    quad(out, d, c, b, a, color);
  };
  /** The same text on both flanks, reading from outside. */
  const flanks = (out, text, x, y, z, pixel, color) => {
    letters(quad, out, text, [x + 0.004, y, z], [0, 0, 1], [0, 1, 0], pixel, color);
    letters(quad, out, text, [-x - 0.004, y, z], [0, 0, -1], [0, 1, 0], pixel, color);
  };

  /** A wheel round its axle (x), or added to `out` at a hub position. */
  function wheel(radius, width, out = [], [hx, hy, hz] = [0, 0, 0]) {
    const rim = radius * 0.58,
      p = (i, r, side) => [hx + side * width * 0.5, hy + Math.sin((i * Math.PI) / 8) * r, hz + Math.cos((i * Math.PI) / 8) * r];
    for (let i = 0; i < 16; i++) {
      quad(out, p(i, radius, -1), p(i + 1, radius, -1), p(i + 1, radius, 1), p(i, radius, 1), i % 2 ? rubber : rgb('#1c2228'));
      for (const side of [-1, 1]) {
        quad(out, p(i, radius, side), p(i + 1, radius, side), p(i + 1, rim, side), p(i, rim, side), dark);
        quad(out, p(i, rim, side), p(i + 1, rim, side), p(i + 1, 0, side), p(i, 0, side), i % 4 < 2 ? chrome : rgb('#66737c'));
      }
    }
    return out;
  }

  /**
   * One vehicle: a body on a ladder of boxes, a glasshouse, lamps, a light bar and lettering.
   * @param {{ length: number, width: number, sill: number, roof: number, cab: [number, number],
   *   paint: number[], trim: number[], bar: [string, string], stripe?: number[], tub?: boolean, back?: number[], barAt?: number,
   *   rearGlass?: boolean }} spec
   */
  function vehicle(spec) {
    const body = [],
      barA = [],
      barB = [],
      head = [],
      tail = [],
      brake = [];
    const { length: L, width: W, sill, roof, cab, paint, trim } = spec;
    const half = L / 2,
      w = W / 2;
    // Chassis, sills and bumpers.
    box(body, [0, sill + 0.05, 0], [W * 0.82, 0.18, L * 0.92], dark);
    box(body, [0, sill + 0.36, 0], [W, 0.46, L - 0.1], paint);
    box(body, [0, sill + 0.16, half - 0.06], [W * 1.02, 0.24, 0.16], trim);
    box(body, [0, sill + 0.16, -half + 0.06], [W * 1.02, 0.24, 0.16], trim);
    if (spec.stripe) for (const side of [-1, 1]) box(body, [side * (w + 0.002), sill + 0.3, 0], [0.006, 0.1, L - 0.4], spec.stripe);
    // Wheel arches and mud flaps.
    for (const z of [half - 0.95, -half + 0.95])
      for (const side of [-1, 1]) {
        box(body, [side * (w + 0.02), sill + 0.42, z], [0.06, 0.1, 1.02], trim);
        box(body, [side * (w - 0.12), sill - 0.08, z - 0.55], [0.22, 0.3, 0.02], rubber);
      }
    // Bonnet slopes down to the grille; the cab stands between cab[0] and cab[1].
    const top = sill + 0.59,
      [c0, c1] = cab;
    box(body, [0, top + 0.04, (c1 + half) / 2], [W - 0.04, 0.08, half - c1], paint);
    box(body, [0, sill + 0.4, half + 0.005], [W * 0.56, 0.24, 0.02], dark);
    // The glasshouse: pillars, glass and roof.
    const glassTop = roof - 0.08,
      screen = 0.42;
    panel(
      body,
      [-w + 0.07, top + 0.08, c1],
      [-w + 0.12, glassTop, c1 - screen],
      [w - 0.12, glassTop, c1 - screen],
      [w - 0.07, top + 0.08, c1],
      glass
    );
    // Doors are painted up to the beltline; glass only above it.
    const belt = top + 0.34,
      cabMid = (c0 + c1 - screen) / 2,
      cabLong = c1 - screen - c0;
    box(body, [0, (belt + glassTop) / 2, c0], [W - 0.12, glassTop - belt, 0.04], glass);
    box(body, [0, (top + belt) / 2, c0], [W - 0.06, belt - top, 0.05], paint);
    for (const side of [-1, 1]) {
      box(body, [side * (w - 0.03), (top + belt) / 2, cabMid + screen / 2], [0.06, belt - top, cabLong + screen], paint);
      box(body, [side * (w - 0.05), (belt + glassTop) / 2 + 0.02, cabMid], [0.03, glassTop - belt - 0.04, cabLong - 0.1], glass);
      box(body, [side * (w - 0.06), (belt + glassTop) / 2 + 0.02, cabMid], [0.05, glassTop - belt, 0.08], paint);
      box(body, [side * (w + 0.002), belt - 0.16, cabMid + 0.2], [0.006, 0.03, 0.18], dark);
      box(body, [side * (w + 0.12), top + 0.18, c1 - 0.1], [0.16, 0.12, 0.06], dark);
    }
    box(body, [0, roof - 0.04, (c0 + c1 - screen) / 2], [W - 0.1, 0.08, c1 - screen - c0 + 0.06], paint);
    // Behind the cab: a closed body (rescue, safety estate) or a load tub.
    if (spec.tub) {
      box(body, [0, top + 0.18, (c0 - half) / 2], [W - 0.04, 0.36, c0 + half - 0.06], paint);
      box(body, [0, top + 0.02, (c0 - half) / 2], [W - 0.2, 0.03, c0 + half - 0.2], dark);
    } else {
      box(body, [0, (top + roof) / 2, (c0 - half) / 2 + 0.06], [W - 0.06, roof - top, c0 + half - 0.12], spec.back ?? paint);
      if (spec.rearGlass !== false) box(body, [0, (top + roof) / 2 + 0.1, -half + 0.03], [W * 0.7, (roof - top) * 0.5, 0.02], glass);
      else box(body, [0, (top + roof) / 2, -half + 0.03], [0.01, roof - top - 0.1, 0.02], dark);
    }
    // Lamps: lenses drawn dull in the body and bright in their own meshes.
    for (const side of [-1, 1]) {
      box(body, [side * (w - 0.24), sill + 0.5, half - 0.04], [0.3, 0.13, 0.04], lensOff);
      box(head, [side * (w - 0.24), sill + 0.5, half - 0.02], [0.27, 0.11, 0.02], lit('#fff6d8'));
      box(body, [side * (w - 0.1), sill + 0.5, -half + 0.04], [0.14, 0.22, 0.04], rgb('#6e1f22'));
      box(tail, [side * (w - 0.1), sill + 0.5, -half + 0.02], [0.12, 0.2, 0.02], lit('#ff3828'));
      box(brake, [side * (w - 0.1), sill + 0.5, -half + 0.015], [0.12, 0.2, 0.02], lit('#ff2a1e'));
    }
    // Light bar on the roof: two banks of lenses that flash in turn.
    const barZ = spec.barAt ?? (c0 + c1 - screen) / 2 + 0.25;
    box(body, [0, roof + 0.05, barZ], [W * 0.72, 0.08, 0.24], dark);
    for (let i = 0; i < 4; i++) {
      const x = (-1.5 + i) * W * 0.17,
        left = i < 2;
      box(body, [x, roof + 0.14, barZ], [W * 0.15, 0.1, 0.2], lensOff);
      box(left ? barA : barB, [x, roof + 0.145, barZ], [W * 0.155, 0.105, 0.205], lit(left ? spec.bar[0] : spec.bar[1]));
    }
    const axles = [half - 0.95, -half + 0.95];
    return { body, barA, barB, head, tail, brake, wheels: axles.flatMap(z => [-1, 1].map(s => [s * (w - 0.08), z])) };
  }

  const done = (v, radius, width, extras) => {
    extras?.(v.body);
    // Parked copies never move: body and wheels in one mesh, so each costs two draws (with its beacons).
    const parked = [...v.body];
    for (const [x, z] of v.wheels) wheel(radius, width, parked, [x, radius, z]);
    return {
      body: mesh(v.body),
      parked: mesh(parked),
      barA: mesh(v.barA),
      barB: mesh(v.barB),
      head: mesh(v.head),
      tail: mesh(v.tail),
      brake: mesh(v.brake),
      wheel: mesh(wheel(radius, width)),
      wheels: v.wheels,
      radius
    };
  };

  // Rescue: a crew-cab 4x4 with a closed rear body, red and white, blue lights.
  const red = rgb('#c62a24');
  const rescueSpec = vehicle({
    length: 5.3,
    width: 1.9,
    sill: 0.42,
    roof: 2.02,
    cab: [0.15, 1.45],
    paint: white,
    back: white,
    trim: rgb('#2a3036'),
    stripe: red,
    bar: ['#2a6cff', '#ff2f2a'],
    barAt: 0.75,
    rearGlass: false
  });
  const rescueCar = done(rescueSpec, 0.39, 0.27, out => {
    flanks(out, 'RESCUE', 0.95, 1.45, -1.25, 0.055, red);
    flanks(out, 'TIMBERLINE RALLY', 0.95, 0.9, -1.2, 0.03, rgb('#1d3e7a'));
    letters(quad, out, 'RESCUE', [0, 1.5, -2.655], [1, 0, 0], [0, 1, 0], 0.05, red);
    // Rear step and roof rails.
    box(out, [0, 0.4, -2.75], [1.2, 0.06, 0.25], rgb('#3a4148'));
    for (const side of [-1, 1]) box(out, [side * 0.78, 2.07, -1.2], [0.04, 0.05, 2.4], chrome);
  });

  // "00": a fast estate, white with a blue and yellow block stripe, amber and white lights.
  const yellow = rgb('#f3c614'),
    blue = rgb('#1f4ea6');
  const safetySpec = vehicle({
    length: 4.6,
    width: 1.84,
    sill: 0.24,
    roof: 1.46,
    cab: [-0.9, 1.15],
    paint: white,
    trim: rgb('#1b2026'),
    bar: ['#ffae1a', '#f4fbff'],
    barAt: -0.1
  });
  const safetyCar = done(safetySpec, 0.33, 0.24, out => {
    for (let i = 0; i < 11; i++)
      for (const side of [-1, 1]) {
        const z = -2.0 + i * 0.38;
        box(out, [side * 0.925, 0.52, z], [0.006, 0.14, 0.38], i % 2 ? yellow : blue);
        box(out, [side * 0.925, 0.38, z], [0.006, 0.14, 0.38], i % 2 ? blue : yellow);
      }
    flanks(out, '00', 0.93, 0.82, 0.15, 0.07, rgb('#141a20'));
    letters(quad, out, '00', [0, 0.92, 1.85], [-1, 0, 0], [0, 0, -1], 0.08, rgb('#141a20'));
    letters(quad, out, 'SAFETY', [0, 0.72, -2.315], [1, 0, 0], [0, 1, 0], 0.04, blue);
    box(out, [0, 1.42, -2.0], [1.4, 0.04, 0.26], rgb('#1b2026'));
  });

  // Marshal: a short two-door 4x4 with a load tub, hi-vis orange, amber beacons.
  const orange = rgb('#ef7d1a');
  const marshalSpec = vehicle({
    length: 4.3,
    width: 1.8,
    sill: 0.44,
    roof: 1.92,
    cab: [-0.25, 1.05],
    paint: orange,
    trim: rgb('#23292f'),
    stripe: rgb('#dfe74a'),
    bar: ['#ffb01c', '#ffcf3a'],
    barAt: 0.35,
    tub: true
  });
  const marshalCar = done(marshalSpec, 0.38, 0.26, out => {
    flanks(out, 'MARSHAL', 0.9, 1.19, 0.4, 0.045, rgb('#141a20'));
    // Bull bar and a spare wheel in the tub.
    box(out, [0, 0.95, 2.22], [1.3, 0.06, 0.06], chrome);
    for (const side of [-1, 1]) box(out, [side * 0.5, 0.78, 2.22], [0.06, 0.4, 0.06], chrome);
    box(out, [0, 1.35, -1.4], [0.7, 0.24, 0.7], rubber);
  });

  return { rescueCar, safetyCar, marshalCar };
}

/**
 * Recovery truck extras: outrigger legs that drop at the rear of the deck while it winches, two rear work
 * lamps on the headboard and the "TIMBERLINE RALLY RESCUE" lettering.
 */
export function createTruckExtras({ mesh, quad, rgb }) {
  const metal = rgb('#6f7f8a'),
    dark = rgb('#242d37'),
    lime = rgb('#d7f740'),
    white = rgb('#f2f5f0'),
    beam = [],
    leg = [],
    lampHead = [],
    lampLit = [],
    marks = [];
  const box = (out, [x, y, z], [w, h, d], color) => {
    const p = [
      [x - w / 2, y - h / 2, z - d / 2],
      [x + w / 2, y - h / 2, z - d / 2],
      [x + w / 2, y + h / 2, z - d / 2],
      [x - w / 2, y + h / 2, z - d / 2],
      [x - w / 2, y - h / 2, z + d / 2],
      [x + w / 2, y - h / 2, z + d / 2],
      [x + w / 2, y + h / 2, z + d / 2],
      [x - w / 2, y + h / 2, z + d / 2]
    ];
    for (const f of [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [3, 7, 6, 2],
      [0, 1, 5, 4]
    ])
      quad(out, p[f[0]], p[f[1]], p[f[2]], p[f[3]], color);
  };
  // A beam that slides out sideways (its inner end at x = 0, reaching +x), and a leg that hangs from its tip.
  box(beam, [0.36, 0, 0], [0.72, 0.13, 0.15], dark);
  for (let i = 0; i < 4; i++) box(beam, [0.12 + i * 0.17, 0.068, 0], [0.08, 0.004, 0.152], i % 2 ? lime : dark);
  box(leg, [0, -0.4, 0], [0.1, 0.8, 0.1], metal);
  box(leg, [0, -0.81, 0], [0.34, 0.04, 0.34], dark);
  // Work lamps face backwards over the deck from the top of the headboard.
  for (const side of [-1, 1]) {
    box(lampHead, [side * 0.62, 2.28, 1.42], [0.22, 0.17, 0.14], dark);
    box(
      lampLit,
      [side * 0.62, 2.28, 1.345],
      [0.18, 0.13, 0.01],
      rgb('#fffbe8').map(v => Math.min(1, v * 1.2))
    );
  }
  // Lettering: the cab doors and the deck's side rails.
  for (const side of [-1, 1]) {
    const along = [0, 0, side],
      upv = [0, 1, 0];
    letters(quad, marks, 'RESCUE', [side * 1.093, 1.37, 2.43], along, upv, 0.05, white);
    letters(quad, marks, 'TIMBERLINE RALLY RESCUE', [side * 1.17, 0.71, -0.92], along, upv, 0.038, lime);
  }
  return { beam: mesh(beam), leg: mesh(leg), lampHead: mesh(lampHead), lampLit: mesh(lampLit), marks: mesh(marks) };
}
