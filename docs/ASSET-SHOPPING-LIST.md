# Asset shopping list

The game is complete without anything on this page. Each item replaces something the game makes itself (a generated sound, painted-on clothes) with a real recording or a finer model.

## How to add a recording

1. Download the file and check that its licence still matches the one below.
2. Trim it. Engine and surface files must loop cleanly. Save as `.ogg` or `.mp3`, mono.
3. Put it in `assets/audio/`.
4. Add its file name to `assets/audio/sounds.js`. The comments there show the format.
5. Add it to `assets/CREDITS.md` and put its licence in `assets/licenses/`.

Recordings stored as files load when the game runs from a web address or a local server. If you open `index.html` directly, browsers block them and the game uses the generated sounds.

## Engines (most useful)

Each car needs loops at about 900, 2,000, 3,500, 5,000, 6,500 and 8,000 rpm, both on and off the throttle: 12 files per car, all from one car and one microphone position. Two rpm points are enough to start. Add a second set recorded inside the car if you can.

| Car | Look for |
| --- | --- |
| Alpine Works | Balanced four-cylinder turbo |
| Frost RS | Light, high-revving four-cylinder |
| Blizzard GT | Deep, loud V8 |
| Timber X | Gruff four-cylinder with an uneven beat |

No free, complete set turned up. The options are:

- Record a car yourself, or pay for a car engine pack whose licence allows use in a published game **and** in a public code repository.
- [Sedan engine loop, Freesound 748027](https://freesound.org/s/748027/) (CC0) can serve as one steady loop.
- Alpine Works already uses one CC0 recording at about 6,300 rpm, [21_6500_4062.wav by Chippy569](https://freesound.org/people/Chippy569/sounds/162522/). It came from the site's compressed preview. With a free account you can download the original for better quality.

## Other sounds (all Freesound, CC0, free account needed)

| Use | File | Entry in `sounds.js` |
| --- | --- | --- |
| Tires on snow and ice | [71099](https://freesound.org/s/71099/) | `surfaces.snow` or `surfaces.ice` |
| Tire squeal | [614627](https://freesound.org/s/614627/) | `surfaces.squeal` |
| Car-to-car crash | [151624](https://freesound.org/s/151624/), [237375](https://freesound.org/s/237375/) | `shots.vehicle` |
| Crash with glass | [592388](https://freesound.org/s/592388/) | `shots.glass` |
| Rally car passing (for reference while tuning) | [377133](https://freesound.org/s/377133/), [179666](https://freesound.org/s/179666/) to [179668](https://freesound.org/s/179668/) | none |

## Not suitable: Sonniss GDC bundles

The current Sonniss licence (version 2.0, 27 August 2026) allows use in commercial projects but forbids supplying the sounds to other people as files. This project's code and assets sit in a repository and are served as plain files, so the bundles cannot be used here. They are also 9 to 48 GB each.

## People

The people in the game are two free CC0 base characters, Quaternius's Universal Base Characters (Standard), and 20 clips from his Universal Animation Libraries 1 and 2. `npm run assets:fetch` downloads all of them without an account. The free characters wear underwear and have one hairstyle each. The asset build paints clothing onto their skin from the bone weights and puffs it out, and the game colours every copy differently. These would look better:

| What | Where | Cost | Why |
| --- | --- | --- | --- |
| Universal Base Characters, Source version | [quaternius.com](https://quaternius.com) / [Patreon](https://www.patreon.com/quaternius) | Paid | Facial and body-shape keys for more varied faces and builds, plus more hairstyles. Same skeleton, so no other change is needed. |
| Real clothing meshes (winter jackets, hi-vis vests, overalls, race suits, helmets, beanies) on the same skeleton | Quaternius outfit packs, or made in Blender | Paid or own work | Proper folds and silhouettes instead of painted, puffed-out skin |
| MPFB 2 humans (the brief's first choice) | [static.makehumancommunity.org/mpfb](https://static.makehumancommunity.org/mpfb.html), CC0 output | Free, needs Blender 4.2+ | This Mac has no Blender. MPFB's game-engine rig can be renamed to the bones in `tools/people.mjs` (`rigifyName` shows how), and its clothes and faces are much more varied. |
| Animation Library 1 for the Unreal skeleton | Already in the free zip, but only as FBX | Free, needs Blender or FBX2glTF to convert | It would skip the retargeting step for library 1. The glTF version is retargeted, which works but isn't exact for fingers. |
