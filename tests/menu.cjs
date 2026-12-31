// Build 20 start: the title screen, the main menu, its car arrows, credits, modes and the daily challenge.
const { args, launch, software } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const { pathToFileURL } = require('node:url');
const { readFileSync } = require('node:fs');
const modules = require('./support/modules.cjs');
const assert = require('node:assert/strict');
const url = pathToFileURL(process.cwd() + '/index.html').href;
const game = readFileSync('game.js', 'utf8').replace(
  loose('  resize(); setupSavedRace();'),
  `window.qaMenu={
    get status(){return {screen,state,mode,track:trackData.courses.indexOf(course),car:garageSave.selected,
      weather:weatherMode,day:dayMode,daily:dailyRun&&{...dailyRun}};},
    today:()=>dailyToday()};
  resize(); setupSavedRace();`
);

// The daily rules on their own: the same date always gives the same race, and saves are cleaned.
function dailyRules() {
  const context = { window: {} };
  Object.assign(context.window, modules('rally-daily.js'));
  const daily = context.window.rallyDaily,
    counts = { tracks: 5, cars: 4, weathers: 5, times: 4 };
  const a = daily.forDate(new Date(2026, 11, 31), counts),
    b = daily.forDate(new Date(2026, 11, 31, 23, 59), counts);
  assert.deepEqual({ ...a }, { ...b }, 'one challenge a day');
  assert.equal(a.id, '2026-12-31');
  const year = Array.from({ length: 365 }, (_, i) => daily.forDate(new Date(2026, 0, 1 + i), counts));
  for (const key of ['track', 'car', 'weather', 'day']) {
    const seen = new Set(year.map(d => d[key]));
    assert.equal(seen.size, counts[{ track: 'tracks', car: 'cars', weather: 'weathers', day: 'times' }[key]], key + ' covers every choice');
  }
  assert(
    year.some((d, i) => i && (d.track !== year[i - 1].track || d.car !== year[i - 1].car)),
    'days differ'
  );
  const store = daily.validate(null);
  assert.deepEqual({ ...daily.record(store, a.id, 90) }, { best: true, previous: null });
  assert.deepEqual({ ...daily.record(store, a.id, 95) }, { best: false, previous: 90 });
  assert.deepEqual({ ...daily.record(store, a.id, 80) }, { best: true, previous: 90 });
  assert.deepEqual({ ...store.days[a.id] }, { best: 80, tries: 3 });
  const old = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [
      '2026-10-' + String((i % 28) + 1).padStart(2, '0') + (i >= 28 ? 'x' : ''),
      { best: 60, tries: 1 }
    ])
  );
  const clean = daily.validate({
    version: 1,
    days: { ...old, '2026-12-01': { best: -1, tries: 1 }, '2026-12-02': { best: 70, tries: 2 } }
  });
  assert.equal(Object.keys(clean.days).length, 29, 'bad dates and times are dropped');
  const many = daily.validate({
    version: 1,
    days: Object.fromEntries(Array.from({ length: 45 }, (_, i) => [daily.day(new Date(2026, 0, 1 + i)), { best: 50, tries: 1 }]))
  });
  assert.equal(Object.keys(many.days).length, 30, 'only the last 30 days are kept');
  assert.equal(Object.keys(many.days).sort()[0], daily.day(new Date(2026, 0, 16)));
  assert.equal(Object.keys(daily.validate({ version: 2 }).days).length, 0, 'an unknown version starts fresh');
}
dailyRules();

