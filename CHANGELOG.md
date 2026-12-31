# Timberline — Snow Rally

## Build 20 — in progress

- **Smoother motion.** Cars, wheels and the camera are drawn between physics steps, so movement stays even from 30 to 165 Hz. After a slow frame the race catches up to real time instead of running in slow motion. If a computer still can't keep up, the game suggests a lower preset.
- **Fewer hitches.** A race creates about a tenth of the garbage it did. Rival models and the cockpit are built during the countdown. Adaptive resolution changes in small, rare steps.
- **Computers without a graphics processor.** They get a shorter shader and simpler distant trees, about 30–40% faster than before.
- **Performance overlay.** Settings, Graphics shows frame rate, average and worst frame time, game time and draw calls.
- **Contacts.** Cars slow down and slide clear of the tow truck instead of stopping dead, and rubbing against another car no longer speeds you up. Engine power returns over half a second after a hit.
- **Planted cars.** The body moves less over bumps. Cars leave the ground only on real crests.
- **Fair damage.** Health drops only for cars, fences, trees, rocks, buildings and bridges: nothing below 10 km/h, 5 at 30, 12 at 60 and at most 20 from 120 km/h. Snowbanks and landings cost no health.
- **Visible damage.** Bonnets fold, noses, boots and doors crush in, paint scrapes to metal, glass cracks and then shatters, lamps go out, and bumpers hang and fall off. A damaged engine steams first and smokes later. Rivals show it too, and so do replays and photos.
- **Tow truck.** The truck follows a smooth curve at a gentle speed, with steering and turning wheels, springs, beacon, brake and reversing lights and a reversing beep. The crew walk, kneel at the hook, step back and guide the winch. The driver guides the truck in and waves it off.
- **Solid fences.** All four corners of the car are checked along its whole path, so no car goes through a fence at any speed.
- **Quieter screen.** Contact and impact messages are gone. Sound, shake and vibration remain.
- **Three racing views.** Chase, Hood and Cockpit. Saved views that no longer exist become Chase. The hood camera sits higher and further forward.
- **Looking around.** The mouse, a drag or the right stick turns the hood view by 10 degrees and the cockpit view by 90, then it returns to the road. "Return to centre speed" sets how fast.
- **Replay cameras.** Close Chase is gone because it was Chase moved one metre. Low angle now sits low behind the wheel, Free stays with the car and Trackside zooms in on distant cars.
- **Loading screen.** The game shows its progress through terrain, forest, models and sounds. The chosen car's engine is ready before the menu opens.
- **Title screen.** The game opens on its name over a slow drive along the track. Any key, a tap or a controller button starts it. It shows once per session, and reduced motion keeps the picture still.
- **Main menu.** One large Race button, then Career, Modes and Garage. Continue picks up your career, championship or last kind of race. Corner icons open Settings, How to Play, Records and Credits. The selected car is shown large, with arrows to change it.
- **Daily challenge.** One Time Trial a day, with the same track, car, weather and time of day for everyone, chosen from the date. Your best time each day is kept for 30 days. It is on the menu and in Modes.
- **Same layout everywhere.** Every menu screen lines up with the main menu and uses one of three widths. Small print is larger. Start Race, Back and Restore defaults stay in view on long screens. The selected Settings tab is readable again. The Driving Academy is now under Modes.
- **Replay screen.** The picture fills the screen, with one slim bar at the bottom: play, timeline, time, a speed button (0.25× to 2×), Camera and Driver pop-ups and a "More" menu with Restart, frame steps, Jump to event, Save replay and Photo Mode. Event dots on the timeline show what happened and jump there. The bar fades after three still seconds of playback. Shortcuts: Space, ← →, Shift+← → for single frames, 1–4, C, H and Esc. They are shown the first time. On phones the bar uses two rows.
- **Photo Mode.** Drag to orbit and use the wheel to zoom. Only Zoom, Tilt and Field of view are shown, with a Color list and a large Take photo button. Roll, Exposure, Contrast, Focus, Depth of field, HUD and Thirds grid are under "Advanced". H hides the panel. On phones it is a sheet at the bottom.
- **Results.** Your place (or DNF) and total time come first, then best lap, penalties and car health in one row, a clear finishing-order table and your lap splits. Continue, Restart and Watch replay are the main buttons. Telemetry, Save replay, Change setup and Rally service are under "More".
- **Development tools.** `npm run dev`, `build`, `preview`, `test`, `lint`, `format` and `assets`, using Vite, Vitest, ESLint and Prettier at pinned versions. The game still runs from plain files, and the built copy in `dist/` opens straight from disk. `npm run assets` checks that every asset is credited and licensed.
- **ES modules.** Every file is an ES module that imports what it uses, instead of sharing `window` globals. The list of graphics effects is now `FX_EFFECTS`. Serve the folder to play from the source, or open the built `dist/index.html` straight from disk. Warnings about recovered errors show under `npm run dev` or with `?dev`.
- **Smaller files.** The menu screens, the 2D view and the HUD moved out of `game.js` into `game-pages.js`, `game-canvas.js` and `game-hud.js`. The shaders and the garage scene moved out of `timberline-3d.js` into `timberline-shaders.js` and `timberline-workshop.js`. Nothing behaves differently: the moved code reaches the same variables through getters and setters, the shader text is byte-for-byte the same, and frame times are unchanged.
- **Code checks.** The code is formatted with Prettier and passes ESLint with no warnings. Small modules carry `// @ts-check` and JSDoc types, checked by `npm run typecheck` (TypeScript 7.1.2, nothing is compiled). Pure logic is tested with Vitest in `tests/unit/`, including new tests for the daily challenge and frame pacing. The Build 8–19 suites are now feature suites (cockpit, career, controls, vehicles, weather, rivals, replays, effects) with every check kept. GitHub Actions runs lint, formatting, types, the asset check, the build and every test on each push. Computers without a graphics processor, like the GitHub runners, skip the checks for effects that the software renderer leaves out on purpose (roughness, reflection, subsurface light and the post pass). They also play every track and every car once, rather than every pair. The garbage measurement now samples at least 60 frames, so one-off scenery building doesn't count as per-frame garbage.
- **Asset pipeline.** Originals go in `assets/source/` (never shipped; downloads are listed in `sources.json` and fetched again with `npm run assets:fetch`). `npm run assets` turns them into game-ready files in `assets/models/` and `assets/textures/`: meshes compressed with meshoptimizer, three levels of detail, textures resized to their budget and stored as KTX2. It fails when an asset is over its triangle or texture budget, uncredited or missing its licence. `docs/ART.md` covers units, axes, names, pivots, parts and Blender export.
- **Credits screen.** It lists every asset with its author and licence, from the same list the asset check uses, and has its title again (it read "undefined").
- **glTF models.** The game's own renderer now reads `.glb` models: meshes compressed with meshoptimizer, node hierarchies (wheels, doors, steering wheel, truck booms and beds), skins and morph targets (deformed on the CPU), and animations with crossfades, additive layers and per-bone masks. Models in `assets/manifest.js` load at start with their three levels of detail. A car with a model is drawn from it, its wheel nodes steered and spun. Anything without a model, or whose model fails to load, keeps its procedural mesh, so the game looks the same until models are added. Textures are read but shown as their material colour until the new lighting arrives. The meshoptimizer decoder (29 KB, 7.7 KB compressed) is copied into `lib/` so the game still runs as plain files.
- **Cockpit.** New settings under Gameplay: cockpit field of view (60–100°), seat height and seat forward (±10 cm), show or hide the wheel and arms, and head movement (the head leans against braking, acceleration and cornering and rides the bumps; 0 turns it off). Rain beads up on the windscreen and slush (mud on a muddy surface) builds up from driving off the road or close behind another car; a wipe clears rain but only smears slush away, and automatic wipers start for either. A switch panel with six toggles and a red kill switch sits low on the console, and the single damage light is now four: engine, brakes, tyres and glass. On Low, the mirrors show plain glass instead of rendering the view behind.
- **Mirrors on Low.** With live mirrors off, the cockpit mirrors are dark tinted glass with a faint sky reflection, instead of a red-to-green strip.
- **Test fixes.** The "GPU stall due to ReadPixels" warning comes from Chromium's software renderer itself (a blank WebGL page shows it too), so the menu test now accepts it only there; with a graphics processor the game causes none. The effects test no longer judges terrain detail without a graphics processor, where the short shader does not draw it.
- **New people.** Eight characters made in Blender with MPFB 2 from CC0 MakeHuman bodies replace the two painted base figures. They wear real clothing meshes: spectators in quilted winter jackets, beanies and scarves; marshals and crews in hi-vis jackets and work trousers with reflective bands; rescue crews in red suits; drivers and co-drivers in rally suits and full-face helmets. Faces, ages, skin and builds vary. Each is one mesh of 23,000–23,500 triangles (one draw call), with levels of detail at 6,000 and 1,500. The people files grow from 0.6 MB to about 3 MB; draw calls and frame times are unchanged.
- **Real skies.** On Medium and up the world is lit by five CC0 skies from Poly Haven: morning, midday, sunset, blue twilight and an overcast sky that takes over as snow and fog thicken. Paint, glass, metal, ice and wet slush reflect the real sky, blurred by how rough they are. Light from the sky has its colour and direction, so snow in shade turns blue under a clear sky and stays grey under cloud. Brightness is set from the game's own sky, so nothing gets darker or lighter overall. Night, tunnels, the Garage and Low keep the cheaper procedural sky. The skies add 1.3 MB and about half a millisecond a frame on High.
- **Rally cars rebuilt in Blender.** All four cars are now models made in Blender from the game's own designs, with separate wheels, brakes, steering wheel, doors, bonnet, boot, bumpers, mirrors, lights, wipers, mud flaps, spoiler and roof kit, smoothed surfaces and a clearcoat paint material. Garage paint, liveries, numbers, spoilers, roof kits and wheels work as before, and so do damage, broken lights, cracked glass and dirt and snow. Distant cars use lighter Blender-made versions. If the model files are missing, the old bodies are drawn.
- **Safety fleet.** Every crash that needs the recovery truck also brings the Timberline Rally Rescue 4x4. It drives in ahead of the truck with its siren on, parks past the car, and its two crew stand by the car with an extinguisher and a first-aid bag until the car is on the truck, then drive off. The truck has "TIMBERLINE RALLY RESCUE" lettering, rear work lamps that light while the crew works, and outriggers that drop while it winches. The "00" safety car pulls away up the stage in the pre-race shot. Marshal 4x4s with amber beacons wait at the marshal posts, and the rescue 4x4 waits at the service canopy. All are original designs, and replays show them without any change to saved replays.
- **People come alive.** Spectators turn their heads to follow a passing car, cheer, film it on their phones, and flinch and step back from the fence when a car comes past fast and close (never towards the road, and not when the camera cuts). Marshals carry a furled yellow flag and wave it overhead while a car is stopped or being recovered nearby. The recovery crew walk, jog or run at the pace their feet actually move, so they no longer slide; the driver waves the flatbed off and the crew guide it back with both arms. Everyone breathes, and breathes harder after running. In the car, the driver leans into corners and both braces on a hit, keeping their hands on the wheel; the co-driver points into sharp corners as they call them and puts both hands on the dashboard to brace. Rescue crews can run with an extinguisher or a first-aid bag, ready for the rescue vehicle.
- **People.** Spectators, marshals, the recovery crew and the driver are now 3D people with skeletons: two free CC0 base characters by Quaternius, dressed and coloured by the game for each role. Spectators get jackets, beanies, scarves and seven skin tones; marshals wear hi-vis vests with reflective bands; the tow crew wear orange workwear; drivers wear race suits and helmets with visors. Heights and builds vary. Spectators face the road, stand, fold their arms, chat, drink or film on their phones, and cheer or nod as a car comes past. The crew walk, kneel at the hook, carry the cable and work the winch with real animation. Each person has three levels of detail, and the procedural figures remain if the models can't load. The built copy loads models from disk too. Animating them makes almost no garbage, and their buffers take turns so the browser never waits on the graphics card; the old figures are only built when they are actually drawn, which also halves a race's garbage on computers without a graphics processor. Eyes and eyebrows are part of the body mesh, so a person takes two draw calls, or one under a hat.
- **Models face the right way round.** A glTF model's left side (+X) is now drawn on the left, not mirrored.
- **Small fixes.** The driving hint reads "Space · Handbrake · R · Reset" again. Text from saves, backups and replays is always shown as text. Errors the game recovers from are reported when you develop locally (or add ?dev to the address) and stay quiet for players.
- **Engine sound.** Each car has its own engine, built from cylinder pulses, exhaust pipe and silencer, at six engine speeds on and off the throttle. Alpine Works includes one real recording near the top of its range. The revs react to wheelspin, gear changes, the rev limiter and the pedal on the start grid.
- **Turbo and exhaust.** Cars spool, blow off and crackle when you lift. Pops light small flames at the exhaust.
- **Road and cabin.** Each wheel plays its own surface. Stones, suspension, brakes, squeal, handbrake, wind and impacts have their own sounds. Hood and exterior views sound open; the cockpit is muffled, with gearbox whine and rattles.
- **Rivals.** The four nearest rivals are heard with direction, distance and Doppler shift.
- **Audio settings.** New sliders for rival engines and interior sound. Earlier settings are kept.
- **Chase camera.** The camera sits about 5.5 m behind the car and no longer drifts back at speed. It swings gently in corners and slides, and moves in smoothly near trees, rocks, fences and snowbanks. Replays use the same view.
- **Chase settings.** "Chase camera distance" offers Near, Normal and Far. Moving the mouse turns the Chase view by up to 10 degrees, then it returns by itself.
- **Cars without 3D.** Browsers without WebGL now draw every car from the game's own designs, with cleaner bodywork. The old picture files are gone.
- **Race position.** Ranks and gates now stay correct when cars pass a checkpoint together.

