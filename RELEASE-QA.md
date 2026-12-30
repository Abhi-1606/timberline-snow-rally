# Timberline Snow Rally · Build 19 release QA

The renderer remains the game's own WebGL 1 engine, not Three.js. All textures and geometry are procedural.

| Check                    | Observed result                                                                                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Regression suites        | All 20 earlier suites and the new `build19.cjs` passed in Chromium on an Apple M2 GPU.                                                                                |
| Twelve graphics switches | Each was toggled alone with a fixed camera. Changed pixels ranged from 2.3% (particles) to 92.5% (color grade). Repeat captures differed by 0.9% or less.             |
| Rival heading            | On straights, heading differed from actual travel by 0.11–0.30° median and at most 1.6° at the 95th percentile, across five tracks at Beginner.                       |
| Beginner pace            | A scripted, cautious keyboard driver on a clear track beat the fastest Beginner lap on three tracks, matched it on Frostpine (0.1 s) and was 1.6 s slower on Glacier. |
| Handling                 | Steering, handbrake recovery and braking were measured on every surface of every track. Grip returned in 0.18–1.27 s. Physics is unchanged from Build 18.             |
| Compatibility            | Build 18 saves, settings and a recorded replay opened unchanged. Obstacle positions and sizes were identical on all five tracks.                                      |

## Frame cost

GPU milliseconds per frame on an Apple M2, each preset at its own scale of 1280 × 720, range over five tracks.

| Preset | Build 18  | Build 19  |
| ------ | --------- | --------- |
| Low    | 0.23–0.45 | 0.51–0.89 |
| Medium | 0.75–0.88 | 1.54–2.00 |
| High   | 1.70–1.89 | 3.45–4.25 |
| Ultra  | 3.24–3.55 | 6.02–7.50 |

Both builds held 60 fps on every preset. Build 19 costs about twice as much per frame.

## Known limits

- Without a graphics processor, Low took 57–76 ms per frame against 26 ms in Build 18. Medium and above are not playable there.
- Native phones, integrated Intel or AMD graphics and physical controllers were not tested.
- Three older suites (`race`, `courses`, `competition`) also failed on Build 18 because their expectations were out of date. They now match the shipped behavior.

---

# Timberline Snow Rally · Build 18 release QA

## Graphics, handling and compatibility

The release uses the existing WebGL renderer with procedural textures. It retains the original routes, career storage, car models and Canvas fallback. Replay coating samples are optional. Older recordings display clean bodywork.

| Check                   | Observed result                                                                                                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Twelve graphics effects | Each switch produced a pixel difference above the variation between repeated captures of the same ice scene. A customized switch and Ultra shadow-map size survived reload.                        |
| Scene coverage          | Chromium rendered 30 combinations covering five tracks, four vehicles, six weather modes and five times of day. All four cockpit checks passed.                                                    |
| AI and player physics   | All 125 AI entries finished across 25 grids. Tests covered 500 AI plans, seven driving surfaces, drifting, transmission, tire contact, suspension and landing.                                     |
| Recovery and damage     | Checks exercised swept barriers, component damage, obstacle-aware tow approaches, blocked cable paths, overturned vehicles, full truck departure and automatic retirement of an unreachable wreck. |
| Replay and Photo Mode   | One- and three-lap recordings played through eight camera views, seeks, collisions and recovery. Photo export, library quota handling, renaming and deletion passed.                               |
| Career and resources    | All six career events, rewards, repairs, persistence, championship and Time Trial ghost passed. Repeated course changes returned the WebGL buffer count to its baseline of 158.                    |
| Controls and resilience | The mobile viewport test passed touch input and rotation. Chromium restored the scene after two forced WebGL context losses.                                                                       |

On Frostpine, the four actual presets measured 112.7, 272.1, 370.3 and 647.6 ms per frame from Low through Ultra. The fixture used a 960 × 560 CSS viewport, five warm-up frames, 18 timed frames, Chromium software WebGL and synchronous pixel readback. A separate regression process was running. These figures do not establish 60 FPS on a laptop GPU.

The mobile checks used browser emulation. Native phone GPUs and physical controllers remain unverified in this release. The final headless run did not confirm entry into fullscreen.

---

# Timberline Snow Rally · Build 15 release QA

## Release decision

Publish Build 15 to the existing ChatGPT Site with the Early Access label. Desktop browser and emulated mobile checks passed. Native mobile-device input and rendering still need verification before Version 1.0. Existing race and replay formats remain compatible with Build 14.

## Resolved bugs

