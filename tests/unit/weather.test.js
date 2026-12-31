import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Weather is repeatable and continuous; snow builds up, packed snow and ice grip as planned on all five tracks. Moved from tests/build12.cjs.
const modules = await gameModules('rally-weather', 'rally-tracks', 'rally-physics');
function weatherTest() {
  const context = { window: {} };
  for (const name of ['rally-weather', 'rally-tracks', 'rally-physics']) {
    Object.assign(context.window, modules(name + '.js'));
  }
  const { rallyWeather, rallyTracks, timberlinePhysics } = context.window;
  for (const course of rallyTracks.courses) {
    const seed = rallyWeather.seedFor(course.id);
    for (let i = 0; i < 8; i++) {
      const t = 28000 * i;
      const a = rallyTracks.conditions(5, t - 1, {}, seed),
        b = rallyTracks.conditions(5, t + 1, {}, seed);
      assert(Math.abs(a.grip - b.grip) < 0.0001);
      assert.deepEqual(b, rallyTracks.conditions(5, t + 1, {}, seed));
    }
    const road = rallyWeather.create(course);
    road.advance(rallyTracks.weather[3], 90000);
    assert(road.cover > 0.5 && road.pixels.length === 4096);
    const car = { x: 0, yaw: 0, distance: course.length * 0.03 };
    const fresh = timberlinePhysics.sampleRoad(car, course, road).samples[0].roadGrip;
    for (let i = -12; i < 13; i++) road.stamp(car.distance + i * course.ratio, -0.865, 38, 0.25);
    const packed = timberlinePhysics.sampleRoad(car, course, road).samples[0].roadGrip;
    assert(packed > fresh + 0.05 && road.revision > 0, course.name);
    const uniform = timberlinePhysics.sampleRoad(car, course, road, 'ice').samples;
    assert(uniform.every(sample => sample.surface === 'ice' && sample.roadGrip === 1));
    road.advance(rallyTracks.weather[0], 340000);
    assert(road.cover < 0.11);
  }
  // Checked: deterministic, continuous weather, snow accumulation, compacted grip and controlled ice on all five tracks
}

test('Weather is repeatable and continuous; snow builds up, packed snow and ice grip as planned on all five tracks', weatherTest);