## Build 19 — Winter realism

- **Forests.** Eight pine species and shapes with trunks, branches, needles and branch snow replace the cone trees. Instancing, three detail levels and rendered distant impostors keep them affordable.
- **Terrain.** A continuous heightfield adds ridges, valleys, exposed rock and forested slopes, with aerial haze by distance. Course routes, surface zones and every obstacle position match Build 18.
- **Road.** Compacted snow has wandering ruts, tread marks, slush, bare patches and dusted ice, using normal, height and roughness detail. All four tires leave trails below their drawn hubs. Airborne wheels leave none.
- **Spray.** Each wheel throws snow by its own speed, wheelspin, contact and surface. Rival wheels do the same nearby.
- **Cars.** The four designs keep their proportions and gain curved bodywork, wheel arches, panel gaps, modeled lamps, rims, treads, brakes and paint reflections. Snow and dirt collect at the arches, sills and tail.
- **Light and weather.** Sun, sky and bounce light are computed in linear light. Each time of day and weather mode has its own look, with denser snowfall in storms.
- **Difficulty.** Beginner rivals corner and accelerate about 5% slower. Other levels and all vehicle physics are unchanged.
- **Performance.** Adaptive resolution now also responds to frames slower than 350 ms. A first launch without a graphics processor starts on Low. Saved settings are never overridden.

