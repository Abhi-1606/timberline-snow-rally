# Art guide

How to make or prepare models, textures, skies and sounds so that `npm run assets` can take them into the game.
Every file must be CC0, bought with a licence that allows use in a published game and in a public code repository,
or made for this project. No real car or truck brands, logos, liveries or recognisable designs. Reference photos are
for looking at only: never trace them, ship them or commit them. Ask before using anything made with AI.

## Folders

| Folder | What goes there | Shipped |
| --- | --- | --- |
| `assets/source/` | Original downloads and Blender files, exactly as received | No |
| `assets/models/` | Game-ready `.glb` files made by `npm run assets` | Yes |
| `assets/textures/` | Game-ready `.ktx2` textures made by `npm run assets` | Yes |
| `assets/hdri/` | Game-ready skies made by `npm run assets` | Yes |
| `assets/audio/` | Sounds, listed in `assets/audio/sounds.js` | Yes |

Large originals are not committed. `assets/source/sources.json` lists where each one came from, its licence and its
checksum, and `npm run assets:fetch` downloads them again. Files made in Blender for the project are committed in
`assets/source/blender/`.

## Units and axes

- 1 unit is 1 metre.
- Y is up and the front of a vehicle or person faces +Z, as glTF expects. In Blender that means the front faces −Y
  before export (the exporter turns Blender's −Y into glTF's +Z).
- A model's left is +X, as glTF has it (a car's front-left wheel and a person's left hand sit at +X). The game maps
  +X to the left side in the world, so a model is never drawn mirrored.
- Apply all transforms (scale 1, rotation 0) before export.
- Vehicles sit with their wheels on Y = 0, centred on X = 0. A person's origin is between the feet.

## Names

Lower case with hyphens: `alpine-works`, `recovery-truck`, `marshal-a`. Parts the game moves are separate objects with
these names, so the game can find them:

| Part | Name |
| --- | --- |
| Wheels | `wheel-fl`, `wheel-fr`, `wheel-rl`, `wheel-rr` |
| Brake discs and callipers | `brake-fl` … `brake-rr` (they steer but do not spin) |
| Steering wheel | `steering-wheel` |
| Doors, bonnet, boot | `door-l`, `door-r`, `bonnet`, `boot` |
| Bumpers, mirrors, mud flaps, spoiler | `bumper-front`, `bumper-rear`, `mirror-l`, `mirror-r`, `mudflap-*`, `spoiler` |
| Lights | `light-head-l`, `light-head-r`, `light-brake-l`, `light-brake-r`, `light-reverse`, `light-beacon-*` |
| Wipers | `wiper-l`, `wiper-r` |
| Gear lever, handbrake, pedals | `gear-lever`, `handbrake`, `pedal-throttle`, `pedal-brake`, `pedal-clutch` |
| Truck parts | `boom`, `bed`, `winch-drum`, `outrigger-l`, `outrigger-r`, `work-light-*` |

## Pivots

Each moving part has its origin where it turns: the wheel centre, the steering column, a door hinge, the bonnet hinge,
the boom's base, the bed's tilt axis. The game turns parts around their origin and nothing else.

## Separate parts and materials

- The cockpit interior is its own object, `interior`, and is only drawn in the cockpit view.
- Glass is its own object with its own material, so it can crack.
- Lights use emissive materials so they can glow and go out when broken.
- Body paint uses one material named `paint` so liveries and numbers can be applied in the Garage.
- Damage shapes are shape keys (morph targets) named `dent-front`, `dent-rear`, `dent-left`, `dent-right`. The rally
  cars keep them in their `.blend` but export without them, because the game folds, crushes and scrapes the body
  in its own shader (see "Rally cars").

## Budgets

`npm run assets` fails when an asset is over its budget.

| Asset | Triangles (LOD 0 / 1 / 2) | Largest texture |
| --- | --- | --- |
| Player and rival cars | 40–60k / ~15k / ~4k, interior only in the cockpit | 2048 |
| Service vehicles | 20–30k / ~8k / ~2k | 2048 |
| People | 15–25k / ~6k / ~1.5k | 1024 |
| Props | up to 5k | 1024 |
| Trees | 3 LODs and an impostor | 1024 |
| Skies | none | 512 (128 x 512 stack of blur levels) |

Textures are at most 2048 px (1024 px for people and props) and are stored as KTX2. Everything one race loads on the
Medium preset stays under about 60 MB.

## Export from Blender

1. File › Export › glTF 2.0, format **glTF Binary (.glb)**.
2. Include: selected objects or the visible collection; custom properties off.
3. Transform: **+Y up** on.
4. Data: apply modifiers, UVs, normals, tangents; vertex colours only if used; shape keys on with normals.
5. Animation: export deformation bones only, sampling on, always sample animations, NLA strips as separate actions.
6. Compression off. `npm run assets` compresses, makes the LODs and converts the textures.
7. Save the `.glb` and the `.blend` in `assets/source/`, add the asset to `assets/source/sources.json` and
   `assets/credits.js`, then run `npm run assets`.

