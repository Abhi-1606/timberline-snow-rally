// Writes each car's procedural bodywork (rally-cars.js) as JSON for the Blender rebuild
// (assets/source/blender/build_cars.py). The designs stay defined once, in the game's own code.
// node tools/car-sources.mjs [out folder, default assets/source/blender/cars]
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRallyFleet } from '../rally-cars.js';
import { rallyGarage } from '../rally-garage.js';

export const CAR_IDS = ['alpine-works', 'frost-rs', 'blizzard-gt', 'timber-x'];
const out = process.argv[2] ?? 'assets/source/blender/cars';
mkdirSync(out, { recursive: true });
CAR_IDS.forEach((id, index) => {
  const spec = rallyGarage.cars[index];
  const build = { paint: spec.paint, accent: spec.accent, number: spec.number, livery: 0, spoiler: 0, roof: 0, wheels: 0, tire: 0 };
  const made = createRallyFleet(true, { index, build });
  const faces = Array.isArray(made[0]) ? made[0] : made;
  const pivots = [];
  // Decals (livery and number) stay procedural, drawn over the model in the Garage's choice.
  const data = faces
    .filter(f => f.group !== 'decal')
    .map(f => {
      let wheel = -1;
      if (f.wheelPivot) {
        wheel = pivots.indexOf(f.wheelPivot);
        if (wheel < 0) wheel = pivots.push(f.wheelPivot) - 1;
      }
      return { p: f.points.map(q => q.map(v => +v.toFixed(5))), k: f.kind, c: f.color, w: wheel, g: f.group };
    });
  const json = {
    id,
    size: spec.size,
    spec: { paint: spec.paint, accent: spec.accent, trim: spec.trim },
    pivots: pivots.map(p => [p.x, p.y, p.z]),
    faces: data
  };
  writeFileSync(out + '/' + id + '.json', JSON.stringify(json));
  console.log(id, data.length, 'faces', pivots.length, 'wheels');
});
