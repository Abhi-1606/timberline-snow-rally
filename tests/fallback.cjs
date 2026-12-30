const { launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
// The race without WebGL: every car is drawn from the game's own designs and nothing is missing.
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch({});
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } }),
      errors = [],
      failed = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', r => failed.push(r.url()));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/.test(type) ? null : get.call(this, type, ...rest);
      };
      window.words = [];
      const write = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
        words.push(String(text));
        return write.call(this, text, ...rest);
      };
    });
    await page.route('**/game.js', r =>
      r.fulfill({
        contentType: 'text/javascript',
        body: readFileSync('game.js', 'utf8').replace(
          loose('  resize(); setupSavedRace();'),
          `
      window.go=()=>{mode='quick';opponents=5;startRace();countdown=.2;keys.gas=true;};window.now=()=>({state,moved:player.distance,cars:rivalAtlases.filter(Boolean).length});
      resize(); setupSavedRace();`
        )
      })
    );
    await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
    await page.evaluate(() => go());
    await page.waitForFunction(() => now().state === 'racing' && now().cars >= 3);
    const now = await page.evaluate(() => window.now());
    console.log(now);
    assert.equal(now.state, 'racing');
    assert(now.cars >= 3, 'rivals have sprites');
    const looks = await page.evaluate(async () => {
      const { createRallyFleet } = await import('/rally-cars.js'),
        { rallyCompetition } = await import('/rally-competition.js');
      return Array.from({ length: 5 }, (_, i) => {
        const sheet = createRallyFleet(false, rallyCompetition.opponentVehicle(i))[0],
          data = sheet.getContext('2d').getImageData(0, 0, 2880, 200).data;
        const filled = Array(9).fill(0);
        let sum = 0;
        for (let y = 0; y < 200; y++)
          for (let x = 0; x < 2880; x++) {
            const at = (y * 2880 + x) * 4;
            if (data[at + 3] > 128) {
              filled[Math.floor(x / 320)]++;
              sum += data[at] * 3 + data[at + 1] * 5 + data[at + 2] * 7;
            }
          }
        return { filled, sum };
      });
    });
    for (const look of looks)
      assert(
        look.filled.every(n => n > 6000 && n < 40000),
        'every angle is drawn ' + look.filled
      );
    assert.equal(new Set(looks.map(l => l.sum)).size, 5, 'rivals look different');
    assert(!(await page.evaluate(() => words)).some(t => /hyundai|yaris|puma|toyota|m-sport|i20/i.test(t)));
    assert.deepEqual(errors, []);
    assert.deepEqual(failed, []);
    console.log('PASS race without WebGL');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