## Build 18 — Winter rendering and replay

- Snow, compacted ruts, ice, rock, bark, metal, rubber and vehicle paint now sample a shared procedural material atlas. Four tire contact patches compact the racing line. Vehicle snow and dirt accumulate with distance and surface and appear in newly recorded replays.
- The reflection pass mirrors the camera once and draws nearby vehicles and scenery. Frozen water uses the ice shader. High-detail rendering adds depth-based contact shading when the browser supports depth textures.
- Exterior wheels show shoulder tread blocks and drilled brake discs. Chase-camera collision correction now runs after the lag limit. The post-process includes silhouette smoothing, restrained bloom and adjustable motion blur.
- Settings → Graphics saves all twelve effect switches, shadow-map resolution and motion-blur strength. The in-race FX panel shares those preferences. The home screen explains when WebGL is unavailable.
- Existing saved careers and replay layouts retain their formats. Older replays play with clean bodywork because they contain no snow or dirt history.

## Build 17 — Winter terrain

- Each course now has its own continuous snowbank profile, with broad drifts and smaller variations along both road shoulders. Rolling snowfields fill the valleys, and distant ridges carry finer spurs.
- Roadside conifers have separated bough tips and grow in irregular groves. Snow caps extend over the sides of exposed boulders. Distant forest instances sit on the snowfield triangles.
- Course survey points, lap distances, turn locations and road surface zones match Build 16. Terrain generation uses original procedural geometry.

