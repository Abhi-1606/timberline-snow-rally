// @ts-check
// Every asset the game ships that was not made by its own code, with its licence. The in-game Credits screen and
// `npm run assets` both read this list; assets/CREDITS.md explains it for people.

/**
 * @typedef {object} Credit
 * @property {string} what what the game uses it for
 * @property {string[]} files shipped files, relative to assets/ (a * matches any text)
 * @property {string} title the asset's own name
 * @property {string} author
 * @property {string} source where it was downloaded
 * @property {'CC0-1.0' | 'OFL-1.1' | 'MIT' | 'Bought' | 'Project'} licence
 * @property {string} [licenceFile] copy of the licence, relative to assets/
 * @property {string} [changes] what was changed
 * @property {string} [date] when it was downloaded, YYYY-MM-DD
 */

/** @type {{ group: string, items: Credit[] }[]} */
export const credits = [
  {
    group: 'Sound',
    items: [
      {
        what: 'Alpine Works engine at about 6,300 rpm, on the throttle',
        files: ['audio/four-cylinder-6300-on.js'],
        title: '21_6500_4062.wav',
        author: 'Chippy569',
        source: 'https://freesound.org/people/Chippy569/sounds/162522/',
        licence: 'CC0-1.0',
        licenceFile: 'licenses/four-cylinder-6300-on.txt',
        changes: 'Looped, softened its strongest note, matched in tone and level',
        date: '2026-12-31'
      }
    ]
  },
  {
    group: 'Fonts',
    items: [
      {
        what: 'Headings and numbers',
        files: ['barlow-condensed-latin-*.woff2'],
        title: 'Barlow Condensed',
        author: 'The Barlow Project Authors',
        source: 'https://github.com/jpt/barlow',
        licence: 'OFL-1.1',
        licenceFile: 'barlow-license.txt'
      },
      {
        what: 'Menus and text',
        files: ['inter-latin-wght-normal.woff2'],
        title: 'Inter',
        author: 'The Inter Project Authors',
        source: 'https://github.com/rsms/inter',
        licence: 'OFL-1.1',
        licenceFile: 'inter-license.txt'
      }
    ]
  },
  {
    group: 'People',
    items: [
      {
        what: 'Spectators, marshals, crews, drivers and co-drivers: eight characters in their own clothes, coloured and sized by the game',
        files: ['models/person-*.glb'],
        title: 'Timberline people',
        author: 'Timberline, from MakeHuman CC0 assets (makehuman_system, culturalibre, MargaretToigo, Cortu)',
        source: 'This project (assets/source/blender/build_people.py, with MPFB 2 and the MakeHuman asset packs)',
        licence: 'CC0-1.0',
        licenceFile: 'licenses/makehuman-cc0.txt',
        changes:
          'Bodies, skins and eyes from MakeHuman; full-face helmet, ankle boots and trousers fitted from MakeHuman CC0 clothes; jackets, hi-vis wear, suits, gloves, hats, scarves and hair made in Blender for this project; T-posed to the Universal Base Characters skeleton (CC0, licenses/universal-base-characters.txt); levels of detail made',
        date: '2026-12-31'
      },
      {
        what: 'How people stand, walk, kneel, carry, cheer and drive',
        files: ['models/people-clips.glb'],
        title: 'Universal Animation Library',
        author: 'Quaternius',
        source: 'https://quaternius.com/packs/universalanimationlibrary.html (libraries 1 and 2, from OpenGameArt)',
        licence: 'CC0-1.0',
        licenceFile: 'licenses/universal-animation-library.txt',
        changes: '20 clips chosen; library 1 retargeted from its own skeleton onto the characters\' skeleton',
        date: '2026-12-31'
      }
    ]
  },
  {
    group: 'Pictures',
    items: [
      {
        what: 'Skies that light and reflect in the world: Horn-koppe Snow (morning), Passendorf Snow (midday), Stierberg Sunrise (sunset), Birchwood (blue twilight) and Snow Field (overcast)',
        files: ['textures/sky-*.ktx2'],
        title: 'Poly Haven winter skies',
        author: 'Grzegorz Wronkowski and Sergej Majboroda (Poly Haven)',
        source: 'https://polyhaven.com/hdris',
        licence: 'CC0-1.0',
        licenceFile: 'licenses/poly-haven-skies.txt',
        changes: 'Sun cut out, blurred into eight levels for rough and shiny surfaces, shrunk to 128 x 64, lighting numbers worked out',
        date: '2026-12-31'
      },
      {
        what: 'The four rally cars, rebuilt in Blender from the game\'s own designs',
        files: ['models/alpine-works*.glb', 'models/frost-rs*.glb', 'models/blizzard-gt*.glb', 'models/timber-x*.glb'],
        title: 'Timberline rally cars',
        author: 'Timberline',
        source: 'This project (assets/source/blender/build_cars.py)',
        licence: 'Project'
      },
      {
        what: 'Track previews on the Quick Race screen, captured from the game',
        files: ['track-*.jpg'],
        title: 'Track previews',
        author: 'Timberline',
        source: 'This project',
        licence: 'Project'
      },
      {
        what: 'Browser tab icon',
        files: ['timberline-icon.png'],
        title: 'Timberline icon',
        author: 'Timberline',
        source: 'This project',
        licence: 'Project'
      }
    ]
  }
];

/** Licence names as players see them. */
export const licenceNames = {
  'CC0-1.0': 'CC0 1.0 (public domain)',
  'OFL-1.1': 'SIL Open Font License 1.1',
  MIT: 'MIT',
  Bought: 'Bought with a game licence',
  Project: 'Made for Timberline'
};
