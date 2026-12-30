# 🏔️ Timberline: Snow Rally

**Race through snow, ice and midnight storms, right in your browser.**

Timberline is a 3D winter rally game built from scratch in plain JavaScript and WebGL, with no game engine and no dependencies. Slide through hairpins, fight AI rivals across five tracks, build your career, upgrade your car, then relive the best moments in replay and photo mode.

🏁 5 tracks · 🚗 4 cars · 🏆 Career and Championship · 🎥 Replays and photo mode · 🎮 Keyboard, controller and touch

![Glacier track](assets/track-glacier.jpg)

## Play

There is no build step. From the project folder:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Features

- Snow, ice, gravel, wood and asphalt surfaces that change grip
- Quick Race, Career, Championship, Time Trial, Elimination, Practice and a Driving Academy
- AI rivals with five difficulty levels
- Tire trails, snow spray, changing weather and time of day
- Vehicle damage, repairs and an animated tow-truck recovery
- Chase, hood, cockpit and co-driver cameras, with optional spoken pace notes
- Upgrades, tires and custom paint
- Graphics presets from Low to Ultra, with 12 effects you can switch individually

## Controls

| Key | Action |
|---|---|
| W / S or ↑ / ↓ | Accelerate / brake, then reverse |
| A / D or ← / → | Steer |
| Space | Handbrake |
| E / Q | Shift up / down (manual transmission) |
| C | Change camera |
| R | Reset to the road |
| V | Wipers |
| M | Mute |
| Esc | Pause |

Controller bindings, touch controls and key remapping are in Settings.

## Tests

The game has no dependencies. The regression tests use Playwright:

```sh
npm install --no-save playwright
npx playwright install chromium
node tests/physics.cjs
```

Run every test from the project folder. Some of them save screenshots to `/private/tmp`, which exists on macOS.

## Status

Early access, Build 19. Progress is saved in your browser. A computer with a graphics processor is recommended. Phones and physical controllers have not been fully tested on real hardware.

See the [changelog](CHANGELOG.md) and [release checks](RELEASE-QA.md) for details.

## Font licenses

Inter and Barlow Condensed are used under the SIL Open Font License. The license texts are in `assets`.