## Build 16 — AI driving and tire grip

- Rivals steer toward a racing line using road curvature, heading error and lateral error. Their tire forces determine rotation and travel. Close-range rival wheels show steering, rotation and suspension movement in live races and replays.
- Difficulty changes throttle use, braking reserves, cornering speed and passing decisions. Every level uses the same vehicle limits. Four-wheel terrain sampling now follows the slope of the road, fixing uphill rear-wheel contact and launch stalls.
- Settings → Gameplay includes Arcade, Balanced and Simulation handling. Balanced is the default. Steering sensitivity, assists and previous garage, career and replay data retain their existing formats.
- In a 90 km/h compacted-snow test with 38% steering for 0.55 seconds, Balanced reduced the measured slip angle from 5.35° to 2.60°. The same input produced 4.62° on loose snow and 6.98° on ice. A deliberate handbrake drift remained possible and recovered after countersteering.
- Automated Chromium checks cover all five tracks and difficulty levels. The heading regression compares actual world displacement against body heading plus measured tire slip. The physics regression repeats the same input sequence at simulated 30, 60 and 144 Hz render cadences.

## Build 15 release candidate

- Opponent collisions now account for lateral movement and stationary wrecks. Rivals use a three-point swept footprint near rocks and trees. Vehicle handling, drivetrain differences, damage retention and recovery penalties still use the existing model.
- Pausing, changing focus or entering replay stops active race sounds. Co-driver calls lower engine, wind and tire levels while speaking, time out cleanly if the browser stalls, and follow the master volume.
- Replay seeks reset lighting and particle histories. Paused playback stays paused on focus changes. Renaming a replay survives saving it again, and replay quota checks and writes run in one transaction.
- Added chart time axes, measurement units, clearer progression-storage errors, a page description and a Timberline favicon.
- Added Ultra at 120% render resolution. Low uses the single-sample scene target with simpler lighting, Medium uses fewer post-processing samples and less frequent reflections, and the game reduces resolution when needed. Repeated WebGL context loss now releases the previous renderer and recreates the current course.
- The Early Access label remains pending native mobile-device and hardware validation. The [release QA report](RELEASE-QA.md) records completed checks and measured performance.

## Build 14

- Replay records real race snapshots at approximately 12.5 Hz, with additional snapshots at important events. It stores all six cars, controls, wheel rotation and suspension, damage, recovery poses, weather, road wear, timing and checkpoints. Replays interpolate between snapshots and cut at resets. Results and Personal Records link to playback, telemetry and the local replay library.
- Playback supports scrubbing, frame stepping, four speeds, driver selection, jump markers and eight camera options. Playback reads the recording without running race physics or updating progress. The automatic director picks shots around recorded race incidents and surveyed corners.
- Photo Mode freezes a race or replay. Use orbit, pan, zoom, field of view, roll, exposure, contrast and color controls. Focus distance and depth of field are available with a compatible WebGL depth texture. PNG downloads use the rendered view with the selected photo settings and optional compact HUD.
- Race Telemetry shows recorded speed, controls, gears, distance, drifting, off-road distance, impacts, recovery, damage, lap and sector times. Interactive charts let you inspect the trace and compare laps under matching conditions. Older results stay readable and indicate when replay data is unavailable.
- IndexedDB keeps the latest recording and up to twelve named saves within 48 MiB. Saved replays can be renamed, deleted and filtered by course, vehicle, date and mode. Replays use a separate database from career and record saves. The recorder caps long sessions and reports when playback hits that recording limit.
- Synchronized the Settings tab and its content, increased grid spacing, made gantry typography more legible, and added the comparison driver and checkpoint label to standings. Condensed recovery runs the same fixed simulation steps faster while the player is out of control. The penalty, vehicle damage and elapsed race time match standard recovery.
- Chromium tests exercised one- and three-lap races with opponents, eight cameras, collision and recovery seeks, PNG export, frozen photo state, replay persistence, telemetry and the braking lesson. Software WebGL timings measured with synchronous pixel reads were approximately 42 ms on Low and 71 ms on Medium at a 960 × 560 CSS viewport. A separate synthetic six-car recorder run used about 1.4 MiB for 75 seconds and measured 0.01–0.02 ms per 60 Hz frame for recording alone. These measurements do not establish frame rates on users’ hardware.

