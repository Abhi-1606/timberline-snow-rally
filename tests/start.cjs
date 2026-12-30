// Start-up: the loading screen, quiet and reported errors, and the driving hint.
const { args, launch } = require('./support/browser.cjs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const url = pathToFileURL(process.cwd() + '/index.html').href;
(async () => {
  const browser = await launch({ args });
  try {
    const open = async (setup, query = '') => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }),
        said = [],
        problems = [];
      page.on('pageerror', e => problems.push(e.message));
      page.on('console', m => {
        if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) said.push(m.text());
      });
      await page.exposeFunction('stage', text => said.stages.push(text));
      said.stages = [];
      if (setup) await page.addInitScript(setup);
      await page.addInitScript(() => {
        const watch = () => {
          const note = document.querySelector('#loading [role=status]');
          if (!note) return setTimeout(watch, 5);
          new MutationObserver(() => window.stage(note.textContent)).observe(note, { childList: true, subtree: true, characterData: true });
        };
        watch();
      });
      await page.goto(url + query);
      return { page, said, problems };
    };
    await Promise.all([
      // The four stages appear in order and the menu follows.
      (async () => {
        const { page, said, problems } = await open();
        const stages = [...new Set(said.stages)];
        assert.deepEqual(
          stages,
          ['Shaping the terrain', 'Planting the forest', 'Building the cars', 'Tuning the engines'],
          stages.join(', ')
        );
        assert.equal(await page.locator('#loading').isHidden(), true);
        assert.equal(await page.evaluate(() => document.querySelector('#loading progress').value), 100);
        assert(await page.locator('[data-go=race], [data-go=setup]').first().isVisible(), 'the menu is ready');
        // The keyboard hint keeps its separators.
        await page.locator('[data-go=setup]').click();
        await page.locator('[data-go=race]').click();
        await page.waitForFunction(() => document.querySelector('#drive-hint').textContent.length > 0);
        assert.equal(await page.locator('#drive-hint').innerText(), 'Space · Handbrake · R · Reset');
        assert.deepEqual([...said, ...problems], []);
        await page.close();
      })(),
      // Without WebGL there is less to build, but the screen still finishes.
      (async () => {
        const { page, said, problems } = await open(() => {
          const real = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
            return /webgl/.test(type) ? null : real.call(this, type, ...rest);
          };
        });
        assert.equal(await page.locator('#loading').isHidden(), true);
        assert.deepEqual(problems, []);
        assert(
          said.every(text => /Canvas renderer/.test(text)),
          said.join('\n')
        );
        await page.close();
      })(),
      // Refused storage is reported while developing and stays quiet for players.
      ...[
        ['?dev', true],
        ['', false]
      ].map(async ([query, development]) => {
        const { page, said, problems } = await open(() => {
          Storage.prototype.setItem = function () {
            throw new Error('storage is full');
          };
        }, query);
        await page.locator('[data-go=settings]').click();
        await page.drawn(3);
        const reported = said.filter(text => /^Timberline \(/.test(text));
        if (development)
          assert(
            reported.some(text => /storage is full/.test(text)),
            'development reports it: ' + said.join(' / ')
          );
        else assert.deepEqual(reported, [], 'players see no warnings');
        assert.deepEqual(problems, []);
        await page.close();
      })
    ]);
    console.log('PASS loading screen, development warnings and the driving hint');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
