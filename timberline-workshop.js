// The garage scene: the workshop room and the car on its turntable.
// It draws with the renderer's own state, which timberline-3d.js passes in as the shared object.
export function createWorkshop(shared) {
  function buildWorkshop() {
    const structure = [],
      metal = '#252e36',
      rubber = '#14191f',
      concrete = '#404c58';
    const box = (x, y, z, w, h, d, color) => {
      const a = [x - w / 2, y, z - d / 2],
        b = [x + w / 2, y, z - d / 2],
        c = [x + w / 2, y, z + d / 2],
        e = [x - w / 2, y, z + d / 2];
      const [A, B, C, E] = [a, b, c, e].map(([x, y, z]) => [x, y + h, z]);
      const paint = shared.rgb(color);
      for (const face of [
        [a, b, B, A],
        [b, c, C, B],
        [c, e, E, C],
        [e, a, A, E],
        [A, B, C, E]
      ])
        shared.quad(structure, ...face, paint);
    };
    const studioShadow = [];
    for (let x = -12; x < 12; x += 2)
      for (let z = -12; z < 12; z += 2) box(x, -0.31, z, 1.987, 0.015, 1.987, (x + z) % 4 ? concrete : '#46515c');
    for (const side of [-1, 1]) {
      box(side * 9, -0.3, 0, 0.28, 5, 18, '#364651');
      box(0, -0.3, side * 9, 18, 5, 0.26, '#303d49');
      for (let x = -8; x <= 8; x += 2) {
        box(x, -0.3, side * 8.83, 0.12, 5, 0.24, '#55636c');
        box(x, 1.95, side * 8.79, 1.84, 0.04, 0.06, '#83a24c');
      }
      for (let z = -7; z <= 7; z += 3.5) {
        box(side * 8.73, 4.3, z, 0.28, 0.15, 1.9, '#d4f4ff');
        box(0, 4.5, z, 18, 0.19, 0.2, metal);
        box(0, 4.36, z, 4, 0.095, 0.28, '#e1f4ff');
      }
      for (let i = 0; i < 3; i++) {
        box(side * (3.7 + i * 0.95), -0.29, -4.35, 0.86, 0.83, 0.65, i % 2 ? '#364959' : '#32403d');
        for (let j = 0; j < 3; j++) box(side * (3.7 + i * 0.95), -0.14 + j * 0.23, -3.998, 0.38, 0.046, 0.04, '#aabdc6');
        box(side * 4.65, 0.54, -4.35, 2.77, 0.092, 0.81, metal);
        box(side * 4.65, 1.32, -4.72, 2.71, 0.99, 0.08, '#263945');
        box(side * (3.66 + i * 0.51), 1.54, -4.65, 0.1, 0.43 + i * 0.05, 0.06, '#9bafbc');
        box(side * (3.66 + i * 0.51), 1.78 + i * 0.05, -4.65, 0.2, 0.09, 0.07, '#bdd1da');
      }
      for (let i = 0; i < 3; i++) {
        const center = [side * 4.15, -0.18 + i * 0.35, 3.65];
        for (let j = 0; j < 20; j++) {
          const edge = (n, r, y) => [
            center[0] + r * Math.cos((n * Math.PI) / 10),
            center[1] + y,
            center[2] + r * Math.sin((n * Math.PI) / 10)
          ];
          shared.quad(structure, edge(j, 0.45, 0), edge(j + 1, 0.45, 0), edge(j + 1, 0.45, 0.3), edge(j, 0.45, 0.3), shared.rgb(rubber));
          shared.quad(
            structure,
            edge(j, 0.45, 0.3),
            edge(j + 1, 0.45, 0.3),
            edge(j + 1, 0.26, 0.3),
            edge(j, 0.26, 0.3),
            shared.rgb('#37424b')
          );
        }
      }
    }
    // Workshop detailing: pit floor markings, glowing back-wall banner, red tool chest, floor jack, oil drums, laptop cart.
    for (let x = -5; x <= 5; x += 2) box(x, -0.295, -5.8, 1.2, 0.012, 0.22, '#c8ef47');
    for (let z = -6; z <= 6; z += 2.2) {
      box(-3.6, -0.295, z, 0.14, 0.012, 1.15, '#d4f54e');
      box(3.6, -0.295, z, 0.14, 0.012, 1.15, '#d4f54e');
    }
    // Back hero accent wall with motorsport stripe and light bar.
    box(0, 2.55, -8.72, 11.6, 1.65, 0.09, '#18242e');
    box(0, 3.26, -8.65, 10.8, 0.12, 0.06, '#d8ff4f');
    box(0, 1.82, -8.65, 10.8, 0.08, 0.06, '#52b8df');
    for (let i = -3; i <= 3; i++) box(i * 1.45, 2.55, -8.64, 0.22, 1.1, 0.06, i % 2 ? '#2c3f4e' : '#c8ef47');
    // Rolling red mechanic tool chest & diagnostic laptop cart.
    box(-4.2, -0.29, -1.2, 1.25, 1.02, 0.58, '#b7322d');
    for (let j = 0; j < 4; j++) box(-4.2, -0.12 + j * 0.21, -0.89, 0.98, 0.045, 0.04, '#dde6ea');
    box(-3.1, -0.29, -2.6, 0.68, 0.95, 0.54, '#222c35');
    box(-3.1, 0.72, -2.72, 0.52, 0.34, 0.04, '#193c52');
    box(-3.1, 0.72, -2.69, 0.46, 0.28, 0.02, '#49d8f5');
    // Hydraulic floor jack (parked cleanly outside the turntable) & workshop oil drums.
    box(4.15, -0.27, 1.4, 0.36, 0.16, 0.88, '#c83c2c');
    box(4.15, -0.14, 1.8, 0.05, 0.72, 0.05, '#dde6ea');
    for (const [dx, dz, col] of [
      [5.6, -2.1, '#245c8a'],
      [6.25, -2.3, '#b83a2d'],
      [5.9, -1.5, '#2d6e54']
    ]) {
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6,
          b = ((j + 1) * Math.PI) / 6,
          r = 0.29;
        shared.quad(
          structure,
          [dx + Math.cos(a) * r, -0.29, dz + Math.sin(a) * r],
          [dx + Math.cos(b) * r, -0.29, dz + Math.sin(b) * r],
          [dx + Math.cos(b) * r, 0.62, dz + Math.sin(b) * r],
          [dx + Math.cos(a) * r, 0.62, dz + Math.sin(a) * r],
          shared.rgb(col)
        );
      }
      box(dx, 0.62, dz, 0.42, 0.03, 0.42, '#b8c6ce');
    }
    for (let i = 0; i < 40; i++) {
      const point = (j, r, y) => [Math.cos((j * Math.PI) / 20) * r, y, Math.sin((j * Math.PI) / 20) * r];
      shared.triangle(structure, [0, -0.045, 0], point(i, 3.16, -0.045), point(i + 1, 3.16, -0.045), shared.rgb('#52646e'));
      shared.quad(
        structure,
        point(i, 3.16, -0.045),
        point(i + 1, 3.16, -0.045),
        point(i + 1, 3.16, -0.26),
        point(i, 3.16, -0.26),
        shared.rgb(i % 4 ? '#27353d' : '#b1db51')
      );
      shared.quad(
        structure,
        point(i, 3, -0.042),
        point(i + 1, 3, -0.042),
        point(i + 1, 3.025, -0.042),
        point(i, 3.025, -0.042),
        shared.rgb('#a8d649')
      );
      shared.triangle(studioShadow, [0, -0.022, 0], point(i, 2, -0.022), point(i + 1, 2, -0.022), shared.rgb('#273440'));
    }
    return { structure: shared.smoothMesh(structure, 30), shadow: shared.mesh(studioShadow) };
  }

  function renderWorkshop(frame, vehicle) {
    const { garage, dt, motion, width, height, options } = frame;
    shared.workshop ??= buildWorkshop();
    shared.gl.uniform1f(shared.uniforms.LampStrength, 0);
    shared.gl.uniform1i(shared.uniforms.StreetCount, 0);
    // Overhead softboxes light the garage. The same values shape the paint reflections.
    const studio = {
      sun: [1.3, 1.24, 1.16],
      ambient: [0.8, 0.86, 0.96],
      bounce: [0.26, 0.27, 0.3],
      top: [0.93, 0.96, 1],
      mid: [0.42, 0.47, 0.53],
      low: [0.17, 0.2, 0.24],
      fog: [0.1, 0.13, 0.16],
      exposure: 0.82,
      density: 0,
      base: 0
    };
    shared.lighting(studio, shared.unit([-0.42, 0.86, 0.36]), shared.origin, shared.north, 0, 2);
    shared.gl.uniform2f(shared.uniforms.Oblique, 0, 0);
    if (shared.garageModel !== frame.player.vehicle.index) {
      shared.garageModel = frame.player.vehicle.index;
      if (motion) shared.garageYaw -= 0.34;
    }
    const follow = motion ? 1 - Math.exp(-9 * dt) : 1;
    shared.garageYaw = shared.hold(shared.garageYaw, garage.yaw, follow);
    shared.garageRadius = shared.hold(shared.garageRadius, garage.zoom, follow);
    const radius = shared.garageRadius;
    const eye = [radius * Math.sin(shared.garageYaw), 2.6 + radius * 0.11, radius * Math.cos(shared.garageYaw)];
    const forward = shared.unit(shared.subtract([0, 0.86, 0], eye));
    const right = shared.unit(shared.cross(shared.up, forward));
    const vertical = shared.cross(forward, right);
    const pixels = (Math.min(window.devicePixelRatio || 1, 1.75) * options.res) / 100;
    const w = Math.max(1, Math.round(width * pixels)),
      h = Math.max(1, Math.round(height * pixels));
    if (shared.canvas.width !== w || shared.canvas.height !== h) {
      shared.canvas.width = w;
      shared.canvas.height = h;
    }
    shared.gl.viewport(0, 0, w, h);
    shared.gl.clearColor(0.06, 0.09, 0.12, 1);
    shared.gl.clear(shared.gl.COLOR_BUFFER_BIT | shared.gl.DEPTH_BUFFER_BIT);
    shared.gl.enable(shared.gl.DEPTH_TEST);
    shared.gl.disable(shared.gl.BLEND);
    shared.gl.depthMask(true);
    shared.gl.uniform3fv(shared.uniforms.Eye, eye);
    shared.gl.uniform3fv(shared.uniforms.ViewForward, forward);
    shared.gl.uniform3fv(shared.uniforms.ViewRight, right);
    shared.gl.uniform3fv(shared.uniforms.ViewUp, vertical);
    const lens = 2.87 * Math.min(1, w / h / 1.1);
    shared.gl.uniform2f(shared.uniforms.Lens, lens / (w / h), lens);
    shared.gl.uniform2f(shared.uniforms.Shift, width > 800 ? 0.32 : 0, width > 800 ? 0.04 : 0.48);
    shared.gl.uniform1f(shared.uniforms.Clip, 0.35);
    shared.gl.uniform1i(shared.uniforms.Ground, 0);
    shared.gl.uniform1i(shared.uniforms.Snow, 0);
    shared.gl.uniform1i(shared.uniforms.Track, 0);
    shared.gl.uniform1f(shared.uniforms.HasIceRefl, 0);
    shared.gl.uniform1f(shared.uniforms.FxNoise, 0);
    shared.gl.uniform1f(shared.uniforms.FxNormals, 0);
    shared.gl.uniform1f(shared.uniforms.FxAO, 0);
    shared.gl.uniform1f(shared.uniforms.FxHdri, 1);
    shared.gl.uniform1f(shared.uniforms.FxShadows, 0);
    shared.gl.uniform1f(shared.uniforms.FxReflection, 1);
    shared.gl.uniform1f(shared.uniforms.FxSSS, 0);
    shared.gl.uniform1f(shared.uniforms.FxRoughness, shared.fx.roughness ? 1 : 0);
    shared.gl.uniform1f(shared.uniforms.CarPass, 0);
    shared.gl.uniformMatrix4fv(shared.uniforms.LightMatrix, false, shared.identityLight);
    shared.gl.uniform1i(shared.uniforms.CarCount, 0);
    shared.gl.bindFramebuffer(shared.gl.FRAMEBUFFER, null);
    shared.draw(shared.workshop.structure, shared.origin, shared.east, shared.up, shared.north);
    shared.gl.enable(shared.gl.BLEND);
    shared.gl.blendFunc(shared.gl.SRC_ALPHA, shared.gl.ONE_MINUS_SRC_ALPHA);
    shared.gl.depthMask(false);
    shared.draw(shared.workshop.shadow, shared.origin, shared.scale(shared.east, 0.59), shared.up, shared.scale(shared.north, 1.2), 0.31);
    shared.draw(shared.workshop.shadow, [0, 0.004, 0], shared.scale(shared.east, 0.48), shared.up, shared.north, 0.2);
    if (options.shadow)
      for (const net of [vehicle.body, vehicle.frontBumper, vehicle.rearBumper])
        shared.draw(net, [0, -0.026, 0], shared.east, [0, -0.009, 0], shared.north, 0.12);
    shared.gl.depthMask(true);
    shared.gl.disable(shared.gl.BLEND);
    shared.gl.uniform1f(shared.uniforms.CarPass, 1);
    for (const net of [vehicle.body, vehicle.frontBumper, vehicle.rearBumper])
      shared.draw(net, shared.origin, shared.east, shared.up, shared.north);
    for (const { pivot, net } of vehicle.wheels) shared.draw(net, [pivot.x, pivot.y, pivot.z], shared.east, shared.up, shared.north);
    shared.gl.uniform1f(shared.uniforms.CarPass, 0);
    shared.veil = 0;
    return true;
  }

  return { buildWorkshop, renderWorkshop };
}