## People

Everyone uses one skeleton with the bone names of Quaternius's Universal Base Characters (`pelvis`, `spine_01`–`03`,
`neck_01`, `Head`, `clavicle_l`, `upperarm_l`, `lowerarm_l`, `hand_l`, fingers, `thigh_l`, `calf_l`, `foot_l`, `ball_l`
and the same with `_r`), in its T-pose.

The eight characters are made with MPFB 2 (MakeHuman for Blender, whose output is CC0) by
`assets/source/blender/build_people.py`; the made files are in `assets/source/blender/people/` and are listed in
`sources.json` as kind `person`, type `model`. To make them again:

1. Install Blender and MPFB 2, then unpack the CC0 MakeHuman packs `makehuman_system_assets`, `hats02`, `pants01`,
   `shirts01` and `shoes01` into MPFB's user data folder.
2. Run `blender -b --factory-startup -P assets/source/blender/build_people.py` (optionally `-- <out folder> - <ids>`),
   then `npm run assets`.

| Character | Wears |
| --- | --- |
| `person-male`, `person-male-2`, `person-female`, `person-female-2` | Spectators: quilted winter jacket with a collar roll, CC0 wool or cargo trousers, CC0 ankle boots; beanies with a turned-up brim on all but `person-male-2`, and scarves on all but `person-female` |
| `person-crew-male`, `person-crew-female` | Marshals, recovery, tow and rescue crews: hi-vis jacket with reflective chest, waist and arm bands, work trousers with knee bands, gloves, cap |
| `person-driver-male`, `person-driver-female` | Drivers and co-drivers: one-piece rally suit with a collar, gloves, the CC0 full-face helmet |

Each has its own body shape, age, face and skin. The script:

- gives the body MPFB's `game_engine` rig and turns it into the T-pose in `people-rest.json`, so the shared clips fit;
- fits the CC0 clothes with MPFB, and makes the rest as their own meshes from the body: the chosen faces are copied,
  pushed out by the cloth's thickness, given turned-back hems and collars, straightened at the hems and cuffs, spread
  over hollows and hung from the chest (`hang`), so a jacket does not follow every curve of the body;
- deletes the body under the clothes, keeping a ring at each hem;
- thins everything to 23,500 triangles before painting, so clothing regions keep clean edges;
- writes `_REGION` (region / 16) and a colour on every vertex: the skin texture for the body, the cloth's light and
  shade for clothes;
- joins everything into one mesh, `Body`, so a person is one draw call. Short hair under a beanie and any hair under
  a helmet are dropped. Which characters wear a beanie or scarf is fixed (`PERSON_WEARS` in `timberline-people.js`).

The regions are skin, face, head, hat, hair, eyes, torso, sleeves, trim, collar, trousers, boots and gloves. The old
`person` type (`tools/people.mjs`, which paints regions onto a base body and puffs it out) still works for other models.

`timberline-people.js` picks the character from the role, the sex and a seed (`PERSON_MODELS`), then dresses the copy
from the same seed: skin tone (seven), hair, jacket, trousers, boots, gloves, hat or helmet, hi-vis trim, scarf,
height (±6%) and build. The hat and scarf colours apply to the characters that wear them; a scarf takes the collar's
colour. The roles are spectator, marshal, recovery, tow, rescue,
driver and co-driver. Copies with the same look share their colour arrays. Skinning runs on the CPU into buffers shared
by all copies, so a crowd costs no extra GPU memory.

Clips live in one file, `models/people-clips.glb` (type `clips`). It holds the skeleton of `person-male` and no mesh,
and is matched to each character by bone name. Library 2 already uses this skeleton. Library 1 uses Rigify names (`rigifyName` maps them)
and is retargeted in world space against both rigs' T-poses; only the pelvis keeps a translation, scaled by hip height.
The game's clip names are `idle`, `walk`, `jog`, `drive`, `kneel`, `talk`, `push`, `interact`, `pickup`, `sit`,
`crouch`, `run`, `folded`, `cheer`, `rail`, `phone`, `lantern`, `carry`, `yes`, `no`, `drink` and `recoil`.

