export const createWinterRendering = function () {
  const size = 128;
  const wrap = (value, period) => ((value % period) + period) % period;
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);

  function hash(x, y) {
    const n = Math.imul(x + 37, 374761393) + Math.imul(y + 11, 668265263);
    return (Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) / 4294967295;
  }

  function noise(x, y, cells) {
    const xx = (x * cells) / size;
    const yy = (y * cells) / size;
    const ix = Math.floor(xx);
    const iy = Math.floor(yy);
    const sample = (a, b) => hash(wrap(a, cells), wrap(b, cells));
    return mix(
      mix(sample(ix, iy), sample(ix + 1, iy), smooth(xx - ix)),
      mix(sample(ix, iy + 1), sample(ix + 1, iy + 1), smooth(xx - ix)),
      smooth(yy - iy)
    );
  }

  function texture(shade) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = size;
    const context = tile.getContext('2d');
    const pixels = context.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        pixels.data.set(shade(x, y), (y * size + x) * 4);
      }
    }
    context.putImageData(pixels, 0, 0);
    return tile;
  }

  const surfaceHeight = (x, y) => noise(x, y, 8) * 0.56 + noise(x, y, 25) * 0.28 + noise(x, y, 63) * 0.16;
  const height = new Float32Array(size * size);
  const normals = new Float32Array(size * size * 3);
  const roughness = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      height[i] = surfaceHeight(x, y);
      roughness[i] = mix(0.19, 0.89, smooth(noise(x, y * 2, 5)));
    }
  }
  const sampleHeight = (x, y) => height[wrap(y, size) * size + wrap(x, size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sampleHeight(x - 1, y) - sampleHeight(x + 1, y)) * 3.6;
      const dy = (sampleHeight(x, y - 1) - sampleHeight(x, y + 1)) * 3.6;
      const length = Math.hypot(dx, dy, 1);
      normals.set([dx / length, dy / length, 1 / length], (y * size + x) * 3);
    }
  }

  const roadTexture = texture((x, y) => {
    const i = y * size + x;
    const normal = i * 3;
    const r = roughness[i];
    const diffuse = clamp(normals[normal] * -0.4 + normals[normal + 1] * -0.38 + normals[normal + 2] * 0.71);
    const specular = Math.pow(diffuse, mix(25, 4, r)) * (1 - r);
    const cavity = clamp((0.55 - height[i]) * 0.52);
    // A broad, blue transmission term approximates light scattered through snow.
    const scatter = noise(x, y, 5) * r * 18;
    const value = 154 + diffuse * 74 + specular * 30 - cavity * 28 + scatter;
    return [value - 10, value + 4, value + 12 + scatter * 0.3, 255];
  });

  const clouds = texture((x, y) => {
    const density = noise(x, y, 4) * 0.67 + noise(x, y, 11) * 0.23 + noise(x, y, 29) * 0.1;
    return [235, 244, 255, clamp((density - 0.29) * 1.8) * 130];
  });

  function sky(ctx, width, height, distance) {
    const sunX = width * 0.74;
    const sunY = height * 0.14;
    const bounds = Math.max(width, height);
    const atmosphere = ctx.createLinearGradient(0, 0, 0, height * 0.54);
    atmosphere.addColorStop(0, '#385974');
    atmosphere.addColorStop(0.56, '#7f9eb5');
    atmosphere.addColorStop(1, '#dde7ed');
    ctx.fillStyle = atmosphere;
    ctx.fillRect(-16, -16, width + 32, height + 32);
    ctx.globalAlpha = 0.58;
    const cloudOffset = wrap(distance * 0.029, width || 1);
    ctx.drawImage(clouds, -cloudOffset, 0, width * 1.15, height * 0.48);
    ctx.drawImage(clouds, width * 1.15 - cloudOffset, 0, width * 1.15, height * 0.48);
    ctx.globalAlpha = 1;
    // Tone map a wide, bright light source into the display sky.
    const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, bounds * 0.42);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const radiance = 5 * Math.exp(-t * t * 13);
      glow.addColorStop(t, `rgba(255,235,204,${1 - Math.exp(-radiance * 0.48)})`);
    }
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height * 0.58);
  }

  function road(ctx, rows, distance) {
    ctx.save();
    ctx.beginPath();
    rows.forEach(({ x, y, width }, index) => {
      if (index === 0) ctx.moveTo(x - width * 0.5, y);
      else ctx.lineTo(x - width * 0.5, y);
    });
    for (let i = rows.length - 1; i >= 0; i--) {
      const { x, y, width } = rows[i];
      ctx.lineTo(x + width * 0.5, y);
    }
    ctx.closePath();
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1];
      const b = rows[i];
      const sampleY = wrap(Math.floor(distance * 0.8 + 260 / (0.42 + b.depth)), size - 3);
      ctx.drawImage(roadTexture, 0, sampleY, size, 3, b.x - b.width * 0.54, a.y, b.width * 1.08, b.y - a.y + 0.8);
      const tint = ctx.createLinearGradient(b.x - b.width / 2, 0, b.x + b.width / 2, 0);
      tint.addColorStop(0, 'rgba(32,66,89,.25)');
      tint.addColorStop(0.17, 'rgba(238,249,255,.36)');
      tint.addColorStop(0.34, 'rgba(38,69,96,.22)');
      tint.addColorStop(0.5, 'rgba(236,250,255,.13)');
      tint.addColorStop(0.68, 'rgba(38,69,96,.23)');
      tint.addColorStop(0.85, 'rgba(238,249,255,.35)');
      tint.addColorStop(1, 'rgba(32,66,89,.26)');
      ctx.fillStyle = tint;
      ctx.fillRect(b.x - b.width * 0.55, a.y, b.width * 1.1, b.y - a.y + 0.8);
    }
    ctx.restore();
  }

  function contact(ctx, x, y, rx, ry, opacity) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, `rgba(12,28,48,${opacity})`);
    shadow.addColorStop(0.48, `rgba(24,46,68,${opacity * 0.69})`);
    shadow.addColorStop(1, 'rgba(40,63,91,0)');
    ctx.fillStyle = shadow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  function reflection(ctx, atlas, frame, x, y, width, height, distance, groundRow) {
    const r = roughness[Math.floor(wrap(distance * 0.2, size)) * size + 40];
    const opacity = mix(0.22, 0.06, r);
    ctx.save();
    ctx.translate(x - width / 2, y + 2);
    for (let strip = 0; strip < 6; strip++) {
      const sample = (strip + 1) * 12;
      const bandHeight = height * 0.054;
      ctx.globalAlpha = opacity * (1 - strip / 6);
      ctx.save();
      ctx.translate(Math.sin(strip * 1.65 + distance * 0.013) * r * 2, bandHeight * (strip + 1));
      ctx.scale(1, -1);
      ctx.drawImage(atlas, frame * 320, groundRow - sample, 320, 12, 0, 0, width, bandHeight + 0.3);
      ctx.restore();
    }
    ctx.restore();
  }

  function atmosphere(ctx, w, h, horizon) {
    const mist = ctx.createLinearGradient(0, horizon - h * 0.21, 0, horizon + h * 0.25);
    mist.addColorStop(0, 'rgba(192,216,237,0)');
    mist.addColorStop(0.47, 'rgba(207,226,241,.39)');
    mist.addColorStop(1, 'rgba(197,222,244,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, horizon - h * 0.21, w, h * 0.46);
    // Integrate a few overlapping soft cones through the visible snow haze.
    const beam = ctx.createRadialGradient(w * 0.74, h * 0.14, 0, w * 0.74, h * 0.14, Math.max(w, h) * 0.71);
    beam.addColorStop(0, 'rgba(255,236,203,.20)');
    beam.addColorStop(0.52, 'rgba(255,231,193,.08)');
    beam.addColorStop(1, 'rgba(254,237,205,0)');
    ctx.fillStyle = beam;
    for (const [start, end] of [
      [0.22, 0.29],
      [0.36, 0.5],
      [0.61, 0.72]
    ]) {
      ctx.beginPath();
      ctx.moveTo(w * 0.74, h * 0.14);
      ctx.lineTo(w * start, h);
      ctx.lineTo(w * end, h);
      ctx.closePath();
      ctx.fill();
    }
  }

  let gradeCache = null,
    gradeW = 0,
    gradeH = 0;
  function grade(ctx, w, h) {
    if (!w || !h) return;
    if (!gradeCache || gradeW !== w || gradeH !== h) {
      gradeCache = document.createElement('canvas');
      gradeCache.width = gradeW = w;
      gradeCache.height = gradeH = h;
      const g = gradeCache.getContext('2d');
      const color = g.createLinearGradient(0, 0, w, h);
      color.addColorStop(0, 'rgba(20,52,103,.15)');
      color.addColorStop(0.54, 'rgba(46,77,122,.055)');
      color.addColorStop(1, 'rgba(243,207,162,.07)');
      g.fillStyle = color;
      g.fillRect(0, 0, w, h);
      const vignette = g.createRadialGradient(w * 0.52, h * 0.48, h * 0.13, w * 0.52, h * 0.48, Math.max(w, h) * 0.67);
      vignette.addColorStop(0.26, 'rgba(8,19,39,0)');
      vignette.addColorStop(1, 'rgba(8,19,39,.38)');
      g.fillStyle = vignette;
      g.fillRect(0, 0, w, h);
    }
    ctx.drawImage(gradeCache, 0, 0, w, h);
  }

  return { sky, road, contact, reflection, atmosphere, grade };
};
