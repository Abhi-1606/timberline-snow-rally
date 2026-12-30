import { rallyDamage } from './rally-damage.js';
import { rallyLog } from './rally-log.js';
import { rallyReplay } from './rally-replay.js';
export const rallyStudio = (() => {
  const replay = rallyReplay,
    escape = replay.escape;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const clock = ms => {
    if (!Number.isFinite(ms)) return '—';
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + '.' + String(Math.floor(ms % 1000)).padStart(3, '0');
  };
  const views = [
    ['chase', 'Chase'],
    ['hood', 'Hood'],
    ['cockpit', 'Cockpit'],
    ['trackside', 'Trackside'],
    ['low', 'Low angle'],
    ['free', 'Free camera'],
    ['director', 'Auto director']
  ];
  const range = (key, name, min, max, step, value) =>
    '<label>' +
    name +
    ' <input aria-label="' +
    name +
    '" data-rig="' +
    key +
    '" type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    value +
    '"></label>';
  const localDate = value => {
    const d = new Date(value);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  };
  const btn = (action, label) => '<button type="button" data-studio="' + action + '">' + label + '</button>';
  const short = ms => {
    const seconds = Math.max(0, Math.floor((ms || 0) / 1000));
    return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  };
  const speeds = [0.25, 0.5, 1, 2];
  // Number keys pick these replay views; C steps through all of them.
  const quick = ['chase', 'hood', 'cockpit', 'trackside'];
  const icon = path => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>';
  const playIcon = 'M8 5v14l11-7z',
    pauseIcon = 'M7 5h4v14H7zM13 5h4v14h-4z';
  const hintKey = 'timberline.replay-hints';
  const preset = () => ({
    yaw: 0.45,
    pitch: 0.25,
    distance: 8.8,
    shift: 0,
    height: 0,
    advance: 0,
    roll: 0,
    fov: 52,
    exposure: 0,
    contrast: 1,
    focus: 9,
    blur: 0,
    tone: 0,
    hud: false,
    grid: false
  });
  function create(element, actions) {
    const keys = new Set();
    let record = null,
      reader = null,
      mode = '',
      playback = false,
      time = 0,
      speed = 1,
      target = 0,
      view = 'chase',
      dirty = true;
    let rig = preset(),
      drag = null,
      shotAnchor = 0,
      shotKey = '',
      lastTime = 0,
      keepReplay = false,
      replayBeforePhoto = false,
      webgl = true,
      hasDepth = false;
    let info = {},
      pop = '',
      stirred = 0,
      bare = false,
      advanced = false;
    const setDirty = () => {
      dirty = true;
    };
    const clips = () => record?.events.filter(event => event.type !== 'offroad').slice(0, 250) ?? [];
    const viewName = id => views.find(([key]) => key === id)?.[1] ?? id;
    function panel() {
      element.dataset.mode = mode;
      element.classList.remove('idle');
      if (mode === 'photo') photoPanel();
      else replayPanel();
      const status = element.querySelector('[data-studio-status]');
      if (record?.meta.truncated && mode !== 'photo' && status)
        status.textContent = 'Replay ends at the recording limit. Telemetry covers the complete race.';
      setDirty();
    }
    // One slim bar: timeline with event dots, then play, time, speed, camera, driver and "More".
    function replayPanel() {
      const events = clips(),
        duration = record.meta.duration;
      const menu = (name, label, items, wide) =>
        '<div class="replay-menu"><button type="button" data-studio="pop-' +
        name +
        '" aria-haspopup="menu" aria-expanded="' +
        (pop === name) +
        '">' +
        label +
        '</button><div class="replay-pop' +
        (wide ? ' wide' : '') +
        '" data-pop="' +
        name +
        '" role="menu"' +
        (pop === name ? '' : ' hidden') +
        '>' +
        items +
        '</div></div>';
      const choice = (action, label, checked) =>
        '<button type="button" role="menuitemradio" aria-checked="' +
        checked +
        '" data-studio="' +
        action +
        '">' +
        escape(label) +
        '</button>';
      const item = (action, label) => '<button type="button" role="menuitem" data-studio="' + action + '">' + label + '</button>';
      const cameras = webgl
        ? menu(
            'camera',
            '<small>Camera</small> ' + viewName(view),
            views.map(([id, name]) => choice('view-' + id, name, id === view)).join('')
          )
        : '<span class="replay-note">Map playback</span>';
      const drivers = menu(
        'driver',
        '<small>Driver</small> ' + escape(record.meta.cars[target]?.name ?? ''),
        record.meta.cars.map((car, i) => choice('driver-' + i, car.name, i === target)).join('')
      );
      const jumps = events.length
        ? '<div class="replay-jumps" role="group" aria-label="Jump to event">' +
          events.map((event, i) => item('event-' + i, short(event.t) + ' · ' + escape(event.label))).join('') +
          '</div>'
        : '';
      const more = menu(
        'more',
        icon('M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z') +
          '<span class="sr">More</span>',
        item('restart', 'Restart') +
          '<div class="replay-step">' +
          item('frame-back', '‹ Frame') +
          item('frame-next', 'Frame ›') +
          '</div>' +
          item('save', 'Save replay') +
          item('photo', 'Photo Mode') +
          (jumps ? '<p>Jump to event</p>' + jumps : ''),
        true
      );
      element.innerHTML =
        '<div class="replay-ui">' +
        '<p class="replay-label" data-replay-label></p>' +
        '<button type="button" class="replay-close" data-studio="exit" aria-label="Exit replay" title="Exit · Esc">' +
        icon('M6 6l12 12M18 6L6 18') +
        '</button>' +
        '<p class="replay-hints" aria-hidden="true" hidden><b>Space</b> Play <b>← →</b> 5 s <b>1–4</b> Camera <b>C</b> Next camera <b>H</b> Hide <b>Esc</b> Exit</p>' +
        '<output data-studio-status role="status"></output>' +
        '<div class="replay-bar" role="toolbar" aria-label="Replay controls">' +
        '<div class="replay-track"><input type="range" aria-label="Replay timeline" min="0" max="' +
        Math.ceil(duration) +
        '" step="1" value="' +
        Math.round(time) +
        '" data-replay-seek><div class="replay-markers">' +
        events
          .map(
            (event, i) =>
              '<button type="button" aria-label="' +
              escape(short(event.t) + ' · ' + event.label) +
              '" data-tip="' +
              escape(short(event.t) + ' · ' + event.label) +
              '" data-studio="event-' +
              i +
              '" data-kind="' +
              escape(event.type) +
              '" style="--at:' +
              clamp((event.t / duration) * 100, 0, 100).toFixed(2) +
              '%"></button>'
          )
          .join('') +
        '</div></div>' +
        '<div class="replay-row">' +
        '<button type="button" class="replay-play" data-studio="play" aria-label="' +
        (playback ? 'Pause' : 'Play') +
        '">' +
        icon(playback ? pauseIcon : playIcon) +
        '</button>' +
        '<span class="replay-time" data-studio-progress></span>' +
        '<button type="button" class="replay-speed" data-studio="speed" aria-label="Playback speed">' +
        speed +
        '×</button>' +
        '<span class="replay-gap"></span>' +
        cameras +
        drivers +
        more +
        '</div></div></div><div class="studio-grid" hidden></div>';
      element.classList.toggle('bare', bare);
      showHints();
      const box = pop && element.querySelector('[data-pop="' + pop + '"]');
      (box
        ? (box.querySelector('[aria-checked=true]') ?? box.querySelector('button'))
        : element.querySelector('[data-studio=play]')
      )?.focus({ preventScroll: true });
    }
    function showHints() {
      let seen = true;
      try {
        seen = localStorage.getItem(hintKey) === 'seen';
        if (!seen) localStorage.setItem(hintKey, 'seen');
      } catch (error) {
        rallyLog?.quiet('replay hints', error);
      }
      const hints = element.querySelector('.replay-hints');
      if (seen || !hints) return;
      hints.hidden = false;
      setTimeout(() => {
        hints.hidden = true;
      }, 6000);
    }
    // Photo Mode: drag to orbit, wheel to zoom, three sliders, a colour list and one big button.
    // Everything finer sits under "Advanced", closed until asked for.
    function photoPanel() {
      const tones = [
        [0, 'Natural'],
        [1, 'Cold alpine'],
        [2, 'Warm film'],
        [3, 'Monochrome']
      ];
      const check = (key, name) =>
        '<label class="photo-check"><input type="checkbox" data-rig="' +
        key +
        '"' +
        (rig[key] ? ' checked' : '') +
        '> ' +
        name +
        '</label>';
      element.innerHTML =
        '<div class="photo-panel" role="region" aria-label="Photo Mode">' +
        '<header><strong>Photo Mode</strong>' +
        btn('exit', keepReplay ? 'Back to replay' : 'Close') +
        '</header>' +
        (webgl
          ? '<div class="photo-main">' +
            range('distance', 'Zoom', 2.8, 44, 0.1, rig.distance) +
            range('pitch', 'Tilt', -0.35, 1.35, 0.01, rig.pitch) +
            range('fov', 'Field of view', 24, 100, 1, rig.fov) +
            '</div>'
          : '<p class="photo-note">Only the colour, exposure and contrast change without WebGL.</p>') +
        '<div class="photo-colors" role="radiogroup" aria-label="Color">' +
        tones
          .map(
            ([id, name]) =>
              '<button type="button" role="radio" aria-checked="' +
              (rig.tone === id) +
              '" data-studio="tone-' +
              id +
              '" data-tone="' +
              id +
              '">' +
              name +
              '</button>'
          )
          .join('') +
        '</div>' +
        '<details class="photo-advanced"' +
        (advanced ? ' open' : '') +
        '><summary>Advanced</summary><div class="photo-settings">' +
        (webgl ? range('roll', 'Roll', -0.7, 0.7, 0.01, rig.roll) : '') +
        range('exposure', 'Exposure', -2, 2, 0.05, rig.exposure) +
        range('contrast', 'Contrast', 0.55, 1.65, 0.05, rig.contrast) +
        (hasDepth ? range('focus', 'Focus distance', 2, 50, 0.5, rig.focus) + range('blur', 'Depth of field', 0, 1, 0.05, rig.blur) : '') +
        check('hud', 'Race HUD') +
        check('grid', 'Thirds grid') +
        btn('reset', 'Reset camera') +
        '</div></details>' +
        '<button type="button" class="photo-take" data-studio="capture">Take photo</button>' +
        '<small>' +
        (webgl ? 'Drag to orbit · Wheel to zoom · WASD to move · Q / E lower or raise · H hides this panel' : 'H hides this panel') +
        '</small>' +
        '<output data-studio-status role="status"></output></div><div class="studio-grid"' +
        (rig.grid ? '' : ' hidden') +
        '></div>';
      element.classList.toggle('bare', bare);
      element.querySelector('.photo-advanced').addEventListener('toggle', event => {
        advanced = event.target.open;
      });
      element.querySelector('.photo-take').focus({ preventScroll: true });
    }
    function sync(frame, source) {
      const el = element.querySelector('[data-studio-progress]');
      const status =
        mode === 'photo'
          ? (record ? clock(time) + ' / ' + clock(record.meta.duration) : 'Race frozen · ' + clock(source)) +
            (frame ? ' · ' + Math.round(Math.abs(frame.cars[target].speed)) + ' km/h' : '')
          : short(time) + ' / ' + short(record.meta.duration);
      if (el && el.textContent !== status) el.textContent = status;
      const seek = element.querySelector('[data-replay-seek]');
      if (seek && Math.abs(Number(seek.value) - time) >= 1) seek.value = Math.round(time);
      const play = element.querySelector('[data-studio=play]');
      if (play && play.dataset.state !== String(playback)) {
        play.dataset.state = String(playback);
        play.setAttribute('aria-label', playback ? 'Pause' : 'Play');
        play.innerHTML = icon(playback ? pauseIcon : playIcon);
      }
      const label = element.querySelector('[data-replay-label]');
      if (label && frame) {
        const car = frame.cars[target],
          total = record.meta.totalLaps ?? (record.meta.status === 'Finished' ? record.meta.laps?.length : 0);
        const lap = Math.max(1, Math.ceil((car?.nextGate || 1) / 8));
        const text = [info.track, record.meta.cars[target]?.name, 'Lap ' + (total ? Math.min(lap, total) + ' / ' + total : lap)]
          .filter(Boolean)
          .join(' · ');
        if (label.textContent !== text) label.textContent = text;
      }
    }
    function beginReplay(value, gl, depth, about = {}) {
      record = value;
      reader = replay.player(value);
      mode = 'replay';
      time = 0;
      lastTime = 0;
      playback = false;
      target = 0;
      view = 'chase';
      speed = 1;
      info = about;
      pop = '';
      bare = false;
      stirred = performance.now();
      rig = preset();
      shotKey = '';
      webgl = gl;
      hasDepth = depth;
      element.hidden = false;
      panel();
    }
    function beginPhoto(gl, depth) {
      keepReplay = Boolean(record);
      replayBeforePhoto = playback;
      playback = false;
      mode = 'photo';
      rig = preset();
      bare = false;
      webgl = gl;
      hasDepth = depth;
      element.hidden = false;
      panel();
    }
    function close() {
      if (mode === 'photo' && keepReplay) {
        mode = 'replay';
        playback = replayBeforePhoto;
        rig = preset();
        keys.clear();
        pop = '';
        bare = false;
        panel();
        return false;
      }
      pop = '';
      bare = false;
      element.classList.remove('idle', 'bare');
      mode = '';
      record = null;
      reader = null;
      drag = null;
      keys.clear();
      element.hidden = true;
      return true;
    }
    function status(message) {
      const output = element.querySelector('[data-studio-status]');
      if (output) output.textContent = message;
    }
    const go = t => {
      time = clamp(t, 0, record.meta.duration);
      playback = false;
      shotKey = '';
      setDirty();
    };
    element.addEventListener('click', async event => {
      const action = event.target.closest('[data-studio]')?.dataset.studio;
      if (!action) {
        if (pop && !event.target.closest('.replay-pop')) closePop();
        return;
      }
      if (action.startsWith('pop-')) {
        setPop(pop === action.slice(4) ? '' : action.slice(4));
        return;
      }
      if (pop && action !== 'frame-back' && action !== 'frame-next' && !action.startsWith('view-') && !action.startsWith('driver-'))
        closePop();
      if (action === 'exit') {
        actions.exit();
        return;
      }
      if (action === 'photo') {
        actions.photo();
        return;
      }
      if (action === 'play') {
        if (time >= record.meta.duration) go(0);
        playback = !playback;
      }
      if (action === 'speed') {
        speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
        event.target.closest('button').textContent = speed + '×';
      }
      if (action.startsWith('view-')) pick(action.slice(5));
      if (action.startsWith('driver-')) {
        target = Number(action.slice(7));
        shotKey = '';
        pop = '';
        panel();
      }
      if (action === 'restart') {
        go(0);
        playback = true;
      }
      if (action === 'frame-back' || action === 'frame-next') go(reader.step(time, action === 'frame-back' ? -1 : 1));
      if (action.startsWith('event-')) go(clips()[Number(action.slice(6))].t);
      if (action === 'reset') {
        rig = preset();
        panel();
      }
      if (action.startsWith('tone-')) {
        rig.tone = Number(action.slice(5));
        for (const node of element.querySelectorAll('[data-tone]'))
          node.setAttribute('aria-checked', String(Number(node.dataset.tone) === rig.tone));
      }
      if (action === 'capture') actions.capture();
      if (action === 'save') {
        try {
          await replay.put(record, true, record.meta.label);
          status('Replay saved in this browser.');
        } catch (error) {
          status(error.message);
        }
      }
      setDirty();
    });
    element.addEventListener('input', event => {
      const node = event.target,
        key = node.dataset.rig;
      if (node.hasAttribute('data-replay-seek')) go(Number(node.value));
      if (key && key in rig) {
        rig[key] = node.type === 'checkbox' ? node.checked : Number(node.value);
        if (key === 'grid') element.querySelector('.studio-grid').hidden = !rig.grid;
        setDirty();
      }
    });
    element.addEventListener('change', event => {
      const key = event.target.dataset.studioSelect,
        value = event.target.value;
      if (key === 'target') {
        target = Number(value);
        shotKey = '';
      }
      if (key === 'camera') pick(value);
      if (key === 'speed') speed = Number(value);
      if (key === 'tone') rig.tone = Number(value);
      if (key === 'event' && value !== '') go(record.events.filter(e => e.type !== 'offroad').slice(0, 250)[Number(value)].t);
      setDirty();
    });
    // Pop-ups open one at a time; the bar is redrawn so focus and the checked item stay right.
    function setPop(name) {
      pop = name;
      panel();
    }
    function closePop() {
      const toggle = element.querySelector('[data-studio="pop-' + pop + '"]');
      pop = '';
      for (const node of element.querySelectorAll('.replay-pop')) node.hidden = true;
      for (const node of element.querySelectorAll('[aria-haspopup]')) node.setAttribute('aria-expanded', 'false');
      if (
        toggle &&
        !toggle.contains(document.activeElement) &&
        element.contains(document.activeElement) &&
        !document.activeElement.offsetParent
      )
        toggle.focus({ preventScroll: true });
    }
    function pick(id) {
      if (!views.some(([key]) => key === id)) return;
      view = id;
      shotKey = '';
      if (view === 'free') rig = preset();
      if (mode === 'replay') {
        pop = '';
        panel();
      }
    }
    // Any movement shows the bar again; it fades after three idle seconds of playback.
    const stir = () => {
      stirred = performance.now();
      if (element.classList.contains('idle')) element.classList.remove('idle');
    };
    element.addEventListener('pointermove', stir);
    element.addEventListener('pointerdown', stir);
    element.addEventListener('focusin', stir);
    element.addEventListener('pointerdown', event => {
      if (event.target !== element || !webgl || (mode !== 'photo' && view !== 'free')) return;
      drag = [event.clientX, event.clientY];
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener('pointermove', event => {
      if (!drag) return;
      rig.yaw = ((rig.yaw - (event.clientX - drag[0]) * 0.009 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      rig.pitch = clamp(rig.pitch + (event.clientY - drag[1]) * 0.008, -0.35, 1.35);
      drag = [event.clientX, event.clientY];
      showRig('pitch');
      setDirty();
    });
    // Keep a slider in step when the mouse moves the camera.
    function showRig(key) {
      const input = element.querySelector('[data-rig="' + key + '"]');
      if (input) input.value = String(rig[key]);
    }
    element.addEventListener('lostpointercapture', () => (drag = null));
    element.addEventListener(
      'wheel',
      event => {
        if (event.target !== element || !webgl || (mode !== 'photo' && view !== 'free')) return;
        event.preventDefault();
        rig.distance = clamp(rig.distance * Math.exp(event.deltaY * 0.001), 2.8, 44);
        showRig('distance');
        setDirty();
      },
      { passive: false }
    );
    function key(event, held) {
      if (!mode || event.target.closest?.('input:not([type=range]),select,textarea')) return false;
      const k = event.key.toLowerCase();
      if (held) stir();
      if (k === 'escape' && held) {
        if (pop) closePop();
        else actions.exit();
        return true;
      }
      if (mode === 'replay' && held && !event.metaKey && !event.ctrlKey && !event.altKey) {
        // A focused button already answers Space and Enter itself.
        if ((k === ' ' || k === 'enter') && event.target.closest?.('button')) return false;
        if (k === ' ') {
          if (time >= record.meta.duration) go(0);
          playback = !playback;
          setDirty();
          return true;
        }
        if (k === 'arrowleft' || k === 'arrowright') {
          const sign = k === 'arrowleft' ? -1 : 1;
          if (event.shiftKey) go(reader.step(time, sign));
          else {
            const was = playback;
            go(time + sign * 5000);
            playback = was;
          }
          return true;
        }
        if (pop && (k === 'arrowdown' || k === 'arrowup')) {
          const items = [...element.querySelectorAll('[data-pop="' + pop + '"] button')];
          const at = items.indexOf(document.activeElement);
          items[(at + (k === 'arrowdown' ? 1 : -1) + items.length) % items.length]?.focus();
          return true;
        }
        if (/^[1-4]$/.test(k) && webgl) {
          pick(quick[Number(k) - 1]);
          return true;
        }
        if (k === 'c' && webgl) {
          pick(views[(views.findIndex(([id]) => id === view) + 1) % views.length][0]);
          return true;
        }
        if (k === 'h') {
          bare = !bare;
          element.classList.toggle('bare', bare);
          return true;
        }
        if (event.target.closest?.('input[type=range]') && ['arrowup', 'arrowdown', 'home', 'end', 'pageup', 'pagedown'].includes(k))
          return false;
      }
      if (mode === 'photo' && held && k === 'h' && !event.target.closest?.('input:not([type=range])')) {
        bare = !bare;
        element.classList.toggle('bare', bare);
        return true;
      }
      if (event.target.closest?.('input')) return false;
      if (!['w', 'a', 's', 'd', 'q', 'e'].includes(k) || (mode !== 'photo' && view !== 'free')) return false;
      if (held) keys.add(k);
      else keys.delete(k);
      return true;
    }
    function tick(now, dt, liveTime, course) {
      if (playback) {
        time = Math.min(record.meta.duration, time + dt * 1000 * speed);
        if (time >= record.meta.duration) playback = false;
        setDirty();
      }
      if (keys.size) {
        const axis = (positive, negative) => Number(keys.has(positive)) - Number(keys.has(negative));
        rig.shift = clamp(rig.shift + axis('d', 'a') * dt * 7, -55, 55);
        rig.advance = clamp(rig.advance + axis('w', 's') * dt * 7, -70, 70);
        rig.height = clamp(rig.height + axis('e', 'q') * dt * 5, -1, 55);
        setDirty();
      }
      if (mode === 'replay') {
        const idle = playback && !pop && !bare && performance.now() - stirred > 3000 && !element.querySelector('.replay-bar:hover');
        if (idle !== element.classList.contains('idle')) element.classList.toggle('idle', idle);
      }
      if (!dirty) return null;
      dirty = false;
      const frame = reader?.seek(time);
      const current = frame?.cars[target];
      let camera = mode === 'photo' ? 'free' : view;
      let anchor = 0;
      if (current && (camera === 'director' || camera === 'trackside')) {
        const events = record.events;
        const event = events.find(
          item =>
            Math.abs(item.t - time) < 1900 && item.driver === current.id && ['finish', 'overtake', 'crash', 'recovery'].includes(item.type)
        );
        const corner = course?.turns.find(
          turn => turn.severity === 'HAIRPIN' && Math.abs(turn.d - (current.distance % course.length)) < course.ratio * 14
        );
        const tag = event ? event.type + event.t : corner ? 'corner' + corner.d : Math.floor(time / 5200);
        if (camera === 'director')
          camera =
            event?.type === 'crash' || event?.type === 'recovery'
              ? 'trackside'
              : event?.type === 'finish'
                ? 'low'
                : event?.type === 'overtake'
                  ? 'chase'
                  : corner
                    ? 'trackside'
                    : Math.abs(current.slip) > 0.22
                      ? 'low'
                      : ['chase', 'hood', 'trackside'][Math.floor(time / 5200) % 3];
        const key = tag + ':' + camera;
        if (key !== shotKey || Math.abs(time - lastTime) > 400) {
          shotKey = key;
          shotAnchor = current.distance + (course?.ratio ?? 1) * 15;
        }
        anchor = shotAnchor;
        if (camera === 'trackside' && Math.abs(current.distance - anchor) > (course?.ratio ?? 1) * 60)
          shotAnchor = anchor = current.distance;
      }
      lastTime = time;
      sync(frame, liveTime);
      return { frame, mode, view: camera, anchor, rig, target, rolling: playback, now };
    }
    return {
      beginReplay,
      beginPhoto,
      close,
      tick,
      key,
      status,
      setDirty,
      release: () => keys.clear(),
      pause() {
        if (mode === 'photo') replayBeforePhoto = false;
        playback = false;
        setDirty();
      },
      get active() {
        return Boolean(mode);
      },
      get replay() {
        return record;
      },
      get photo() {
        return mode === 'photo';
      },
      get rig() {
        return rig;
      }
    };
  }

  function library(entries, { tracks, cars, modes, filters, message, latest }) {
    const visible = entries
      .filter(
        item =>
          (!filters.track || item.track === filters.track) &&
          (!filters.vehicle || String(item.vehicle) === filters.vehicle) &&
          (!filters.mode || item.mode === filters.mode) &&
          (!filters.date || localDate(item.date) === filters.date)
      )
      .sort((a, b) => Number(b.key === 'latest') - Number(a.key === 'latest') || b.date - a.date);
    const field = (key, label, choices) =>
      '<label>' +
      label +
      ' <select data-library-filter="' +
      key +
      '"><option value="">All</option>' +
      choices
        .map(
          ([id, name]) =>
            '<option value="' + escape(id) + '" ' + (String(id) === filters[key] ? 'selected' : '') + '>' + escape(name) + '</option>'
        )
        .join('') +
      '</select></label>';
    return (
      '<p role="status">' +
      escape(message || 'Latest race and replays saved on this device.') +
      '</p><div class="library-filters">' +
      field(
        'track',
        'Track',
        tracks.map(t => [t.id, t.name])
      ) +
      field(
        'vehicle',
        'Car',
        cars.map((c, i) => [i, c.name])
      ) +
      field('mode', 'Mode', modes) +
      '<label>Date <input type="date" data-library-filter="date" value="' +
      escape(filters.date) +
      '"></label></div>' +
      (visible.length
        ? visible
            .map(
              item =>
                '<article class="replay-entry"><h3>' +
                escape(item.title || item.label) +
                '</h3><p>' +
                escape(
                  (item.key === 'latest' ? 'Latest · ' : '') +
                    item.status +
                    ' · ' +
                    clock(item.duration) +
                    ' · ' +
                    item.weatherLabel +
                    ' · ' +
                    new Date(item.date).toLocaleDateString()
                ) +
                ' · ' +
                escape(cars[item.vehicle]?.name) +
                ' · ' +
                escape(modes.find(mode => mode[0] === item.mode)?.[1] ?? item.mode) +
                '</p>' +
                (item.version === 1
                  ? '<button data-go="watch-' +
                    escape(item.key) +
                    '">Play replay</button> <button data-go="telemetry-' +
                    escape(item.key) +
                    '">Telemetry</button> ' +
                    (item.key === 'latest'
                      ? '<button data-go="save-replay">Save replay</button>'
                      : '<label>Title <input maxlength="72" value="' +
                        escape(item.title || item.label) +
                        '" data-rename="' +
                        escape(item.key) +
                        '"></label> ' +
                        '<button data-go="rename-' +
                        escape(item.key) +
                        '">Rename</button> <button data-go="remove-' +
                        escape(item.key) +
                        '">Delete</button>')
                  : '<p>This replay was created in an incompatible version.</p>') +
                '</article>'
            )
            .join('')
        : '<p>No matching replays. Earlier records may have lap times without recorded telemetry.</p>') +
      (latest && !entries.some(e => e.key === 'latest') ? '<button data-go="watch-latest">Watch latest in memory</button>' : '') +
      '<button data-go="records">Back to records</button>'
    );
  }
  function telemetry(record, previous) {
    const meta = record.meta,
      m = meta.metrics,
      laps = meta.laps ?? [];
    const stat = (name, value) => '<div><span>' + name + '</span><b>' + value + '</b></div>';
    const gap = (meta.gaps ?? [])
      .map(
        entry =>
          '<p>' +
          escape(entry.name) +
          ' · ' +
          escape(entry.label) +
          ' · ' +
          (entry.time < 0 ? '−' : '+') +
          clock(Math.abs(entry.time)) +
          '</p>'
      )
      .join('');
    return (
      '<p>' +
      escape(meta.status) +
      ' · ' +
      escape(meta.weatherLabel) +
      '</p><div class="telemetry-stats">' +
      stat('Fastest lap', clock(laps.length ? Math.min(...laps) : NaN)) +
      stat('Average lap', clock(laps.length ? laps.reduce((a, b) => a + b, 0) / laps.length : NaN)) +
      stat('Top speed', Math.round(m.top) + ' km/h') +
      stat('Average speed', Math.round(m.average) + ' km/h') +
      stat('Distance', (m.meters / 1000).toFixed(2) + ' km') +
      stat('Drifting', Math.round(m.drift) + ' m') +
      stat('Off road', Math.round(m.offroad) + ' m') +
      stat('Collisions', m.collisions) +
      stat('Recoveries', m.recoveries) +
      stat('Final health', Math.round(meta.health) + '%') +
      stat('Grid → Result', meta.starting + ' → ' + meta.place) +
      stat('Positions gained', meta.starting - meta.place) +
      '</div>' +
      '<div class="telemetry-chart"><label>Graph <select data-chart><option value="speed">Speed</option><option value="throttle">Throttle</option>' +
      '<option value="brake">Brake</option><option value="gear">Gear</option><option value="laps">Lap comparison</option></select></label>' +
      '<canvas data-telemetry-canvas width="620" height="210" aria-label="Telemetry graph"></canvas>' +
      '<input type="range" min="0" max="' +
      Math.round(meta.duration) +
      '" value="0" aria-label="Inspect telemetry" data-telemetry-cursor>' +
      '<output data-telemetry-value></output></div>' +
      '<h3>Lap and sector times</h3>' +
      laps
        .map(
          (ms, i) =>
            '<p>Lap ' +
            (i + 1) +
            ' · ' +
            clock(ms) +
            (ms === Math.min(...laps) ? ' · Fastest' : '') +
            (meta.sectors?.[i]?.length ? ' · ' + meta.sectors[i].map((t, k) => 'S' + (k + 1) + ' ' + clock(t)).join(' / ') : '') +
            '</p>'
        )
        .join('') +
      (previous ? '<p>Best comparable lap ' + clock(previous) + '</p>' : '') +
      (meta.personalBest ? '<p>Personal best under matching conditions.</p>' : '') +
      '<h3>Checkpoint gaps</h3>' +
      (gap || '<p>No shared checkpoint available.</p>') +
      '<h3>Component damage</h3><p>' +
      Object.entries(meta.damage ?? {})
        .filter(([, value]) => value > 0.001)
        .map(([key, value]) => escape(rallyDamage.labels[key] ?? key) + ' ' + Math.round(value * 100) + '%')
        .join(' · ')
        .replace(/^$/, 'No recorded component damage') +
      '</p>' +
      '<button data-go="library">Replay library</button> <button data-go="telemetry-back">Back</button>'
    );
  }
  function drawChart(root, record, comparison) {
    const canvas = root.querySelector('[data-telemetry-canvas]'),
      ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const chart = root.querySelector('[data-chart]').value,
      out = root.querySelector('[data-telemetry-value]');
    const cursor = root.querySelector('[data-telemetry-cursor]');
    const compareRecord = record.meta.status === 'Finished' ? comparison : null;
    const samples = chart === 'laps' ? record.meta.laps.map((lap, i) => [i, lap / 1000]) : replay.series(record);
    const index = { speed: 1, throttle: 2, brake: 3, gear: 4, laps: 1 }[chart];
    const duration = chart === 'laps' ? Math.max(1, samples.length - 1) : record.meta.duration;
    const h = canvas.height,
      w = canvas.width;
    const metric = { speed: 'Speed (km/h)', throttle: 'Throttle (%)', brake: 'Brake (%)', gear: 'Gear', laps: 'Lap time (s)' }[chart];
    const maximum = Math.max(1, ...samples.map(s => s[index]), chart === 'laps' && compareRecord ? compareRecord / 1000 : 0);
    const floor = chart === 'gear' ? -1 : 0;
    const x = t => 56 + (t / duration) * (w - 77),
      y = v => h - 42 - ((v - floor) / (maximum - floor)) * (h - 68);
    ctx.fillStyle = '#0b1b27';
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#496171';
    ctx.fillStyle = '#bfd2da';
    ctx.font = '12px system-ui';
    ctx.fillText(metric, 12, 15);
    ctx.textAlign = 'center';
    if (chart === 'laps') {
      const period = Math.max(1, Math.ceil(samples.length / 8));
      samples.forEach((point, index) => {
        if (index % period === 0) ctx.fillText('Lap ' + (index + 1), x(point[0]), h - 19);
      });
    } else {
      for (let i = 0; i <= 4; i++) ctx.fillText(clock((i * duration) / 4).split('.')[0], x((i * duration) / 4), h - 24);
      ctx.fillText('Race time (min:sec)', w / 2, h - 7);
    }
    ctx.textAlign = 'left';
    for (let i = 0; i <= 4; i++) {
      const level = floor + ((maximum - floor) * i) / 4,
        py = y(level);
      ctx.fillText((chart === 'throttle' || chart === 'brake' ? level * 100 : level).toFixed(0), 6, py + 4);
      ctx.beginPath();
      ctx.moveTo(52, py);
      ctx.lineTo(w - 17, py);
      ctx.stroke();
    }
    if (!samples.length) {
      out.textContent = 'No valid lap was recorded.';
      return;
    }
    if (chart === 'laps' && compareRecord) {
      ctx.strokeStyle = '#9ac1d3';
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(x(0), y(compareRecord / 1000));
      ctx.lineTo(x(duration), y(compareRecord / 1000));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = '#d2f64c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [i, point] of samples.entries()) i ? ctx.lineTo(x(point[0]), y(point[index])) : ctx.moveTo(x(point[0]), y(point[index]));
    ctx.stroke();
    const desired = (Number(cursor.value) / Math.max(1, Number(cursor.max))) * duration;
    const nearest = samples.reduce((a, b) => (Math.abs(a[0] - desired) < Math.abs(b[0] - desired) ? a : b));
    ctx.fillStyle = '#e7ff68';
    ctx.beginPath();
    ctx.arc(x(nearest[0]), y(nearest[index]), 4, 0, Math.PI * 2);
    ctx.fill();
    out.textContent =
      (chart === 'laps' ? 'Lap ' + (nearest[0] + 1) : clock(nearest[0])) +
      ' · ' +
      (chart === 'laps'
        ? clock(nearest[index] * 1000)
        : chart === 'speed'
          ? Math.round(nearest[index]) + ' km/h'
          : chart === 'gear'
            ? nearest[index] < 0
              ? 'R'
              : nearest[index] || 'N'
            : Math.round(nearest[index] * 100) + '%');
  }
  return { create, library, telemetry, drawChart, clock };
})();
