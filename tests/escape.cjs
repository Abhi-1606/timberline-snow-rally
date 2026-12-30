// Text a player types, a backup carries or a replay stores is shown as text and never runs.
const { args, launch } = require('./support/browser.cjs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const evil = tag => '<img src="x" data-planted="' + tag + '" onerror="window.planted=(window.planted||[]).concat(\'' + tag + '\')">';
(async () => {
  const browser = await launch({ args });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const problems = [];
    page.on('pageerror', e => problems.push(e.message));
    page.on('console', m => {
      if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) problems.push(m.text());
    });
    // Saves an old version or a hand-edited backup could leave behind.
    await page.addInitScript(`window.evil=${evil.toString()};`);
    await page.addInitScript(() => {
      if (localStorage.getItem('planted')) return;
      localStorage.setItem('planted', '1');
      const record = {
        track: 'whiteout',
        mode: 'quick',
        time: 200000,
        times: [66000, 67000, 67000],
        field: 6,
        place: 2,
        physics: 13,
        vehicle: 0,
        damageMode: 2,
        difficulty: 2,
        weather: 0,
        day: 0,
        tire: 0,
        number: evil('number'),
        status: evil('status'),
        assists: evil('assists'),
        replayId: evil('replay')
      };
      localStorage.setItem('timberline.records', JSON.stringify([record]));
      localStorage.setItem(
        'timberline.garage',
        JSON.stringify({ version: 1, selected: 0, builds: { 0: { paint: evil('paint'), number: evil('garage number') } } })
      );
    });
    await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
    const go = async id => {
      await page
        .locator('[data-go="' + id + '"]')
        .first()
        .click();
      await page.drawn(2);
    };
    // Records list the hand-made race.
    await go('records');
    assert.match(await page.locator('#start-screen').innerText(), /<img src="x"/, 'the status is shown as plain text');
    // A replay saved under a hostile title, with hostile names and event labels inside.
    const saved = await page.evaluate(async () => {
      const { rallyReplay: replay } = await import('/rally-replay.js'),
        { rallyGarage: garage } = await import('/rally-garage.js');
      const car = {
        id: 0,
        distance: 18,
        x: 0,
        yaw: 0,
        speed: 100,
        gear: 3,
        health: 100,
        throttle: 0.75,
        wheels: Array.from({ length: 4 }, () => ({ compression: 0.12 }))
      };
      const recorder = replay.recorder({
        track: 'whiteout',
        cars: [{ vehicle: { index: 0, build: garage.defaults(0) }, tire: 0, name: evil('driver') }]
      });
      const weather = { snow: 0.1, wind: 2, fog: 0.004, grip: 0.99, cover: 0.4, name: evil('weather name') };
      for (const t of [0, 500, 1000]) {
        car.distance = 18 + t / 20;
        recorder.sample(
          {
            t,
            day: 1,
            penalty: 0,
            checkpoint: 1,
            weather,
            road: { cover: 0.2, pixels: new Uint8Array(4096) },
            cars: [car],
            recovery: null
          },
          true
        );
      }
      recorder.mark(500, 'collision', evil('event'));
      const record = recorder.end({ status: evil('replay status'), label: evil('label') });
      record.meta.cars[0].name = evil('driver');
      record.meta.weatherLabel = evil('weather label');
      await replay.put(record, true, evil('title'));
      return replay.valid(record);
    });
    assert(saved, 'the planted replay is a valid replay');
    // The library is read when the records open.
    await page.reload();
    await go('records');
    await go('library');
    await page.waitForFunction(() => document.querySelector('.replay-entry'));
    const library = await page.locator('#start-screen').innerText();
    assert.match(library, /<img src="x" data-planted="title"/i, 'the title is shown as text');
    assert.match(library, /data-planted="replay status"/, 'the stored status is shown as text');
    await page.locator('.replay-entry [data-go^="telemetry-"]').first().click();
    await page.drawn(2);
    await page.locator('[data-go="library"]').first().click();
    await page.drawn(2);
    await page.locator('.replay-entry [data-go^="watch-"]').first().click();
    await page.waitForFunction(() => !document.querySelector('#studio').hidden);
    await page.drawn(4);
    // Career profile names come from text boxes (at most 28 characters).
    await page.keyboard.press('Escape');
    await page.goto(page.url());
    await go('career');
    await go('career-tab:profile');
    await page.locator('input[name="name"]').fill('<b data-planted=name>N</b>');
    await page.locator('input[name="team"]').fill('<b data-planted=team>T</b>');
    await go('career-profile');
    assert.match(await page.locator('#start-screen').innerText(), /<b data-planted=name>N<\/b>/, 'the driver name is shown as typed');
    // After a reload, every page that showed planted text is checked once more.
    await page.reload();
    await go('records');
    await go('library');
    const planted = await page.evaluate(() => ({
      ran: window.planted ?? [],
      made: [...document.querySelectorAll('[data-planted]')].map(n => n.dataset.planted)
    }));
    assert.deepEqual(planted, { ran: [], made: [] }, 'no planted markup became part of a page');
    assert.deepEqual(problems, []);
    console.log('PASS saved, imported and typed text is always shown as text');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
