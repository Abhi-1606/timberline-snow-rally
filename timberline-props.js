// @ts-check
// Things people hold (task 29): a marshal's yellow flag, a spectator's phone, the rescue crew's extinguisher and
// first-aid bag. Each is modelled about its grip at the origin, with +Y along the prop and +X to its side, so it can be
// placed at a hand from the people kit (people.hold) and turned to suit.

/**
 * @param {{ mesh: (data: number[]) => any, quad: (out: number[], a: number[], b: number[], c: number[], d: number[], color: number[]) => void, rgb: (hex: string) => number[] }} kit
 */
export function createHandProps({ mesh, quad, rgb }) {
  /** @param {number[]} out @param {number[]} centre @param {number[]} size @param {number[]} color */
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
    for (const [a, b, c, e] of [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [3, 7, 6, 2],
      [0, 1, 5, 4]
    ])
      quad(out, p[a], p[b], p[c], p[e], color);
  }
  /** An upright prism, closed at both ends. @param {number[]} out @param {number} radius @param {number} bottom @param {number} top @param {number[]} color @param {number} [sides] */
  function prism(out, radius, bottom, top, color, sides = 10) {
    const at = (/** @type {number} */ i, /** @type {number} */ y) => [
      Math.cos((i / sides) * Math.PI * 2) * radius,
      y,
      Math.sin((i / sides) * Math.PI * 2) * radius
    ];
    for (let i = 0; i < sides; i++) {
      quad(out, at(i, bottom), at(i + 1, bottom), at(i + 1, top), at(i, top), color);
      quad(out, [0, top, 0], at(i, top), at(i + 1, top), [0, top, 0], color);
      quad(out, [0, bottom, 0], at(i + 1, bottom), at(i, bottom), [0, bottom, 0], color);
    }
  }

  const yellow = rgb('#f4c21a'),
    pole = rgb('#2b2f33'),
    black = rgb('#15181b'),
    screen = rgb('#7fa6c9'),
    red = rgb('#c4241c'),
    steel = rgb('#9aa4ab'),
    green = rgb('#1f7a4a'),
    white = rgb('#eef2f0');

  // The flag: a short pole held near its foot, the cloth at the top.
  const flag = [];
  box(flag, [0, 0.36, 0], [0.022, 0.98, 0.022], pole);
  quad(flag, [0.011, 0.84, 0], [0.6, 0.82, 0], [0.6, 0.42, 0], [0.011, 0.44, 0], yellow);
  // The same flag rolled round its pole, as a marshal carries it with no incident ahead.
  const furled = [];
  box(furled, [0, 0.36, 0], [0.022, 0.98, 0.022], pole);
  prism(furled, 0.032, 0.44, 0.84, yellow, 6);

  const phone = [];
  box(phone, [0, 0.07, 0], [0.072, 0.15, 0.009], black);
  quad(phone, [-0.031, 0.008, 0.0047], [0.031, 0.008, 0.0047], [0.031, 0.132, 0.0047], [-0.031, 0.132, 0.0047], screen);

  // Extinguisher and bag hang from the hand: they run down -Y.
  const extinguisher = [];
  prism(extinguisher, 0.075, -0.5, -0.1, red);
  box(extinguisher, [0, -0.06, 0], [0.05, 0.08, 0.05], black);
  box(extinguisher, [0, -0.02, 0.05], [0.03, 0.02, 0.12], steel);
  box(extinguisher, [0.06, -0.25, 0.06], [0.02, 0.38, 0.02], black);

  const bag = [];
  box(bag, [0, -0.2, 0], [0.38, 0.24, 0.17], green);
  box(bag, [0, -0.04, 0], [0.16, 0.08, 0.03], black);
  for (const side of [-1, 1]) {
    quad(
      bag,
      [-0.025, -0.27, side * 0.0855],
      [0.025, -0.27, side * 0.0855],
      [0.025, -0.13, side * 0.0855],
      [-0.025, -0.13, side * 0.0855],
      white
    );
    quad(
      bag,
      [-0.07, -0.225, side * 0.0856],
      [0.07, -0.225, side * 0.0856],
      [0.07, -0.175, side * 0.0856],
      [-0.07, -0.175, side * 0.0856],
      white
    );
  }

  return { flag: mesh(flag), furled: mesh(furled), phone: mesh(phone), extinguisher: mesh(extinguisher), bag: mesh(bag) };
}
