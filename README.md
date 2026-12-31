# 🏔️ Timberline: Snow Rally

**Race through snow, ice and midnight storms, right in your browser.**

Timberline is a 3D winter rally game built from scratch in plain JavaScript and WebGL, with no game engine and no dependencies. Slide through hairpins, fight AI rivals across five tracks, build your career, upgrade your car, then relive the best moments in replay and photo mode.

🏁 5 tracks · 🚗 4 cars · 🏆 Career and Championship · 🎥 Replays and photo mode · 🎮 Keyboard, controller and touch

![Racing on Whiteout Pass](docs/images/race-chase-view.jpg)

## Play

Serve the folder with any web server and open it, for example `python3 -m http.server 8000` and then
http://localhost:8000. The game is plain ES modules with no build step. Browsers do not run modules from a file
opened straight from disk, so for that use the built copy: `npm run build`, then open `dist/index.html`.

For development, with Node.js 20 or later:

```sh
npm install
npm run dev        # serves the game at http://localhost:5173 and reloads on changes
npm run build      # makes a copy in dist/ that also opens straight from disk
npm run preview    # serves dist/
```

Controller bindings, touch controls and key remapping are in Settings.

## Tests

The game itself has no dependencies. The tools are development dependencies with pinned versions:
Playwright for the browser tests, Vitest for the logic tests, ESLint, Prettier, TypeScript (type checking only) and Vite.

```sh
npm install
npx playwright install chromium
npm test           # logic tests, then every browser suite
npm run test:unit  # only the logic tests (a few seconds)
npm run lint
npm run typecheck  # checks the files marked // @ts-check
npm run format     # rewrites the code in the project's style
npm run assets     # builds models and textures from assets/source/, checks budgets, credits and licences
npm run assets:fetch  # downloads the original assets listed in assets/source/sources.json
```

Logic tests are in `tests/unit/` and need no browser. Browser suites are in `tests/`, one per feature, such as
`cockpit`, `career`, `controls`, `replays` and `weather`. `npm test -- audio chase` runs only the named browser suites.
Screenshots go to your system's temporary folder. GitHub Actions runs every check on each push, with software rendering.

## Status

Early access, Build 19. Progress is saved in your browser. A computer with a graphics processor is recommended. Phones and physical controllers have not been fully tested on real hardware.

See the [changelog](CHANGELOG.md) and [release checks](RELEASE-QA.md) for details.

## Font licenses

Inter and Barlow Condensed are used under the SIL Open Font License. The license texts are in `assets`.
