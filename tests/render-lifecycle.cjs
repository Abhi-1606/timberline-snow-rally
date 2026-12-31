const { args: browserArgs, launch } = require('./support/browser.cjs');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch({ args: browserArgs });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 620 }, reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      let id = 0;
      window.bufferIds = new Set();
      const original = WebGLRenderingContext.prototype.createBuffer;
      const destroy = WebGLRenderingContext.prototype.deleteBuffer;
      WebGLRenderingContext.prototype.createBuffer = function () {
        const buffer = original.call(this);
        if (buffer) {
          buffer.testId = ++id;
          window.bufferIds.add(id);
        }
        return buffer;
      };
      WebGLRenderingContext.prototype.deleteBuffer = function (buffer) {
        if (buffer) window.bufferIds.delete(buffer.testId);
        return destroy.call(this, buffer);
      };
    });
    await page.goto('file://' + process.cwd() + '/index.html');
    const click = id => page.locator('[data-go="' + id + '"]').click();
    const buffers = () => page.evaluate(() => bufferIds.size);
    const drawn = () =>
      page.evaluate(
        () =>
          new Promise(done => {
            let left = 20;
            (function next() {
              left-- ? requestAnimationFrame(next) : done();
            })();
          })
      );
    await click('setup');
    await drawn();
    // Models (people) load in the background and add their buffers once; start counting when that has settled.
    let baseline = await buffers();
    for (let i = 0; i < 30; i++) {
      await drawn();
      const now = await buffers();
      if (now === baseline && i > 2) break;
      baseline = now;
    }
    for (let i = 0; i < 3; i++)
      for (let track = 1; track <= 5; track++) {
        await click('track-' + (track % 5));
        await drawn();
      }
    const after = await buffers();
    // Spectator poses are built as they come into view, so the count breathes by a few. A leak adds far more.
    assert(Math.abs(after - baseline) <= 8, 'buffers grew from ' + baseline + ' to ' + after);
    console.log({ baseline, after });
  } finally {
    await browser.close();
  }
})();
