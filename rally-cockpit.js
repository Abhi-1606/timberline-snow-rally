// Cabin and driver share the car's local axes: +X right, +Y up, +Z forward.
export const createRallyCockpit = function ({ mesh, triangle, quad, rgb }, variant = 0) {
  const cabin = [],
    body = [],
    helmet = [],
    wheel = [],
    arm = [],
    glove = [],
    shifter = [],
    brakeLever = [],
    mirrors = [],
    pedal = [],
    wiper = [],
    rpmLamp = [],
    warning = [],
    amberLamp = [];
  const charcoal = rgb('#202730'),
    carbon = rgb(['#353e49', '#233e52', '#4b303b', '#344836'][variant]),
    steel = rgb('#8694a0');
  const suit = rgb('#254966'),
    fabric = rgb('#17354d'),
    harness = rgb(['#d74131', '#47c8ea', '#ff6946', '#dbbf46'][variant]);
  const rubber = rgb('#2c3540'),
    seam = rgb('#8cb0c2'),
    ivory = rgb('#d2e0df');
  const led = ['#58b8ed', '#37d3ac', '#ffdb4c', '#ef6f46'].map(rgb);

  function box(out, [x, y, z], [w, h, d], paint) {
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
    for (const face of [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [3, 7, 6, 2],
      [0, 1, 5, 4]
    ]) {
      quad(out, ...face.map(i => p[i]), paint);
    }
  }

  function oval(out, [x, y, z], [rx, ry, rz], paint, bands = 8, sides = 12, visor = false) {
    const p = (j, i) => {
      const a = (Math.PI * j) / bands;
      const b = (2 * Math.PI * i) / sides;
      return [x + rx * Math.sin(a) * Math.sin(b), y + ry * Math.cos(a), z + rz * Math.sin(a) * Math.cos(b)];
    };
    for (let j = 0; j < bands; j++)
      for (let i = 0; i < sides; i++) {
        const tint = visor && j >= 3 && j <= 4 && (i < 3 || i >= sides - 3) ? (j === 3 ? rgb('#497489') : rgb('#172c3d')) : paint;
        quad(out, p(j, i), p(j + 1, i), p(j + 1, i + 1), p(j, i + 1), tint);
      }
  }

  function tube(out, a, b, radius, paint) {
    const d = b.map((v, i) => v - a[i]);
    const magnitude = Math.hypot(...d);
    const direction = d.map(v => v / magnitude);
    const axis = Math.abs(direction[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0];
    const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    let right = cross(direction, axis);
    const norm = Math.hypot(...right);
    right = right.map(v => v / norm);
    const up = cross(direction, right);
    const point = (v, i) => {
      const angle = (i * Math.PI) / 4;
      return v.map((n, j) => n + radius * (right[j] * Math.cos(angle) + up[j] * Math.sin(angle)));
    };
    for (let i = 0; i < 8; i++) quad(out, point(a, i), point(a, i + 1), point(b, i + 1), point(b, i), paint);
  }

  // Solid lower floor, closed footwell firewall, and center transmission tunnel.
  box(cabin, [0, 0.43, -0.24], [1.82, 0.07, 2.36], charcoal);
  box(cabin, [0, 0.74, 0.99], [1.78, 0.72, 0.1], rgb('#151c23'));
  box(cabin, [0, 0.64, 0.3], [0.26, 0.28, 1.44], carbon);
  box(cabin, [0, 0.82, 0.77], [1.74, 0.48, 0.48], charcoal);
  // Sculpted upper dash deck with recessed anti-glare cowl and vent ribs.
  quad(cabin, [-0.87, 1.09, 0.52], [0.87, 1.09, 0.52], [0.88, 1.142, 1.02], [-0.88, 1.142, 1.02], carbon);
  box(cabin, [0, 1.093, 0.518], [1.74, 0.018, 0.024], charcoal);
  for (const x of [-0.66, -0.58, -0.05, 0.03, 0.42, 0.5, 0.58]) {
    box(cabin, [x, 1.124, 0.81], [0.052, 0.008, 0.09], charcoal);
  }
  quad(cabin, [-0.87, 0.91, 1.02], [0.87, 0.91, 1.02], [0.72, 0.78, 2.02], [-0.72, 0.78, 2.02], rgb('#7c9daa'));
  // Hooded digital instrument binnacle aligned cleanly over the steering wheel.
  box(cabin, [-0.39, 1.142, 0.585], [0.385, 0.138, 0.125], charcoal);
  box(cabin, [-0.39, 1.217, 0.555], [0.41, 0.022, 0.19], carbon);
  box(cabin, [-0.585, 1.152, 0.55], [0.02, 0.118, 0.15], carbon);
  box(cabin, [-0.195, 1.152, 0.55], [0.02, 0.118, 0.15], carbon);
  box(cabin, [-0.39, 1.141, 0.518], [0.34, 0.106, 0.009], rgb('#122230'));
  for (let i = 0; i < 10; i++) box(cabin, [-0.51 + i * 0.026, 1.181, 0.511], [0.017, 0.011, 0.006], led[Math.floor(i / 3)]);
  // Steering column shroud linking the wheel hub smoothly into the dashboard.
  box(cabin, [-0.39, 0.995, 0.39], [0.165, 0.12, 0.33], charcoal);
  tube(cabin, [-0.39, 0.965, 0.235], [-0.39, 1.015, 0.51], 0.046, carbon);
  tube(cabin, [-0.465, 0.995, 0.31], [-0.585, 1.02, 0.3], 0.01, rubber);
  tube(cabin, [-0.315, 0.995, 0.31], [-0.195, 1.02, 0.3], 0.01, rubber);
  // Angled center rally console with compact recessed switch bank & intercom strip.
  box(cabin, [0.135, 1.045, 0.535], [0.295, 0.21, 0.135], carbon);
  box(cabin, [0.135, 1.154, 0.552], [0.315, 0.018, 0.16], charcoal);
  box(cabin, [0.135, 1.116, 0.464], [0.248, 0.056, 0.01], rgb('#0f2c3d'));
  box(cabin, [0.135, 1.116, 0.46], [0.196, 0.008, 0.006], seam);
  box(cabin, [0.135, 1.032, 0.463], [0.248, 0.092, 0.01], charcoal);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 2; j++) {
      box(cabin, [0.054 + i * 0.054, 1.052 - j * 0.032, 0.455], [0.024, 0.014, 0.012], led[(i + j) % 4]);
    }
  for (let i = 0; i < 3; i++) box(cabin, [0.08 + i * 0.055, 1.001, 0.455], [0.013, 0.02, 0.014], steel);
  // Switch panel low on the console: six toggles (ignition, fuel pump, fans, lights, wipers, demister) behind a guard,
  // and the red engine kill switch under its flip cover.
  box(cabin, [0.135, 0.945, 0.468], [0.27, 0.06, 0.012], charcoal);
  box(cabin, [0.135, 0.977, 0.474], [0.27, 0.006, 0.026], steel);
  for (let i = 0; i < 6; i++) {
    const x = 0.02 + i * 0.036;
    box(cabin, [x, 0.94, 0.461], [0.016, 0.022, 0.004], rubber);
    tube(cabin, [x, 0.94, 0.459], [x, 0.952, 0.43], 0.0035, steel);
    box(cabin, [x, 0.918, 0.461], [0.022, 0.006, 0.002], led[i % 4]);
  }
  box(cabin, [0.255, 0.945, 0.458], [0.028, 0.034, 0.012], rgb('#c8231b'));
  box(cabin, [0.255, 0.962, 0.447], [0.032, 0.004, 0.03], rgb('#e8ecef'));
  for (const side of [-1, 1]) {
    const x = side * 0.85;
    box(cabin, [x, 0.76, 0.02], [0.094, 0.62, 1.98], carbon);
    box(cabin, [x * 0.962, 0.86, -0.24], [0.052, 0.117, 0.78], charcoal);
    tube(cabin, [x * 0.917, 0.914, -0.39], [x * 0.917, 0.918, -0.18], 0.014, steel);
    for (let i = 0; i < 6; i++) box(cabin, [x * 0.945, 0.874, -0.5 + i * 0.09], [0.008, 0.009, 0.042], seam);
    tube(cabin, [x, 0.94, 0.55], [x * 0.78, 1.62, 0.22], 0.041, steel);
    tube(cabin, [x * 0.78, 1.62, 0.22], [x * 0.82, 1.61, -1.07], 0.036, steel);
    tube(cabin, [x * 0.82, 1.61, -1.07], [x, 0.51, -1.19], 0.041, steel);
    tube(cabin, [x, 0.61, -1.07], [x, 0.83, 0.5], 0.037, steel);
    tube(cabin, [x, 0.88, -0.91], [x, 0.58, 0.42], 0.027, carbon);
    // Triangular door sail panel joining the A-pillar base to the side mirror.
    quad(cabin, [side * 0.83, 1.02, 0.52], [side * 0.88, 1.02, 0.76], [side * 0.81, 1.22, 0.62], [side * 0.84, 1.21, 0.5], charcoal);
    const seat = side * 0.4;
    box(cabin, [seat, 0.54, -0.69], [0.49, 0.11, 0.52], rubber);
    box(cabin, [seat, 0.88, -0.93], [0.42, 0.65, 0.12], charcoal);
    box(cabin, [seat, 1.19, -0.88], [0.48, 0.18, 0.16], rubber);
    box(cabin, [seat - 0.23, 0.67, -0.68], [0.074, 0.19, 0.43], rubber);
    box(cabin, [seat + 0.23, 0.67, -0.68], [0.074, 0.19, 0.43], rubber);
  }
  tube(cabin, [-0.67, 1.62, 0.22], [0.67, 1.62, 0.22], 0.037, steel);
  tube(cabin, [-0.7, 1.6, -1.07], [0.7, 1.6, -1.07], 0.039, steel);
  // Subtle roof headliner and tinted top windshield sunstrip flush between the A-pillars.
  box(cabin, [0, 1.665, -0.47], [1.49, 0.043, 1.42], charcoal);
  quad(cabin, [-0.82, 1.615, 0.25], [0.82, 1.615, 0.25], [0.85, 1.56, 0.3], [-0.85, 1.56, 0.3], rgb('#171e26'));
  box(cabin, [0, 1.628, 0.225], [1.56, 0.058, 0.08], carbon);
  box(pedal, [0, 0.018, 0], [0.074, 0.135, 0.031], steel);
  for (let i = 0; i < 4; i++) box(pedal, [0, -0.023 + i * 0.028, -0.018], [0.052, 0.01, 0.008], rubber);
  tube(pedal, [0, -0.074, 0], [0, -0.108, 0.17], 0.012, charcoal);
  tube(wiper, [0, 0, 0], [0.31, 0.014, 0.005], 0.009, charcoal);
  tube(wiper, [0.058, 0.012, -0.006], [0.57, 0.036, -0.006], 0.01, rubber);
  box(rpmLamp, [0, 0, 0], [0.014, 0.007, 0.004], rgb('#d8ff56'));
  box(warning, [0, 0, 0], [0.02, 0.013, 0.005], rgb('#ff4a35'));
  box(amberLamp, [0, 0, 0], [0.02, 0.013, 0.005], rgb('#ffb21e'));
  // Unlit lenses for the four damage lights (engine, brakes, tyres, glass), so they read as lamps when off.
  for (let i = 0; i < 4; i++) box(cabin, [-0.29 + i * 0.03, 1.158, 0.505], [0.021, 0.014, 0.004], rgb('#3a2a24'));
  function mirror(x, y, z, w, h, left, right, depth = 0.03) {
    box(cabin, [x, y, z + depth * 0.12], [w + 0.022, h + 0.02, depth], charcoal);
    box(cabin, [x, y, z - depth * 0.32], [w + 0.01, h + 0.008, 0.006], rubber);
    const faceZ = z - depth * 0.46;
    const data = [
      [x - w / 2, y - h / 2, faceZ, right, 0],
      [x + w / 2, y - h / 2, faceZ, left, 0],
      [x + w / 2, y + h / 2, faceZ, left, 1],
      [x - w / 2, y + h / 2, faceZ, right, 1]
    ];
    for (const i of [0, 1, 2, 0, 2, 3]) mirrors.push(...data[i], 0);
  }
  // Rearview mirror stem mounts cleanly behind the housing into the roof header.
  tube(cabin, [-0.01, 1.625, 0.485], [-0.01, 1.462, 0.485], 0.01, steel);
  box(cabin, [-0.01, 1.46, 0.485], [0.052, 0.03, 0.024], charcoal);
  mirror(-0.01, 1.448, 0.468, 0.268, 0.076, 0.16, 0.84, 0.03);
  // Outboard door-mounted rally wing mirrors anchored into the A-pillar sail panels.
  for (const [side, left, right] of [
    [-1, 0.01, 0.38],
    [1, 0.62, 0.99]
  ]) {
    tube(cabin, [side * 0.83, 1.115, 0.6], [side * 0.905, 1.148, 0.63], 0.018, charcoal);
    mirror(side * 0.925, 1.158, 0.635, 0.156, 0.086, left, right, 0.038);
  }

  const offset = [0, -0.015, 0.025, 0.035][variant];
  const selector = [-0.038 + offset, 0.835, 0.116];
  const brakePivot = [0.134 + offset, 0.846, 0.129];
  box(cabin, [selector[0], 0.762, 0.13], [0.26, 0.125, 0.3], carbon);
  box(cabin, [selector[0], 0.826, 0.13], [0.23, 0.015, 0.275], steel);
  box(cabin, [selector[0], 0.837, 0.13], [0.193, 0.012, 0.183], charcoal);
  // A gated plate and stitched boot around the lever's pivot.
  for (const x of [-0.053, 0, 0.053]) {
    box(cabin, [selector[0] + x, 0.844, 0.13], [0.009, 0.006, 0.142], rubber);
    box(cabin, [selector[0] + x, 0.847, 0.13], [0.004, 0.005, 0.123], steel);
  }
  box(cabin, [selector[0], 0.847, 0.121], [0.123, 0.006, 0.009], steel);
  oval(cabin, [selector[0], 0.841, 0.115], [0.056, 0.032, 0.046], rubber, 4, 10);
  for (const x of [-1, 1])
    for (let j = 0; j < 6; j++) box(cabin, [selector[0] + x * 0.113, 0.842, 0.021 + j * 0.038], [0.005, 0.004, 0.021], seam);
  tube(shifter, [0, 0, 0], [0, 0.2, 0], 0.013, steel);
  oval(shifter, [0, 0.207, 0], [0.04, 0.038, 0.039], charcoal, 7, 13);
  box(shifter, [0, 0.202, -0.037], [0.038, 0.013, 0.004], seam);
  box(cabin, [brakePivot[0], 0.802, brakePivot[2]], [0.122, 0.082, 0.21], carbon);
  oval(cabin, brakePivot, [0.064, 0.045, 0.071], steel, 5, 10);
  tube(brakeLever, [0, 0, 0], [0, 0, 0.253], 0.017, steel);
  box(brakeLever, [0, 0.003, 0.248], [0.064, 0.053, 0.141], rubber);
  for (let i = 0; i < 6; i++) box(brakeLever, [0, 0.028, 0.188 + i * 0.022], [0.058, 0.004, 0.003], seam);
  box(brakeLever, [0, -0.003, 0.325], [0.024, 0.027, 0.024], rgb('#f6bb55'));

  if (variant === 1) {
    tube(cabin, [-0.66, 1.61, -1.02], [0.57, 0.63, -1.16], 0.038, steel);
    box(cabin, [0.45, 1.033, 0.55], [0.36, 0.19, 0.25], carbon);
  }
  if (variant === 2) {
    oval(cabin, [0.43, 1.082, 0.55], [0.25, 0.12, 0.155], charcoal, 5, 12);
    box(cabin, [0.44, 1.095, 0.39], [0.31, 0.078, 0.03], carbon);
    tube(cabin, [0.15, 0.72, -0.52], [0.15, 1.038, -0.37], 0.029, steel);
  }
  if (variant === 3) {
    tube(cabin, [0.73, 1.04, 0.32], [0.73, 1.39, 0.37], 0.037, steel);
    box(cabin, [0.51, 1.13, 0.59], [0.34, 0.19, 0.2], charcoal);
    box(cabin, [0.51, 1.15, 0.48], [0.24, 0.076, 0.023], rgb('#758b60'));
  }

  // Driver's padded suit, lap, boots, shoulder belts and separate full-face helmet.
  oval(body, [-0.4, 0.89, -0.72], [0.228, 0.278, 0.142], suit);
  oval(body, [-0.4, 0.66, -0.64], [0.204, 0.115, 0.189], fabric);
  for (const side of [-1, 1]) {
    const x = -0.4 + side * 0.123;
    oval(body, [x, 0.63, -0.38], [0.097, 0.107, 0.26], suit);
    oval(body, [x, 0.54, -0.045], [0.08, 0.091, 0.2], fabric);
    oval(body, [x, 0.483, 0.134], [0.074, 0.061, 0.125], rubber);
    tube(body, [x, 1.098, -0.69], [x, 0.91, -0.581], 0.026, harness);
    tube(body, [x, 0.91, -0.581], [-0.4 + side * 0.058, 0.71, -0.531], 0.024, harness);
  }
  box(body, [-0.4, 0.718, -0.461], [0.105, 0.056, 0.032], steel);
  oval(body, [-0.4, 1.142, -0.62], [0.107, 0.092, 0.087], rubber, 6, 10);
  oval(helmet, [0, 0, 0], [0.13, 0.153, 0.142], ivory, 10, 20, true);
  oval(helmet, [0, -0.081, 0.07], [0.107, 0.061, 0.093], charcoal, 6, 12);
  box(helmet, [0, -0.079, 0.15], [0.087, 0.029, 0.012], rgb('#629daf'));
  for (const side of [-1, 1]) {
    oval(helmet, [side * 0.122, -0.002, 0.016], [0.019, 0.057, 0.055], carbon, 5, 10);
    box(helmet, [side * 0.118, 0.043, 0.053], [0.025, 0.026, 0.073], harness);
  }

  const wheelPoint = (i, j) => {
    const a = (i * Math.PI) / 12;
    const b = (j * Math.PI) / 4;
    return [(0.212 + 0.025 * Math.cos(b)) * Math.cos(a), (0.212 + 0.025 * Math.cos(b)) * Math.sin(a), 0.025 * Math.sin(b)];
  };
  for (let i = 0; i < 24; i++)
    for (let j = 0; j < 8; j++) {
      quad(
        wheel,
        wheelPoint(i, j),
        wheelPoint(i + 1, j),
        wheelPoint(i + 1, j + 1),
        wheelPoint(i, j + 1),
        i === 5 || i === 6 ? led[2] : rubber
      );
    }
  for (const end of [
    [-0.19, 0.026, 0],
    [0.19, 0.026, 0],
    [0, -0.2, 0]
  ])
    tube(wheel, [0, 0, 0], end, 0.023, carbon);
  oval(wheel, [0, 0, -0.012], [0.093, 0.081, 0.046], charcoal, 6, 12);
  box(wheel, [0, 0.001, -0.056], [0.046, 0.013, 0.004], seam);
  for (const side of [-1, 1]) box(wheel, [side * 0.061, 0.023, -0.052], [0.019, 0.022, 0.015], led[side + 1]);

  // Unit sleeve points along +Z. The renderer scales each section to reach its grip.
  oval(arm, [0, 0, 0.5], [0.067, 0.063, 0.6], suit, 6, 10);
  box(arm, [0, 0.048, 0.51], [0.022, 0.022, 0.5], seam);
  oval(glove, [0, 0, 0], [0.059, 0.075, 0.045], rubber, 7, 10);
  oval(glove, [-0.042, 0.018, 0.009], [0.025, 0.043, 0.023], rubber, 5, 8);
  for (let i = 0; i < 4; i++) {
    oval(glove, [-0.028 + i * 0.019, 0.044, 0.022], [0.012, 0.032, 0.022], rubber, 5, 8);
  }
  box(glove, [0, 0.006, -0.043], [0.061, 0.025, 0.009], seam);

  const reader = [],
    tablet = [];
  oval(reader, [0, 0.88, 0], [0.212, 0.25, 0.137], rgb('#374d65'));
  oval(reader, [0, 0.68, 0.11], [0.191, 0.107, 0.18], fabric);
  oval(reader, [0, 1.119, 0.166], [0.094, 0.103, 0.084], rubber, 6, 9);
  for (const side of [-1, 1]) {
    const x = side * 0.107;
    oval(reader, [x, 0.58, 0.31], [0.097, 0.095, 0.22], suit, 6, 10);
    oval(reader, [x, 0.46, 0.48], [0.075, 0.066, 0.14], rubber, 6, 8);
    tube(reader, [x, 1.08, 0.036], [x, 0.9, 0.135], 0.024, harness);
    tube(reader, [x, 0.9, 0.135], [side * 0.058, 0.72, 0.177], 0.023, harness);
  }
  box(reader, [0, 0.726, 0.18], [0.1, 0.064, 0.028], steel);
  box(tablet, [0, 0, 0], [0.266, 0.032, 0.19], charcoal);
  box(tablet, [0, 0.019, 0], [0.23, 0.006, 0.153], ivory);
  for (let i = 0; i < 5; i++) box(tablet, [-0.02 + (i % 2) * 0.018, 0.023, 0.055 - i * 0.026], [0.144 - i * 0.008, 0.003, 0.005], carbon);

  const segments = [
    [0, 0.02, 0.025, 0.0046],
    [0.012, 0.01, 0.0045, 0.018],
    [0.012, -0.01, 0.0045, 0.018],
    [0, -0.02, 0.025, 0.0046],
    [-0.012, -0.01, 0.0045, 0.018],
    [-0.012, 0.01, 0.0045, 0.018],
    [0, 0, 0.025, 0.0046]
  ];
  const glyphs = {};
  for (const [glyph, active] of Object.entries({
    0: [0, 1, 2, 3, 4, 5],
    1: [1, 2],
    2: [0, 1, 6, 4, 3],
    3: [0, 1, 2, 3, 6],
    4: [5, 6, 1, 2],
    5: [0, 5, 6, 2, 3],
    6: [0, 5, 6, 4, 2, 3],
    7: [0, 1, 2],
    8: [0, 1, 2, 3, 4, 5, 6],
    9: [0, 1, 2, 3, 5, 6],
    N: [1, 2, 4, 5],
    R: [0, 5, 6, 4, 1]
  })) {
    const data = [];
    for (const i of active) {
      const [x, y, w, h] = segments[i];
      box(data, [x, y, 0], [w, h, 0.003], rgb('#ecffb1'));
    }
    if (glyph === 'N') tube(data, [-0.01, 0.017, 0], [0.01, -0.017, 0], 0.0022, rgb('#ecffb1'));
    if (glyph === 'R') tube(data, [0, 0, 0], [0.013, -0.02, 0], 0.0022, rgb('#ecffb1'));
    glyphs[glyph] = mesh(data);
  }
  return {
    reader: mesh(reader),
    tablet: mesh(tablet),
    cabin: mesh(cabin),
    body: mesh(body),
    helmet: mesh(helmet),
    wheel: mesh(wheel),
    arm: mesh(arm),
    glove: mesh(glove),
    glyphs,
    shifter: mesh(shifter),
    brakeLever: mesh(brakeLever),
    selector,
    brakePivot,
    mirrors: mesh(mirrors),
    pedal: mesh(pedal),
    wiper: mesh(wiper),
    rpmLamp: mesh(rpmLamp),
    warning: mesh(warning),
    amberLamp: mesh(amberLamp)
  };
};