(async () => {
  const browser = await launch({ args });
  const open = async ({ query = '', viewport = { width: 1280, height: 720 }, touch = false, reduced = false } = {}) => {
    const context = await browser.newContext({ viewport, hasTouch: touch, reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const page = await context.newPage(),
      problems = [];
    page.on('pageerror', e => problems.push(e.message));
    page.on('console', m => {
      // Chromium's software renderer reads every WebGL frame back to show it, and says so even for a blank WebGL page,
      // so that one warning is expected there. With a graphics processor the game must cause none.
      if (['error', 'warning'].includes(m.type()) && !(software && /ReadPixels/.test(m.text()))) problems.push(m.text());
    });
    await page.route('**/game.js', route => route.fulfill({ contentType: 'text/javascript', body: game }));
    await page.goto(url + query);
    page.status = () => page.evaluate(() => qaMenu.status);
    page.go = id => page.locator(`[data-go="${id}"]`).first().click();
    return { page, problems, context };
  };
  // Boxes that touch each other, to catch buttons drawn over buttons.
  const overlaps = page =>
    page.evaluate(() => {
      const boxes = [...document.querySelectorAll('#start-screen button')]
        .filter(b => b.offsetParent)
        .map(b => [b.dataset.go, b.getBoundingClientRect()]);
      const hits = [];
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const [n, a] = boxes[i],
            [m, b] = boxes[j];
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) hits.push(n + '/' + m);
        }
      const out = boxes
        .filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
        .map(([n]) => n);
      return { hits, out };
    });
  try {
    await Promise.all([
      // The title screen shows once a session and any key leaves it.
      (async () => {
        const { page, problems, context } = await open({ query: '?title' });
        assert.equal((await page.status()).screen, 'title');
        assert.match(await page.locator('.title-prompt').innerText(), /press any key/i);
        assert.equal(await page.locator('[data-go=setup]').count(), 0, 'the menu waits behind the title');
        await page.waitForTimeout(450);
        await page.keyboard.press('KeyX');
        await page.waitForFunction(() => qaMenu.status.screen === 'home');
        assert.equal(await page.evaluate(() => document.activeElement.dataset.go), 'setup', 'RACE has the focus');
        await page.reload();
        assert.equal((await page.status()).screen, 'home', 'the title is not shown twice in one session');
        const tap = await context.newPage();
        await tap.route('**/game.js', route => route.fulfill({ contentType: 'text/javascript', body: game }));
        await tap.addInitScript(() => sessionStorage.removeItem('timberline.title'));
        await tap.goto(url + '?title');
        assert.equal(await tap.evaluate(() => qaMenu.status.screen), 'title');
        await tap.waitForTimeout(450);
        await tap.mouse.click(640, 360);
        await tap.waitForFunction(() => qaMenu.status.screen === 'home');
        assert.deepEqual(problems, []);
        await context.close();
      })(),
      // The menu: one RACE button, a row of three, two cards, four corner icons and the car.
      (async () => {
        const { page, problems, context } = await open();
        assert.equal((await page.status()).screen, 'home');
        assert.equal(await page.evaluate(() => document.activeElement.dataset.go), 'setup');
        assert.equal(await page.locator('.home-row button').count(), 3);
        assert.deepEqual(await page.locator('.home-row button').allInnerTexts(), ['CAREER', 'MODES', 'GARAGE']);
        assert.equal(await page.locator('nav.corner button').count(), 4);
        for (const name of ['Settings', 'How to Play', 'Records', 'Credits'])
          assert.equal(await page.locator(`nav.corner [aria-label="${name}"]`).count(), 1, name);
        assert.match(await page.locator('[data-card=continue]').innerText(), /first race/i);
        const today = await page.evaluate(() => qaMenu.today());
        assert.match(await page.locator('[data-card=daily]').innerText(), /daily challenge/i);
        assert.deepEqual(await overlaps(page), { hits: [], out: [] });
        // Car arrows change the car, save it, and wrap around.
        const name = () => page.locator('.home-car strong').innerText();
        const first = await name(),
          start = (await page.status()).car;
        await page.go('car-next');
        assert.notEqual(await name(), first);
        assert.equal((await page.status()).car, (start + 1) % 4);
        assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('timberline.garage'))).selected, (start + 1) % 4);
        assert.equal(await page.evaluate(() => document.activeElement.dataset.go), 'car-next', 'focus stays on the arrow');
        await page.go('car-prev');
        await page.go('car-prev');
        assert.equal((await page.status()).car, (start + 3) % 4);
        await page.go('car-next');
        assert.equal(await name(), first);
        // Tab walks the menu in reading order.
        await page.locator('[data-go=setup]').focus();
        const order = [];
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press('Tab');
          order.push(await page.evaluate(() => document.activeElement.dataset.go));
        }
        assert.deepEqual(order.slice(0, 3), ['career', 'modes', 'garage']);
        // Credits, then back.
        await page.go('credits');
        assert.match(await page.locator('div.credits').innerText(), /Chippy569/);
        assert.equal(await page.locator('.panel h2').textContent(), 'Credits');
        assert.match(await page.locator('div.credits').innerText(), /Barlow Condensed[\s\S]*SIL Open Font License/i);
        await page.keyboard.press('Escape');
        assert.equal((await page.status()).screen, 'home');
        // Modes lists the academy and the daily challenge.
        await page.go('modes');
        for (const id of ['mode-trial', 'mode-championship', 'mode-elimination', 'mode-practice', 'academy', 'daily'])
          assert.equal(await page.locator(`.mode-list [data-go="${id}"]`).count(), 1, id);
        await page.keyboard.press('Escape');
        // The daily challenge drives today's car and track, then gives the car back.
        await page.go('daily');
        await page.waitForFunction(() => qaMenu.status.state !== 'menu');
        const run = await page.status();
        assert.equal(run.mode, 'trial');
        assert.deepEqual([run.track, run.car, run.weather, run.day], [today.track, today.car, today.weather, today.day]);
        await page.waitForFunction(() => qaMenu.status.state === 'racing');
        await page.keyboard.press('Escape');
        await page.go('confirm');
        await page.go('home');
        await page.waitForFunction(() => qaMenu.status.screen === 'home');
        assert.equal((await page.status()).car, start, "the player's own car comes back");
        assert.equal((await page.status()).daily, null);
        assert.deepEqual(problems, []);
        await context.close();
      })(),
      // Phones and short screens: everything fits, nothing overlaps; reduced motion skips the flyby.
      (async () => {
        for (const [viewport, touch] of [
          [{ width: 390, height: 570 }, true],
          [{ width: 844, height: 390 }, true],
          [{ width: 1920, height: 1080 }, false],
          [{ width: 2560, height: 1080 }, false]
        ]) {
          const { page, problems, context } = await open({ viewport, touch });
          const fit = await overlaps(page);
          assert.deepEqual(fit, { hits: [], out: [] }, viewport.width + '×' + viewport.height);
          if (viewport.width === 390) {
            const menu = await page.locator('.home .panel').boundingBox();
            assert(menu.y + menu.height < 537, 'room for the browser toolbar');
          }
          assert.deepEqual(problems, []);
          await context.close();
        }
        const { page, context } = await open({ query: '?title', reduced: true });
        assert.equal((await page.status()).screen, 'title');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.title-prompt')).animationName), 'none');
        await context.close();
      })()
    ]);
    console.log('PASS title once per session, main menu layout, car arrows, credits, modes, daily challenge, phones and wide screens');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
