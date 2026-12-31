// The 2D view: the whole race drawn on a canvas when WebGL is missing, plus the weather and windshield
// layers drawn over every view. State comes through the shared object that game.js passes in.
import { createRallyFleet } from './rally-cars.js';

export function createCanvasView(shared) {
  const frostPoints = Array.from({ length: 105 }, (_, i) => ({
    x: 0.15 + Math.abs(Math.sin(i * 12.713)) * 0.9,
    y: Math.abs(Math.sin(i * 3.373 + 0.53)),
    r: Math.abs(Math.sin(i))
  }));
  // Where rain beads and spray land: spray hits the lower glass hardest.
  const dropPoints = Array.from({ length: 130 }, (_, i) => ({
    x: 0.16 + Math.abs(Math.sin(i * 7.917 + 1.3)) * 0.88,
    y: Math.abs(Math.sin(i * 5.261 + 0.21)),
    r: Math.abs(Math.sin(i * 2.17))
  }));
  const sprayPoints = Array.from({ length: 80 }, (_, i) => ({
    x: 0.16 + Math.abs(Math.sin(i * 9.31 + 0.7)) * 0.88,
    y: 1 - Math.pow(Math.abs(Math.sin(i * 4.77 + 0.4)), 1.8),
    r: Math.abs(Math.sin(i * 3.9))
  }));

  function drawWindshield() {
    const frost = shared.player.frost ?? 0;
    const damage = shared.player.damage?.glass ?? 0;
    const rain = shared.player.rain ?? 0,
      dirt = shared.player.dirt ?? 0;
    if (frost < 0.018 && damage === 0 && rain < 0.02 && dirt < 0.02 && shared.weatherNow.snow < 0.05) return;
    // The glass slides away on screen as the driver turns their head.
    const { yaw = 0, pitch = 0 } = shared.scene3D.viewState();
    if (Math.abs(yaw) > 0.95) return;
    const bottom = shared.H * 0.52,
      top = shared.H * 0.1;
    shared.ctx.save();
    shared.ctx.translate(-Math.tan(yaw) * shared.H * 0.688, Math.tan(pitch) * shared.H * 0.688);
    shared.ctx.beginPath();
    shared.ctx.moveTo(shared.W * 0.28, top);
    shared.ctx.lineTo(shared.W * 0.97, top);
    shared.ctx.lineTo(shared.W * 1.02, bottom);
    shared.ctx.lineTo(shared.W * 0.18, bottom);
    shared.ctx.closePath();
    shared.ctx.clip();
    if (frost >= 0.018) {
      const fog = shared.ctx.createLinearGradient(0, top, 0, bottom);
      fog.addColorStop(0, `rgba(204,225,237,${frost * 0.12})`);
      fog.addColorStop(0.55, `rgba(198,218,229,${frost * 0.035})`);
      fog.addColorStop(1, `rgba(218,237,243,${frost * 0.17})`);
      shared.ctx.fillStyle = fog;
      shared.ctx.fillRect(0, top, shared.W, bottom - top);
      const count = Math.round(frost * [20, 45, 84][shared.options.snow]);
      const wipe = shared.player.wiperAngle ?? 0;
      shared.ctx.fillStyle = 'rgba(240,249,255,.62)';
      for (let i = 0; i < count; i++) {
        const p = frostPoints[i],
          x = p.x * shared.W,
          y = top + p.y * (bottom - top);
        if (wipe > 0.02) {
          const dx = x - shared.W * 0.32,
            dy = bottom - y;
          if (dx * dx + dy * dy < shared.H * shared.H * 0.2209) {
            const angle = Math.atan2(dy, dx);
            if (angle > 0 && angle < wipe * 1.7) continue;
          }
        }
        shared.ctx.beginPath();
        shared.ctx.arc(x, y, 1 + p.r * (1 + frost * 2), 0, shared.TAU);
        shared.ctx.fill();
      }
    }
    // The wiper sweeps an arc from its pivot at the lower left; whatever is inside the swept part is gone.
    const wipe = shared.player.wiperAngle ?? 0;
    const wiped = (x, y) => {
      if (wipe <= 0.02) return false;
      const dx = x - shared.W * 0.32,
        dy = bottom - y;
      if (dx * dx + dy * dy >= shared.H * shared.H * 0.2209) return false;
      const angle = Math.atan2(dy, dx);
      return angle > 0 && angle < wipe * 1.7;
    };
    if (rain >= 0.02) {
      const count = Math.round(rain * [36, 70, 130][shared.options.snow]);
      for (let i = 0; i < count; i++) {
        const p = dropPoints[i],
          x = p.x * shared.W,
          y = top + p.y * (bottom - top);
        if (wiped(x, y)) continue;
        const r = 1.4 + p.r * 2.6;
        shared.ctx.fillStyle = 'rgba(150,175,190,.32)';
        shared.ctx.beginPath();
        shared.ctx.ellipse(x, y, r, r * 1.25, 0, 0, shared.TAU);
        shared.ctx.fill();
        shared.ctx.fillStyle = 'rgba(245,252,255,.55)';
        shared.ctx.beginPath();
        shared.ctx.arc(x - r * 0.3, y - r * 0.4, r * 0.32, 0, shared.TAU);
        shared.ctx.fill();
      }
    }
    if (dirt >= 0.02) {
      const mud = shared.player.dirtKind === 'mud';
      const count = Math.round(dirt * [24, 46, 80][shared.options.snow]);
      shared.ctx.fillStyle = mud ? 'rgba(86,62,40,.78)' : 'rgba(232,240,246,.7)';
      for (let i = 0; i < count; i++) {
        const p = sprayPoints[i],
          x = p.x * shared.W,
          y = top + p.y * (bottom - top);
        if (wiped(x, y)) continue;
        const r = 2 + p.r * (3 + dirt * 5);
        shared.ctx.beginPath();
        shared.ctx.ellipse(x, y, r * 1.3, r, p.r * 3, 0, shared.TAU);
        shared.ctx.fill();
      }
    }
    if (!shared.reducedMotion() && shared.weatherNow.snow > 0.15) {
      shared.ctx.fillStyle = 'rgba(231,248,255,.42)';
      const splashes = Math.round((shared.weatherNow.snow * 12 * (shared.options.snow + 1)) / 3);
      for (let i = 0; i < splashes; i++) {
        const age = ((shared.elapsed + 761 * i) % 1920) / 1920;
        if (age > 0.14) continue;
        shared.ctx.beginPath();
        shared.ctx.arc(
          shared.W * (0.22 + 0.76 * Math.abs(Math.sin(i * 6.37))),
          top + (bottom - top) * Math.abs(Math.cos(i * 2.5)),
          2.3 * (1 - age * 4),
          0,
          shared.TAU
        );
        shared.ctx.fill();
      }
    }
    if (damage > 0.08) {
      const x = shared.W * 0.58,
        y = top + (bottom - top) * 0.68;
      shared.ctx.strokeStyle = `rgba(214,235,248,${Math.min(0.83, damage * 2)})`;
      shared.ctx.lineWidth = 1.2;
      for (let i = 0; i < Math.round(4 + damage * 6); i++) {
        const a = i * 1.94,
          reach = shared.H * (0.03 + damage * 0.12) * (1 + (i % 3) * 0.28);
        shared.ctx.beginPath();
        shared.ctx.moveTo(x, y);
        shared.ctx.lineTo(x + Math.cos(a) * reach * 0.47, y + Math.sin(a) * reach * 0.47);
        shared.ctx.lineTo(x + Math.cos(a + 0.18) * reach, y + Math.sin(a + 0.18) * reach);
        shared.ctx.stroke();
      }
    }
    shared.ctx.restore();
  }

  function drawMountainLayer(baseY, color, scale, offset) {
    const points = [];
    const shift = offset * 170;
    for (let x = -24; x <= shared.W + 24; x += 9) {
      const sample = (x + shift) * 0.007;
      const ridge = Math.abs(Math.sin(sample) + 0.3 * Math.sin(sample * 2.83 + 1.4));
      const crags = Math.sin(sample * 14.1) * 7 + Math.sin(sample * 22.4 + 0.7) * 4;
      points.push([x, baseY - (22 + ridge * 84 + crags) * scale]);
    }
    shared.ctx.fillStyle = color;
    shared.ctx.beginPath();
    shared.ctx.moveTo(-24, shared.H);
    for (const [x, y] of points) shared.ctx.lineTo(x, y);
    shared.ctx.lineTo(shared.W + 24, shared.H);
    shared.ctx.closePath();
    shared.ctx.fill();
    shared.ctx.fillStyle = 'rgba(232,244,251,.36)';
    shared.ctx.beginPath();
    for (const [i, [x, y]] of points.entries())
      if (i === 0) shared.ctx.moveTo(x, y);
      else shared.ctx.lineTo(x, y);
    for (let i = points.length - 1; i >= 0; i--) {
      const [x, y] = points[i];
      shared.ctx.lineTo(x, y + (baseY - y) * (0.18 + Math.sin(x * 0.041 + shift * 0.16) * 0.1));
    }
    shared.ctx.closePath();
    shared.ctx.fill();
  }

  function drawTree(x, y, size, shade = '#18383b') {
    shared.ctx.fillStyle = '#442f25';
    shared.ctx.fillRect(x - size * 0.05, y - size * 0.18, size * 0.1, size * 0.25);
    shared.ctx.fillStyle = shade;
    for (let j = 0; j < 3; j++) {
      const yy = y - size * (0.28 + j * 0.25),
        ww = size * (0.42 - j * 0.07);
      shared.ctx.beginPath();
      shared.ctx.moveTo(x, yy - size * 0.38);
      shared.ctx.lineTo(x - ww, yy + size * 0.25);
      shared.ctx.lineTo(x + ww, yy + size * 0.25);
      shared.ctx.closePath();
      shared.ctx.fill();
      shared.ctx.strokeStyle = 'rgba(240,250,250,.48)';
      shared.ctx.lineWidth = Math.max(1, size * 0.025);
      shared.ctx.beginPath();
      shared.ctx.moveTo(x, yy - size * 0.34);
      shared.ctx.lineTo(x + ww * 0.62, yy + size * 0.17);
      shared.ctx.stroke();
    }
  }

  function drawCar(x, y, scale, livery, yaw, ice = true, selected = null) {
    const key = selected && JSON.stringify(selected);
    if (key && key !== shared.previewKey) {
      shared.previewAtlas = createRallyFleet(false, selected)[0];
      shared.previewKey = key;
    }
    const atlas = key
      ? shared.previewAtlas
      : (shared.rivalAtlases[livery] ??= createRallyFleet(false, shared.competition.opponentVehicle(livery - 1))[0]);
    const angle = Math.max(-shared.CAR_MAX_ANGLE, Math.min(shared.CAR_MAX_ANGLE, yaw));
    const frame = Math.round((angle + shared.CAR_MAX_ANGLE) / shared.CAR_FRAME_STEP);
    const pixelScale = scale * 0.62;
    const width = shared.CAR_FRAME_WIDTH * pixelScale;
    const height = shared.CAR_FRAME_HEIGHT * pixelScale;
    const groundRow = 183;
    const shadowWidth = 50 * scale;
    if (ice) shared.winter.reflection(shared.ctx, atlas, frame, x, y, width, height, shared.player.distance, groundRow);
    shared.winter.contact(shared.ctx, x - 25 * scale, y + 4 * scale, 69 * scale, 15 * scale, 0.25);
    shared.winter.contact(shared.ctx, x, y - 2 * scale, shadowWidth, 10 * scale, 0.6);
    shared.ctx.drawImage(
      atlas,
      frame * shared.CAR_FRAME_WIDTH,
      0,
      shared.CAR_FRAME_WIDTH,
      shared.CAR_FRAME_HEIGHT,
      x - width / 2,
      y - groundRow * pixelScale,
      width,
      height
    );
  }

  function drawFlatbed({ x, y, scale }, job) {
    shared.ctx.save();
    shared.ctx.translate(x, y);
    shared.ctx.scale(scale, scale);
    shared.winter.contact(shared.ctx, 0, 0, 55, 13, 0.45);
    shared.ctx.transform(1, 0, -Math.sin(job.truck.yaw - shared.course.heading(job.distance)) * 0.46, 1, 0, 0);
    shared.ctx.fillStyle = '#17212a';
    shared.ctx.fillRect(-51, -16, 14, 26);
    shared.ctx.fillRect(37, -16, 14, 26);
    shared.ctx.fillStyle = '#1a4292';
    shared.ctx.fillRect(-29, -80, 58, 46);
    shared.ctx.fillStyle = '#5f8593';
    shared.ctx.fillRect(-22, -73, 44, 18);
    shared.ctx.fillStyle = '#929ea9';
    shared.ctx.beginPath();
    shared.ctx.moveTo(-30, -38);
    shared.ctx.lineTo(30, -38);
    shared.ctx.lineTo(49, -16);
    shared.ctx.lineTo(-49, -16);
    shared.ctx.fill();
    shared.ctx.fillStyle = '#d7f740';
    shared.ctx.fillRect(-50, -15, 100, 10);
    shared.ctx.fillStyle = '#e93631';
    shared.ctx.fillRect(-45, -14, 12, 6);
    shared.ctx.fillRect(33, -14, 12, 6);
    if (job.reversing) {
      shared.ctx.fillStyle = '#eefaff';
      shared.ctx.fillRect(-31, -14, 8, 5);
      shared.ctx.fillRect(23, -14, 8, 5);
    }
    if (shared.reducedMotion() || Math.floor(shared.elapsed / 155) % 2 === 0) {
      shared.ctx.fillStyle = '#ffbe3b';
      shared.ctx.fillRect(-15, -85, 30, 6);
    }
    shared.ctx.restore();
  }

  function render(dt, mode) {
    shared.ctx.save();
    const motion = !shared.reducedMotion() && shared.options.shake;
    const speedFraction = Math.abs(shared.player.speed) / shared.MAX_SPEED;
    const sx = motion ? ((Math.random() - 0.5) * shared.shake * 0.58 * shared.options.shakeStrength) / 100 : 0;
    const sy = motion ? ((Math.random() - 0.5) * shared.shake * 0.58 * shared.options.shakeStrength) / 100 : 0;
    shared.ctx.translate(sx, sy);
    shared.winter.sky(shared.ctx, shared.W, shared.H, shared.player.distance);
    const sky = shared.trackData.daylight[shared.dayMode].sky;
    const gradient = shared.ctx.createLinearGradient(0, 0, 0, shared.H * 0.62);
    sky.forEach((color, index) => gradient.addColorStop(index / 2, color));
    shared.ctx.globalAlpha = 0.72;
    shared.ctx.fillStyle = gradient;
    shared.ctx.fillRect(0, 0, shared.W, shared.H * 0.64);
    shared.ctx.globalAlpha = 1;
    const progress = (shared.player?.distance || 0) / 900;
    const framing =
      mode === 'hood'
        ? [0.41, 0.88, 780, 0.98, 0, 1]
        : mode === 'closer'
          ? [0.43, 0.74, 865, 0.86, 1.38, 0]
          : [0.46, 0.58, 950, 0.84, 1, 0];
    const ease = motion ? 1 - Math.exp(-10 * dt) : 1;
    for (const [i, key] of ['horizon', 'width', 'reach', 'carY', 'scale', 'hood'].entries()) {
      shared.canvasCamera[key] += (framing[i] - shared.canvasCamera[key]) * ease;
    }
    const horizon = shared.H * (shared.canvasCamera.horizon + shared.trackHill(shared.player.distance) * 0.035);
    drawMountainLayer(horizon - shared.H * 0.065, '#a6bbc9', 1.2, progress * 0.08);
    drawMountainLayer(horizon + shared.H * 0.028, '#62859b', 0.82, progress * 0.13);
    const roadBottom = shared.W * (shared.canvasCamera.width + (motion ? speedFraction * 0.045 : 0));
    const roadTop = shared.W * 0.035;
    const curveNow = shared.trackCurve(shared.player?.distance || 0);
    const roadCenterBottom = shared.W / 2 - (shared.player?.x || 0) * roadBottom * 0.42;

    const snowLight = shared.ctx.createLinearGradient(0, horizon, shared.W * 0.8, shared.H);
    snowLight.addColorStop(0, '#a9c1d5');
    snowLight.addColorStop(0.48, '#e6eff7');
    snowLight.addColorStop(1, '#f0edeb');
    shared.ctx.fillStyle = snowLight;
    shared.ctx.fillRect(-16, horizon, shared.W + 32, shared.H - horizon + 16);
    const bands = 48;
    const rows = Array.from({ length: bands + 1 }, (_, i) => {
      const depth = Math.pow(i / bands, 1.78);
      const x = roadCenterBottom + curveNow * Math.pow(1 - depth, 3) * shared.W * 0.22;
      return { x, y: horizon + depth * (shared.H - horizon + 10), width: roadTop + depth * (roadBottom - roadTop), depth };
    });
    shared.winter.road(shared.ctx, rows, shared.player.distance);
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i];
      const d = shared.player.distance + (1 - b.depth) * shared.canvasCamera.reach;
      const material = shared.surfaceNow(d, 0);
      const tint = { ice: '#367996', loose: '#f0f6fa', offroad: '#e9eff5', gravel: '#8a745f', wood: '#997252', asphalt: '#344754' }[
        material
      ];
      if (!tint && !shared.roadState.cover) continue;
      shared.ctx.fillStyle = tint ?? '#eff6fc';
      shared.ctx.globalAlpha = tint ? 0.38 : shared.roadState.cover * 0.5;
      shared.ctx.beginPath();
      shared.ctx.moveTo(a.x - a.width * 0.47, a.y);
      shared.ctx.lineTo(a.x + a.width * 0.47, a.y);
      shared.ctx.lineTo(b.x + b.width * 0.47, b.y);
      shared.ctx.lineTo(b.x - b.width * 0.47, b.y);
      shared.ctx.fill();
    }
    shared.ctx.globalAlpha = 1;
    for (const sign of [-1, 1]) {
      shared.ctx.fillStyle = 'rgba(246,251,255,.66)';
      shared.ctx.beginPath();
      rows.forEach((row, i) => {
        const edge = row.x + sign * row.width * (0.49 + Math.sin(i * 0.72 + progress) * 0.005);
        if (i === 0) shared.ctx.moveTo(edge, row.y);
        else shared.ctx.lineTo(edge, row.y);
      });
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i];
        shared.ctx.lineTo(row.x + sign * row.width * 0.54, row.y);
      }
      shared.ctx.fill();
    }

    const projectRoadside = (gap, lane) => {
      const p = 1 - gap / shared.canvasCamera.reach;
      const depth = Math.pow(p, 1.65);
      const rw = roadTop + depth * (roadBottom - roadTop);
      const cx = roadCenterBottom + curveNow * (1 - p) * (1 - p) * shared.W * 0.2;
      return { x: cx + lane * rw * 0.42, y: horizon + depth * (shared.H * shared.canvasCamera.carY - horizon), p };
    };
    if (shared.testActive)
      for (const [distance, label] of shared.testing.boards) {
        const gap = shared.courseGap(distance * shared.course.ratio, shared.player.distance);
        if (gap < 0 || gap > shared.canvasCamera.reach) continue;
        const p = projectRoadside(gap, shared.course.width(distance * shared.course.ratio) / 5 + 0.24),
          size = 7 + p.p * 7;
        shared.ctx.font = '700 ' + size + 'px system-ui';
        const w = shared.ctx.measureText(label).width + 8;
        shared.ctx.fillStyle = label === 'ACCEL' ? '#c8ed54' : '#ffbd65';
        shared.ctx.fillRect(p.x, p.y - size * 2, w, size + 6);
        shared.ctx.fillStyle = '#12222d';
        shared.ctx.fillText(label, p.x + 4, p.y - size + 3);
      }
    for (let i = 1; i < shared.guidance.length; i++) {
      const a = shared.guidance[i - 1],
        b = shared.guidance[i];
      const p = projectRoadside(shared.courseGap(a.d, shared.player.distance), a.lane),
        q = projectRoadside(shared.courseGap(b.d, shared.player.distance), b.lane);
      if (p.p <= 0 || p.p >= 1 || q.p <= 0 || q.p >= 1) continue;
      shared.ctx.strokeStyle = a.color;
      shared.ctx.lineWidth = 1 + p.p * 5;
      shared.ctx.beginPath();
      shared.ctx.moveTo(p.x, p.y);
      shared.ctx.lineTo(q.x, q.y);
      shared.ctx.stroke();
    }
    for (const side of [-1, 1]) {
      const points = Array.from({ length: 18 }, (_, i) =>
        projectRoadside(shared.canvasCamera.reach * (0.99 - i * 0.058), (side * shared.courseBoundary(shared.player.distance)) / 5)
      );
      for (const [i, p] of points.entries()) {
        const h = 2 + p.p * 19;
        shared.ctx.strokeStyle = '#6f5844';
        shared.ctx.lineWidth = 1 + p.p * 2.7;
        shared.ctx.beginPath();
        shared.ctx.moveTo(p.x, p.y);
        shared.ctx.lineTo(p.x, p.y - h);
        shared.ctx.stroke();
        if (i) {
          const q = points[i - 1],
            qh = 2 + q.p * 19;
          for (const rail of [0.42, 0.79]) {
            shared.ctx.beginPath();
            shared.ctx.moveTo(q.x, q.y - qh * rail);
            shared.ctx.lineTo(p.x, p.y - h * rail);
            shared.ctx.stroke();
          }
        }
      }
    }
    const nearbyTrees = shared.fallbackTrees
      .map(tree => ({ ...tree, gap: shared.courseGap(tree.fraction * shared.TRACK_LENGTH, shared.player.distance) }))
      .filter(tree => tree.gap > 0 && tree.gap < shared.canvasCamera.reach)
      .sort((a, b) => b.gap - a.gap);
    for (const [i, tree] of nearbyTrees.entries()) {
      const { x, y, p } = projectRoadside(tree.gap, tree.lane);
      const side = Math.sign(tree.lane);
      const size = 11 + p * 92;
      shared.winter.contact(shared.ctx, x - size * 0.26, y, size * 0.72, size * 0.14, 0.31);
      if (!shared.reducedMotion() && p > 0.62 && shared.player.speed > 100) {
        const smear = ((shared.player.speed - 100) / 135) * p * 12;
        shared.ctx.globalAlpha = 0.16;
        drawTree(x - side * smear, y - smear * 0.66, size * 0.97, '#456778');
        shared.ctx.globalAlpha = 0.3;
        drawTree(x - side * smear * 0.48, y - smear * 0.28, size * 0.99, '#315362');
        shared.ctx.globalAlpha = 1;
      }
      drawTree(x, y, size, i % 3 ? '#193b44' : '#2b515c');
    }
    shared.winter.atmosphere(shared.ctx, shared.W, shared.H, horizon);

    function projectCar(car) {
      const p = Math.max(0, 1 - shared.courseGap(car.distance, shared.player.distance) / shared.canvasCamera.reach);
      const py = horizon + Math.pow(p, 1.65) * (shared.H * shared.canvasCamera.carY - horizon);
      const rw = roadTop + Math.pow(p, 1.65) * (roadBottom - roadTop);
      const cx = roadCenterBottom + curveNow * (1 - p) * (1 - p) * shared.W * 0.2;
      return { x: cx + shared.laneOf(car) * rw * 0.42, y: py, scale: 0.16 + p * 0.66 };
    }
    const roadCars = shared.racers.filter(r => !r.retired && !r.finished && r.eliminatedAt == null);
    if (shared.recovery?.truck && shared.recovery.phase !== 'dispatch') roadCars.push(shared.recovery);
    const visibleCars = roadCars
      .filter(car => {
        const gap = shared.courseGap(car.distance, shared.player.distance);
        return gap > (car === shared.recovery ? -145 : car.crashed ? -85 : 10) && gap < shared.canvasCamera.reach;
      })
      .sort((a, b) => b.distance - a.distance);

    const replay = shared.ghostPose();
    if (
      replay &&
      shared.courseGap(replay.distance, shared.player.distance) > 5 &&
      shared.courseGap(replay.distance, shared.player.distance) < shared.canvasCamera.reach
    ) {
      const position = projectCar(replay);
      shared.ctx.globalAlpha = 0.37;
      drawCar(position.x, position.y, position.scale, 0, replay.yaw, false, shared.player.vehicle);
      shared.ctx.globalAlpha = 1;
    }
    visibleCars.forEach(car => {
      const { x, y, scale } = projectCar(car);
      if (car === shared.recovery) {
        drawFlatbed({ x, y, scale }, car);
        const projectPoint = point => projectCar(shared.recoveryProjection(point, car.distance));
        if (car.cable) {
          const from = projectPoint(shared.winch.offset(car.truck, 0, -shared.winch.truckSize.long));
          const to = projectPoint(shared.winch.offset(car.wreck, 0, car.plan.end * car.size.long));
          shared.ctx.strokeStyle = '#dfd9c4';
          shared.ctx.lineWidth = 2;
          shared.ctx.beginPath();
          shared.ctx.moveTo(from.x, from.y - 20 * from.scale);
          shared.ctx.lineTo(to.x, to.y - 12 * to.scale);
          shared.ctx.stroke();
        }
        if (car.worker) {
          const worker = projectPoint(car.worker);
          const scale = worker.scale,
            stride = Math.sin(car.walked * 5.7) * 4;
          shared.ctx.save();
          shared.ctx.translate(worker.x, worker.y);
          shared.ctx.scale(scale, scale);
          shared.ctx.fillStyle = '#182d47';
          shared.ctx.fillRect(-6, -21, 5, 21 + stride);
          shared.ctx.fillRect(1, -21, 5, 21 - stride);
          shared.ctx.fillStyle = '#ffa544';
          shared.ctx.fillRect(-8, -42, 16, 23);
          shared.ctx.fillStyle = '#dfff70';
          shared.ctx.fillRect(-6, -52, 12, 10);
          shared.ctx.restore();
        }
        return;
      }
      const yaw = car.crashed ? (car.crashLane < 0 ? -23 : 23) : (car.yaw ?? 0);
      drawCar(x, y, scale, car.livery, yaw, Math.abs(car.lane) < 0.87);
    });

    if (!shared.player.retired && shared.canvasCamera.scale > 0.12) {
      const yaw = shared.state === 'menu' ? 18 : shared.player.yaw;
      const offset = shared.player.crashed ? 0 : shared.keys.left ? -3 : shared.keys.right ? 3 : 0;
      drawCar(
        shared.W / 2 + offset,
        shared.H * shared.canvasCamera.carY,
        shared.canvasCamera.scale * Math.max(0.82, Math.min(1.18, shared.W / 1050)),
        shared.player.livery,
        yaw,
        Math.abs(shared.player.x) < 0.87,
        shared.player.vehicle
      );
    }
    if (shared.canvasCamera.hood > 0.01) {
      const top = shared.H * (1 - 0.137 * shared.canvasCamera.hood);
      const middle = shared.W * 0.5 + shared.player.steer * shared.W * 0.025;
      const hood = shared.ctx.createLinearGradient(0, top, 0, shared.H);
      hood.addColorStop(0, shared.player.vehicle.build.paint);
      hood.addColorStop(1, '#385664');
      shared.ctx.fillStyle = hood;
      shared.ctx.beginPath();
      shared.ctx.moveTo(middle - shared.W * 0.23, top + shared.H * 0.025);
      shared.ctx.lineTo(middle - shared.W * 0.11, top);
      shared.ctx.lineTo(middle + shared.W * 0.11, top);
      shared.ctx.lineTo(middle + shared.W * 0.23, top + shared.H * 0.025);
      shared.ctx.lineTo(middle + shared.W * 0.43, shared.H);
      shared.ctx.lineTo(middle - shared.W * 0.43, shared.H);
      shared.ctx.closePath();
      shared.ctx.fill();
      shared.ctx.fillStyle = shared.player.vehicle.build.accent;
      shared.ctx.fillRect(middle - shared.W * 0.026, top + shared.H * 0.02, shared.W * 0.052, shared.H * 0.12 * shared.canvasCamera.hood);
    }

    drawWeather();
    if (shared.dayMode === 3) {
      shared.ctx.fillStyle = 'rgba(4,10,29,.73)';
      shared.ctx.fillRect(-12, 0, shared.W + 24, shared.H);
      shared.ctx.globalCompositeOperation = 'screen';
      const beam = shared.ctx.createRadialGradient(shared.W / 2, shared.H * 0.68, 4, shared.W / 2, shared.H * 0.68, shared.H * 0.48);
      beam.addColorStop(0, 'rgba(255,236,198,.33)');
      beam.addColorStop(1, 'rgba(175,201,232,0)');
      shared.ctx.fillStyle = beam;
      shared.ctx.fillRect(shared.W * 0.13, shared.H * 0.45, shared.W * 0.74, shared.H * 0.55);
      shared.ctx.globalCompositeOperation = 'source-over';
    }
    shared.ctx.restore();
  }

  function drawWeather(interior = false) {
    if (!interior) {
      for (const particle of shared.powder) {
        const life = particle.age / particle.life;
        shared.ctx.fillStyle = `rgba(231,246,255,${0.43 * (1 - life)})`;
        shared.ctx.beginPath();
        shared.ctx.ellipse(particle.x, particle.y, particle.size * (1 + life * 1.9), particle.size * (1 + life), 0, 0, shared.TAU);
        shared.ctx.fill();
      }
      for (const flake of shared.snow.slice(0, Math.round([36, 85, 150][shared.options.snow] * shared.weatherNow.snow))) {
        const stretch = shared.reducedMotion() ? 1 : 1 + (Math.abs(shared.player.speed) * flake.depth) / 67;
        shared.ctx.fillStyle = `rgba(248,252,255,${0.33 + flake.depth * 0.49})`;
        shared.ctx.beginPath();
        shared.ctx.ellipse(flake.x, flake.y, flake.s * 0.62, flake.s * stretch, -0.18 - shared.player.yaw * 0.009, 0, shared.TAU);
        shared.ctx.fill();
      }
    }
    shared.ctx.globalAlpha = 1;
    shared.winter.grade(shared.ctx, shared.W, shared.H);
    if (shared.flash > 0 && !shared.reducedMotion()) {
      shared.ctx.fillStyle = `rgba(255,255,255,${shared.flash})`;
      shared.ctx.fillRect(0, 0, shared.W, shared.H);
    }
  }

  return { frostPoints, drawWindshield, drawMountainLayer, drawTree, drawCar, drawFlatbed, render, drawWeather };
}