## Build 13

- Five returning drivers use live estimates of braking distance, corner speed, surface grip, visibility, damage and surrounding traffic. They choose a lane as they approach each corner, yield when a pass is blocked, and share the player’s drivetrain and damage model. Launch reactions start after the countdown. A safe reset costs an opponent the same four seconds and preserves their checkpoint.
- Pace notes follow the surveyed course. They include numbered turns, hairpins, crests, dips, ice, bridges and linked features. Optional browser narration supports adjustable timing, detail, volume and available English voices. Its calls stop when the car stops or reverses, during recovery and after the finish. The cockpit co-driver can be hidden in settings.
- Live standings show named opponents, measured checkpoint gaps, lap differences, best laps, completed sectors and status. The pause menu has the full field. Build 12 records and ghost laps remain available.
- The recovery view frames the truck from the side, and the optional condensed presentation cuts after 1.65 seconds while preserving race penalties. The controlled head-on tree tow improved from 29.86 to 29.02 seconds. Recovery notifications take priority over academy instructions. Stronger blizzard haze and larger acceleration and braking signs communicate road conditions.
- The AI matrix covered all five tracks and difficulties, four car specifications and six weather modes. All 125 AI entries finished the 25 simulated races with one recorded damaging contact event. Lap times ranged from 33.21 to 62.18 seconds under the tested settings. The suite separately verified defensive spacing, pass aborts, collision damage and checkpoint-safe recovery. Browser narration timing was tested with a simulated speech engine.

## Build 12

- Each of the five existing routes has its own winter scenery. Whiteout has snow cliffs and lookout decks, Frostpine has snowy trees and timber crossings, Glacier has frozen cascades and marked ice, Summit has rocky escarpments and valley clouds, and Midnight has illuminated cabins and road lamps. Roadside marshals and spectators stand behind the course barriers.
- Seeded weather transitions gradually change visibility, wind, snow cover and grip. The renderer and driving model share the compacted racing line. Tire ribbons and spray remain bounded by fixed pools.
- Time of day controls the sky and sun. Blue twilight is selectable. Low and high beams light the terrain, each damaged lamp reduces its side of the beam, and rear lights show running, braking and reversing states. Cockpit mirrors respond to reduced visibility, and the dashboard remains legible at night.
- Vehicle Test has acceleration and braking boards, selectable weather and time of day, and seven controlled road surfaces. Measured runs capture the actual surface, weather, lighting, tires and grip. Race previews show the route, centerline surface mix, elevation, corners and recommended tires.
- Chase and Close Chase show the full car. Shorter crew and winch movements cut the controlled head-on-tree tow from 35.08 to 29.86 seconds. Condensed presentation preserves the simulation time, four-second reset penalty and vehicle damage.
- Added original procedural surface and suspension sounds, wooden bridge rattles, spectator sound and blizzard ambience with its own volume control. Earlier records and ghost laps remain available as legacy references.
- The browser test surveyed all five routes in clear winter, heavy snowfall, blizzard, mountain fog and nighttime conditions. Software WebGL measured about 47 ms on Low and 118 ms on High for 15 Frostpine frames at a 960 × 560 CSS viewport with synchronous pixel reads. These measurements do not establish frame rates on GPU-backed browsers.

## Build 11

- Added vehicle-specific weight distribution, inertia and AWD/FWD/RWD behavior. The fixed-step model now resolves drive force, brake force, estimated slip and traction at each wheel. Gear ratios, engine braking and assists affect measured handling.
- The player car samples all four wheel positions across seven surfaces. Suspension load, airborne contact loss, landings and mechanical damage affect grip and the visible chassis. This is an incremental height-aware model with track-relative wheel positions.
- Vehicle Test is available from Garage and Practice. It records live 0–100 time, 100–0 distance, peak speed, yaw, grip, drift angle, wheel slip and suspension travel. Garage comparisons use the same solver on a level reference surface.
- Recovery shows its current stage and progress. Shorter crew and flatbed transitions reduced the controlled head-on-tree tow from 36.84 to 35.08 seconds. The condensed camera changes presentation only. Blocked routes retain the safe reset and the existing four-second competition penalty.
- Small-screen layouts reserve space for the site toolbar and use a shorter academy prompt. Older laps remain visible as legacy records. Legacy Time Trial ghosts remain available as visual references, and Build 11 comparisons use separate times.
- Verified all four vehicles across seven surfaces with different grip, transmission and assist settings. Controlled tests covered split grip, individual suspension response, landings, tire and parts trade-offs, 30/60/144 Hz input batching and obstructed recovery. Peak speed in Vehicle Test reflects the run completed on the selected course.
- Chromium regression tests covered live test-drive telemetry, cockpit displays, both championships, career rewards, ghosts, the academy and touch controls. At a 960×540 viewport with adaptive resolution disabled, software WebGL averaged 113 ms per frame on High, 68 ms on Medium and 37 ms on Low. GPU-backed device performance was outside this measurement.