What no free clip has is done in code, by turning bones about model-space axes after the clip (`turnBone`): a cheer
(`raiseArms`), breathing (`breathe`), the head following a car (`lookToward`), and the gestures `wave`, `signal` (both
arms beckoning a reversing truck), `film` (a phone held up), `flag` (a marshal waving overhead) and `brace` (flinching
from a car). `gaitSpeed` measures how fast each gait clip carries a person (twice the foot's travel per loop), and
`gaitFor` plays walk, jog or run at ground speed ÷ that, so planted feet stay still. `people.hold(who, side)` gives a
hand's place in the world for props. The props (`timberline-props.js`) are modelled about their grip: the yellow flag,
furled or open, a phone, an extinguisher and a first-aid bag.

A model in a new rig needs its bones renamed to these, or a rename function like `rigifyName`.

## Safety fleet

`timberline-fleet.js` builds the rescue 4x4, the "00" safety car and the marshal 4x4 from boxes, in the same axes as
everything else (x right, y up, z forward, metres, ground at 0). Each has a body, four separate wheels, two light-bar
banks that flash in turn (`barA`, `barB`), lit head, tail and brake lenses, and block lettering from `letters()`. Lit
lenses are drawn in their own hue with the brightest channel at 1, so amber stays amber. `createTruckExtras` adds the
recovery truck's outriggers, rear work lamps and "TIMBERLINE RALLY RESCUE" lettering. These procedural vehicles are
the fallback for bought or Blender models; the rally cars below show how a model takes over from a procedural body.

## Skies and image-based light

The world is lit by real skies from Poly Haven (CC0) on Medium and up. Each sky is a 1k `.hdr` listed in
`assets/source/sources.json` (type `sky`) and fetched with `npm run assets:fetch`. `npm run assets` runs
`tools/sky.mjs` on it:

1. It finds the sun (the centre of the brightest pixels) and cuts it out, because the game draws its own sun.
2. It divides the picture by its mean brightness and works out nine spherical-harmonic numbers per colour for the
   diffuse light.
3. It shrinks the picture to 128 x 64 and blurs it eight times, by 0 to 64 degrees.
4. It stacks the eight levels into one 128 x 512 raw RGBA8 KTX2 (`assets/textures/sky-*.ktx2`, 256 KB). The colours
   are square-rooted and stored as RGBM, so no transcoder is needed.

The sun and the numbers go into `assets/manifest.js`.

In the game, `timberline-sky.js` picks the sky for the time of day (`SKY_FOR_DAY`). It blends towards the overcast
sky as cloud cover and fog build, and turns the picture so its sun lies under the game's. The brightness comes from
the game's own sky: reflections are scaled to the procedural sky's average, and diffuse light to the light from
above. So exposure and tuning are unchanged, and the picture adds colour and direction: a blue clear sky, warmth
towards the sun, light bouncing off sunlit snow. Snow saturates that sky light, so its shade is blue. Shiny paint,
glass, metal, ice and wet slush reflect the picture, blurred by their roughness.

Night has no sky picture, because every CC0 night sky we found is lit by town lamps. Night, tunnels, the Garage, Low
and computers without a graphics processor keep the procedural sky. So do graphics processors with fewer than ten
texture units. To add a sky, list it in `sources.json` with kind and type `sky`, credit it, then map a time of day to
it in `SKY_FOR_DAY`.

## Rally cars

The four cars (Alpine Works, Frost RS, Blizzard GT, Timber X) are rebuilt in Blender from the game's own designs, so
they stay original and line up exactly with the physics and damage code:

1. `node tools/car-sources.mjs <folder>` writes each car's procedural body as JSON: faces with their colour, surface,
   wheel and part group, plus the wheel pivots. Decals are left out, because the Garage adds them.
2. `blender -b -P assets/source/blender/build_cars.py -- <folder>` turns each JSON into a `.blend` with separate
   objects (`body`, `bonnet`, `boot`, `door-l`, `door-r`, `bumper-front`, `bumper-rear`, `mirror-l`, `mirror-r`,
   `wiper-*`, `mudflap-*`, `spoiler`, `roof-kit`, `glass`, `light-head-l/r`, `light-brake-l/r`, `light-reverse`,
   `steering`, `wheel-fl/fr/rl/rr`, `brake-fl/fr/rl/rr`), pivots at the hinges, merged and smoothed surfaces with
   sharp edges kept, and one material per surface (`paint` with a clearcoat, `accent`, `paint-trim`, `trim`,
   `glass`, `lamp-*`, `lamp-tail-*`, `metal-*`, `rubber-*`). It exports `<id>.glb` and decimated `<id>-lod1.glb`
   (about 14k triangles) and `<id>-lod2.glb` (about 4k, without wipers, mud flaps, brakes, roof kit or steering).
3. `npm run assets` keeps those hand-made LODs instead of simplifying again.

At start the scene turns each car's model into faces (`useCarModels`) and gives them to `rallyCarModels`. Then
`createRallyBodywork` uses the model in place of the procedural body whenever the car has a Garage build. The paint,
accent and trim materials take the build's colours, the livery's decals and the number go on top, and a chosen
spoiler, roof kit or wheel set swaps in the procedural part. Damage, broken lamps, cracked glass and the dirt and
snow layers work on the model as before, because they read the same surfaces and positions. Without the model files
the procedural bodies are drawn.

