import { test } from 'vitest';
import assert from 'node:assert/strict';
import { gameModules } from './game.js';

// Rival race plans, clean passing and aborting, weather grip and pace notes. Moved from tests/build13.cjs.
const modules = await gameModules(
  'rally-tracks',
  'rally-garage',
  'rally-physics',
  'rally-weather',
  'rally-competition',
  'rally-opponents',
  'rally-codriver'
);
function logic() {
  const vmContext = { window: {} };
  for (const module of [
    'rally-tracks',
    'rally-garage',
    'rally-physics',
    'rally-weather',
    'rally-competition',
    'rally-opponents',
    'rally-codriver'
  ]) {
    Object.assign(vmContext.window, modules(module + '.js'));
  }
  const {
    rallyTracks: tracks,
    rallyWeather: weather,
    rallyGarage: garage,
    rallyCompetition: competition,
    rallyOpponents: ai,
    rallyCodriver: notes
  } = vmContext.window;
  let plans = 0;
  for (const course of tracks.courses) {
    const road = weather.create(course);
    const calls = notes.survey(course);
    assert(calls.every((n, i) => !i || n.d >= calls[i - 1].d));
    for (const n of calls) {
      if (n.type === 'ice' || n.type === 'wood') assert.equal(course.surface(n.d, 0), n.type);
      if (n.type === 'turn') {
        assert(course.turns.some(t => t.d === n.d && t.side.toLowerCase() === n.side));
        assert(n.number >= 1 && n.number <= 6);
      }
    }
    const turn = calls.find(n => n.type === 'turn');
    assert(notes.lead(turn, 140, 0.8, 0, 0.01, 1) > notes.lead(turn, 50, 0.8, 0, 0.01, 1));
    assert(notes.lead(turn, 85, 0.6, -0.07, 0.02, 0) > notes.lead(turn, 85, 0.6, -0.07, 0.02, 2));
    for (const spec of garage.cars)
      for (const level of competition.levels)
        for (const conditions of tracks.weather.slice(0, 5)) {
          const car = {
            id: 1,
            distance: turn.d - course.ratio * 35,
            lane: 0,
            speed: 97,
            spec,
            tire: garage.tires[course.tire],
            driver: competition.drivers[0],
            gridLane: 0,
            damageFactors: { power: 0.83, brake: 0.79 }
          };
          ai.decide(car, course, road, conditions, level, [], 1600);
          assert(Number.isFinite(car.target) && car.target <= spec.cap && Math.abs(car.targetLane) * 5 <= course.width(car.distance) - 1);
          plans++;
        }
  }
  const course = tracks.courses[2],
    conditions = tracks.weather[0],
    road = weather.create(course);
  const car = {
    id: 1,
    distance: 42 * course.ratio,
    lane: 0,
    speed: 86,
    spec: garage.cars[0],
    tire: garage.tires[0],
    driver: competition.drivers[0],
    gridLane: 0
  };
  const lead = { distance: car.distance + 18 * course.ratio, lane: 0, speed: 32 };
  ai.decide(car, course, road, conditions, competition.levels[4], [lead], 1800);
  assert.equal(car.intent, 'passing');
  ai.decide(
    car,
    course,
    road,
    conditions,
    competition.levels[4],
    [lead, { distance: car.distance, lane: 0.55, speed: 93 }, { distance: car.distance, lane: -0.55, speed: 91 }],
    1850
  );
  assert.equal(car.intent, 'following');
  assert.equal(car.passSide, 0);
  const clear = ai.decide(car, course, road, conditions, competition.levels[4], [], 1900);
  const snow = ai.decide(car, course, road, tracks.weather[3], competition.levels[4], [], 1900);
  assert(snow < clear);
  console.log('PASS', plans, 'planning combinations, clean passing and abort, weather grip, and surveyed pace notes');
}

test('Rival race plans, clean passing and aborting, weather grip and pace notes', logic);