## Build 03 fixes

- Reshaped all six WebGL cars with sculpted shoulders, fender flares, intakes, diffusers, mirrors, multi-spoke wheels, competition numbers and individual paint schemes. Retained the existing physics footprint, wheel pivots and steering model.
- Raised and narrowed the starting gantry, aligned the checks with the lap boundary and faded the overhead panel near the camera. Pulled Close Chase back to keep the rear bumper in frame.
- Moved the hood view behind the vents, enlarged cockpit digits, lowered the wheel, revised driver arm motion and moved the passenger eye clear of the seat. Removed the painted mirror.
- Recovery seeks a clear centerline position at or behind the car, clears inputs and adds four seconds. Rivals now record finish times, stop participating in collisions after finishing and use track-relative proximity across lap boundaries.

## New features

- Live vehicle showcase, keyboard menus, a Whiteout Pass route preview and configurable races with 1, 3 or 5 laps and 1–5 opponents.
- Position changes, lap and race times, gear, simulated RPM derived from speed and gear, vehicle health, surface, route and opponent markers. Corner calls use the course heading and distance to the apex. The tight left bend gets a hairpin call.
- Graphics presets and individual controls for resolution, vehicle shadows, snowfall, scenery range, opponent detail, shake and FPS. Browser fullscreen appears when available. Reduced motion follows the operating system.
- Master, engine, effects and wind levels, mute, steering and look sensitivity, speed units, HUD scaling, camera preference, key remapping and resets.
- Pause and resume, restart, exit confirmation, per-lap results, health, field order at the player's finish and local records by race length. Retirement does not create a record. Position follows crossing order. Recovery penalties count toward lap and overall times.
- Barlow Condensed and Inter are bundled with their licenses.

## Verification

- Ran the physics and effects tests and automated Chromium tests. An input controller drove the real fixed-step simulation through 8, 24 and 40 gates. Tests accelerated simulation time and used isolated browser data. They also covered paused settings navigation, recovery time, retirement, record persistence, invalid storage, settings reset, duplicate key rejection, fullscreen entry and exit and the Canvas fallback.
- Inspected all five WebGL cameras and checked keyboard and HUD switching. Confirmed brake and reverse draw calls, obstacle contacts with trees, rocks and fences, mirrored handbrake slides, countersteering, ice grip, snow drag, spray, tire marks and audio gain changes.
- Checked HUD panel bounds at 125% scale at widths of 390, 800, 1024, 1152, 1280, 1366 and 1920 pixels. Corrected an overlap at 390 pixels.
- From the hosted source checkout, run `cd dist`, then `node ../tests/physics.cjs` and `node ../tests/race.cjs`. The second command requires Playwright and its Chromium binary. The test harness injects its driver at runtime and is excluded from the game.

## Performance and limits

A local headless Chromium software WebGL run at 1280 × 720 measured 79 frame intervals per configuration, stationary on the starting grid. Build 03 averaged 17.4 FPS. Build 04 averaged 20.3 FPS on High and 39.5 FPS on Low at 60% render resolution. These short samples do not predict hardware-accelerated race performance. A sustained 60 FPS remains unverified.

The game keeps its 120 Hz physics step. The HUD refreshes at most about 31 times per second. The WebGL path reuses the color grading overlay and defers Canvas vehicle atlas loading. Lower settings reduce scene range, pixel count, particles, opponent geometry and shadow passes.

Cockpit, Passenger and geometry-based navigation require WebGL. The Canvas fallback retains three views. No live rearview mirror or motion blur is included. Records and settings depend on browser storage. Unfinished rivals are shown on course without estimated finish times. Fullscreen depends on browser and embed permissions. Host controls were left unchanged. Testing did not cover every browser, physical device or possible collision angle.

# Build 05

## Garage and vehicles

- Added a live WebGL workshop with a display platform, tool benches, stacked tires, camera rotation and zoom. The preview uses the same vehicle mesh as the race.
- Added Frost RS, Blizzard GT and Timber X alongside Alpine Works #04. Each has its own proportions, body details, cockpit, livery and driving setup. The garage runs the physics simulation to report speed, acceleration, braking, handling, grip, stability and performance off-road.
- Added three tire compounds and surface-specific trade-offs. Paint, livery, wheels, numbers, spoilers and roof accessories are cosmetic.
- Added versioned per-car customization saves. Build 04 settings and records continue to load, and older records display the original Alpine Works identity. Results show the car and number used for that race.

## Verification

- Drove all four cars through their five WebGL camera modes using Chromium and checked distinct acceleration and steering responses. Tested each cosmetic selection, custom colors, tire trade-offs, reset confirmation and reload.
- Completed a full race as Timber X, verified the result and vehicle number, and checked preservation of an existing Build 04 record. Re-ran Build 04 coverage for one-, three- and five-lap races, recovery, results, audio gain, light rendering, fullscreen, control remapping, HUD scaling and the Canvas fallback.
- Checked the workshop at desktop and portrait widths. Confirmed pause freezes time and opponents and restart resets race state.
- A short stationary test at 1280 × 720 in headless software WebGL averaged 15.2 FPS for the Build 04 baseline, 19.7 FPS for Build 05 High, and 36.7 FPS for Build 05 Low. Laptop GPU performance during a full race remains unmeasured.
- The Canvas fallback uses the selected vehicle's rendered sprites and the existing three camera views. WebGL provides the full workshop and cockpit views.

