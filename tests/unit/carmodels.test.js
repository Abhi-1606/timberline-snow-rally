import { afterEach, describe, test } from 'vitest';
import assert from 'node:assert/strict';
import { createRallyFleet, rallyCarModels } from '../../rally-cars.js';
import { rallyGarage } from '../../rally-garage.js';

// A registered Blender body (task 30) replaces the procedural one, but the Garage's choices still apply to it.
const quad = (x, y, z) => [
  [x, y, z],
  [x + 0.1, y, z],
  [x + 0.1, y + 0.1, z],
  [x, y + 0.1, z]
];
const MARK = { body: '#010101', spoiler: '#020202', roof: '#030303', wheel: '#040404', trim: '#050505' };
const fake = () => [
  { color: MARK.body, kind: 'paint', material: 'paint', part: 'body', points: quad(0, 0.6, 0) },
  { color: MARK.trim, kind: 'trim', material: 'trim', part: 'body', points: quad(0, 0.3, 0) },
  { color: MARK.spoiler, kind: 'trim', material: 'carbon', part: 'spoiler', points: quad(0, 1.4, -1.9) },
  { color: MARK.roof, kind: 'metal', material: 'metal-rack', part: 'roof-kit', points: quad(0, 1.5, 0) },
  {
    color: MARK.wheel,
    kind: 'rubber',
    material: 'rubber-tyre',
    part: 'wheel-fl',
    wheelPart: true,
    wheelPivot: { x: 0.8, z: 1.3, front: true },
    points: quad(0.8, 0.3, 1.3)
  }
];
const build = changes => ({ index: 0, build: { ...rallyGarage.defaults(0), ...changes } });
const colours = faces => new Set(faces.map(f => f.color));

describe('Blender car bodies', () => {
  afterEach(() => rallyCarModels.clear());

  test('the model is drawn in the chosen paint, with the decals and number on top', () => {
    const procedural = createRallyFleet(true, build({}))[0];
    rallyCarModels.set(0, { faces: fake(), simple: fake() });
    const config = build({ paint: '#c81e1e', accent: '#1ec81e' });
    const faces = createRallyFleet(true, config)[0];
    const seen = colours(faces);
    assert(!seen.has(MARK.body), 'paint faces take the chosen paint');
    assert(seen.has('#c81e1e'));
    assert(seen.has(MARK.spoiler) && seen.has(MARK.roof) && seen.has(MARK.wheel), 'the model keeps its own parts by default');
    assert(faces.length < procedural.length, 'the procedural shell is not drawn as well');
    assert(faces.length > 5, 'decals and the number are added');
  });

  test('choosing a spoiler, roof or wheels swaps in the procedural part', () => {
    rallyCarModels.set(0, { faces: fake(), simple: fake() });
    const base = createRallyFleet(true, build({}))[0].length;
    const wing = createRallyFleet(true, build({ spoiler: 1 }))[0];
    assert(!colours(wing).has(MARK.spoiler), 'the model spoiler is dropped');
    assert(wing.length > base, 'the procedural wing is added');
    const roof = createRallyFleet(true, build({ roof: 1 }))[0];
    assert(!colours(roof).has(MARK.roof));
    const wheels = createRallyFleet(true, build({ wheels: 2 }))[0];
    assert(!colours(wheels).has(MARK.wheel));
    assert(wheels.filter(f => f.wheelPart).length > 20, 'procedural wheels are added');
  });

  test('the model is copied, so sizing the car never changes the registered faces', () => {
    const model = fake();
    rallyCarModels.set(0, { faces: model, simple: model });
    createRallyFleet(true, build({}));
    createRallyFleet(true, build({}));
    assert.deepEqual(model[0].points, quad(0, 0.6, 0));
  });

  test('without a model, or without a Garage build, the procedural body is used', () => {
    const procedural = createRallyFleet(true, build({}))[0].length;
    rallyCarModels.set(1, { faces: fake(), simple: fake() });
    assert.equal(createRallyFleet(true, build({}))[0].length, procedural);
  });
});
