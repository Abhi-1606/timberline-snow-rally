const { args: browserArgs, launch } = require('./support/browser.cjs');
const assert = require('node:assert/strict');
(async () => {
  const b = await launch({ args: browserArgs });
  try {
    const p = await b.newPage({ viewport: { width: 1024, height: 640 }, reducedMotion: 'reduce' });
    await p.addInitScript(() => {
      const get = WebGLRenderingContext.prototype.getUniformLocation;
      const set = WebGLRenderingContext.prototype.uniform1f;
      const glare = new WeakSet();
      WebGLRenderingContext.prototype.getUniformLocation = function (program, name) {
        const location = get.call(this, program, name);
        if (name === 'uLampStrength' && location) glare.add(location);
        return location;
      };
      WebGLRenderingContext.prototype.uniform1f = function (location, value) {
        if (location && glare.has(location) && value) {
          window.beamActive = true;
          if (window.unlit) value = 0;
        }
        return set.call(this, location, value);
      };
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = callback =>
        raf(time => {
          callback(time);
          if (!window.sample) return;
          const scene = document.querySelector('#game-3d');
          const gl = scene.getContext('webgl');
          const width = Math.floor(scene.width * 0.54),
            height = Math.floor(scene.height * 0.47);
          const pixels = new Uint8Array(width * height * 4);
          gl.readPixels(Math.floor(scene.width * 0.23), Math.floor(scene.height * 0.22), width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          window.brightness = Array.from(
            { length: pixels.length / 4 },
            (_, i) => (pixels[i * 4] + pixels[i * 4 + 1] + pixels[i * 4 + 2]) / 3
          );
          window.sample = false;
        });
    });
    await p.goto('file://' + process.cwd() + '/index.html');
    for (const name of ['setup', 'track-4', 'race']) await p.click('[data-go="' + name + '"]');
    await p.waitForFunction(() => window.beamActive);
    await p.waitForFunction(() => !document.querySelector('#countdown').textContent.trim());
    await p.keyboard.press('c');
    await p.keyboard.press('c');
    await p.drawn(45);
    const luminance = async unlit => {
      await p.evaluate(v => {
        window.unlit = v;
        window.sample = true;
      }, unlit);
      await p.waitForFunction(() => window.sample === false);
      return await p.evaluate(() => window.brightness);
    };
    const lit = await luminance(false),
      dark = await luminance(true);
    const count = lit.filter((value, i) => value - dark[i] > 12).length;
    console.log({ illuminatedPixels: count, sampledPixels: lit.length });
    assert(count > lit.length * 0.025, 'the 3D headlight cone must illuminate a substantial patch of terrain');
  } finally {
    await b.close();
  }
})();
