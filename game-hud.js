// The race HUD: speed, gear, damage, lap and sector times, standings, gaps and the minimap.
// State comes through the shared object that game.js passes in.
export function createHud(shared) {
  function navigation() {
    const point = shared.mapPoint(shared.player.distance),
      ahead = shared.mapPoint(shared.player.distance + 10);
    const angle = (Math.atan2(ahead[1] - point[1], ahead[0] - point[0]) * 180) / Math.PI + 90;
    shared.ui.mapDot.setAttribute('transform', `translate(${point}) rotate(${angle + shared.player.yaw})`);
    const start = shared.mapPoint(0);
    shared.markers.firstChild.setAttribute('transform', `translate(${start})`);
    shared.racers.forEach((r, i) => {
      const marker = shared.markers.children[i + 1];
      marker.style.display = r.retired || r.eliminatedAt != null ? 'none' : '';
      marker.setAttribute('transform', `translate(${shared.mapPoint(r.finished ? 0 : r.distance)})`);
    });
    const finish = ['practice', 'elimination'].includes(shared.mode) ? Infinity : shared.raceLaps() * shared.TRACK_LENGTH;
    const usable =
      shared.state === 'racing' &&
      !shared.player.crashed &&
      !shared.player.finished &&
      !shared.screen &&
      !shared.academyRun &&
      !shared.testActive &&
      shared.elapsed >= shared.resetNoticeUntil &&
      !shared.player.recoveryRequested;
    const [first, next] = usable ? shared.notes.upcoming(shared.course, shared.player.distance, finish) : [];
    const visible = first && first.gap <= 150 && shared.options.notesVisual;
    const noteLabel = first?.hairpin ? first.title : first?.type === 'turn' ? first.side + ' ' + first.number : first?.title;
    const chain =
      visible && next && next.gap - first.gap < 37
        ? ' → ' + (next.type === 'turn' && !next.hairpin ? next.side + ' ' + next.number : next.title)
        : '';
    shared.setText(shared.turnBox, visible ? first.mark + ' ' + noteLabel + chain + ' · ' + Math.max(0, first.gap) + ' m' : '');
    const moving = usable && shared.player.speed > 6 && Math.abs(shared.player.yaw) < 90;
    if (!moving || shared.muted || !shared.options.notesVoice) shared.voice.stop();
    if (
      moving &&
      first &&
      shared.options.notesVoice &&
      !shared.muted &&
      first.absolute > shared.spokenNote + 1 &&
      first.gap >= 2 &&
      !shared.voice.busy()
    ) {
      const grade =
        (shared.course.height(shared.player.distance + shared.course.ratio * 5) - shared.course.height(shared.player.distance)) / 5;
      if (
        first.gap <=
        shared.notes.lead(first, shared.player.speed, shared.player.grip, grade, shared.weatherNow.fog, shared.options.notesTiming)
      ) {
        if (
          shared.voice.say(
            shared.notes.call(first, next, shared.options.notesDetail === 1),
            (shared.options.notesVolume * shared.options.master) / 10000,
            shared.options.notesVoiceId
          )
        ) {
          shared.spokenNote = shared.options.notesDetail && next && next.gap - first.gap <= 37 ? next.absolute : first.absolute;
          shared.callingUntil = shared.elapsed + 1800;
        }
      }
    }
    if (shared.player.rank !== shared.lastRank) {
      const delta = shared.lastRank - shared.player.rank;
      shared.change.textContent = delta > 0 ? '▲ ' + delta : '▼ ' + -delta;
      shared.lastRank = shared.player.rank;
      shared.changeUntil = shared.elapsed + 1800;
    }
    if (shared.elapsed >= shared.changeUntil && shared.change.textContent) shared.change.textContent = '';
  }

  function splitAt(car, gate, time) {
    const entry = (shared.splitGrid[gate] ??= new Map());
    entry.set(car.id, time);
  }

  function gapAt(a, b, source = false) {
    if (a.finishTime != null && b.finishTime != null && !a.estimatedFinish && !b.estimatedFinish)
      return source ? { label: 'Finish line', time: a.finishTime - b.finishTime } : a.finishTime - b.finishTime;
    for (let gate = Math.min(a.nextGate, b.nextGate) - 1; gate > 0; gate--) {
      const times = shared.splitGrid[gate];
      if (times?.has(a.id) && times.has(b.id)) {
        const label = 'Lap ' + Math.ceil(gate / shared.GATES_PER_LAP) + ' · CP ' + (((gate - 1) % shared.GATES_PER_LAP) + 1);
        return source ? { label, time: times.get(a.id) - times.get(b.id) } : times.get(a.id) - times.get(b.id);
      }
    }
    return null;
  }

  const gapText = gap => (gap === null ? '—' : (gap < 0 ? '−' : '+') + (Math.abs(gap) / 1000).toFixed(1) + ' s');

  function liveStandings() {
    const order = shared.ranking(),
      leader = order[0];
    const rows = order.map((car, i) => {
      const lap = Math.floor((car.nextGate - 1) / shared.GATES_PER_LAP);
      const leaderLap = Math.floor((leader.nextGate - 1) / shared.GATES_PER_LAP);
      const best = car === shared.player ? Math.min(...shared.lapTimes) : Math.min(...car.laps);
      const pace = car === shared.player ? shared.lapSectors : car.splits.map((t, j) => t - (car.splits[j - 1] ?? 0));
      const reference = gapAt(car, leader, true);
      const status =
        car.eliminatedAt != null ? 'Eliminated' : car.retired ? 'Retired' : car.crashed ? 'Recovery' : car.finished ? 'Finished' : 'Racing';
      return (
        '<div class="race-standing"><strong>' +
        String(i + 1) +
        '. ' +
        shared.driverName(car.id) +
        '</strong><b>' +
        (car === leader
          ? 'Leader'
          : leaderLap > lap
            ? '−' + (leaderLap - lap) + ' lap' + (leaderLap - lap === 1 ? '' : 's')
            : reference
              ? gapText(reference.time) + ' · ' + reference.label
              : '—') +
        '</b><span>' +
        status +
        (car.adjustedTime > 0 ? ' · ' + gapText(car.adjustedTime) + ' penalty' : '') +
        '</span><span>Best ' +
        (Number.isFinite(best) ? shared.formatTime(best) : '—') +
        ' · Sectors ' +
        (pace.map(shared.formatTime).join(' / ') || '—') +
        '</span></div>'
      );
    });
    return (
      '<p>Reference driver · ' +
      shared.driverName(leader.id) +
      '. Each gap shows the latest shared checkpoint or finish line.</p>' +
      rows.join('')
    );
  }

  function comparisonPanels() {
    const lap = shared.player.finished ? shared.lapTimes.at(-1) || 0 : shared.elapsed - shared.lapStarted;
    const sector = shared.sectorMarks.length + 1;
    const delta =
      shared.ghost && shared.lapValid && !shared.legacyGhost
        ? shared.competition.sampleAt(shared.ghost.samples, shared.player.distance, 1)
        : null;
    const liveDelta = delta ? lap - delta[0] : null;
    const signed = ms => (ms < 0 ? '−' : '+') + (Math.abs(ms) / 1000).toFixed(2) + ' s';
    const cells = [];
    const panel = (label, value) => cells.push([label, value]);

    if (shared.mode === 'practice') {
      panel('Steering', (shared.player.steer * 100).toFixed(0) + '%');
      panel('Slip angle', ((shared.player.slip * 180) / Math.PI).toFixed(1) + '°');
      panel('Grip', shared.player.grip.toFixed(2));
      panel('Distance', (shared.sessionDistance / 1000).toFixed(2) + ' km');
    } else {
      panel('Lap time', shared.formatTime(lap)) +
        panel('Sector ' + Math.min(3, sector), ((lap - (shared.sectorMarks.at(-1) ?? 0)) / 1000).toFixed(2) + ' s');
      if (shared.mode === 'trial')
        panel(
          shared.lapValid ? 'Best lap Δ' : 'Lap invalid',
          !shared.lapValid
            ? 'Restart to retry'
            : shared.legacyGhost
              ? 'Legacy ghost · reference only'
              : liveDelta == null
                ? 'No ghost'
                : signed(liveDelta)
        );
      if (shared.mode === 'elimination') {
        panel('Next cut', Math.ceil(Math.max(0, shared.eliminationAt - shared.elapsed) / 1000) + ' s');
        panel('Active', shared.racers.filter(shared.liveCar).length + Number(shared.liveCar(shared.player)));
      }
      if (shared.mode === 'championship') panel('Championship', 'Round ' + (shared.series.rounds.length + 1) + ' / 5');
      if (shared.mode === 'career' && shared.careerEvent === 5) panel('Career championship', 'Round ' + (shared.careerRound + 1) + ' / 5');
      if (['quick', 'championship', 'career'].includes(shared.mode)) {
        const order = shared.ranking(),
          index = order.indexOf(shared.player);
        const gap = other => (other ? shared.driverName(other.id) + ' · ' + gapText(gapAt(other, shared.player)) : '—');
        panel('Ahead', gap(order[index - 1]));
        panel('Behind', gap(order[index + 1]));
      }
      if (shared.penalty) panel('Penalty', '+' + (shared.penalty / 1000).toFixed(1) + ' s');
      if (shared.raceAssists.manual) panel('Transmission', 'Manual');
    }
    const target = shared.$('#race-detail');
    const layout = cells.map(([label]) => label).join('|');
    if (target.dataset.layout !== layout) {
      target.dataset.layout = layout;
      target.innerHTML = cells.map(([label]) => `<div><small>${label}</small><strong></strong></div>`).join('');
    }
    cells.forEach(([, value], i) => shared.setText(target.children[i].lastElementChild, value));
  }

  function updateHUD() {
    const speed = Math.abs(shared.player.speed);
    shared.player.surface = shared.surfaceNow(shared.player.distance, shared.player.x);
    shared.setText(shared.ui.speed, String(Math.round(speed * (shared.options.units === 'MPH' ? 0.621371 : 1))).padStart(3, '0'));
    const rpm = shared.physics.rpm(shared.player);
    shared.setText(shared.rev, rpm + ' RPM');
    if (shared.shownRevs !== rpm) {
      shared.shownRevs = rpm;
      shared.ui.speedFill.style.width = rpm / 80 + '%';
    }
    shared.setText(shared.ui.gear, shared.player.gear < 0 ? 'R' : shared.player.gear || 'N');
    shared.setText(shared.ui.surface, shared.trackData.surfaces[shared.player.surface].toUpperCase());
    const concerns = Object.entries(shared.player.damage ?? {}).filter(
      ([key, value]) => ['engine', 'brakes', 'steering', 'tires', 'suspension', 'transmission'].includes(key) && value > 0.38
    );
    shared.setText(shared.$('#damage-status'), concerns.length ? concerns.map(([key]) => shared.damageModel.labels[key]).join(' · ') : '');
    shared.syncTowOffer();
    shared.setText(shared.$('#weather-status'), shared.weatherNow.name);
    shared.setText(
      shared.ui.lap,
      shared.mode === 'quick' || shared.mode === 'career' ? Math.min(shared.TOTAL_LAPS, shared.player.lap) : shared.player.lap
    );
    shared.setText(shared.ui.position, shared.player.rank);
    shared.setText(shared.ui.time, shared.formatTime((shared.player.finishedAt ?? shared.elapsed) + shared.penalty));
    if (shared.ui.health.value !== shared.player.health || !shared.ui.healthValue.textContent) {
      shared.ui.health.value = shared.player.health;
      shared.ui.health.dataset.level = shared.player.health <= 25 ? 'critical' : shared.player.health <= 55 ? 'low' : 'good';
      shared.setText(shared.ui.healthValue, Math.ceil(shared.player.health) + '%');
    }
    shared.setText(shared.ui.best, shared.lapTimes?.length ? shared.formatTime(Math.min(...shared.lapTimes)) : '--:--.---');
    navigation();
    comparisonPanels();
    if (shared.testRun) updateTestHUD();
  }

  function updateTestHUD() {
    const strip = shared.$('#vehicle-test'),
      run = shared.testRun;
    if (strip.hidden) return;
    if (!strip.dataset.ready) {
      shared.$('#test-summary').innerHTML = ['0–100', '100–0', 'Peak', 'Yaw', 'Grip', 'Drift']
        .map(label => '<div><dt>' + label + '</dt><dd>—</dd></div>')
        .join('');
      shared.$('#test-wheels').innerHTML = ['FL', 'FR', 'RL', 'RR'].map(label => '<div><b>' + label + '</b><span>—</span></div>').join('');
      strip.dataset.ready = '1';
    }
    const mode = shared.raceAssists.manual ? 'Manual' : 'Automatic';
    shared.setText(
      shared.$('#test-condition'),
      shared.course.name +
        ' · ' +
        (shared.testSurface ? shared.trackData.surfaces[shared.testSurface] : 'Natural track') +
        ' · ' +
        shared.weatherNow.name +
        ' · ' +
        mode +
        ' · ' +
        shared.player.tire.name
    );
    const readings = [
      run.acceleration === null ? 'Start from rest' : (run.acceleration / 1000).toFixed(2) + ' s',
      run.stop === null ? 'Brake from ≥100' : run.stop.toFixed(1) + ' m',
      Math.round(run.peak) + ' km/h',
      Math.round((shared.player.yawRate * 180) / Math.PI) + '°/s',
      shared.player.grip.toFixed(2),
      ((shared.player.slip * 180) / Math.PI).toFixed(1) + '°'
    ];
    shared
      .$('#test-summary')
      .querySelectorAll('dd')
      .forEach((cell, i) => shared.setText(cell, readings[i]));
    const snapshots = [
      run.accelerationConditions && 'Launch · ' + run.accelerationConditions,
      run.stopConditions && 'Stop · ' + run.stopConditions
    ].filter(Boolean);
    shared.setText(shared.$('#test-result-conditions'), snapshots.join(' | '));
    shared
      .$('#test-wheels')
      .querySelectorAll('span')
      .forEach((cell, i) => {
        const wheel = shared.player.wheels?.[i];
        shared.setText(
          cell,
          wheel
            ? Math.round(wheel.slip * 100) +
                '% · ' +
                Math.round(wheel.compression * 1000) +
                ' mm' +
                (wheel.contact < 0.35 ? ' · Unloaded' : '')
            : '—'
        );
      });
  }

  return { navigation, splitAt, gapAt, gapText, liveStandings, comparisonPanels, updateHUD, updateTestHUD };
}