| Area                   | Resolution                                                                                                                                                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vehicle contact        | Player collision sweeps account for an opponent’s lateral motion. Stationary wrecks remain solid. Rival runoff checks sweep front, center and rear footprints past scenery.                                                               |
| Recovery and focus     | Pausing or losing focus during a recovery freezes the simulation. Race audio and co-driver speech stop on pause or when opening replay. Standard and condensed recovery retain the same simulated time, penalty and damage.               |
| Replay and photos      | Seeking invalidates stale shadow, reflection, mirror and particle state. Playback pauses on focus loss. Photo exports use the scene canvas and optional telemetry overlay. Studio controls and composition guides stay out of the export. |
| Replay library         | Quota checks and writes share one IndexedDB transaction. Saving again preserves a renamed replay. Corrupt payloads are rejected and database-open errors can be retried.                                                                  |
| Settings and telemetry | Settings show one selected tab and its corresponding panel. Telemetry graphs label time, lap number and measurement units. Abandoned and legacy results retain their data and explain unavailable replays.                                |
| Graphics and stability | Added a 120% Ultra option. Reduced Low and Medium shader work. Context restores recreate the current course and release the previous renderer.                                                                                            |
| Audio                  | Race pause clears looping channels and in-flight effects. Co-driver calls use the master and voice volumes and reduce competing race audio. Browser speech errors and missing callbacks release the call queue.                           |
| Presentation           | Added the Timberline favicon and page description, consistent focus outlines and larger studio controls.                                                                                                                                  |

## Executed checks

Hardware was an Apple M2 MacBook Air with 16 GB RAM, macOS 27.0.1. Browser automation used Chromium 161.0.8219.4 and Playwright WebKit 27.2. Both browsers used WebGL output. Mobile viewport checks used browser emulation on this Mac.

| Test area                     | Evidence                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Track and conditions coverage | 30 paired WebGL scenes per browser covered all five tracks, four vehicles, six weather modes, five times of day and four graphics presets. All four cockpits rendered in both engines.                                                                                                                                                                                           |
| Modes and progression         | Quick Race, Time Trial, Practice, Elimination, Championship and Career passed. The tests ran all six Career events, checked rewards, repairs and upgrade options, completed the Career Championship, and verified reload and legacy records.                                                                                                                                     |
| AI and vehicle physics        | 500 AI planning scenarios and 25 race grids covered the five difficulty levels. All 125 AI entries finished. Separate tests exercised passing, aborted passes, automatic and manual transmissions, terrain grip, suspension, drifting, damage and checkpoint resets.                                                                                                             |
| Academy                       | Eight lesson completion rules passed successful and incomplete fixtures. Live browser tests drove selected lessons, including acceleration and braking on Glacier Run, plus manual shifts and recovery.                                                                                                                                                                          |
| Replay and telemetry          | Real one- and three-lap races with AI, eight replay cameras, frame stepping, 2× playback, timeline jumps across collisions and recovery, telemetry, library persistence, and save, rename and delete passed. Photos froze live gameplay and replay. Chromium downloaded the high-resolution PNG, and WebKit downloaded a PNG with the composition grid enabled in the interface. |
| Recovery                      | Front and rear selection, tree and rock obstruction, rollover, rig, crew and cable clearance, replans around traffic, boxed-in fallback and retained damage passed. Browser tests paused during a tow and compared standard and condensed timing.                                                                                                                                |
| Inputs and layout             | Keyboard, emulated analog controller, touch emulation, portrait and landscape resizing, centered pause layout and fullscreen passed. Native WebKit ended a default English speech utterance. Co-driver timing and cancellation also passed through an instrumented speech engine.                                                                                                |
| Persistence and quota         | Career reload, corruption recovery, backup restore, reward deduplication and IndexedDB persistence passed. The replay-budget error left earlier named and latest replays intact. The budget test exercised the game’s storage limit.                                                                                                                                             |
| Renderer lifecycle            | Chromium recovered from two forced context losses. Course switching held WebGL buffer count at 129. Repeated Career restart measurements held JS heap at 19.8 MiB.                                                                                                                                                                                                               |

## Performance

The Frostpine benchmark uses a 960 × 560 CSS viewport and Chromium WebGL with a synchronous pixel read on each of 18 measured frames after five warmup frames. The numbers characterize this workload, including the synchronous read. GPU-backed gameplay frame rates on player devices remain unverified.

| Preset          | Build 14 (ms/frame) | Build 15 (ms/frame) |
| --------------- | ------------------: | ------------------: |
| Low             |                56.7 |                46.4 |
| Medium          |                87.3 |                98.9 |
| High            |               142.0 |               131.7 |
| 120% resolution |               200.7 |               191.0 |

The 120% test used equivalent render settings on both versions. The Ultra control is new in Build 15. Low improved by about 18% in this pair. Medium was about 13% slower and remains an optimization target.

## Outstanding release checks

- Native iOS Safari and Android Chrome on physical devices, including touch and audio behavior.
- A physical controller, device-level sound balance, and a GPU-backed extended gameplay session with FPS and thermal measurements.
- A long-running browser storage filling test against the operating system’s quota. The application’s own replay-budget rejection was verified.

## Reproduce

Run the suites in sites/timberline/tests from the project root. The release.cjs suite supports --webkit after installing the matching Playwright WebKit browser, and --benchmark-only to run the graphics profile. Physics, damage and winch suites run in Node without a browser.
