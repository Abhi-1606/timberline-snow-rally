// Shared browser options and screenshot folder for every browser suite.
// macOS uses the real GPU. Elsewhere, or with TIMBERLINE_SOFTWARE=1, Chromium renders in software.
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const software = process.env.TIMBERLINE_SOFTWARE === '1' || process.platform !== 'darwin';
// Audio runs on a timer instead of a sound card, so tests are silent and behave the same with no speakers or a stalled
// audio device (as on CI machines).
const args = [
  '--enable-unsafe-swiftshader',
  '--disable-audio-output',
  ...(software ? [] : ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'])
];
const folder = join(process.env.TIMBERLINE_SHOTS || tmpdir(), 'timberline-tests');
mkdirSync(folder, { recursive: true });

// The game is made of ES modules, which browsers do not load from file:// addresses. Each test run serves the
// project folder on a local port, and pages asked to open a file:// address in the project open it from there.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.webmanifest': 'application/manifest+json'
};
let server = null,
  origin = '';
function serve() {
  if (server) return Promise.resolve();
  const root = process.cwd();
  server = http.createServer((request, response) => {
    let file = path.join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    if (!file.startsWith(root)) {
      response.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (error, body) => {
      if (error) {
        response.writeHead(404).end();
        return;
      }
      response
        .writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' })
        .end(body);
    });
  });
  server.unref();
  return new Promise(done =>
    server.listen(0, '127.0.0.1', () => {
      origin = 'http://127.0.0.1:' + server.address().port;
      done();
    })
  );
}
const project = () => pathToFileURL(process.cwd()).href;
const served = address =>
  typeof address === 'string' && address.startsWith(project() + '/') ? origin + address.slice(project().length) : address;

// Pages opened here wait for the game itself, never for a fixed time. Opening or reloading returns once the menu
// has been drawn, and clicks wait as long as a slow computer needs.
const patience = software ? 120000 : 45000;
function ready(page) {
  page.setDefaultTimeout(patience);
  page.setDefaultNavigationTimeout(patience);
  // The title screen opens a session once. Suites start at the menu unless the address asks for the title.
  page.addInitScript(() => {
    try {
      if (!/[?&]title\b/.test(location.search)) sessionStorage.setItem('timberline.title', 'seen');
    } catch {
      /* storage can be blocked */
    }
  });
  const drawn = () => page.waitForFunction(() => document.documentElement.dataset.ready === 'yes' || !document.querySelector('#game'));
  for (const name of ['goto', 'reload']) {
    const own = page[name].bind(page);
    page[name] = async (...input) => {
      if (name === 'goto') input[0] = served(input[0]);
      let reply;
      try {
        reply = await own(...input);
      } catch (error) {
        // On slow machines (the CI runners) a reload can be aborted while the page is still busy navigating;
        // let it settle and try once more.
        if (!/ERR_ABORTED|frame was detached/.test(String(error?.message))) throw error;
        await page.waitForLoadState('load').catch(() => {});
        reply = await own(...input);
      }
      await drawn();
      return reply;
    };
  }
  // Waits for whole drawn frames, whatever their speed.
  page.drawn = (frames = 12) =>
    page.evaluate(
      n =>
        new Promise(done => {
          (function next() {
            n-- ? requestAnimationFrame(next) : done();
          })();
        }),
      frames
    );
  return page;
}
async function launch(options = { args }, type = require('playwright').chromium) {
  await serve();
  const browser = await type.launch(options),
    open = browser.newPage.bind(browser),
    context = browser.newContext.bind(browser);
  browser.newPage = async (...input) => ready(await open(...input));
  browser.newContext = async (...input) => {
    const made = await context(...input),
      page = made.newPage.bind(made);
    made.newPage = async () => ready(await page());
    return made;
  };
  return browser;
}
module.exports = {
  args,
  software,
  launch,
  shot: name => join(folder, name),
  served: address => served(address),
  get origin() {
    return origin;
  }
};