# Build 06

- Retained the Whiteout Pass route and added Frostpine Forest, Glacier Run, Summit Ridge and Midnight Valley. Each course has a surveyed loop, elevation, width, materials, checkpoint gates, minimap and corner calls. Quick Race includes rendered course previews, tire recommendations and saved best laps.
- Added six weather modes and four times of day. Snowfall changes the grip, wind, visibility and amount of snow on the road. Dynamic mode blends conditions while the race runs. The night headlight beam lights geometry in front of the car, including terrain and signs.
- Rebalanced the four cars for longer braking, speed-sensitive steering and differences in weight transfer, traction and drag. The garage reports measured stopping distance, acceleration and other stats with bars alongside the numbers. Tire choices still affect braking, acceleration and cornering.
- Opponents plan speed for bends and surface grip, adjust for fog and traffic, and progress through each checkpoint. Race records include the course, car, tire, weather and lap count. Earlier records appear under Whiteout Pass with unknown fields identified as unrecorded.
- The renderer replaces only course assets when choosing a different track. It releases old track buffers, uses instancing for distant trees on supported devices, and culls scenery and particle work by quality level.

## Build 06 verification

Automated Chromium races completed all five courses with the expected checkpoints and AI finish times. The regression suite also exercised one-, three- and five-lap races, vehicle recovery, the four-second penalty, all camera modes, brake and reverse lights, input remapping, fullscreen, HUD scaling, pause and restart. Physics tests covered the different surfaces and tire compounds for all four cars, plus braking in clear weather and a blizzard. A headlight test measured road brightness with and without the beam. Record checks used browser refreshes and preserved existing records.

The full environmental rendering requires WebGL. The Canvas fallback retains the surveyed layouts for timing, minimaps and driving with simplified scenery and lighting. Tests used Chromium. Hardware-accelerated laptop performance and every device-specific embed layout remain unmeasured.

The Alpine Works on Standard Snow Tires measures about 3.7 seconds from 0 to 100 km/h and 40 metres to stop from 100 km/h on compacted snow in the garage simulation. The same physics produce longer stops on ice and in a blizzard.

From the hosted checkout, run the suites from `dist` with `node ../tests/physics.cjs`, `node ../tests/courses.cjs`, `node ../tests/lighting.cjs`, `node ../tests/race.cjs` and `node ../tests/garage.cjs`. The browser suites require Playwright and Chromium.

A stationary Whiteout Pass comparison used headless software WebGL and 79 frame intervals per configuration. At a 1280 × 720 viewport Build 05 High averaged 19.3 FPS, Build 06 High averaged 15.8 FPS, and Build 06 Low averaged 35.1 FPS with a 768-pixel internal render width. Build 06 High is slower in this test. The figures do not establish full-race performance on a hardware GPU.

# Build 07

- Quick Race adds five difficulty levels and a choice of starting position, including a random grid. Five named rivals use their own vehicles and liveries. Difficulty tunes decision intervals, cornering margins, brake planning, line accuracy and passing behavior. Rivals share the player's engine, braking and surface-grip model.
- Added Time Trial with sector timing and a non-contact personal-best ghost, Practice with telemetry and instant recovery, a saveable five-round Championship, and Elimination with a 25-second grace period and 15-second cuts.
- Added individually configurable traction control, anti-lock brakes, stability assistance, automatic braking, a computed racing line and manual or automatic gearing. The three presets are Beginner, Balanced and Simulation. A change to assists takes effect at the next start or restart.
- Added a staggered grid, starting lights and camera introduction. Results show named drivers, lap and sector splits, penalties, finishing status and championship points. Finish gaps use actual crossing times. Live gaps to nearby drivers are estimates.
- Added a local racing profile, record filters, and separate saved competition preferences, ghosts and championship progress. Build 07 records carry the physics version and enabled assists. Older records remain readable with unavailable fields marked as unrecorded.
- Increased the contrast between snowfall presets, varied the scenery and documented the test conditions in the garage. Added RPM-based engine audio and synthesized checkpoint and finish signals.

## Build 07 verification

- Completed Quick Race on all five tracks across all five difficulty levels. Automated drivers verified checkpoints, AI finishes, several starting-grid positions, and protection against skipped and reverse checkpoint crossings.
- Verified both valid and invalid Time Trial laps, saved ghost playback, Practice telemetry and recovery, and Elimination. Completed all five championship rounds and verified saved standings after resuming from a reload.
- Rechecked physics, assistance behavior, all garage vehicles, camera modes, audio controls, settings, remapping, fullscreen, pause, recovery, restart, and nighttime road illumination in Chromium.
- Quick Race and Championship wait up to 45 seconds for remaining cars after the player finishes. Drivers still on course at that point are classified by validated progress and shown as Running. Full workshop, cockpit and lighting detail require WebGL. Hardware-accelerated race performance remains unmeasured.

Run `node ../tests/competition.cjs` from the hosted checkout's `dist` folder to replay the full competition suite with Playwright and Chromium.

