const { args: browserArgs, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await launch({ args: browserArgs });
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await context.addInitScript(() => {
      if (!localStorage.getItem('tested-legacy')) {
        localStorage.setItem('tested-legacy', 'true');
        localStorage.setItem('timberline.records', JSON.stringify([{ time: 93000, times: [93000], place: 2, field: 4 }]));
      }
    });
    const p = await context.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.route('**/game.js', route =>
      route.fulfill({
        contentType: 'text/javascript',
        body: fs.readFileSync('game.js', 'utf8').replace(
          loose('  resize(); setupSavedRace();'),
          `
  window.inspectGarage=()=>{
    const [acceleration,handling]=[{}, {right:true}].map((input,i)=>{
      const trial={...physics.makeMotion(),speed:i?45:0,spec:player.spec,tire:player.tire};
      for(let j=0;j<(i?18:120);j++) physics.step(trial,i?input:{gas:true},'snow',STEP);
      return i?trial.yawRate:trial.speed;
    });
    return {vehicle:player.vehicle,acceleration,handling,state,elapsed,penalty,record:records[0],
      distance:player.distance, speed:player.speed, distances:racers.map(racer=>racer.distance), view:renderedView};
  };
  window.runRace=()=>{
    for(let i=0;i<400;i++) update(STEP);
    for(let i=0;i<23500&&state==='racing';i++){
      const d=player.distance,h=scene3D.heading(d+55)-scene3D.heading(d);
      const error=Math.atan2(Math.sin(h),Math.cos(h))-player.yaw*Math.PI/180-player.x*.80-player.yawRate*.13-player.slip*.9-player.steer*.068;
      keys.right=error>.009;keys.left=error<-.009;keys.gas=player.speed<46;
      update(STEP);
    }
  };
  resize(); setupSavedRace();`
        )
      })
    );
    const url = 'file://' + process.cwd() + '/index.html';
    const click = key => p.locator('[data-go="' + key + '"]').click();
    const select = (key, i) => p.locator('[data-option="' + key + '"]').selectOption({ value: String(i) });
    const inspect = () => p.evaluate(() => inspectGarage());
    const wait = ms => p.drawn(Math.round(ms / 16));
    await p.goto(url);
    await click('garage');
    const modelStats = [];
    for (let index = 0; index < 4; index++) {
      await click('vehicle-' + index);
      assert.equal((await inspect()).vehicle.index, index);
      await select('garage-tire', index % 3);
      await click('garage-exit');
      await click('setup');
      await click('race');
      await p.waitForFunction(() => inspectGarage().state === 'racing');
      const gridDistance = (await inspect()).distance;
      await p.keyboard.down('w');
      await p.waitForFunction(() => {
        const now = inspectGarage();
        return now.speed > 10 && now.elapsed > 1100;
      });
      await p.keyboard.up('w');
      const moving = await inspect();
      assert(moving.distance > gridDistance && moving.speed > 10);
      modelStats.push([moving.acceleration, moving.handling]);
      for (const view of ['hood', 'cockpit', 'chase']) {
        await p.keyboard.press('c');
        await p.waitForFunction(v => inspectGarage().view === v, view);
      }
      await p.keyboard.press('Escape');
      const paused = await inspect();
      await wait(300);
      assert.deepEqual(await inspect(), paused);
      // Read in the same moment as the click, before the new race can move on.
      const again = await p.evaluate(() => {
        document.querySelector('[data-go="race"]').click();
        return inspectGarage();
      });
      assert.equal(again.elapsed, 0);
      assert(again.distance < 0);
      await p.keyboard.press('Escape');
      await click('confirm');
      await click('home');
      await click('garage');
    }
    assert.equal(new Set(modelStats.map(([a]) => a)).size, 4);
    assert.equal(new Set(modelStats.map(([, h]) => h)).size, 4);
    console.log('Each car drove all three views. Acceleration/turn response:', modelStats);
    for (let tire = 0; tire < 3; tire++) await select('garage-tire', tire);
    await click('garage-custom');
    for (const [field, count] of Object.entries({ paint: 6, livery: 6, wheels: 4, spoiler: 4, roof: 4 })) {
      for (let option = 0; option < count; option++) {
        await select('garage-' + field, option);
        const value = (await inspect()).vehicle.build[field];
        assert.equal(
          value,
          field === 'paint' ? await p.evaluate(async i => (await import('/rally-garage.js')).rallyGarage.paint[i], option) : option
        );
      }
    }
    for (const [field, color] of [
      ['paint', '#387694'],
      ['accent', '#f78254']
    ]) {
      await p.locator('[data-garage-color="' + field + '"]').fill(color);
    }
    await p.locator('#race-number').fill('76');
    await click('garage-confirm');
    await click('garage-cancel');
    const custom = (await inspect()).vehicle;
    assert.deepEqual(custom.build, {
      paint: '#387694',
      accent: '#f78254',
      number: '76',
      livery: 5,
      wheels: 3,
      tire: 2,
      spoiler: 3,
      roof: 3
    });
    await p.reload();
    await click('garage');
    assert.deepEqual((await inspect()).vehicle, custom);
    await click('garage-custom');
    await click('garage-confirm');
    await click('garage-reset');
    assert.equal((await inspect()).vehicle.build.number, '63');
    await p.locator('#race-number').fill('76');
    await click('garage-exit');
    await click('setup');
    assert.match(await p.locator('.setup .panel').innerText(), /Timber X #76/);
    await select('laps', 0);
    await select('opponents', 0);
    await click('race');
    await p.evaluate(() => runRace());
    const result = await inspect();
    assert.equal(result.state, 'finished');
    assert.match(await p.locator('.results .panel').innerText(), /Timber X #76/);
    await click('home');
    await click('records');
    const records = await p.evaluate(() => JSON.parse(localStorage.getItem('timberline.records')));
    assert.equal(records.filter(r => r.status !== 'Abandoned').length, 2);
    assert.equal(records.filter(r => r.status === 'Abandoned').length, 4);
    assert(records.some(r => r.vehicle === 3 && r.number === '76'));
    assert(records.some(r => r.time === 93000));
    assert.equal(errors.length, 0, errors.join('\n'));
    console.log('PASS customization, reset, reload, race results and legacy records');
  } finally {
    await browser.close();
  }
})();
