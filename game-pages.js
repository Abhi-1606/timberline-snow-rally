// Menu screens: the HTML for the main menu, setup, garage, settings, records, results and the other panels.
// They read and change the game's state through the shared object that game.js passes in.
import { FX_EFFECTS } from './timberline-fx.js';
import { rallyReplay } from './rally-replay.js';
import { credits, licenceNames } from './assets/credits.js';

export function createPages(shared) {
  function recordReplayActions(record) {
    if (!record.replayId) return '<small>No replay recorded for this race.</small>';
    const id = record.replayId;
    if (!/^[a-z0-9-]{8,64}$/i.test(id)) return '<small>Replay unavailable on this device.</small>';
    if (id !== shared.latestReplay?.id && !shared.libraryItems.some(entry => entry.id === id && entry.version === 1)) {
      return '<small>Replay unavailable on this device.</small>';
    }
    return '<span>' + shared.button('watch-' + id, 'Replay') + shared.button('telemetry-' + id, 'Telemetry') + '</span>';
  }

  // Continue, Restart and Watch replay up front; the rest under "More".
  function resultsPage() {
    const more = [];
    let next,
      restart = '';
    if (shared.mode === 'career') {
      const nextRound = shared.careerEvent === 5 && shared.career.rounds.length > shared.careerRound && shared.career.rounds.length < 5;
      next = nextRound ? shared.button('career-race-5', 'Next round', 'primary') : shared.button('career', 'Continue', 'primary');
      if (nextRound) more.push(shared.button('career', 'Back to Career'));
      more.push(shared.button('career-service', 'Rally Service'), shared.button('home', 'Main Menu'));
    } else if (shared.mode === 'championship') {
      next =
        shared.series?.rounds.length < 5
          ? shared.button('series-next', 'Next Race', 'primary')
          : shared.button('series-screen', 'Championship standings', 'primary');
      if (shared.series?.rounds.length < 5) more.push(shared.button('service', 'Rally Service'));
      more.push(shared.button('home', 'Main Menu'));
    } else {
      next = shared.button('home', 'Continue', 'primary');
      restart = shared.button('race', 'Restart');
      if (!shared.dailyRun) more.push(shared.button('setup', 'Change Setup'));
    }
    if (shared.latestReplay) more.unshift(shared.button('telemetry-latest', 'Race Telemetry'), shared.button('save-replay', 'Save Replay'));
    const daily = shared.dailyResult
      ? '<p class="daily-note">Daily challenge · ' +
        (shared.dailyResult.best
          ? shared.dailyResult.previous
            ? 'New best, ' +
              shared.formatTime(shared.dailyRun && shared.dailyStore.days[shared.dailyRun.id]?.best) +
              ' (was ' +
              shared.formatTime(shared.dailyResult.previous) +
              ')'
            : 'First time today · ' + shared.formatTime(shared.dailyStore.days[shared.dailyRun?.id]?.best)
          : "Today's best stays " + shared.formatTime(shared.dailyResult.previous)) +
        '</p>'
      : '';
    return (
      shared.result +
      daily +
      (more.length
        ? '<div class="result-more" id="result-more" role="group" aria-label="More actions" hidden>' + more.join('') + '</div>'
        : '') +
      '<div class="result-actions">' +
      next +
      restart +
      (shared.latestReplay ? shared.button('watch-latest', 'Watch Replay') : '') +
      (more.length ? '<button type="button" data-go="result-more" aria-expanded="false" aria-controls="result-more">More</button>' : '') +
      '</div>'
    );
  }

  function settings() {
    const preset = shared.presets.findIndex(p => Object.keys(p).every(k => p[k] === shared.options[k]));
    const fields = {
      'Co-driver': () =>
        shared.toggle('Spoken calls', 'notesVoice') +
        shared.range('Voice volume', 'notesVolume') +
        shared.select('Call timing', 'notesTiming', ['Early', 'Normal', 'Late'], shared.options.notesTiming) +
        shared.select('Call detail', 'notesDetail', ['Simple', 'Detailed'], shared.options.notesDetail) +
        shared.toggle('Visual pace notes', 'notesVisual') +
        shared.toggle('Cockpit co-driver', 'notesModel') +
        shared.select(
          'Voice',
          'notesVoiceId',
          ['System default', ...shared.voice.voices().map(item => item.name.replace(/[<>&]/g, ''))],
          shared.options.notesVoiceId
        ),
      Graphics: () =>
        shared.select('Overall quality', 'quality', shared.qualityNames, preset) +
        shared.select(
          'Render resolution',
          'res',
          shared.resolutions.slice(0, shared.qualityNames.length).map(n => n + '%'),
          shared.resolutions.indexOf(shared.options.res)
        ) +
        (shared.scene3D
          ? shared.select('Vehicle shadows', 'shadow', ['Off', 'Soft', 'Layered'], shared.options.shadow) +
            shared.select('Environment detail', 'world', shared.labels, shared.options.world) +
            shared.select('Opponent detail', 'detail', shared.labels, shared.options.detail)
          : '') +
        shared.select('Snow particles', 'snow', shared.labels, shared.options.snow) +
        shared.toggle('Adaptive render resolution', 'adaptive') +
        (shared.scene3D?.ready
          ? shared.select('Shadow map resolution', 'shadowMap', ['512 px', '1024 px', '2048 px'], shared.options.shadowMap) +
            shared.range('Motion blur strength', 'blurStrength') +
            FX_EFFECTS.map(item => shared.toggle(item.name, shared.effectName(item.id))).join('')
          : '<p>Simplified Canvas renderer active. WebGL graphics controls require an available WebGL context.</p>') +
        shared.toggle('Camera shake', 'shake') +
        shared.toggle('Performance overlay', 'fps') +
        shared.fullscreenButton(),
      Audio: () =>
        shared.range('Master volume', 'master') +
        shared.range('Engine', 'engine') +
        shared.range('Rival engines', 'rivals') +
        shared.range('Interior sound', 'interior') +
        shared.range('Sound effects', 'sfx') +
        shared.range('Wind', 'wind') +
        shared.range('Trackside ambience', 'ambience') +
        shared.toggle('Mute', 'mute'),
      Gameplay: () =>
        shared.select('Damage', 'damage', shared.damageModel.modes, shared.options.damage) +
        shared.select('Windshield wipers', 'wipers', ['Off', 'Automatic', 'Manual'], shared.options.wipers) +
        shared.toggle('Condensed tow camera', 'fastTow') +
        shared.button('assists-screen', 'Driving assists', 'small') +
        shared.select('Handling preset', 'handling', ['Arcade', 'Balanced', 'Simulation'], shared.options.handling) +
        shared.range('Steering sensitivity', 'steer', 50, 150) +
        shared.select(
          'Camera preference',
          'view',
          shared.supportedViews().map(k => shared.viewNames[k]),
          Math.max(0, shared.supportedViews().indexOf(shared.camera.mode))
        ) +
        (shared.scene3D
          ? shared.select('Chase camera distance', 'chaseDistance', ['Near', 'Normal', 'Far'], shared.options.chaseDistance) +
            shared.range('Look sensitivity', 'look', 50, 150) +
            shared.range('Return to centre speed', 'lookReturn', 50, 200) +
            shared.range('Cockpit field of view', 'cockpitFov', 60, 100, '°', 1) +
            shared.range('Seat height', 'seatHeight', -10, 10, ' cm', 1) +
            shared.range('Seat forward', 'seatForward', -10, 10, ' cm', 1) +
            shared.toggle('Show wheel and arms', 'cockpitArms') +
            shared.range('Head movement', 'headMotion', 0, 100)
          : '') +
        shared.range('HUD scale', 'hud', 75, 125) +
        shared.select('Speed unit', 'units', ['KM/H', 'MPH'], Number(shared.options.units === 'MPH')),
      Controls: () =>
        '<h3>Keyboard</h3>' +
        shared.controls(true) +
        shared.button('reset', 'Reset keyboard', 'small') +
        '<h3>Controller</h3><p>Press a button on a compatible controller to wake it. Bindings swap when an assigned button is chosen.</p>' +
        shared.range('Left-stick dead zone', 'padDead', 0, 45) +
        shared.range('Controller steering', 'padSteer', 50, 150) +
        shared.toggle('Vibration', 'vibration') +
        Object.entries(shared.padBindings)
          .map(([key, index]) => shared.select(shared.actions[key], 'pad-map-' + key, shared.inputRules.labels, index))
          .join('') +
        shared.button('pad-defaults', 'Reset controller', 'small') +
        '<h3>Touch controls</h3>' +
        shared.select('Show touch controls', 'touchMode', ['Automatic', 'Always', 'Off'], shared.options.touchMode) +
        shared.toggle('Virtual steering wheel', 'touchWheel') +
        shared.range('Button size', 'touchSize', 70, 145) +
        shared.range('Button opacity', 'touchOpacity', 35, 100) +
        shared.range('Touch steering sensitivity', 'touchSensitivity', 50, 150),
      Accessibility: () =>
        shared.range('HUD scale', 'hud', 75, 125) +
        shared.toggle('High-contrast HUD', 'highContrast') +
        shared.toggle('Colorblind-friendly indicators', 'colorSafe') +
        shared.toggle('Reduced motion', 'reduced') +
        shared.toggle('Camera shake', 'shake') +
        shared.range('Camera shake strength', 'shakeStrength') +
        shared.range('Menu text size', 'textSize', 85, 135) +
        shared.select('Speed unit', 'units', ['KM/H', 'MPH'], Number(shared.options.units === 'MPH')),
      'Save Data': () =>
        '<p>Download your local career, settings, garage, ghost laps and records. Importing a backup replaces only the categories included in that file.</p>' +
        (shared.storage.status() ? '<p>' + shared.storage.status() + '</p>' : '') +
        shared.button('export-save', 'Download backup', 'primary') +
        (shared.state === 'menu'
          ? '<label class="save-file">Choose a backup to import <input id="save-import" type="file" accept=".json,application/json"></label>'
          : '<p>Return to the main menu to import a backup.</p>')
    };
    return (
      '<nav role="tablist" aria-label="Settings sections">' +
      shared.settingTabs
        .map(
          name =>
            '<button type="button" role="tab" data-go="tab-' +
            name +
            '" aria-selected="' +
            (name === shared.tab) +
            '" class="' +
            (name === shared.tab ? 'selected' : '') +
            '">' +
            name +
            '</button>'
        )
        .join('') +
      '</nav>' +
      '<div class="settings-fields" role="tabpanel" aria-label="' +
      shared.tab +
      '">' +
      fields[shared.tab]() +
      '</div>' +
      '<div role="status" id="message"></div><footer>' +
      shared.button('back', 'Back', 'primary') +
      shared.button('defaults', 'Restore defaults') +
      '</footer>'
    );
  }

  function garagePage() {
    const spec = shared.chosen(),
      config = shared.build(),
      up = shared.upgrade();
    const tabs =
      '<nav aria-label="Garage sections">' +
      shared.button('garage-fleet', 'Vehicles', shared.garageTab === 'fleet' ? 'selected' : '') +
      shared.button('garage-upgrades', 'Upgrades', shared.garageTab === 'upgrades' ? 'selected' : '') +
      shared.button('garage-custom', 'Customize', shared.garageTab === 'custom' ? 'selected' : '') +
      '</nav>';
    const selectField = (name, key, choices) => shared.select(name, 'garage-' + key, choices, config[key]);
    const upgradeField = (name, key, choices) => shared.select(name, 'upgrade-' + key, choices, up[key]);
    const paintNames = ['Arctic White', 'Midnight Black', 'Glacier Blue', 'Racing Red', 'Forest Green', 'Electric Lime', 'Custom color'];
    const picker = (name, key) => shared.row(name, `<input type="color" data-garage-color="${key}" value="${config[key]}">`);
    const upgrades = () =>
      upgradeField('Engine', 'engine', shared.garage.upgradeFields.engine) +
      selectField('Tires', 'tire', shared.garage.fields.tire) +
      upgradeField('Brakes', 'brakes', shared.garage.upgradeFields.brakes) +
      upgradeField('Suspension', 'suspension', shared.garage.upgradeFields.suspension) +
      upgradeField('Exhaust', 'exhaust', shared.garage.upgradeFields.exhaust) +
      '<p class="garage-test">Live measured performance with current upgrades and tires:</p><dl class="garage-stats">' +
      shared.garage
        .stats(shared.garageSave.selected, config.tire, up)
        .map(
          ([label, value, ratio]) =>
            `<div><dt>${label}</dt><dd>${value}</dd><meter aria-hidden="true" max="1" value="${Math.min(1, ratio)}"></meter></div>`
        )
        .join('') +
      '</dl>';
    const customization = () =>
      shared.select(
        'Paint preset',
        'garage-paint',
        paintNames,
        shared.garage.paint.indexOf(config.paint) < 0 ? 6 : shared.garage.paint.indexOf(config.paint)
      ) +
      picker('Body color', 'paint') +
      picker('Accent color', 'accent') +
      selectField('Livery', 'livery', shared.garage.fields.livery) +
      selectField('Wheel style', 'wheels', shared.garage.fields.wheels) +
      upgradeField('Rim finish', 'rimFinish', shared.garage.upgradeFields.rimFinish) +
      shared.row(
        'Racing number',
        '<input id="race-number" inputmode="numeric" pattern="[0-9]{1,2}" maxlength="2" value="' + config.number + '">'
      ) +
      selectField('Spoiler', 'spoiler', shared.garage.fields.spoiler) +
      selectField('Roof', 'roof', shared.garage.fields.roof) +
      shared.button('garage-confirm', 'Reset this vehicle', 'small');
    const fleet = () =>
      `<div class="vehicle-cards" aria-label="Vehicles">${shared.garage.cars
        .map(
          (item, index) =>
            `<button class="${shared.garageSave.selected === index ? 'selected' : ''}" data-go="vehicle-${index}" aria-pressed="${shared.garageSave.selected === index}" style="--paint:${shared.garageSave.builds[index].paint}"><i></i><span>${item.name}<small>#${shared.garageSave.builds[index].number}</small></span></button>`
        )
        .join('')}</div>` +
      `<p class="car-description">${spec.description}</p>` +
      selectField('Tires', 'tire', shared.garage.fields.tire) +
      `<p class="tire-note">${shared.garage.tires[config.tire].note}</p>` +
      '<p class="garage-test">Compacted snow unless marked off-road. Flat course, selected tires, assists off.</p><dl class="garage-stats">' +
      shared.garage
        .stats(shared.garageSave.selected, config.tire, up)
        .map(
          ([label, value, ratio]) =>
            `<div><dt>${label}</dt><dd>${value}</dd><meter aria-hidden="true" max="1" value="${Math.min(1, ratio)}"></meter></div>`
        )
        .join('') +
      '</dl>';
    return (
      tabs +
      (shared.garageTab === 'fleet' ? fleet() : shared.garageTab === 'upgrades' ? upgrades() : customization()) +
      shared.button('vehicle-test', 'Vehicle Test', 'small') +
      shared.button('test-settings', 'Test Conditions', 'small') +
      shared.button('service', 'Rally Service', 'small') +
      shared.button('garage-exit', shared.garageFrom === 'setup' ? 'Back to Quick Race' : 'Main Menu', 'primary') +
      '<div class="orbit-zone" aria-hidden="true"></div><div class="orbit-controls">' +
      shared.button('orbit-left', 'Rotate left', 'small') +
      shared.button('orbit-right', 'Rotate right', 'small') +
      shared.button('orbit-in', 'Zoom in', 'small') +
      shared.button('orbit-out', 'Zoom out', 'small') +
      '</div>' +
      (shared.sceneActive
        ? '<p class="orbit-help">Drag to rotate · Scroll to zoom</p>'
        : '<p class="orbit-help">Canvas preview · WebGL workshop unavailable</p>')
    );
  }

  function courseCard(item, index) {
    return `<button class="course-card ${item === shared.course ? 'selected' : ''}" style="--course-preview:url(${new URL('assets/track-' + item.id + '.jpg', document.baseURI).href})" data-go="track-${index}" aria-pressed="${item === shared.course}">
      <svg aria-hidden="true" viewBox="0 0 120 84"><path d="${item.mapPath}"/></svg>
      <span>${item.name}<small>${(item.meters / 1000).toFixed(2)} km · ${item.difficulty}</small></span>
    </button>`;
  }

  function raceSetup() {
    const laps = shared.records
      .filter(
        r =>
          r.physics === shared.PHYSICS_VERSION &&
          r.damageMode === shared.options.damage &&
          r.track === shared.course.id &&
          r.mode === shared.mode &&
          r.vehicle === shared.garageSave.selected &&
          r.tire === shared.build().tire &&
          r.weather === shared.weatherMode &&
          r.day === shared.dayMode &&
          r.assists === shared.assistKey() &&
          (shared.mode === 'trial' || r.difficulty === shared.difficulty)
      )
      .flatMap(r => r.times);
    const profile = shared.course.rows.map(point => point[1]),
      low = Math.min(...profile),
      high = Math.max(...profile);
    const elevation = profile
      .filter((_, i) => i % 5 === 0)
      .map(
        (height, i) =>
          ((i / (Math.ceil(profile.length / 5) - 1)) * 160).toFixed(1) +
          ',' +
          (38 - ((height - low) / Math.max(1, high - low)) * 31).toFixed(1)
      )
      .join(' ');
    const counts = {};
    for (let i = 0; i < 300; i++) {
      const type = shared.course.surface((i * shared.course.length) / 300, 0);
      counts[type] = (counts[type] ?? 0) + 1;
    }
    const split = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([type, n]) => shared.trackData.surfaces[type] + ' ' + Math.round(n / 3) + '%')
      .join(' · ');
    const corners = Object.entries(
      shared.course.turns.reduce((out, turn) => ((out[turn.severity] = (out[turn.severity] ?? 0) + 1), out), {})
    )
      .map(([name, n]) => n + ' ' + name.toLowerCase())
      .join(' · ');
    const description = `<div class="course-description"><h3>${shared.course.name}</h3><p>${shared.course.terrain}</p>
      <dl><div><dt>Route</dt><dd>${(shared.course.meters / 1000).toFixed(2)} km · ${shared.course.difficulty}</dd></div>
      <div><dt>Road, sampled at the centre</dt><dd>${split}</dd></div>
      <div><dt>Major corners</dt><dd>${corners}</dd></div>
      <div><dt>Expected conditions</dt><dd>${shared.weatherLabels[shared.weatherMode]} · ${shared.timeLabels[shared.dayMode]}</dd></div>
      <div><dt>Recommended</dt><dd>${shared.garage.tires[shared.course.tire].name}</dd></div>
      ${laps.length ? `<div><dt>Matching best</dt><dd>${shared.formatTime(Math.min(...laps))}</dd></div>` : ''}</dl>
      <figure class="elevation-profile"><svg viewBox="0 0 160 42" role="img" aria-label="Track elevation profile">
        <polyline points="${elevation}" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>
        <figcaption>Elevation · ${Math.round(low)}–${Math.round(high)} m</figcaption></figure></div>`;
    const solo = shared.mode === 'trial' || shared.mode === 'practice';
    const gridLabels = ['Random', ...Array.from({ length: shared.opponents + 1 }, (_, i) => 'P' + (i + 1))];
    return `<div class="courses" aria-label="Courses">${shared.trackData.courses.map(courseCard).join('')}</div>${description}
      <div class="race-options">
      ${shared.mode === 'quick' ? shared.select('Laps', 'laps', [1, 3, 5], [1, 3, 5].indexOf(shared.TOTAL_LAPS)) : ''}
      ${solo ? '' : shared.select('Opponents', 'opponents', [1, 2, 3, 4, 5], shared.opponents - 1)}
      ${
        solo
          ? ''
          : shared.select(
              'Difficulty',
              'difficulty',
              shared.competition.levels.map(level => level.name),
              shared.difficulty
            )
      }
      ${shared.mode === 'quick' ? shared.select('Starting grid', 'grid', gridLabels, shared.grid === -1 ? 0 : shared.grid === null ? shared.opponents + 1 : Math.min(shared.opponents, shared.grid) + 1) : ''}
      ${shared.select('Weather', 'weather', shared.weatherLabels, shared.weatherMode)}
      ${shared.select('Time of day', 'day', shared.timeLabels, shared.dayMode)}</div>
      <p>${shared.vehicleLabel(shared.garageSave.selected, shared.build().number)} · ${shared.garage.tires[shared.build().tire].name}</p>
      <footer>${
        shared.button('race', shared.mode === 'practice' ? 'Start Practice' : 'Start Race', 'primary') +
        (shared.mode === 'practice'
          ? shared.button('vehicle-test', 'Vehicle Test') + shared.button('test-settings', 'Test Conditions')
          : '') +
        shared.button('garage', 'Change vehicle') +
        shared.button('assists-screen', 'Driving assists') +
        shared.button('modes', 'Modes')
      }</footer>`;
  }

  function modeScreen() {
    const today = shared.dailyToday(),
      best = shared.dailyStore.days[today.id]?.best;
    const extra = [
      ['academy', 'Driving Academy', 'Seven short lessons, from the first corner to a damaged car.'],
      ['daily', 'Daily challenge', shared.dailyLabel(today) + (best ? " · Today's best " + shared.formatTime(best) : '')]
    ];
    return (
      '<div class="mode-list">' +
      [...shared.competition.modes.map(([id, title, description]) => ['mode-' + id, title, description]), ...extra]
        .map(([id, title, description]) => `<button data-go="${id}"><strong>${title}</strong><span>${description}</span></button>`)
        .join('') +
      '</div>' +
      shared.back()
    );
  }

  // What "Continue" picks up: a career, a championship, or the kind of race driven last.
  function continueTarget() {
    if (shared.storage.writable() && shared.career.attempt > 0) {
      const next = shared.careerRules.events.find((event, i) => !shared.career.scores[i].completed);
      return { go: 'career', title: 'Career', detail: shared.career.profile.name + ' · ' + (next ? next.name : 'Every event complete') };
    }
    if (shared.series && shared.series.rounds.length < 5)
      return {
        go: 'mode-championship',
        title: 'Championship',
        detail: 'Round ' + (shared.series.rounds.length + 1) + ' of 5 · ' + shared.trackData.courses[shared.series.rounds.length].name
      };
    return {
      go: 'setup',
      title: shared.records.length ? 'Quick Race' : 'First race',
      detail: shared.course.name + ' · ' + shared.TOTAL_LAPS + (shared.TOTAL_LAPS === 1 ? ' lap' : ' laps')
    };
  }

  function homePage() {
    const next = continueTarget(),
      today = shared.dailyToday(),
      best = shared.dailyStore.days[today.id]?.best;
    const conditions = shared.weatherLabels[shared.weatherMode] + ' · ' + shared.timeLabels[shared.dayMode];
    const car = shared.garage.cars[shared.garageSave.selected];
    return `<div class="brand"><h1>TIMBER<span>LINE</span></h1><div class="series"><i></i>Snow Rally</div></div>
      <div class="home-main">
        <button data-go="setup" class="race">Race<span>${shared.text(shared.course.name)} · ${shared.TOTAL_LAPS} ${shared.TOTAL_LAPS === 1 ? 'lap' : 'laps'}</span></button>
        <div class="home-row">${shared.button('career', 'Career') + shared.button('modes', 'Modes') + shared.button('garage', 'Garage')}</div>
        <div class="home-cards">
          <button data-go="continue" class="card" data-card="continue"><small>Continue</small><strong>${shared.text(next.title)}</strong><span>${shared.text(next.detail)}</span></button>
          <button data-go="daily" class="card" data-card="daily"><small>Daily challenge</small><strong>${shared.trackData.courses[today.track].name}</strong>
            <span>${shared.garage.cars[today.car].name} · ${shared.weatherLabels[today.weather]}${best ? ' · Best ' + shared.formatTime(best) : ''}</span></button>
        </div>
      </div>
      <section class="home-car" aria-label="Selected car">
        <button data-go="car-prev" class="arrow" aria-label="Previous car">‹</button>
        <div><small>#${shared.text(shared.build().number)} · ${car.description}</small><strong>${car.name}</strong><span>${shared.course.name} · ${conditions}</span></div>
        <button data-go="car-next" class="arrow" aria-label="Next car">›</button>
      </section>
      <nav class="corner" aria-label="More">${[
        ['settings', 'Settings'],
        ['help', 'How to Play'],
        ['records', 'Records'],
        ['credits', 'Credits']
      ]
        .map(
          ([id, label]) =>
            `<button data-go="${id}" class="icon" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${shared.icons[id]}"/></svg></button>`
        )
        .join('')}</nav>
      <div class="edition">Early access &nbsp;/&nbsp; Build 20</div>
      ${shared.scene3D?.ready ? '' : '<p class="renderer-note">Simplified Canvas renderer active · WebGL unavailable</p>'}`;
  }

  // Built from assets/credits.js, the same list `npm run assets` checks.
  function creditsPage() {
    const text = rallyReplay.escape;
    const groups = credits
      .map(
        group =>
          `<h3>${text(group.group)}</h3>` +
          group.items
            .map(
              item =>
                `<p><b>${text(item.title)}</b>${item.licence === 'Project' ? '' : ' by ' + text(item.author)} · ${text(item.what)}<br>` +
                `<small>${text(licenceNames[item.licence] ?? item.licence)}${item.changes ? ' · ' + text(item.changes) : ''}</small></p>`
            )
            .join('')
      )
      .join('');
    return (
      `<div class="credits">
      <p>Timberline is made with its own engine, physics, cars, tracks and sounds. Every sound not listed here is made by the game's code. No real car, brand or logo is used.</p>
      ${groups}
      <p><small>Links and licence texts are in assets/CREDITS.md and assets/licenses/.</small></p></div>` + shared.back()
    );
  }

  function championshipScreen() {
    const round = shared.series?.rounds.length ?? 0;
    const complete = round === 5;
    const table = shared.series ? shared.competition.table(shared.series) : [];
    const winner = table[0];
    const labels = table
      .map((r, i) => `<div class="standing"><span>${i + 1} · ${shared.driverName(r.id)}</span><b>${r.score} pts</b></div>`)
      .join('');
    const next = complete
      ? '<p>Champion · <strong>' + shared.driverName(winner.id) + '</strong></p>'
      : '<p>Round ' + (round + 1) + ' / 5 · ' + shared.trackData.courses[round].name + '</p>';
    const action =
      shared.series && !complete
        ? shared.button('series-next', round ? 'Continue Championship' : 'Start Championship', 'primary')
        : shared.select(
            'Difficulty',
            'series-difficulty',
            shared.competition.levels.map(level => level.name),
            shared.difficulty
          ) + shared.button('series-new', shared.series ? 'Start New Championship' : 'Start Championship', 'primary');
    return next + labels + action + (shared.series && !complete ? shared.button('service', 'Rally Service') : '') + shared.back();
  }

  function assistsPage() {
    const preset = shared.competition.presets.findIndex(value => shared.competition.signature(value) === shared.assistKey());
    return (
      shared.select('Preset', 'assist-preset', ['Beginner', 'Balanced', 'Simulation', 'Custom'], preset < 0 ? 3 : preset) +
      Object.entries(shared.competition.assistNames)
        .map(([key, label]) => shared.row(label, `<input type="checkbox" data-assist="${key}" ${shared.assistance[key] ? 'checked' : ''}>`))
        .join('') +
      `<p>Shift up with ${shared.keyName(shared.binds.upshift)} and down with ${shared.keyName(shared.binds.downshift)}. Assists apply when a new session starts.</p>` +
      shared.button('back', shared.assistFrom === 'setup' ? 'Back to Race Setup' : 'Back to Settings')
    );
  }

  function recordsPage() {
    const filters = [
      [
        'track',
        'Track',
        shared.trackData.courses.map(item => item.name),
        r => shared.trackData.courses.findIndex(item => item.id === (r.track ?? 'whiteout'))
      ],
      ['vehicle', 'Vehicle', shared.garage.cars.map(item => item.name), r => r.vehicle ?? 0],
      ['weather', 'Weather', shared.weatherLabels, r => r.weather ?? -1],
      ['tire', 'Tires', shared.garage.fields.tire, r => r.tire ?? -1],
      [
        'mode',
        'Mode',
        [...shared.competition.modes.map(item => item[1]), 'Career'],
        r =>
          r.mode === 'career'
            ? shared.competition.modes.length
            : shared.competition.modes.findIndex(item => item[0] === (r.mode ?? 'quick'))
      ],
      ['difficulty', 'Difficulty', shared.competition.levels.map(item => item.name), r => r.difficulty ?? -1]
    ];
    const matching = shared.records.filter(r =>
      filters.every(([key, , , get]) => !shared.profileFilters[key] || get(r) === shared.profileFilters[key] - 1)
    );
    const races = shared.records.filter(r => r.mode !== 'trial' && !['Eliminated', 'DNF', 'Abandoned', 'Invalid'].includes(r.status));
    const counts = shared.garage.cars.map((_, index) => races.filter(r => (r.vehicle ?? 0) === index).length);
    const favorite = counts.some(Boolean) ? shared.garage.cars[counts.indexOf(Math.max(...counts))].name : '—';
    const driven = shared.driverProfile.meters;
    const fastest = shared.driverProfile.speed;
    const stats = `<div class="profile-stats">
      <span>Completed races <b>${races.length}</b></span><span>Wins <b>${races.filter(r => r.place === 1).length}</b></span>
      <span>Podiums <b>${races.filter(r => r.place <= 3).length}</b></span><span>Favorite <b>${favorite}</b></span>
      <span>Logged distance <b>${driven ? (driven / 1000).toFixed(2) + ' km' : '—'}</b></span><span>Top speed <b>${fastest ? Math.round(fastest) + ' km/h' : '—'}</b></span>
      </div>`;
    const entries = shared.trackData.courses
      .map(item => {
        const group = matching.filter(r => (r.track ?? 'whiteout') === item.id);
        if (!group.length) return '';
        const laps = group.flatMap(r => r.times);
        return (
          '<h3>' +
          item.name +
          '</h3>' +
          (laps.length ? `<p>Best lap · ${shared.formatTime(Math.min(...laps))}</p>` : '') +
          group
            .map(
              r => `<div class="record"><strong>${shared.formatTime(r.time)} · ${r.mode === 'trial' ? 'Time Trial' : 'P' + r.place + '/' + r.field} · ${shared.text(r.status ?? 'Finished')} · ${r.times.length} recorded laps</strong>
          <span>${shared.vehicleLabel(r.vehicle, r.number)} · ${
            r.physics === shared.PHYSICS_VERSION
              ? 'Build 13 race rules'
              : 'Legacy · ' + (r.physics ? 'Build ' + String(r.physics).padStart(2, '0') : r.track ? 'Build 06' : 'Build 04–05')
          } · ${shared.damageModel.modes[r.damageMode] ?? 'Damage unrecorded'}</span>
          <small>${shared.gearLabel(r)} · ${shared.weatherLabels[r.weather] ?? 'Weather unrecorded'} · ${shared.competition.levels[r.difficulty]?.name ?? 'Difficulty unrecorded'} · ${shared.competition.assistLabel(r.assists)}</small>
          ${recordReplayActions(r)}
          </div>`
            )
            .join('')
        );
      })
      .join('');
    return (
      shared.button('library', 'Replay Library', 'primary') +
      stats +
      '<div class="profile-filters">' +
      filters
        .map(([key, label, choices]) => shared.select(label, 'filter-' + key, ['All', ...choices], shared.profileFilters[key]))
        .join('') +
      '</div>' +
      (entries || '<p>No records match these filters.</p>') +
      (shared.championships.length
        ? '<h3>Championship history</h3>' +
          shared.championships
            .map(item => {
              const table = shared.competition.table(item);
              return `<div class="record"><strong>${shared.driverName(table[0].id)} won · ${table[0].score} pts</strong><span>You · P${table.findIndex(row => row.id === 0) + 1} · ${shared.competition.levels[item.difficulty].name}</span></div>`;
            })
            .join('')
        : '') +
      shared.back()
    );
  }

  function servicePage() {
    const current = shared.activeServiceBook().cars[shared.garageSave.selected];
    return (
      `<div class="service-scroll"><p>${shared.vehicleLabel(shared.garageSave.selected, shared.build().number)} · ${Math.round(current.health)}% structure</p>
      <p>Repairs outside Career are free and apply immediately.</p>` +
      Object.entries(shared.careerRules.repairGroups)
        .map(
          ([group, keys]) =>
            '<section><h3>' +
            { mechanical: 'Mechanical', tires: 'Tires', body: 'Body and glass' }[group] +
            '</h3>' +
            keys
              .map(key => {
                const health = Math.round((1 - current.condition[key]) * 100);
                return (
                  '<div class="career-repair-row"><span>' +
                  shared.damageModel.labels[key] +
                  '</span><strong class="condition" data-condition="' +
                  (health < 40 ? 'critical' : health < 75 ? 'warning' : 'good') +
                  '">' +
                  Math.ceil(health) +
                  '%</strong>' +
                  (current.condition[key] > 0 ? shared.button('repair-' + key + '-component', 'Repair') : '') +
                  '</div>'
                );
              })
              .join('') +
            '</section>'
        )
        .join('') +
      '</div><footer class="service-footer">' +
      shared.button('repair-mechanical', 'Mechanical') +
      shared.button('repair-tires', 'Tires') +
      shared.button('repair-body', 'Bodywork') +
      shared.button('repair-all', 'Full service', 'primary') +
      shared.button('back', shared.serviceFrom === 'garage' ? 'Back to Garage' : 'Back to Championship') +
      '</footer>'
    );
  }

  function academyPage() {
    return (
      '<p>Choose a lesson. Training progress is separate from race records and Career.</p><div class="academy-grid">' +
      shared.academyRules.lessons
        .map(
          (lesson, i) => `<article class="career-card"><h3>${lesson.title}</h3><p>${lesson.instructions}</p>
        <p><strong>${lesson.goal}</strong></p>${shared.button('lesson-' + i, shared.academyProgress.done[i] ? 'Replay lesson' : 'Start lesson', i === 0 ? 'primary' : '')}</article>`
        )
        .join('') +
      '</div>' +
      shared.button('home', 'Main Menu')
    );
  }

  function academyResult() {
    const lesson = shared.academyRules.lessons[shared.academyRun.index];
    const next = shared.academyRun.index + 1;
    return (
      '<h3>' +
      lesson.title +
      '</h3><p>' +
      lesson.goal +
      '</p>' +
      shared.row('Lesson time', shared.formatTime(shared.academyRun.time * 1000)) +
      (next < shared.academyRules.lessons.length ? shared.button('lesson-' + next, 'Next lesson', 'primary') : '') +
      shared.button('lesson-' + shared.academyRun.index, 'Replay lesson') +
      shared.button('academy-exit', 'Lesson list')
    );
  }

  function careerResults(reward) {
    const event = shared.careerRules.events[shared.careerEvent];
    const objective =
      shared.careerEvent === 5
        ? reward?.place
          ? reward.met
            ? 'Championship won'
            : 'Championship finished outside first place'
          : 'Championship still in progress'
        : reward?.met
          ? 'Main objective met'
          : 'Main objective missed · Top ' + event.place + ' required';
    return (
      '<section class="event-result"><h3>Career result</h3>' +
      shared.row('Classification', reward ? 'Valid finish' : shared.player.retired ? 'Did not finish' : 'Invalid finish') +
      (reward ? shared.row('Main objective', objective) : '') +
      '<h3>Reward breakdown</h3>' +
      (reward?.breakdown.length
        ? reward.breakdown
            .map(entry => {
              const sponsor = shared.careerRules.sponsors.some(item => item.name === entry.label);
              const achievement = shared.careerRules.achievements.some(item => item[0] === entry.label);
              return shared.row(
                (sponsor ? 'Sponsor · ' : achievement ? 'Achievement · ' : '') + entry.label,
                '+' + entry.xp + ' XP · +' + entry.tc + ' TC'
              );
            })
            .join('')
        : '<p>' + (reward ? 'No new rewards for this result.' : 'Only valid finishes earn rewards.') + '</p>') +
      shared.row('Total credited', '+' + (reward?.xp ?? 0) + ' XP · +' + (reward?.tc ?? 0) + ' TC') +
      shared.row('Driver level', shared.careerRules.level(shared.career) + ' · ' + shared.career.xp + ' XP') +
      '</section>'
    );
  }

  return {
    recordReplayActions,
    resultsPage,
    settings,
    garagePage,
    courseCard,
    raceSetup,
    modeScreen,
    continueTarget,
    homePage,
    creditsPage,
    championshipScreen,
    assistsPage,
    recordsPage,
    servicePage,
    academyPage,
    academyResult,
    careerResults
  };
}