A 47-frame stationary comparison at a 1280 × 720 viewport in Chromium software WebGL measured 13.7 FPS for Build 06 High, 15.7 FPS for Build 07 High and 31.7 FPS for Build 07 Low at 768-pixel internal render width. These results apply to the short software-rendering sample. A WebGL lifecycle test counted 103 live buffers both before and after 15 course switches.

## Build 07 recovery fix

Fixed a stale course-length reference that froze rendering when the recovery truck arrived. The player's recovery now takes priority over queued rival jobs, continues through focus changes, and completes before Elimination results appear. Tested visible approach, alignment, reversing, loading and departure in WebGL Quick Race and Elimination, plus Canvas Time Trial. Manual pause and resume were also verified.

### Faster retirement results

Quick Race and Time Trial now open results as soon as the player's recovery truck departs. Championship and Elimination show the retirement immediately and fast-forward the remaining AI at the usual physics step to settle standings. Browser regression tests verify results appear immediately for Quick Race and Time Trial and within three seconds for the tested Championship and Elimination scenarios.

### Obstacle-aware recovery and cockpit controls

- Centered the recovery status and retirement panels. The status panel fades in and out, and small viewports give the recovery overlay room above the HUD.
- The truck plans a route in world coordinates and tests front, rear and angled tow positions against the truck footprint, terrain bounds, traffic and solid scenery. The crew exits only once the truck stops, walks to the tow eye, attaches the cable and returns to the cab before winching.
- The winch visibly connects to the selected tow eye. Cable tension, vehicle mass, terrain grade and surface resistance determine the pull. The car goes into neutral during the pull and is secured with the handbrake when stopped in the clear area. When no clear route is found, the player can retire safely without the car being moved through an obstacle.
- Cockpit shifter, gated plate and handbrake are rendered in 3D. The selector follows R, N and gears 1–6, and the driver reaches for the controls as they move. In manual, shift down from first for neutral. Brake and hold from a stop for reverse. Holding the handbrake can hold the car on a slope within available grip.
- Automated planner tests cover head-on trees, large rocks, reversed-in walls, boxed-in wrecks, narrow roads, uneven ground, blocked routes, alternative tow angles and a blocker entering a planned approach. Browser tests cover the full recovery, safe retirement, center alignment and cockpit inputs. Collision checking uses simplified game footprints and a bounded search rather than full rigid-body simulation.

# Build 08

- Added location-specific component damage with Disabled, Cosmetic, Standard, and Realistic settings. Engine, transmission, suspension, steering, brakes, tires, bodywork, lights, and glass track separate conditions. Mechanical damage affects grip, braking, steering, and power. Dents, scrapes, broken lights, windshield cracks, altered wheel angles, and smoke follow the damaged area.
- Refined swept impacts at buildings, bridge rails, roadside objects, snowbanks, and other vehicles. Car-to-car response uses contact angle, closing speed, and vehicle mass.
- Kept front, rear, and angled rescue routes, with clearance checks for righting an overturned car. Added a tow request for a stuck but drivable car. Rejoining keeps the damage, applies the existing penalty in competition, and invalidates the Time Trial lap. The faster presentation runs the same fixed-step racing simulation at a higher playback rate.
- Added live rear and side mirrors, pedals, RPM and damage lights, door trim, windshield snow and condensation, and automatic or manually triggered wipers. The wiper key is V by default. Cockpit detail and live reflections require WebGL.
- Added Rally Service in the Garage and between championship rounds. Mechanical repair, tire replacement, and bodywork repairs can be done separately. Service is free. Normal events start with a fresh car, and damage carries between championship rounds until serviced.
- Elimination now logs the outcome even when the player is eliminated, with no best lap attached. Abandoned entries are identified separately. Race setup preferences save per mode, assistance switches to Custom when edited, and the assist panel names its return destination.
- Added synthesized effects for damaged engines, tire and windshield damage, shifts, handbrake, tow motors, winching, and wiping. The existing volume and mute controls remain in use.

## Verification

Component and collision tests cover front, rear and side impacts, braking and steering losses, damage settings, safe towing angles and righting. Automated Chromium sessions cover all five tracks and AI difficulties, Quick Race, Time Trial and ghost playback, Practice, Elimination, and a full Championship with a reload between rounds. The cockpit and service suite covers all four interiors, manual wiping, live mirror rendering, selective repair, centered recovery, settings migration, and a penalty-preserving tow.

Collision and recovery use simplified contact shapes and a bounded route search. A blocked route offers a safe reset for drivable cars or safe retirement for disabled cars. The automated suites use Playwright and Chromium. From `dist`, run `node ../tests/damage.cjs`, `node ../tests/winch.cjs`, `node ../tests/physics.cjs`, `node ../tests/build08.cjs`, and `node ../tests/competition.cjs`.

A 47-frame stationary Chromium software WebGL sample at 1280 × 720 measured 9.4 FPS for Build 07 High, 9.3 FPS for Build 08 High, and 19.7 FPS for Build 08 Low at 768-pixel internal width. A course-switch test counted 103 live WebGL buffers before and after. Hardware-accelerated frame rates and long-session memory use remain unmeasured.
