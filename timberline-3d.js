import { createRallyFleet, rallyCarModels } from './rally-cars.js';
import { identity, worldMatrices } from './rally-gltf.js';
import { createRallyCockpit } from './rally-cockpit.js';
import { rallyCompetition } from './rally-competition.js';
import { rallyDamage } from './rally-damage.js';
import { createTimberlineEffects } from './rally-effects.js';
import { rallyGarage } from './rally-garage.js';
import { timberlinePhysics } from './rally-physics.js';
import { createRecoveryMeshes } from './rally-recovery.js';
import { createFleetMeshes, createTruckExtras } from './timberline-fleet.js';
import { createHandProps } from './timberline-props.js';
import { rallyWeather } from './rally-weather.js';
import { rallyWinch } from './rally-winch.js';
import { createTimberlineForest } from './timberline-forest.js';
import { createTimberlineFX } from './timberline-fx.js';
import { timberlineGeometry } from './timberline-geometry.js';
import { buildTimberlineLandscape } from './timberline-landscape.js';
import { buildTimberlineTerrain } from './timberline-terrain.js';
import { postFrag, quadVert, sceneFragment, shadowFrag, shadowVert, skyFrag, vertexSource } from './timberline-shaders.js';
import { createWorkshop } from './timberline-workshop.js';
import { createModels, readFile } from './timberline-models.js';
import { overcastAmount, readRawKTX2, skyLighting } from './timberline-sky.js';
import { rallyLog } from './rally-log.js';
import { createPeople, CROWD_CHEER, CROWD_IDLE, MARSHAL_IDLE } from './timberline-people.js';
import { manifest } from './assets/manifest.js';
export const createTimberline3D = function (canvas, course) {
  let engine = createTimberlineRenderer(canvas, course);
  if (!engine) return null;
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    engine = null;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try {
      engine = createTimberlineRenderer(canvas, course);
    } catch (error) {
      console.warn('Timberline could not restore WebGL. The Canvas view remains available.', error);
    }
  });
  return {
    loadCourse(next) {
      course = next;
      engine?.loadCourse(next);
    },
    prepare: () => engine?.prepare() ?? [],
    render: frame => engine?.render(frame) ?? false,
    get ready() {
      return Boolean(engine);
    },
    get photoDepth() {
      return Boolean(engine?.photoDepth);
    },
    get software() {
      return Boolean(engine?.software);
    },
    draws: () => engine?.draws?.() ?? null,
    get unitsPerMeter() {
      return course.ratio;
    },
    movePlayer: (...args) => engine?.movePlayer(...args),
    recoveryProjection: (...args) => engine?.recoveryProjection(...args),
    recoveryPose: (...args) => engine?.recoveryPose(...args),
    crowdNear: car => engine?.crowdNear(car) ?? false,
    recoveryObstacles: (...args) => engine?.recoveryObstacles(...args) ?? [],
    bend: distance => engine?.bend(distance) ?? course.bend(distance),
    heading: distance => engine?.heading(distance) ?? course.heading(distance),
    mapPosition: distance => engine?.mapPosition(distance) ?? course.mapPoint(course.center(distance)),
    playerScreen: () => engine?.playerScreen() ?? null,
    viewState: () => engine?.viewState() ?? { mode: 'chase', veil: 0 },
    eyeState: () => engine?.eyeState() ?? null,
    solidNear: point => engine?.solidNear(point) ?? [],
    /** Safety fleet vehicles drawn last frame, and the parked ones the course has. */
    fleet: () => engine?.fleet() ?? { safety: 0, rescue: 0, parked: 0, marshals: 0 },
    /** Which cars have a Blender body, and how many faces each LOD has. */
    carModels: () => engine?.carModels() ?? [],
    sky: () => engine?.sky() ?? null,
    // A restored WebGL context loads the manifest's models again; models added by hand must be added again.
    models: {
      add: (id, files) => engine?.models.add(id, files),
      has: id => Boolean(engine?.models.has(id)),
      lodFor: (radius, distance) => engine?.models.lodFor(radius, distance) ?? 0
    },
    people: {
      ready: () => Boolean(engine?.people.ready()),
      drawn: () => engine?.people.drawn() ?? { crowd: 0, crew: 0 },
      look: (role, seed) => engine?.people.look(role, seed) ?? null,
      cabin: () => engine?.people.cabin() ?? null,
      gaits: () => engine?.people.gaits() ?? {}
    }
  };
};

// Asked once on a throwaway canvas, because antialiasing must be chosen before the real context exists.
const timberlineSoftware = (() => {
  let known;
  return () => {
    if (known !== undefined) return known;
    const probe = document.createElement('canvas').getContext('webgl');
    if (!probe) return (known = false);
    const info = probe.getExtension('WEBGL_debug_renderer_info');
    known = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(
      String(probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER))
    );
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    return known;
  };
})();
function createTimberlineRenderer(canvas, course) {
  // timberline-workshop.js reads and changes these through getters and setters.
  const sharedWorkshop = {
    get canvas() {
      return canvas;
    },
    get cross() {
      return cross;
    },
    get draw() {
      return draw;
    },
    get east() {
      return east;
    },
    get fx() {
      return fx;
    },
    get garageModel() {
      return garageModel;
    },
    set garageModel(value) {
      garageModel = value;
    },
    get garageRadius() {
      return garageRadius;
    },
    set garageRadius(value) {
      garageRadius = value;
    },
    get garageYaw() {
      return garageYaw;
    },
    set garageYaw(value) {
      garageYaw = value;
    },
    get gl() {
      return gl;
    },
    get hold() {
      return hold;
    },
    get identityLight() {
      return identityLight;
    },
    get lighting() {
      return lighting;
    },
    get mesh() {
      return mesh;
    },
    get north() {
      return north;
    },
    get origin() {
      return origin;
    },
    get quad() {
      return quad;
    },
    get rgb() {
      return rgb;
    },
    get scale() {
      return scale;
    },
    get smoothMesh() {
      return smoothMesh;
    },
    get subtract() {
      return subtract;
    },
    get triangle() {
      return triangle;
    },
    get uniforms() {
      return uniforms;
    },
    get unit() {
      return unit;
    },
    get up() {
      return up;
    },
    get veil() {
      return veil;
    },
    set veil(value) {
      veil = value;
    },
    get workshop() {
      return workshop;
    },
    set workshop(value) {
      workshop = value;
    }
  };
  const { renderWorkshop } = createWorkshop(sharedWorkshop);
  const softwareRenderer = timberlineSoftware();
  const gl = canvas.getContext('webgl', { alpha: true, antialias: !softwareRenderer, premultipliedAlpha: false });
  if (!gl) return null;
  const renderLimit = Math.min(3840, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  const photoDepthSupport = gl.getExtension('WEBGL_depth_texture');
  const instancing = gl.getExtension('ANGLE_instanced_arrays');
  const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const fxHelper = createTimberlineFX();
  const fx = fxHelper.state;

  const derivatives = gl.getExtension('OES_standard_derivatives');
  const fragmentSource = sceneFragment(derivatives, softwareRenderer);

  function shader(type, code) {
    const handle = gl.createShader(type);
    gl.shaderSource(handle, code);
    gl.compileShader(handle);
    if (!gl.getShaderParameter(handle, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(handle));
    return handle;
  }

  function linkProgram(vs, fs) {
    const prog = gl.createProgram();
    const v = shader(gl.VERTEX_SHADER, vs);
    const f = shader(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(prog, v);
    gl.attachShader(prog, f);
    gl.linkProgram(prog);
    gl.deleteShader(v);
    gl.deleteShader(f);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    return prog;
  }

  const program = linkProgram(vertexSource, fragmentSource);
  const shadowProgram = linkProgram(shadowVert, shadowFrag);
  const skyProgram = linkProgram(quadVert, skyFrag);
  const postProgram = linkProgram(quadVert, postFrag);
  gl.useProgram(program);
  const positions = gl.getAttribLocation(program, 'aPosition');
  const colors = gl.getAttribLocation(program, 'aColor');
  const roadAttribute = gl.getAttribLocation(program, 'aRoad');
  const normalAttribute = gl.getAttribLocation(program, 'aNormal');
  gl.vertexAttrib3f(roadAttribute, 0, 0, -1);
  gl.vertexAttrib3f(normalAttribute, 0, 0, 0);
  gl.enableVertexAttribArray(positions);
  gl.enableVertexAttribArray(colors);
  const uniforms = Object.fromEntries(
    [
      'Oblique',
      'Noise',
      'RoadWidth',
      'FogGlow',
      'FogBase',
      'SunColor',
      'Ambient',
      'Bounce',
      'EnvTop',
      'EnvMid',
      'EnvLow',
      'Exposure',
      'Drift',
      'Interior',
      'FrozenWater',
      'Materials',
      'CourseMeters',
      'ShadowTexel',
      'Coating',
      'Origin',
      'Right',
      'Up',
      'Forward',
      'Eye',
      'ViewRight',
      'ViewUp',
      'ViewForward',
      'Lens',
      'Shift',
      'Opacity',
      'Clip',
      'Snow',
      'SnowSize',
      'Ground',
      'Track',
      'FogColor',
      'Sun',
      'Lamp',
      'Beam',
      'FogDensity',
      'Cover',
      'Night',
      'Directional',
      'Mirror',
      'Reflection',
      'SnowNormal',
      'RoadNormal',
      'ShadowMap',
      'LightMatrix',
      'Resolution',
      'FxNoise',
      'FxNormals',
      'FxRoughness',
      'FxAO',
      'FxHdri',
      'FxShadows',
      'FxReflection',
      'FxSSS',
      'CarPass',
      'HasIceRefl',
      'CarCount'
    ]
      .concat([
        'RoadData',
        'SnowPack',
        'TestSurface',
        'BeamReach',
        'LampStrength',
        'StreetCount',
        'Display',
        'LampHealth',
        'Dent',
        'Body',
        'Wear',
        'Broken',
        'Shell',
        'EnvA',
        'EnvB',
        'Ibl',
        'EnvMix',
        'IblReflect',
        'EnvYaw',
        'IblDiffuse',
        'SH'
      ])
      .map(name => [name, gl.getUniformLocation(program, 'u' + name)])
  );
  const streetLoc = gl.getUniformLocation(program, 'uStreet[0]');
  const carPosLoc = gl.getUniformLocation(program, 'uCarPos[0]');
  const carFwdLoc = gl.getUniformLocation(program, 'uCarFwd[0]');
  const carRightLoc = gl.getUniformLocation(program, 'uCarRight[0]');
  const shadowLoc = {
    pos: gl.getAttribLocation(shadowProgram, 'aPosition'),
    origin: gl.getUniformLocation(shadowProgram, 'uOrigin'),
    right: gl.getUniformLocation(shadowProgram, 'uRight'),
    up: gl.getUniformLocation(shadowProgram, 'uUp'),
    forward: gl.getUniformLocation(shadowProgram, 'uForward'),
    lightMatrix: gl.getUniformLocation(shadowProgram, 'uLightMatrix')
  };
  const skyLoc = {
    pos: gl.getAttribLocation(skyProgram, 'aPos'),
    right: gl.getUniformLocation(skyProgram, 'uViewRight'),
    up: gl.getUniformLocation(skyProgram, 'uViewUp'),
    forward: gl.getUniformLocation(skyProgram, 'uViewForward'),
    sun: gl.getUniformLocation(skyProgram, 'uSun'),
    lens: gl.getUniformLocation(skyProgram, 'uLens'),
    hdri: gl.getUniformLocation(skyProgram, 'uFxHdri'),
    night: gl.getUniformLocation(skyProgram, 'uNight'),
    noise: gl.getUniformLocation(skyProgram, 'uNoise'),
    time: gl.getUniformLocation(skyProgram, 'uTime'),
    overcast: gl.getUniformLocation(skyProgram, 'uOvercast'),
    tint: gl.getUniformLocation(skyProgram, 'uSunTint'),
    glow: gl.getUniformLocation(skyProgram, 'uFogGlow'),
    top: gl.getUniformLocation(skyProgram, 'uSkyTop'),
    mid: gl.getUniformLocation(skyProgram, 'uSkyMid'),
    bot: gl.getUniformLocation(skyProgram, 'uSkyBot')
  };
  const postLoc = {
    photo: gl.getUniformLocation(postProgram, 'uPhoto'),
    photoDOF: gl.getUniformLocation(postProgram, 'uPhotoDOF'),
    depth: gl.getUniformLocation(postProgram, 'uSceneDepth'),
    pos: gl.getAttribLocation(postProgram, 'aPos'),
    scene: gl.getUniformLocation(postProgram, 'uScene'),
    texel: gl.getUniformLocation(postProgram, 'uTexel'),
    sunScreen: gl.getUniformLocation(postProgram, 'uSunScreen'),
    blurDir: gl.getUniformLocation(postProgram, 'uBlurDir'),
    volumetric: gl.getUniformLocation(postProgram, 'uFxVolumetric'),
    screenAO: gl.getUniformLocation(postProgram, 'uScreenAO'),
    motionBlur: gl.getUniformLocation(postProgram, 'uFxMotionBlur'),
    grade: gl.getUniformLocation(postProgram, 'uFxGrade'),
    speed: gl.getUniformLocation(postProgram, 'uSpeed'),
    time: gl.getUniformLocation(postProgram, 'uTime'),
    night: gl.getUniformLocation(postProgram, 'uNight'),
    near: gl.getUniformLocation(postProgram, 'uNear'),
    smooth: gl.getUniformLocation(postProgram, 'uSmooth'),
    tint: gl.getUniformLocation(postProgram, 'uSunTint'),
    sunVisible: gl.getUniformLocation(postProgram, 'uSunVisible'),
    snowCover: gl.getUniformLocation(postProgram, 'uSnowCover')
  };
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  function uploadCanvasTex(canvasEl, unitIndex) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unitIndex);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (canvasEl.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvasEl.size, canvasEl.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvasEl.data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasEl);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (anisoExt) {
      const maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
      gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, maxAniso));
    }
    return tex;
  }
  const snowNormalTex = uploadCanvasTex(fxHelper.createSnowNormal(), 1);
  const roadNormalTex = uploadCanvasTex(fxHelper.createRoadNormal(), 2);
  const materialsTex = uploadCanvasTex(fxHelper.createMaterialAtlas(), 6);
  const noiseTex = uploadCanvasTex(fxHelper.createNoiseAtlas(), 7);
  gl.activeTexture(gl.TEXTURE0);

  // Universal RGBA8 shadow map FBO (allocated once, never leaked on course switch).
  let shadowSize = 1024;
  const shadowFbo = gl.createFramebuffer();
  const shadowTex = gl.createTexture();
  const shadowDepth = gl.createRenderbuffer();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, shadowSize, shadowSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadowTex, 0);
  gl.bindRenderbuffer(gl.RENDERBUFFER, shadowDepth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, shadowSize, shadowSize);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shadowDepth);
  const shadowReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // Lightweight planar reflection FBO for road/lake ice mirror.
  const iceReflW = 768,
    iceReflH = 432;
  const iceReflFbo = gl.createFramebuffer();
  const iceReflTex = gl.createTexture();
  const iceReflDepth = gl.createRenderbuffer();
  gl.bindTexture(gl.TEXTURE_2D, iceReflTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, iceReflW, iceReflH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, iceReflFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, iceReflTex, 0);
  gl.bindRenderbuffer(gl.RENDERBUFFER, iceReflDepth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, iceReflW, iceReflH);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, iceReflDepth);
  const iceReflReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // Offscreen scene FBO for unified volumetric / motion blur / ACES color grade pass.
  let sceneFbo = null,
    sceneTex = null,
    sceneDepth = null,
    sceneDepthTex = null,
    sceneW = 0,
    sceneH = 0,
    sceneReady = false,
    usingDepthTexture = false;
  let rejectedDepthSize = null;
  function ensureSceneFbo(w, h, depthTexture = false) {
    if (rejectedDepthSize?.[0] === w && rejectedDepthSize[1] === h) depthTexture = false;
    if (sceneFbo && sceneW === w && sceneH === h && depthTexture === usingDepthTexture) return sceneReady;
    usingDepthTexture = depthTexture;
    if (!sceneFbo) {
      sceneFbo = gl.createFramebuffer();
      sceneTex = gl.createTexture();
      sceneDepth = gl.createRenderbuffer();
    }
    sceneW = w;
    sceneH = h;
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    if (depthTexture) {
      sceneDepthTex ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, sceneDepthTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sceneDepthTex, 0);
    } else {
      gl.bindRenderbuffer(gl.RENDERBUFFER, sceneDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sceneDepth);
    }
    sceneReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!sceneReady && depthTexture) {
      rejectedDepthSize = [w, h];
      return ensureSceneFbo(w, h, false);
    }
    return sceneReady;
  }

  // Minimal 4x4 orthographic light-view-projection matrix builder (column-major).
  function buildLightMatrix(centerPos, lightDir, halfSpan = 56, halfDepth = 92) {
    const f = unit(lightDir.map(v => -v)); // looking from sun toward centerPos
    const r = unit(cross(up, f));
    const u = cross(f, r);
    const e = add(centerPos, scale(f, -40));
    const sx = 1 / halfSpan,
      sy = 1 / halfSpan,
      sz = 1 / halfDepth;
    // Whole-texel steps keep static shadows from shimmering as the camera travels.
    const texel = (2 * halfSpan) / shadowSize,
      snap = v => Math.round(v / texel) * texel;
    const tx = snap(-dot(r, e)),
      ty = snap(-dot(u, e)),
      tz = -dot(f, e);
    return new Float32Array([
      r[0] * sx,
      u[0] * sy,
      f[0] * sz,
      0,
      r[1] * sx,
      u[1] * sy,
      f[1] * sz,
      0,
      r[2] * sx,
      u[2] * sy,
      f[2] * sz,
      0,
      tx * sx,
      ty * sy,
      tz * sz,
      1
    ]);
  }
  const identityLight = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  const up = [0, 1, 0],
    east = [1, 0, 0],
    north = [0, 0, 1],
    origin = [0, 0, 0];
  // Vectors made while drawing or moving a car come from a pool that is reused every frame, so a race creates
  // almost no garbage. Anything that must outlive the frame is copied out in render(). Outside those calls
  // (building models, tests) every vector is new.
  const pool = [],
    rowPool = [];
  let pooling = false,
    used = 0,
    rowsUsed = 0;
  const vec = (x, y, z) => {
    if (!pooling) return [x, y, z];
    const v = used < pool.length ? pool[used] : (pool[used] = [0.5, 0.5, 0.5]);
    used++;
    v[0] = x;
    v[1] = y;
    v[2] = z;
    return v;
  };
  // Models built on first sight keep their vectors.
  const unpooled = make => {
    const before = pooling;
    pooling = false;
    try {
      return make();
    } finally {
      pooling = before;
    }
  };
  const add = (a, b) => vec(a[0] + b[0], a[1] + b[1], a[2] + b[2]);
  const subtract = (a, b) => vec(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const scale = (a, k) => vec(a[0] * k, a[1] * k, a[2] * k);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => vec(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
  const unit = a => scale(a, 1 / (Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1));
  const wrap = (n, size) => ((n % size) + size) % size;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /** 0 below 0, 1 above 1, an S-curve between. */
  const smooth01 = t => {
    const c = clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
  };
  const hold = (a, b, t) => a + (b - a) * t;
  const blend = (a, b, t) => vec(hold(a[0], b[0], t), hold(a[1], b[1], t), hold(a[2], b[2], t));

  let rows, rowCount, trackLength, unitsPerMeter;
  let roadMeshes = [],
    terrainMeshes = [],
    landscape;
  const center = distance => course.centerInto(distance, vec(0, 0, 0));
  function track(distance) {
    const point = center(distance);
    const heading = unit(subtract(center(distance + 18), center(distance - 18)));
    const incoming = unit(subtract(point, center(distance - 92)));
    const outgoing = unit(subtract(center(distance + 92), point));
    const bend = clamp(dot(cross(incoming, outgoing), up) * 6, -1, 1);
    const right = unit(add(unit(cross(up, heading)), scale(up, -course.bank * bend)));
    const above = unit(cross(heading, right));
    if (!pooling) return { point, right, forward: heading, up: above, bend };
    const row = (rowPool[rowsUsed] ??= { point, right, forward: heading, up: above, bend: 0.5 });
    rowsUsed++;
    row.point = point;
    row.right = right;
    row.forward = heading;
    row.up = above;
    row.bend = bend;
    return row;
  }

  function surface(row, lateral, elevation = 0) {
    return add(add(row.point, scale(row.right, lateral)), scale(row.up, elevation));
  }

  const horizontal = v => unit(vec(v[0], 0, v[2]));
  const trackHeading = row => Math.atan2(row.forward[0], row.forward[2]);
  const wrapAngle = angle => wrap(angle + Math.PI, 2 * Math.PI) - Math.PI;

  function locate(point, estimate) {
    let distance = estimate,
      row;
    for (let i = 0; i < 4; i++) {
      row = track(distance);
      const correction = dot(subtract(point, row.point), horizontal(row.forward)) * unitsPerMeter;
      if (Math.abs(correction) < 0.12) break;
      distance += correction;
    }
    row = track(distance);
    const lateral = dot(subtract(point, row.point), horizontal(row.right)) / Math.hypot(row.right[0], row.right[2]);
    return { distance, lateral, row };
  }

  function movePlayer(player, rotation, distanceStep) {
    const before = pooling,
      mark = used,
      rowMark = rowsUsed;
    pooling = true;
    try {
      return timberlinePhysics.sweepSteps(player, rotation, distanceStep, course, sweepPlayer);
    } finally {
      pooling = before;
      used = mark;
      rowsUsed = rowMark;
    }
  }
  function sweepPlayer(player, rotation, distanceStep) {
    const lane = player.x ?? player.lane;
    const physics = timberlinePhysics;
    const row = track(player.distance);
    const heading = wrapAngle((player.heading ?? trackHeading(row) + (player.yaw * Math.PI) / 180) + rotation);
    const direction = heading + player.slip;
    const travel = [Math.sin(direction), 0, Math.cos(direction)];
    const start = surface(row, lane * 5);
    const point = add(start, scale(travel, distanceStep / unitsPerMeter));
    const estimate = player.distance + dot(travel, horizontal(row.forward)) * distanceStep;
    const next = locate(point, estimate);
    const angle = wrapAngle(heading - trackHeading(next.row));
    const [sx, , sz] = player.spec?.size ?? [1, 1, 1];
    const limit = Math.min(
      physics.FIELD_LIMIT * 5,
      boundary(estimate) - 0.94 * sx * Math.abs(Math.cos(angle)) - 1.87 * sz * Math.abs(Math.sin(angle))
    );
    const delta = next.lateral - lane * 5;
    let hit = null;
    if (Math.abs(next.lateral) > limit && Math.sign(next.lateral) * delta > 0) {
      const side = Math.sign(next.lateral);
      const normal = scale(horizontal(next.row.right), -side);
      hit = {
        id: 'fence-' + side,
        type: boundary(estimate) < 8 ? 'bridge' : 'fence',
        nx: normal[0],
        nz: normal[2],
        t: clamp((side * limit - lane * 5) / delta, 0, 1)
      };
    }
    if (Math.abs(lane * 5) > course.width(player.distance) - 1 || Math.abs(next.lateral) > course.width(player.distance) - 1) {
      const obstacles = landscape.nearby(point[0], point[2]);
      for (const z of [-1.13 * sz, 0, 1.13 * sz]) {
        const x = Math.sin(heading) * z,
          y = Math.cos(heading) * z;
        const contact = physics.sweepObstacle(
          [start[0] + x, start[2] + y],
          [point[0] + x, point[2] + y],
          obstacles,
          0.93 * sx,
          hit?.t ?? 1
        );
        if (contact) hit = { ...contact, offset: z };
      }
    }
    const clearance = Math.min(0.22, 0.025 + (hit?.penetration ?? 0));
    const moved = hit
      ? locate(add(blend(start, point, hit.t), [hit.nx * clearance, 0, hit.nz * clearance]), hold(player.distance, estimate, hit.t))
      : next;
    const impact = hit
      ? { ...hit, nx: hit.nx * Math.cos(heading) - hit.nz * Math.sin(heading), nz: hit.nx * Math.sin(heading) + hit.nz * Math.cos(heading) }
      : null;
    return {
      heading,
      distance: moved.distance,
      x: clamp(moved.lateral / 5, -physics.FIELD_LIMIT, physics.FIELD_LIMIT),
      yaw: (wrapAngle(heading - trackHeading(moved.row)) * 180) / Math.PI,
      impact:
        impact ??
        (Math.abs(lane) * 5 <= course.width(player.distance) + 0.65 && Math.abs(moved.lateral) > course.width(moved.distance) + 0.65
          ? {
              id: 'snowbank-' + Math.sign(moved.lateral),
              type: 'snowbank',
              nx: -Math.sign(moved.lateral) * Math.cos(angle),
              nz: -Math.sign(moved.lateral) * Math.sin(angle),
              offset: 0
            }
          : null)
    };
  }

  function rgb(hex) {
    const h = hex.slice(1);
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  }

  function triangle(out, a, b, c, color) {
    // The face normal, worked out inline so building scenery makes no temporary arrays.
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    const light = length ? (nx * -0.38 + ny * 0.83 + nz * -0.39) / length : 0;
    const brightness = 0.79 + Math.max(0, light) * 0.21;
    const r = color[0] * brightness,
      g = color[1] * brightness,
      l = color[2] * brightness;
    out.push(a[0], a[1], a[2], r, g, l);
    out.push(b[0], b[1], b[2], r, g, l);
    out.push(c[0], c[1], c[2], r, g, l);
  }

  function quad(out, a, b, c, d, color) {
    triangle(out, a, b, c, color);
    triangle(out, a, c, d, color);
  }

  const geometry = timberlineGeometry;
  function upload3(data) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  }
  function mesh(data, dynamic = false) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      data instanceof Float32Array ? data : new Float32Array(data),
      dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW
    );
    return { buffer, count: data.length / 6 };
  }
  // Static models get welded normals, so curved parts shade smoothly and corners stay crisp.
  function smoothMesh(source, crease = 42, options) {
    if (!source.length) return mesh(source);
    const { data, normals } = geometry.smooth(source, crease, options);
    const net = mesh(data);
    net.normalBuffer = upload3(normals);
    return net;
  }
  const release = net => {
    for (const key of ['buffer', 'roadBuffer', 'normalBuffer']) if (net?.[key]) gl.deleteBuffer(net[key]);
  };

  const boundary = d => course.fence(d);
  const roadScale = d => course.width(d) / 5;
  // Shoulder heights soften the lip of the ploughed road before dropping into terrain.
  // The outermost pair is a skirt that buries the edge of the ribbon in the terrain mesh.
  const half = [1.3, 2.4, 3.5, 4.85, 5.15, 5.55, 6.1, 6.7, 7.4, 8.4, 10.4, 13, 16, 20, 26, 33, 42, 47];
  const widths = [
    ...half
      .slice()
      .reverse()
      .map(v => -v),
    0,
    ...half
  ];
  const roadHeight = (lateral, distance = 0) => course.shoulderHeight(lateral, distance);

  function snowHeight(point, distance) {
    const pose = locate(point, distance);
    return surface(pose.row, pose.lateral, roadHeight(pose.lateral, pose.distance))[1];
  }
  const hash = n => {
    const value = Math.sin(n * 127.1 + 11.27) * 43758.5453123;
    return value - Math.floor(value);
  };
  function boundMesh(data, net = smoothMesh(data, 38)) {
    let minX = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxZ = -Infinity;
    for (let i = 0; i < data.length; i += 6) {
      minX = Math.min(minX, data[i]);
      maxX = Math.max(maxX, data[i]);
      minZ = Math.min(minZ, data[i + 2]);
      maxZ = Math.max(maxZ, data[i + 2]);
    }
    return { net, x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, radius: Math.hypot(maxX - minX, maxZ - minZ) / 2 };
  }
  const materialNames = ['snow', 'loose', 'offroad', 'ice', 'gravel', 'wood', 'asphalt'];
  function buildRoad() {
    const count = rowCount * 2,
      step = trackLength / count,
      columns = widths.length;
    const road = Array.from({ length: count }, (_, i) => track(step * i));
    const materials = Array.from({ length: count }, (_, i) => materialNames.indexOf(course.surface(step * (i + 0.5), 0)));
    // Snow lumps along the ploughed lip are visual only. They fade out before the drivable lane.
    const lump = (lane, d, x, z) => {
      const a = Math.abs(lane);
      if (a < 5.2 || a > 41) return 0;
      const rise = Math.min(1, (a - 5.2) / 0.9),
        crest = Math.exp(-(((a - 6.5) / 1.15) ** 2));
      return (
        rise *
        ((fxHelper.noise(x * 0.62, z * 0.62) - 0.45) * (0.13 + crest * 0.24) +
          (fxHelper.noise(x * 1.9, z * 1.9) - 0.5) * (0.045 + crest * 0.1))
      );
    };
    const points = road.map((row, i) => {
      const d = step * i,
        k = roadScale(d);
      return widths.map(w => {
        const x = w * k,
          skirt = Math.abs(w) > 42;
        const p = surface(row, x, skirt ? -13 : roadHeight(x, d));
        p[1] += lump(w, d, p[0], p[2]);
        return p;
      });
    });
    const fade = (i, id, direction) => {
      for (let n = 0; n < 6; n++) if (materials[wrap(i + direction * n, count)] !== id) return n;
      return 6;
    };
    const quads = count * (columns - 1),
      data = new Float32Array(quads * 36),
      lane = new Float32Array(quads * 18);
    let o = 0,
      r = 0;
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count,
        id = materials[i];
      const blendA = (Math.min(fade(i - 1, id, -1), fade(i, id, 1)) / 6) * 0.47,
        blendB = (Math.min(fade(i, id, -1), fade(i + 1, id, 1)) / 6) * 0.47;
      for (let j = 0; j < columns - 1; j++) {
        const y0 = 0.5 + widths[j] * 0.1,
          y1 = 0.5 + widths[j + 1] * 0.1;
        for (const [row, k, u, v, z] of [
          [i, j, i, y0, blendA],
          [next, j, i + 1, y0, blendB],
          [next, j + 1, i + 1, y1, blendB],
          [i, j, i, y0, blendA],
          [next, j + 1, i + 1, y1, blendB],
          [i, j + 1, i, y1, blendA]
        ]) {
          const p = points[row][k];
          data[o++] = p[0];
          data[o++] = p[1];
          data[o++] = p[2];
          data[o++] = 0.9;
          data[o++] = 0.93;
          data[o++] = 0.97;
          lane[r++] = u / count;
          lane[r++] = v;
          lane[r++] = id + z;
        }
      }
    }
    const { normals } = geometry.smooth(data, 75, { unbake: false, upward: true });
    const rowsPerChunk = 40,
      span = rowsPerChunk * (columns - 1);
    roadMeshes = Array.from({ length: Math.ceil(count / rowsPerChunk) }, (_, i) => {
      const part = data.subarray(i * span * 36, (i + 1) * span * 36),
        net = mesh(part);
      net.normalBuffer = upload3(normals.subarray(i * span * 18, (i + 1) * span * 18));
      net.roadBuffer = upload3(lane.subarray(i * span * 18, (i + 1) * span * 18));
      return boundMesh(part, net);
    });
  }
  // A course is built in stages, so the loading screen can show progress between them.
  function* courseSteps(nextCourse) {
    if (landscape) {
      for (const net of [
        landscape.frozenWater,
        landscape.banner,
        landscape.testMarkers,
        ...landscape.figures(),
        ...terrainMeshes.map(c => c.net),
        ...roadMeshes.map(c => c.net),
        ...landscape.chunks.map(c => c.net)
      ])
        release(net);
    }
    course = nextCourse;
    ({ rows, length: trackLength, ratio: unitsPerMeter } = course);
    rowCount = rows.length;
    buildRoad();
    yield 'terrain';
    const terrain = buildTimberlineTerrain({ course, rows, noise: fxHelper.noise, fbm: fxHelper.fbm, hash });
    terrainMeshes = terrain.tiles.map(({ data, normals }) => {
      const net = mesh(data);
      net.normalBuffer = upload3(normals);
      return boundMesh(data, net);
    });
    yield 'terrain';
    landscape = buildTimberlineLandscape({
      mesh: smoothMesh,
      triangle,
      quad,
      rgb,
      hash,
      surface,
      track,
      rows,
      course,
      heightAt: roadHeight,
      fieldGround: terrain.ground,
      wooded: terrain.wooded,
      length: trackLength,
      unitsPerMeter,
      fieldFence: timberlinePhysics.FIELD_FENCE,
      gates: timberlinePhysics.GATES_PER_LAP,
      boundMesh
    });
    yield 'forest';
    forest.plant(landscape.trees);
    eye = null;
    viewAim = null;
  }

  let loading = null;
  function loadCourse(nextCourse) {
    // A course chosen while the first one is still loading simply takes its place.
    if (loading) {
      loading = courseSteps(nextCourse);
      return;
    }
    for (const _ of courseSteps(nextCourse));
  }
  function finish() {
    if (!loading) return;
    const rest = loading;
    loading = null;
    for (const _ of rest);
    while (lod.length < vehicles.length) lod.push(carMesh(createRallyFleet(true, vehicles[lod.length], true)[0]));
  }
  // Steps the first load one stage at a time and tells how far it has got.
  function* prepare() {
    const stages = [];
    for (const stage of loading ?? []) {
      stages.push(stage);
      yield { stage, share: Math.min(0.7, stages.length * 0.16) };
    }
    loading = null;
    while (lod.length < vehicles.length) {
      lod.push(unpooled(() => carMesh(createRallyFleet(true, vehicles[lod.length], true)[0])));
      yield { stage: 'models', share: 0.7 + (0.3 * lod.length) / vehicles.length };
    }
  }
  const forest = createTimberlineForest({ gl, instancing, hash, anisotropy: anisoExt });
  resume();
  const vehicleSurfaces = { glass: 1, rubber: 2, metal: 3, brake: 3, paint: 4, lens: 5, trim: 6, tail: 7 };
  function carMesh(faces) {
    let count = 0;
    for (const { points } of faces) count += points.length - 2;
    const data = new Float32Array(count * 18);
    let o = 0;
    for (const { color, points, kind } of faces) {
      const paint = vehicleColor(color),
        surfaceClass = vehicleSurfaces[kind] ?? 4;
      for (let i = 1; i + 1 < points.length; i++)
        for (const p of [points[0], points[i], points[i + 1]]) {
          data[o++] = p[0];
          data[o++] = p[1];
          data[o++] = p[2];
          data[o++] = paint[0] + 2 * surfaceClass;
          data[o++] = paint[1];
          data[o++] = paint[2];
        }
    }
    return smoothMesh(data, 36, { unbake: false });
  }
  const colorCache = new Map();
  function vehicleColor(color) {
    if (!colorCache.has(color)) colorCache.set(color, rgb(color));
    return colorCache.get(color);
  }
  const wheelNets = faces => {
    const groups = new Map();
    for (const face of faces)
      if (face.wheelPart) {
        if (!groups.has(face.wheelPivot)) groups.set(face.wheelPivot, []);
        groups.get(face.wheelPivot).push(face);
      }
    return [...groups].map(([pivot, parts]) => ({
      pivot,
      net: carMesh(
        parts.map(face => ({ ...face, points: face.points.map(([x, y, z]) => [x - pivot.x, y - (pivot.y ?? 0.34), z - pivot.z]) }))
      )
    }));
  };
  const vehicles = [
    { index: 0, build: rallyGarage.defaults(0) },
    ...rallyCompetition.drivers.map((_, index) => rallyCompetition.opponentVehicle(index))
  ];
  let standardFaces = createRallyFleet(true, vehicles[0])[0];
  // Detailed rivals are built one per frame behind the countdown, so none has to be built mid-race.
  const rivalMeshes = [];
  function rivalMesh(livery) {
    return (rivalMeshes[livery] ??= unpooled(() => {
      const faces = createRallyFleet(true, vehicles[livery])[0];
      const wheels = wheelNets(faces);
      return { ...shellNets(faces.filter(face => !face.wheelPart)), wheels, pivots: wheels.map(wheel => wheel.pivot) };
    }));
  }
  function prepareModels(player, racers) {
    for (let i = 0; i < racers.length; i++)
      if (!rivalMeshes[racers[i].livery]) {
        rivalMesh(racers[i].livery);
        return;
      }
    interior(player.vehicle?.index ?? 0);
  }
  // The bumpers are separate meshes, so they can hang or fall off. Behind them sits the crash beam.
  function shellNets(faces) {
    const low = Math.min(...faces.flatMap(f => (f.kind === 'metal' ? [] : f.points.map(p => p[2])))),
      high = Math.max(...faces.flatMap(f => f.points.map(p => p[2])));
    const tall = Math.max(...faces.flatMap(f => f.points.map(p => (p[2] > high - 0.4 ? p[1] : 0)))) / 0.8;
    const front = [],
      rear = [],
      body = [];
    for (const face of faces) {
      const all = test => face.points.every(test);
      if (all(([, y, z]) => z > high - 0.36 && y < 0.5 * tall)) front.push(face);
      else if (face.kind !== 'metal' && all(([, y, z]) => z < low + 0.34 && y < 0.63 * tall && y > 0.17)) rear.push(face);
      else body.push(face);
    }
    const plate = (z, y0, y1, color, kind) =>
      body.push({
        color,
        kind,
        points: [
          [-0.74, y0 * tall, z],
          [0.74, y0 * tall, z],
          [0.74, y1 * tall, z],
          [-0.74, y1 * tall, z]
        ]
      });
    for (const [end, sign] of [
      [high, -1],
      [low, 1]
    ]) {
      plate(end + sign * 0.4, 0.2, 0.6, '#0b0e11', 'trim');
      plate(end + sign * 0.36, 0.34, 0.45, '#7b8790', 'metal');
      plate(end + sign * 0.365, 0.24, 0.27, '#4a545c', 'metal');
    }
    return { body: carMesh(body), frontBumper: carMesh(front), rearBumper: carMesh(rear), ends: [high, low], tall };
  }
  // Simple models for distant cars and shadows; built while the game loads.
  const lod = [];
  let playerMesh, previousVehicle;
  const wheelSpin = [0, 0, 0, 0];
  let wheelRun = null;
  const interiors = new Map();
  let playerFaces = null;
  function selectedMesh(vehicle) {
    return playerMesh && previousVehicle === vehicle ? playerMesh : unpooled(() => buildSelected(vehicle));
  }
  function buildSelected(vehicle) {
    if (playerMesh) {
      for (const net of [
        playerMesh.body,
        playerMesh.frontBumper,
        playerMesh.rearBumper,
        playerMesh.brake,
        playerMesh.reverse,
        playerMesh.aux,
        playerMesh.simple,
        ...playerMesh.wheels.map(w => w.net)
      ])
        release(net);
    }
    {
      const rimHex = vehicle?.rimColor;
      const bright = color => {
        const c = vehicleColor(color);
        return (c[0] + c[1] + c[2]) / 3 >= 0.34;
      };
      playerFaces = (vehicle ? createRallyFleet(true, vehicle)[0] : standardFaces).map(face =>
        // Only tint bright metallic rim/spoke faces; keep rubber, discs and pins as they are.
        rimHex && face.wheelPart && face.kind === 'metal' && bright(face.color) ? { ...face, color: rimHex } : face
      );
    }
    const standard = playerFaces.filter(face => !face.wheelPart);
    const lamps = standard.filter(face => face.color === '#ff4652');
    const tail = Math.min(...lamps.flatMap(face => face.points.map(p => p[2])));
    const [sx, sy, sz] = vehicle ? rallyGarage.cars[vehicle.index].size : [1, 1, 1];
    let lensDepth = 1.84 * sz;
    for (const face of standard)
      for (const p of face.points) if (p[1] > 0.48 * sy && p[1] < 0.84 * sy && Math.abs(p[0]) < 0.6) lensDepth = Math.max(lensDepth, p[2]);
    const aux = carMesh(
      [-0.41, -0.18, 0.18, 0.41].map(x => ({
        color: '#fff4c7',
        kind: 'lens',
        points: Array.from({ length: 18 }, (_, i) => {
          const angle = (i * Math.PI) / 9;
          return [x * sx + Math.cos(angle) * 0.076, 0.592 * sy + Math.sin(angle) * 0.071, lensDepth + 0.013];
        })
      }))
    );
    const brakeLights = carMesh(
      lamps.map(face => ({ color: '#ff6553', kind: 'tail', points: face.points.map(([x, y, z]) => [x, y, z - 0.009]) }))
    );
    const reverseLights = carMesh(
      [-1, 1].map(side => ({
        color: '#efffff',
        kind: 'lens',
        points: [
          [side * 0.46 * sx, 0.7 * sy, tail - 0.012],
          [side * 0.62 * sx, 0.7 * sy, tail - 0.012],
          [side * 0.62 * sx, 0.742 * sy, tail - 0.012],
          [side * 0.46 * sx, 0.742 * sy, tail - 0.012]
        ]
      }))
    );
    playerMesh = {
      ...shellNets(standard),
      wheels: wheelNets(playerFaces),
      simple: carMesh(createRallyFleet(true, vehicle ?? vehicles[0], true)[0]),
      brake: brakeLights,
      reverse: reverseLights,
      aux
    };
    playerMesh.pivots = playerMesh.wheels.map(wheel => wheel.pivot);
    previousVehicle = vehicle;
    return playerMesh;
  }
  const shadow = mesh(
    Array.from({ length: 18 }, (_, i) => {
      const edge = step => [Math.sin((step * Math.PI) / 9) * 1.21, 0.028, Math.cos((step * Math.PI) / 9) * 2.27];
      return [0, 0.028, 0, 0.16, 0.22, 0.28, ...edge(i), 0.16, 0.22, 0.28, ...edge(i + 1), 0.16, 0.22, 0.28];
    }).flat()
  );
  const rescue = createRecoveryMeshes({ mesh: smoothMesh, quad, rgb });
  const fleet = createFleetMeshes({ mesh: smoothMesh, quad, rgb }),
    truckKit = createTruckExtras({ mesh: smoothMesh, quad, rgb });
  const effects = createTimberlineEffects(hash);
  const flakeMesh = mesh(effects.flakes, true);
  const sprayMesh = mesh(effects.plumeData, true);
  const tracksMesh = mesh(effects.trailData, true);
  const winchCable = mesh(new Float32Array(8 * 2 * 36), true);
  const sceneryMesh = mesh(new Float32Array(180000), true);
  const airMesh = mesh(new Float32Array(380 * 6), true);
  const guideMesh = mesh(new Float32Array(29 * 36), true);

  function upload(net, data) {
    gl.bindBuffer(gl.ARRAY_BUFFER, net.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    net.count = data.length / 6;
  }

  function draw(net, position, right, vertical, forward, opacity = 1, mode = gl.TRIANGLES) {
    gl.uniform3fv(uniforms.Origin, position);
    gl.uniform3fv(uniforms.Right, right);
    gl.uniform3fv(uniforms.Up, vertical);
    gl.uniform3fv(uniforms.Forward, forward);
    gl.uniform1f(uniforms.Opacity, opacity);
    gl.bindBuffer(gl.ARRAY_BUFFER, net.buffer);
    gl.vertexAttribPointer(positions, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(colors, 3, gl.FLOAT, false, 24, 12);
    if (net.normalBuffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, net.normalBuffer);
      gl.enableVertexAttribArray(normalAttribute);
      gl.vertexAttribPointer(normalAttribute, 3, gl.FLOAT, false, 0, 0);
    }
    if (net.roadBuffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, net.roadBuffer);
      gl.enableVertexAttribArray(roadAttribute);
      gl.vertexAttribPointer(roadAttribute, 3, gl.FLOAT, false, 0, 0);
    }
    // Deformed model parts (people, animated bodies) are drawn from an index buffer.
    if (net.index) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, net.index.buffer);
      gl.drawElements(mode, net.index.count, net.index.type, 0);
    } else gl.drawArrays(mode, 0, net.count);
    drawing++;
    if (net.roadBuffer) gl.disableVertexAttribArray(roadAttribute);
    if (net.normalBuffer) gl.disableVertexAttribArray(normalAttribute);
  }

  // glTF models from assets/manifest.json. A car, truck or person without one keeps its procedural mesh.
  const models = createModels({ gl, mesh, upload3, upload, draw, release });
  const manifestLoaded = models.loadManifest(manifest, document.baseURI);
  const modelCopies = new WeakMap();
  const modelId = car => car?.spec?.name?.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const wheelNodes = ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr'];
  // People from the people kit; each spectator, marshal and crew member keeps one dressed copy.
  const people = createPeople(models);
  // Ready the people kit (clips, buffers) as soon as the models arrive, not when the first person comes into view.
  manifestLoaded.then(() => people.ready());
  manifestLoaded.then(() => useCarModels());
  // Real skies for image-based light (task 33). They need two more texture units than the guaranteed eight; without
  // them, or without the files, the procedural sky lights the world as before.
  const skies = new Map();
  const skyOff = { strength: 0, a: null, b: null, mix: 0, yaw: 0, sh: null, reflect: 0, diffuse: [0, 0, 0] };
  let frameSky = skyOff,
    frameSkyKey = '';
  const skiesLoaded =
    gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) >= 10
      ? Promise.all(
          Object.entries(manifest?.assets ?? {})
            .filter(([, entry]) => entry.type === 'sky')
            .map(async ([id, entry]) => {
              try {
                const output = entry.outputs[0];
                const { width, height, data } = readRawKTX2(await readFile(new URL('assets/' + output.file, document.baseURI).href));
                const texture = gl.createTexture();
                gl.activeTexture(gl.TEXTURE8);
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.activeTexture(gl.TEXTURE0);
                skies.set(id, { texture, sky: output.sky });
              } catch (error) {
                rallyLog.quiet('sky ' + id, error);
              }
            })
        )
      : Promise.resolve([]);
  const shFlat = new Float32Array(27);
  // --- Blender-built cars (task 30) ---------------------------------------------------------------------------
  // Each car's model becomes faces in the procedural body's layout (rally-cars.js), so Garage colours, liveries and
  // numbers, dents, cracked glass, lamps that go out, bumpers that hang and fall, dirt, LODs and replays all work
  // as they do for the procedural cars. A car without a model keeps its procedural body.
  const CAR_MODELS = ['alpine-works', 'frost-rs', 'blizzard-gt', 'timber-x'];
  const kindOf = name =>
    name === 'glass'
      ? 'glass'
      : name.startsWith('lamp-tail')
        ? 'tail'
        : name.startsWith('lamp')
          ? 'lens'
          : name.startsWith('brake')
            ? 'brake'
            : name.startsWith('metal')
              ? 'metal'
              : name.startsWith('rubber')
                ? 'rubber'
                : name.startsWith('trim')
                  ? 'trim'
                  : 'paint';
  const hexOf = c =>
    '#' +
    [0, 1, 2]
      .map(i =>
        Math.round(clamp(c[i], 0, 1) * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('');
  /** A model LOD as faces in car units before the car's size (game axes: +x right, so glTF x is mirrored). */
  function carFaces(id, size, level) {
    const entry = models.ready(id);
    if (!entry) return null;
    const { model } = entry.lods[Math.min(level, entry.lods.length - 1)];
    const world = worldMatrices(
      model,
      model.nodes.map(() => identity())
    );
    const faces = [],
      pivots = new Map();
    model.nodes.forEach((node, n) => {
      if (node.mesh < 0) return;
      const m = world[n],
        wheel = /^(?:wheel|brake)-([fr])([lr])$/.exec(node.name);
      let pivot = null;
      if (wheel) {
        const key = wheel[1] + wheel[2];
        if (!pivots.has(key)) pivots.set(key, { x: -m[12] / size[0], z: m[14] / size[2], front: wheel[1] === 'f' });
        pivot = pivots.get(key);
      }
      for (const p of model.meshes[node.mesh].primitives) {
        const material = model.materials[p.material],
          name = material?.name ?? 'paint',
          kind = kindOf(name),
          color = hexOf(material?.color ?? [1, 1, 1]);
        const pos = p.position,
          idx = p.indices;
        const at = v => {
          const x = pos[v * 3],
            y = pos[v * 3 + 1],
            z = pos[v * 3 + 2];
          return [
            -(m[0] * x + m[4] * y + m[8] * z + m[12]) / size[0],
            (m[1] * x + m[5] * y + m[9] * z + m[13]) / size[1],
            (m[2] * x + m[6] * y + m[10] * z + m[14]) / size[2]
          ];
        };
        // Mirroring x reverses the winding, so the corners are taken the other way round.
        for (let i = 0; i + 2 < idx.length; i += 3)
          faces.push({
            color,
            kind,
            material: name,
            part: node.name,
            wheelPart: Boolean(wheel),
            wheelPivot: pivot,
            group: '',
            points: [at(idx[i]), at(idx[i + 2]), at(idx[i + 1])]
          });
      }
    });
    return faces;
  }
  /** Registers every loaded car model and rebuilds the car meshes made before it arrived. */
  function useCarModels() {
    let any = false;
    CAR_MODELS.forEach((id, index) => {
      if (!models.has(id)) return;
      const size = rallyGarage.cars[index].size;
      rallyCarModels.set(index, { faces: carFaces(id, size, 0), simple: carFaces(id, size, 2) });
      any = true;
    });
    if (!any) return;
    standardFaces = createRallyFleet(true, vehicles[0])[0];
    unpooled(() => {
      previousVehicle = undefined;
      for (const mesh of rivalMeshes.splice(0))
        if (mesh) for (const net of [mesh.body, mesh.frontBumper, mesh.rearBumper, ...mesh.wheels.map(w => w.net)]) release(net);
      for (let i = 0; i < lod.length; i++) {
        release(lod[i]);
        lod[i] = carMesh(createRallyFleet(true, vehicles[i], true)[0]);
      }
    });
  }
  const crowd = new Map(),
    crew = new WeakMap();
  let crowdTime = null;
  // How many people the kit drew in the last frame, and what they were doing, for tests and the performance overlay.
  const peopleDrawn = { crowd: 0, crew: 0, rescue: 0, flags: 0, filming: 0, recoiling: 0, props: 0 };
  const handProps = createHandProps({ mesh: smoothMesh, quad, rgb });
  // Stopped or crashed cars this frame, which marshals wave yellow flags for.
  const incidents = [];
  const carTrack = { at: null, speed: 0 };
  const propAxes = { right: [0, 0, 0], up: [0, 0, 0], forward: [0, 0, 0] };
  // Draws a prop at a person's hand. `up` runs along the prop; `face` is the way its front should look.
  function drawProp(net, held, upAxis, face) {
    const { right, up, forward } = propAxes;
    const u = unit(upAxis);
    for (let c = 0; c < 3; c++) up[c] = u[c];
    const r = unit(cross(up, face));
    for (let c = 0; c < 3; c++) right[c] = r[c];
    const f = cross(right, up);
    for (let c = 0; c < 3; c++) forward[c] = f[c];
    draw(net, held.origin, right, up, forward);
    peopleDrawn.props++;
  }
  // Distance on the ground from a point to the segment a car drove along.
  function sweptGap(p, a, b) {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      length = dx * dx + dz * dz;
    const t = length ? clamp(((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / length, 0, 1) : 0;
    return Math.hypot(p[0] - (a[0] + dx * t), p[2] - (a[2] + dz * t));
  }
  // Draws one spectator or marshal from the landscape. Returns false when the kit is not loaded.
  function drawCrowdMember(p, dt, eye, car, world = 2) {
    if (p.seed == null || !people.ready()) return false;
    let who = crowd.get(p.seed);
    if (!who) crowd.set(p.seed, (who = people.person(p.marshal ? 'marshal' : 'spectator', p.seed)));
    if (!who) return false;
    // The landscape's facing is the procedural figures' back; models face the other way, towards the road.
    const facing = [-p.forward[0], -p.forward[1], -p.forward[2]],
      side = [-p.right[0], -p.right[1], -p.right[2]];
    const gap = car ? Math.hypot(p.position[0] - car[0], p.position[2] - car[2]) : Infinity;
    // The closest the car came since the last frame, so a fast car at a low frame rate cannot skip past someone.
    const passed = car && carTrack.from ? sweptGap(p.position, carTrack.from, car) : gap;
    // People cheer while a car is close, and stand about otherwise.
    const near = gap < 45;
    // A fast car passing close makes people flinch and step back from the road: never towards it.
    who.react = Math.max(0, (who.react ?? 0) - dt);
    if (passed < 9 && carTrack.speed > 8 && !who.react && !who.reacted) {
      who.react = 0.83;
      who.reacted = true;
    }
    if (gap > 30) who.reacted = false;
    who.back = (who.back ?? 0) + ((gap < 25 && who.reacted ? 1.3 : 0) - (who.back ?? 0)) * Math.min(1, dt * (who.react ? 6 : 0.8));
    const place = (who.place ??= [0, 0, 0]);
    for (let c = 0; c < 3; c++) place[c] = p.position[c] - facing[c] * who.back;
    const distance = Math.hypot(place[0] - eye[0], place[1] - eye[1], place[2] - eye[2]);
    const idle = (p.marshal ? MARSHAL_IDLE : CROWD_IDLE)[Math.floor(p.seed * 7) % (p.marshal ? MARSHAL_IDLE : CROWD_IDLE).length];
    const filmer = !p.marshal && idle === 'phone';
    // Marshals wave their yellow flag while a car is stopped or crashed within sight down the road.
    const waving = p.marshal && incidents.some(q => Math.hypot(q[0] - place[0], q[2] - place[2]) < 250);
    let clip = near && !p.marshal ? CROWD_CHEER[Math.floor(p.seed * 7) % CROWD_CHEER.length] : idle;
    let action = '';
    if (who.react) {
      clip = 'recoil';
      action = 'brace';
    } else if (waving) {
      clip = 'idle';
      action = 'flag';
    } else if (filmer && near) {
      clip = 'idle';
      action = 'film';
    }
    // Half the spectators throw their arms up while a car is close; the rest nod, film or watch.
    const wave = near && !p.marshal && !filmer && !who.react && Math.floor(p.seed * 13) % 2 === 0 ? 1 : 0;
    const drawn = people.draw(who, clip, dt, place, side, up, facing, {
      distance,
      bias: world === 0 ? 0.4 : 0.7,
      wave,
      gesture: action,
      target: gap < 70 ? car : null
    });
    if (!drawn) return true;
    peopleDrawn.crowd++;
    if (action === 'flag') peopleDrawn.flags++;
    if (action === 'film') peopleDrawn.filming++;
    if (action === 'brace') peopleDrawn.recoiling++;
    if (distance < 60 && (p.marshal || filmer)) {
      const held = people.hold(who, 'right');
      if (held) {
        if (p.marshal) drawProp(waving ? handProps.flag : handProps.furled, held, held.along, facing);
        else {
          const toCar = car ? unit([car[0] - place[0], 0, car[2] - place[2]]) : facing;
          drawProp(handProps.phone, held, up, [-toCar[0], 0, -toCar[2]]);
        }
      }
    }
    return true;
  }
  // Draws a recovery or rescue crew member, or the driver, from the kit, playing what their pose says they are doing.
  // Walking, jogging and running follow how fast they really move over the ground, so their feet stay planted.
  // Rescue crews carry an extinguisher (action 'extinguisher') or a first-aid bag ('firstaid').
  function drawCrewMember(actor, role, seed, pose, floor, right, forward, elapsed, motion, distance) {
    if (!people.ready()) return false;
    let who = crew.get(actor);
    if (!who || who.role !== role) crew.set(actor, (who = people.person(role, seed)));
    if (!who) return false;
    const dt = motion && who.last != null ? clamp((elapsed - who.last) / 1000, 0, 0.1) : 0;
    who.last = elapsed;
    const ground = dt > 0 && who.from ? Math.hypot(floor[0] - who.from[0], floor[2] - who.from[2]) / dt : 0;
    who.from = keep((who.from ??= [0, 0, 0]), floor);
    // Smoothed, so one uneven step does not flick between clips.
    who.pace = (who.pace ?? 0) + (Math.min(ground, 8) - (who.pace ?? 0)) * Math.min(1, dt * 6);
    // Out of breath for a while after running.
    who.puff = Math.max(1, (who.puff ?? 1) + (who.pace > 3 ? dt * 0.4 : -dt * 0.1));
    who.puff = Math.min(1.8, who.puff);
    const { kneel, action, strength } = pose;
    const busy = strength > 0.5 ? action : '';
    const moving = people.gait(who, who.pace);
    let clip = moving.clip,
      rate = moving.rate,
      gesture = '';
    if (kneel > 0.5) {
      clip = 'kneel';
      rate = 1;
    } else if (busy === 'carry' && moving.clip !== 'idle') {
      clip = 'carry';
      rate = moving.rate;
    } else if (busy === 'winch') {
      clip = 'interact';
      rate = 1;
    } else if (busy === 'wave' || busy === 'guide') {
      // A wave sends the truck off; guiding beckons it back with both arms.
      clip = moving.clip === 'idle' ? 'idle' : moving.clip;
      gesture = busy === 'wave' ? 'wave' : 'signal';
    }
    if (people.draw(who, clip, dt, floor, right, up, forward, { distance, speed: rate, gesture, breath: who.puff })) {
      if (role === 'rescue') peopleDrawn.rescue++;
      else peopleDrawn.crew++;
      if (action === 'extinguisher' || action === 'firstaid') {
        const held = people.hold(who, action === 'extinguisher' ? 'right' : 'left');
        if (held && distance < 80) drawProp(action === 'extinguisher' ? handProps.extinguisher : handProps.bag, held, up, forward);
      }
    }
    return true;
  }
  // Draws a car from its model, with each wheel node steered and spun. Returns false when the car has no model.
  function drawModelCar(car, origin, right, up, forward, steer, spins, distance) {
    const id = modelId(car);
    // The four rally cars' models are drawn as their bodies (useCarModels), not as model copies.
    if (CAR_MODELS.includes(id)) return false;
    if (!id || !models.has(id)) return false;
    let copy = modelCopies.get(car);
    if (!copy || copy.id !== id) {
      models.dispose(copy);
      copy = models.instance(id);
      modelCopies.set(car, copy);
    }
    wheelNodes.forEach((name, i) => {
      const node = copy.node(name);
      if (!node) return;
      const turn = (i < 2 ? steer : 0) / 2,
        roll = spins[i] / 2;
      // Steer about the upright, then spin about the axle.
      node.rotation.set([
        Math.cos(turn) * Math.sin(roll),
        Math.sin(turn) * Math.cos(roll),
        -Math.sin(turn) * Math.sin(roll),
        Math.cos(turn) * Math.cos(roll)
      ]);
    });
    setWear(car);
    models.drawInstance(copy, origin, right, up, forward, { distance });
    setWear(null);
    return true;
  }

  let eye = null;
  let previousDistance = null;
  let previousPlayer = null;
  let previousReset = 0;
  let activeMode = 'chase',
    veil = 0,
    cameraFov = 53;
  let viewAim = null;
  const flameMesh = (() => {
    const out = [],
      hot = rgb('#ffe9b0'),
      orange = rgb('#ff8a2a'),
      blue = rgb('#5a86ff');
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3,
        b = a + Math.PI / 3;
      const ring = (r, z, t) => [Math.cos(t) * r, Math.sin(t) * r, z];
      triangle(out, ring(0.045, 0, a), ring(0.045, 0, b), ring(0.075, -0.16, a), blue);
      triangle(out, ring(0.045, 0, b), ring(0.075, -0.16, b), ring(0.075, -0.16, a), hot);
      triangle(out, ring(0.075, -0.16, a), ring(0.075, -0.16, b), [0, 0, -0.62], orange);
    }
    return mesh(out);
  })();
  let wheelAngle = 0,
    headYaw = 0,
    headPitch = 0;
  // The crew in the car: how far the driver leans into the corner, how hard both brace for a hit, and the co-driver
  // pointing towards the corner they are calling. The state is shared with tests through people.crewState().
  const cabinCrew = { lean: 0, brace: 0, point: 0, side: 1 };
  // Gentle head movement in the cockpit (the Head movement setting): the head leans against the car's acceleration
  // and rides the bumps a little, in metres across, up and along.
  const headSway = [0, 0, 0];
  // Chase camera. It is fixed to the car along the road, so speed never pulls it away. Only its swing,
  // the ride over bumps and the distance to obstacles are eased.
  let chaseLive = false,
    chaseHeading = 0,
    chaseRide = 0,
    chaseReach = 1,
    chaseLift = 0,
    chaseTurn = 0,
    chaseBack = 0;
  function followCar({ position, forward, slip, back, height, aim, dt, snap, distance, lane }) {
    const heading = Math.atan2(forward[0], forward[2]);
    // Follow the direction of travel rather than the nose: the lag swings the view to the outside of a corner
    // and shows the car's angle in a slide.
    const travel = heading + clamp(slip, -0.6, 0.6) * 0.62;
    if (snap) {
      chaseHeading = travel;
      chaseRide = position[1];
      chaseReach = 1;
      chaseLift = 0;
      chaseTurn = 0;
      chaseBack = back;
    }
    // A crash changes the speed at once; the distance follows gently.
    back = chaseBack = hold(chaseBack, back, 1 - Math.exp(-4 * dt));
    const turnTo = wrapAngle(travel - chaseHeading);
    chaseHeading = wrapAngle(chaseHeading + turnTo * (1 - Math.exp(-5.2 * dt)));
    const off = clamp(wrapAngle(chaseHeading - heading), -0.42, 0.42);
    chaseHeading = heading + off;
    chaseRide = clamp(hold(chaseRide, position[1], 1 - Math.exp(-11 * dt)), position[1] - 0.22, position[1] + 0.22);
    const direction = [Math.sin(chaseHeading), 0, Math.cos(chaseHeading)];
    const pivot = [position[0], chaseRide + 1.25, position[2]];
    const place = reach => [
      position[0] - direction[0] * back * reach,
      chaseRide + height + (1 - reach) * 0.55,
      position[2] - direction[2] * back * reach
    ];
    // Anything solid between the car and the camera pulls the camera in. The wide sweep starts early; the narrow one is final.
    const full = place(1),
      middle = place(0.5);
    // Slim posts and trunks hide nothing, so the camera only steps around them instead of coming in.
    const around = [...new Set([...landscape.nearby(full[0], full[2]), ...landscape.nearby(middle[0], middle[2])])];
    const slim = o => o.type === 'marker' || o.radius < 0.2,
      solid = around.filter(o => !slim(o));
    const reachOf = padding => {
      const hit = timberlinePhysics.sweepObstacle([pivot[0], pivot[2]], [full[0], full[2]], solid, padding);
      return hit ? clamp(hit.t - 0.03, 0.24, 1) : 1;
    };
    let goal = reachOf(0.95),
      near = 8;
    // The fence line is a wall for the camera too.
    const spot = locate(full, distance - back * unitsPerMeter),
      edge = boundary(spot.distance) - 0.55,
      own = lane * 5;
    if (Math.abs(spot.lateral) > edge && Math.abs(spot.lateral) > Math.abs(own)) {
      const inside = clamp((edge - Math.abs(own)) / Math.max(0.1, Math.abs(spot.lateral) - Math.abs(own)), 0.35, 1);
      // An open fence hides nothing, so the camera comes in from it at an easy pace.
      if (inside < goal) {
        goal = inside;
        near = 2.8;
      }
    }
    chaseReach = snap ? goal : hold(chaseReach, goal, 1 - Math.exp(-(goal < chaseReach ? near : 2.6) * dt));
    chaseReach = Math.min(chaseReach, reachOf(0.42));
    const eye = place(chaseReach);
    for (const o of around)
      if (slim(o)) {
        const x = eye[0] - o.x,
          z = eye[2] - o.z,
          gap = Math.hypot(x, z),
          room = o.radius + 0.12;
        if (gap < room) {
          eye[0] += (gap ? x / gap : 1) * (room - gap);
          eye[2] += (gap ? z / gap : 0) * (room - gap);
        }
      }
    // Snowbanks and rises: stay above the ground at the camera and along the line to the car.
    const lengthwise = -back * unitsPerMeter * chaseReach * Math.cos(chaseHeading - trackHeading(track(distance)));
    let lift = Math.max(0, snowHeight(eye, distance + lengthwise) + 0.75 - eye[1]);
    for (const t of [0.35, 0.65]) {
      const p = blend(eye, pivot, t);
      lift = Math.max(lift, (snowHeight(p, distance + lengthwise * (1 - t)) + 0.3 - p[1]) / (1 - t));
    }
    chaseLift = snap ? lift : hold(chaseLift, lift, 1 - Math.exp(-(lift > chaseLift ? 14 : 3) * dt));
    eye[1] += Math.max(chaseLift, snowHeight(eye, distance + lengthwise) + 0.45 - eye[1]);
    // Look down the road, leaning a little towards where it goes next.
    const ahead = 8 + back * 0.1,
      next = track(distance + ahead * 2.1 * unitsPerMeter),
      row = track(distance);
    const bend = clamp(wrapAngle(Math.atan2(next.point[0] - row.point[0], next.point[2] - row.point[2]) - trackHeading(row)), -0.5, 0.5);
    chaseTurn = snap ? bend : hold(chaseTurn, bend, 1 - Math.exp(-4 * dt));
    const gaze = heading * 1 + off * 0.55 + chaseTurn * 0.3 + (headYaw / 0.92) * 0.1745 * (1 + back / ahead);
    const rise = clamp(track(distance + ahead * unitsPerMeter).point[1] - position[1], -1.6, 1.6);
    const focus = [position[0] + Math.sin(gaze) * ahead, chaseRide + aim + rise * 0.6, position[2] + Math.cos(gaze) * ahead];
    focus[1] += Math.tan((headPitch / 0.45) * 0.087) * (ahead + back);
    return { eye, focus, reach: chaseReach };
  }
  let interiorPlayer,
    observedGear = 0,
    selectorOffset = [0, 0],
    gearReach = 0,
    leverAngle = 0,
    brakeReach = 0;
  let playerScreen = null;
  const chaseView = mode => mode === 'chase';
  let mirrorTarget = null,
    mirrorTime = -Infinity;
  function mirrorBuffer() {
    const framebuffer = gl.createFramebuffer(),
      texture = gl.createTexture(),
      depth = gl.createRenderbuffer();
    const width = 256,
      height = 72;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { framebuffer, texture, width, height, complete };
  }
  const roadTexture = gl.createTexture();
  let uploadedRoad,
    roadRevision = -1,
    roadUploadAt = -Infinity;
  gl.bindTexture(gl.TEXTURE_2D, roadTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 16, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // The forest uses its own program. Restore this renderer's state afterwards.
  function resume() {
    gl.useProgram(program);
    gl.enableVertexAttribArray(positions);
    gl.enableVertexAttribArray(colors);
    gl.vertexAttrib3f(roadAttribute, 0, 0, -1);
    gl.vertexAttrib3f(normalAttribute, 0, 0, 0);
  }
  function drawForest(view, light) {
    gl.disableVertexAttribArray(positions);
    gl.disableVertexAttribArray(colors);
    forest.draw(view, light);
    resume();
  }
  function renderMirrors(frame) {
    const {
      player,
      visible,
      eye,
      viewRight,
      viewUp,
      viewForward,
      zoom,
      w,
      h,
      landscape,
      roadMeshes,
      now,
      o,
      row,
      carForward,
      air,
      beam,
      nightFlag,
      trees
    } = frame;
    const target = (mirrorTarget ??= mirrorBuffer());
    if (!target.complete || (now >= mirrorTime && now - mirrorTime < [140, 70, 40][o.world])) return;
    mirrorTime = now;
    const back = scale(carForward, -1);
    const rearEye = surface(row, player.x * 5, 1.32);
    const right = unit(cross(up, back)),
      vertical = unit(cross(back, right));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearColor(...air.fog, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(uniforms.Eye, rearEye);
    gl.uniform3fv(uniforms.ViewRight, right);
    gl.uniform3fv(uniforms.ViewUp, vertical);
    gl.uniform3fv(uniforms.ViewForward, back);
    gl.uniform2f(uniforms.Lens, 0.72, 1.95);
    gl.uniform2f(uniforms.Shift, 0, 0.05);
    gl.uniform1f(uniforms.Clip, 0.38);
    gl.uniform1i(uniforms.Mirror, 0);
    gl.uniform1i(uniforms.Ground, 0);
    gl.uniform1i(uniforms.Snow, 0);
    gl.uniform1i(uniforms.Track, 0);
    // Skip derivatives and forward headlight cones in the compact mirror pass.
    gl.uniform1f(uniforms.Directional, 0);
    gl.uniform1f(uniforms.LampStrength, 0);
    gl.uniform1f(uniforms.FogDensity, air.density * (1.2 + (player.frost ?? 0) * 0.65));
    gl.uniform1f(uniforms.Interior, 0);
    gl.uniform1f(uniforms.FxShadows, 0);
    gl.uniform1f(uniforms.FxReflection, 0);
    gl.uniform1f(uniforms.FxRoughness, 0);
    gl.uniform1f(uniforms.FxAO, 0);
    gl.uniform1f(uniforms.HasIceRefl, 0);
    function reflected(chunks, range) {
      for (const chunk of chunks) {
        const dx = chunk.x - rearEye[0],
          dz = chunk.z - rearEye[2];
        const ahead = dx * back[0] + dz * back[2];
        if (ahead < -chunk.radius || ahead > range + chunk.radius) continue;
        if (Math.abs(dx * right[0] + dz * right[2]) > Math.max(0, ahead) * 1.38 + chunk.radius) continue;
        draw(chunk.net, origin, east, up, north);
      }
    }
    gl.uniform1i(uniforms.Ground, 1);
    reflected(roadMeshes, [72, 92, 110][o.world]);
    gl.uniform1i(uniforms.Ground, 0);
    reflected(terrainMeshes, [160, 420, 900][o.world]);
    if (o.world) reflected(landscape.chunks, [0, 52, 72][o.world]);
    for (const pose of visible) {
      if (pose.car === player) continue;
      const relative = subtract(pose.position, rearEye);
      const dist = dot(relative, back);
      if (dist > 2 && dist < 100) draw(lod[pose.car.livery], pose.position, pose.right, pose.row.up, pose.forward);
    }
    drawForest(
      {
        eye: rearEye,
        right,
        up: vertical,
        forward: back,
        lens: [0.72, 1.95],
        shift: [0, 0.05],
        clip: 0.38,
        near: 0,
        middle: [0, 26, 44][o.world],
        range: [60, 110, 170][o.world]
      },
      { ...trees, uShadows: 0, uLampStrength: 0 }
    );
    gl.uniform1f(uniforms.Directional, o.world === 0 ? 0 : 1);
    gl.uniform1f(uniforms.Night, nightFlag);
    gl.uniform1f(uniforms.LampStrength, beam);
    gl.uniform1f(uniforms.FogDensity, air.density);
    gl.uniform1f(uniforms.FxShadows, fx.shadows && shadowReady && o.shadow > 0 ? (o.shadow === 1 ? 0.65 : 1) : 0);
    gl.uniform1f(uniforms.FxReflection, fx.reflection ? 1 : 0);
    gl.uniform1f(uniforms.FxRoughness, fx.roughness ? 1 : 0);
    gl.uniform1f(uniforms.FxAO, fx.ao ? 1 : 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.uniform3fv(uniforms.Eye, eye);
    gl.uniform3fv(uniforms.ViewRight, viewRight);
    gl.uniform3fv(uniforms.ViewUp, viewUp);
    gl.uniform3fv(uniforms.ViewForward, viewForward);
    gl.uniform2f(uniforms.Lens, zoom / (w / h), zoom);
    gl.uniform2f(uniforms.Shift, 0, 0);
    gl.uniform1f(uniforms.Clip, 0.17);
  }

  function interior(index) {
    if (!interiors.has(index)) unpooled(() => interiors.set(index, createRallyCockpit({ mesh: smoothMesh, triangle, quad, rgb }, index)));
    return interiors.get(index);
  }
  function drawCabin(position, right, vertical, forward, mode, player, dt, frame) {
    const index = player.vehicle?.index ?? 0;
    const cockpit = interior(index);
    const [sx, sy, sz] = player.spec?.size ?? [1, 1, 1];
    right = scale(right, sx);
    vertical = scale(vertical, sy);
    forward = scale(forward, sz);
    const place = ([x, y, z]) => add(add(add(position, scale(right, x)), scale(vertical, y)), scale(forward, z));
    draw(cockpit.cabin, position, right, vertical, forward);
    draw(cockpit.body, position, right, vertical, forward);
    // Live mirrors cost a second view of the world, so Low (no reflections) shows plain dark glass.
    if (mirrorTarget?.complete && frame.options.fx_reflection !== false) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, mirrorTarget.texture);
      gl.uniform1i(uniforms.Reflection, 0);
      gl.uniform1i(uniforms.Mirror, 1);
      draw(cockpit.mirrors, position, right, vertical, forward);
      gl.uniform1i(uniforms.Mirror, 0);
    } else {
      gl.uniform1i(uniforms.Mirror, 2);
      draw(cockpit.mirrors, position, right, vertical, forward);
      gl.uniform1i(uniforms.Mirror, 0);
    }
    const revs = timberlinePhysics.rpm(player);
    gl.uniform1f(uniforms.Display, 1);
    for (let i = 0; i < 8; i++)
      if (revs > (i + 1) * 880) draw(cockpit.rpmLamp, place([-0.497 + i * 0.031, 1.193, 0.505]), right, vertical, forward);
    // Damage lights, one each: engine (amber), brakes (red), tyres (amber) and glass (amber).
    const damage = player.damage ?? {};
    [damage.engine > 0.38, damage.brakes > 0.38, damage.tires > 0.38, damage.glass > 0.5].forEach((lit, i) => {
      if (lit) draw(i === 1 ? cockpit.warning : cockpit.amberLamp, place([-0.29 + i * 0.03, 1.158, 0.503]), right, vertical, forward);
    });
    gl.uniform1f(uniforms.Display, 0);
    for (const [index, pressure] of [player.brakePedal ?? player.brake, player.gasPedal ?? player.throttle].entries()) {
      const a = clamp(pressure, 0, 1) * 0.37;
      const pedalUp = add(scale(vertical, Math.cos(a)), scale(forward, Math.sin(a)));
      const pedalForward = add(scale(forward, Math.cos(a)), scale(vertical, -Math.sin(a)));
      draw(cockpit.pedal, place([-0.5 + index * 0.17, 0.57, 0.477]), right, pedalUp, pedalForward);
    }
    for (const [index, x] of [-0.55, 0.19].entries()) {
      const a = -0.05 + (player.wiperAngle ?? 0) * (index ? 1.08 : 1.29);
      const across = add(scale(right, Math.cos(a)), scale(vertical, Math.sin(a)));
      const raised = add(scale(right, -Math.sin(a)), scale(vertical, Math.cos(a)));
      draw(cockpit.wiper, place([x, 0.985, 1.067]), across, raised, forward);
    }
    const speed = String(Math.round(player.displaySpeed ?? Math.abs(player.speed))).padStart(3, '0');
    const digitRight = scale(right, 1.18),
      digitUp = scale(vertical, 1.28);
    gl.uniform1f(uniforms.Display, 1);
    for (let i = 0; i < 3; i++) draw(cockpit.glyphs[speed[i]], place([-0.476 + i * 0.04, 1.138, 0.508]), digitRight, digitUp, forward);
    const gear = player.gear < 0 ? 'R' : player.gear || 'N';
    draw(cockpit.glyphs[gear], place([-0.302, 1.138, 0.508]), digitRight, digitUp, forward);
    gl.uniform1f(uniforms.Display, 0);
    const gate = [
      [-0.075, -0.048],
      [0, 0],
      [-0.054, 0.067],
      [-0.054, -0.055],
      [0, 0.067],
      [0, -0.055],
      [0.054, 0.067],
      [0.054, -0.055]
    ];
    const marks = ['R', 'N', '1', '2', '3', '4', '5', '6'];
    const desired = gate[(player.gear || 0) + 1];
    if (interiorPlayer !== player) {
      interiorPlayer = player;
      observedGear = player.gear;
      selectorOffset = desired.slice();
      gearReach = 0;
      leverAngle = 0.15 + player.handbrake * 0.78;
      brakeReach = 0;
    }
    if (observedGear !== player.gear) {
      observedGear = player.gear;
      gearReach = 0.46;
    }
    gearReach = Math.max(0, gearReach - dt);
    const blendRate = 1 - Math.exp(-15 * dt);
    selectorOffset = selectorOffset.map((value, i) => hold(value, desired[i], blendRate));
    leverAngle = hold(leverAngle, 0.15 + player.handbrake * 0.78, blendRate);
    brakeReach = hold(brakeReach, player.handbrake > 0.17 ? 1 : 0, 1 - Math.exp(-9 * dt));
    const selector = cockpit.selector;
    const stem = add(vertical, add(scale(right, selectorOffset[0] / 0.22), scale(forward, selectorOffset[1] / 0.22)));
    draw(cockpit.shifter, place(selector), right, stem, forward);
    gate.forEach(([x, z], i) => {
      const base = [selector[0] + x, selector[1] + 0.018, selector[2] + z + (i > 1 ? 0.013 : 0)];
      draw(cockpit.glyphs[marks[i]], place(base), scale(right, 0.29), scale(forward, 0.26), scale(vertical, 0.29));
    });
    const brakeAxis = add(scale(forward, Math.cos(leverAngle)), scale(vertical, Math.sin(leverAngle)));
    const brakeUp = add(scale(vertical, Math.cos(leverAngle)), scale(forward, -Math.sin(leverAngle)));
    draw(cockpit.brakeLever, place(cockpit.brakePivot), right, brakeUp, brakeAxis);
    const gearGrip = [selector[0] + selectorOffset[0], selector[1] + 0.212, selector[2] + selectorOffset[1] - 0.023];
    const brakeGrip = [
      cockpit.brakePivot[0],
      cockpit.brakePivot[1] + Math.sin(leverAngle) * 0.26 + 0.017,
      cockpit.brakePivot[2] + Math.cos(leverAngle) * 0.26 - 0.022
    ];
    // Both brace at once on a hit and let go slowly; the driver turns their head into the corner they are steering for.
    const hit = frame.motion ? clamp((player.impactVisual ?? 0) * 2.2, 0, 1) : 0;
    cabinCrew.brace =
      hit > cabinCrew.brace ? hold(cabinCrew.brace, hit, 1 - Math.exp(-30 * dt)) : hold(cabinCrew.brace, hit, 1 - Math.exp(-2.5 * dt));
    cabinCrew.lean = hold(cabinCrew.lean, frame.motion ? clamp(-wheelAngle * 0.38, -0.42, 0.42) : 0, 1 - Math.exp(-4 * dt));
    if (mode !== 'cockpit') {
      const yaw = headYaw + cabinCrew.lean * (1 - cabinCrew.brace),
        pitch = headPitch - cabinCrew.brace * 0.3;
      const face = unit(add(scale(forward, Math.cos(yaw)), scale(right, Math.sin(yaw))));
      const headRight = unit(cross(vertical, face));
      const gaze = unit(add(scale(face, Math.cos(pitch)), scale(vertical, Math.sin(pitch))));
      draw(
        cockpit.helmet,
        place([-0.4, 1.3 - cabinCrew.brace * 0.03, -0.61 - cabinCrew.brace * 0.04]),
        headRight,
        unit(cross(gaze, headRight)),
        gaze
      );
    }
    if (frame.options.notesModel && mode === 'cockpit') {
      const movement = frame.motion;
      const lean = movement ? Math.min(0.08, Math.abs(player.longitudinal ?? 0) * 0.045 + (player.impactVisual ?? 0) * 0.048) : 0;
      const talking = movement && frame.calling;
      const pageLook = movement
        ? talking
          ? 0.21 + 0.035 * Math.sin(frame.elapsed * 0.022)
          : 0.12 + 0.08 * Math.sin(frame.elapsed * 0.0012)
        : 0.13;
      // Calling a sharp corner, the co-driver points the way it goes with the hand nearer the driver.
      const d = player.distance ?? 0,
        turn = Math.atan2(Math.sin(course.heading(d + 70) - course.heading(d)), Math.cos(course.heading(d + 70) - course.heading(d)));
      if (Math.abs(turn) > 0.35) cabinCrew.side = Math.sign(turn);
      cabinCrew.point = hold(cabinCrew.point, talking && Math.abs(turn) > 0.35 && cabinCrew.brace < 0.3 ? 1 : 0, 1 - Math.exp(-7 * dt));
      const bend = unit(add(forward, scale(vertical, -pageLook - cabinCrew.brace * 0.25)));
      const verticalHead = unit(cross(bend, right));
      const shift = 0.45;
      draw(cockpit.reader, place([shift, 0, -0.62 + lean]), right, vertical, forward);
      draw(cockpit.helmet, place([shift, 1.235, -0.376 + lean]), right, verticalHead, bend);
      const page = 0.16 + (talking ? 0.033 * Math.sin(frame.elapsed * 0.018) : 0);
      const notebookUp = unit(add(vertical, scale(forward, -0.29)));
      const notebookForward = unit(cross(right, notebookUp));
      draw(cockpit.tablet, place([shift, 0.76, page]), right, notebookUp, notebookForward);
      for (const side of [-1, 1]) {
        const joint = place([shift + side * 0.18, 0.92, -0.54 + lean]);
        // Reading: both hands on the notes. Pointing: the inner hand reaches out towards the corner. Bracing: both
        // hands go flat on the dashboard.
        let spot = [shift + side * 0.116, 0.759, page - 0.05];
        if (side < 0) spot = blend(spot, [shift - 0.12 + cabinCrew.side * 0.22, 1.0, 0.36], cabinCrew.point);
        spot = blend(spot, [shift + side * 0.21, 1.02, 0.43], cabinCrew.brace);
        const grip = place(spot);
        const axis = subtract(grip, joint),
          across = unit(cross(vertical, axis));
        draw(cockpit.arm, joint, across, unit(cross(axis, across)), axis);
        draw(cockpit.glove, grip, scale(right, side * 0.64), scale(vertical, 0.65), scale(forward, 0.76));
      }
    }
    const center = [-0.39, 0.937, 0.2];
    const c = Math.cos(wheelAngle),
      s = Math.sin(wheelAngle);
    const wheelRight = add(scale(right, c), scale(vertical, s));
    const wheelUp = add(scale(right, -s), scale(vertical, c));
    // The Show wheel and arms setting hides them in the cockpit view, for players with a real wheel in front of them.
    if (mode === 'cockpit' && frame.options.cockpitArms === false) return;
    draw(cockpit.wheel, place(center), wheelRight, wheelUp, forward);
    function sleeve(a, b, factor) {
      const axis = subtract(place(b), place(a));
      const across = unit(cross(vertical, axis));
      draw(cockpit.arm, place(a), scale(across, factor), scale(unit(cross(axis, across)), factor), axis);
    }
    for (const side of [-1, 1]) {
      const wheelX = side * 0.187,
        wheelY = 0.078;
      let hand = [center[0] + c * wheelX - s * wheelY, center[1] + s * wheelX + c * wheelY, center[2] - 0.033];
      if (side > 0) {
        // Bracing for a hit, both hands stay on the wheel.
        const reach = Math.max(brakeReach, Math.sin((gearReach / 0.46) * Math.PI) * 0.96) * (1 - cabinCrew.brace);
        hand = blend(hand, brakeReach > 0.12 ? brakeGrip : gearGrip, reach);
      }
      const shoulder = [-0.4 + side * 0.198, 1.031, -0.68];
      const elbow = [
        -0.4 + side * 0.259 + wheelAngle * 0.035 + (0.5 * (hand[0] - center[0]) - side * 0.09),
        0.785 + (hand[1] - center[1]) * 0.31,
        -0.305
      ];
      sleeve(shoulder, elbow, 1.12);
      sleeve(elbow, hand, 0.86);
      draw(cockpit.glove, place(hand), scale(wheelRight, side), wheelUp, forward);
    }
  }

  function recoveryPose(distance, lane, yaw) {
    const row = track(distance);
    const p = surface(row, lane * 5, roadHeight(lane * 5, distance));
    return { x: p[0], z: p[2], yaw: yaw ?? trackHeading(row) };
  }
  function recoveryProjection(point, estimate) {
    const { distance, lateral, row } = locate([point.x, 0, point.z], estimate);
    return { distance, lane: lateral / 5, height: surface(row, lateral, roadHeight(lateral, distance))[1] };
  }
  // Sets how damaged the next bodywork is drawn. Wheels and everything else are drawn undamaged.
  const looks = new WeakMap();
  function setWear(car, condition = car?.damage) {
    const look = rallyDamage.appearance(car ? condition : null),
      size = car?.spec?.size;
    gl.uniform4fv(uniforms.Dent, look.dent);
    gl.uniform4fv(uniforms.Wear, look.dent);
    if (size) {
      gl.uniform3fv(uniforms.Body, size);
      gl.uniform3fv(uniforms.Shell, size);
    }
    gl.uniform3f(uniforms.Broken, look.glass, look.lamps[0], look.lamps[1]);
    return look;
  }
  function drawShell(model, car, position, right, vertical, forward, elapsed, condition = car.damage) {
    const look = setWear(car, condition),
      known = looks.get(car);
    draw(model.body, position, right, vertical, forward);
    const at = ([x, y, z]) => add(add(add(position, scale(right, x)), scale(vertical, y)), scale(forward, z));
    for (const [name, index] of [
      ['front', 0],
      ['rear', 1]
    ]) {
      const net = index ? model.rearBumper : model.frontBumper,
        state = look[name];
      if (state === 'gone') {
        // Only a part that was still on a moment ago falls off here. After a jump in a replay it is simply missing.
        if (known && known[name] !== 'gone' && elapsed >= known.time && elapsed - known.time < 400)
          dropPart(net, position, right, vertical, forward, car, [0, 0.34 * model.tall, model.ends[index]]);
        continue;
      }
      if (state === 'on') {
        draw(net, position, right, vertical, forward);
        continue;
      }
      // Held by one end, the bumper drags and shakes with the speed of the car.
      const side = (condition.left ?? 0) > (condition.right ?? 0) ? 1 : -1,
        pace = Math.min(1, Math.abs(car.speed ?? 0) / 90);
      const angle = side * (0.13 + 0.025 * pace * Math.sin(elapsed * 0.031)),
        c = Math.cos(angle),
        n = Math.sin(angle);
      const r = add(scale(right, c), scale(vertical, n)),
        v = add(scale(vertical, c), scale(right, -n));
      const pivot = [side * 0.7, 0.4 * model.tall, 0],
        from = at(pivot);
      draw(net, subtract(from, add(scale(r, pivot[0]), scale(v, pivot[1]))), r, v, forward);
    }
    const sum = look.dent[0] + look.dent[1] + look.dent[2] + look.dent[3];
    if (known && elapsed >= known.time && elapsed - known.time < 400 && sum > known.sum + 0.1) {
      const worst = look.dent.map((d, i) => d - known.dent[i]),
        i = worst.indexOf(Math.max(...worst));
      const spot = [
        [0, 0.5, 1.8],
        [0, 0.5, -1.8],
        [-0.9, 0.6, 0],
        [0.9, 0.6, 0]
      ][i];
      for (let k = 0; k < Math.min(8, 2 + Math.round((sum - known.sum) * 9)); k++)
        dropPart(chips[k % chips.length], position, right, vertical, forward, car, spot, k + 1);
    }
    looks.set(car, { time: elapsed, front: look.front, rear: look.rear, dent: look.dent, sum });
    setWear(null);
  }
  // Parts that come off tumble, land on the road and stay for a while.
  const chipFaces = (w, h, d, color) => {
    const p = [
      [-w, -h, -d],
      [w, -h, -d],
      [w, h, -d],
      [-w, h, -d],
      [-w, -h, d],
      [w, -h, d],
      [w, h, d * 0.4],
      [-w * 0.7, h, d]
    ];
    return [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [3, 7, 6, 2],
      [0, 1, 5, 4]
    ].map(f => ({ color, kind: 'trim', points: f.map(i => p[i]) }));
  };
  const chips = [
    [0.09, 0.012, 0.05, '#1b2128'],
    [0.05, 0.02, 0.07, '#d5dde2'],
    [0.13, 0.01, 0.03, '#2b343c'],
    [0.04, 0.03, 0.04, '#7b8790']
  ].map(c => carMesh(chipFaces(...c)));
  const parts = [];
  function dropPart(net, position, right, vertical, forward, car, spot, seed = 0) {
    unpooled(() => {
      const at = add(add(add(position, scale(right, spot[0])), scale(vertical, spot[1])), scale(forward, spot[2])),
        speed = (car.speed ?? 0) / 3.6;
      const rand = k => hash(seed * 7.3 + k + parts.length * 3.1) - 0.5,
        whole = !seed;
      parts.push({
        net,
        whole,
        centre: whole ? spot.slice() : [0, 0, 0],
        at,
        distance: car.distance,
        time: null,
        rest: false,
        since: null,
        tint: car,
        velocity: add(
          add(
            scale(forward, speed * (whole ? 0.72 : 0.45) + (spot[2] > 0 ? 1 : -1) * (whole ? 0.4 : 1.5)),
            scale(right, rand(1) * (whole ? 1 : 5) + spot[0] * 1.6)
          ),
          [0, whole ? 1.6 : 2.2 + rand(2) * 3, 0]
        ),
        axes: [[...right], [...vertical], [...forward]],
        turn: [rand(3) * (whole ? 3 : 14), rand(4) * (whole ? 2.4 : 14), rand(5) * (whole ? 3 : 14)]
      });
      if (parts.length > 44) parts.shift();
    });
  }
  function drawParts(elapsed, eye, moving) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      const dt = p.time == null ? 0.016 : (elapsed - p.time) / 1000;
      p.since ??= elapsed;
      p.time = elapsed;
      if (dt < 0 || dt > 2 || elapsed - p.since > (p.whole ? 40000 : 14000)) {
        parts.splice(i, 1);
        continue;
      }
      if (!p.rest && moving && dt > 0) {
        const step = Math.min(0.05, dt);
        p.velocity[1] -= 9.81 * step;
        for (let k = 0; k < 3; k++) p.at[k] += p.velocity[k] * step;
        const floor = snowHeight(p.at, p.distance) + (p.whole ? 0.1 : 0.02);
        const [x, y, z] = p.turn.map(n => n * step);
        // Small rotations about the part's own axes.
        const [a, b, c] = p.axes,
          na = unit(add(add(a, scale(b, z)), scale(c, -y))),
          nc = unit(add(add(c, scale(a, y)), scale(b, -x))),
          nb = unit(cross(nc, na));
        p.axes = [[...na], [...nb], [...unit(cross(na, nb))]];
        if (p.at[1] < floor) {
          p.at[1] = floor;
          p.velocity[1] *= -0.22;
          p.velocity[0] *= 0.62;
          p.velocity[2] *= 0.62;
          p.turn = p.turn.map(n => n * 0.5);
          if (Math.hypot(...p.velocity) < 0.5) p.rest = true;
        }
      }
      if (Math.hypot(p.at[0] - eye[0], p.at[2] - eye[2]) > 90) continue;
      const [r, v, f] = p.axes,
        c = p.centre,
        origin = subtract(p.at, add(add(scale(r, c[0]), scale(v, c[1])), scale(f, c[2])));
      if (p.whole) setWear(p.tint);
      draw(p.net, origin, r, v, f);
      if (p.whole) setWear(null);
    }
  }

  function drawRecovery(job, elapsed, motion) {
    peopleDrawn.crew = 0;
    if (!job?.truck || job.phase === 'dispatch') return;
    const pose = job.truck,
      estimate = job.distance;
    const { offset } = rallyWinch;
    const ground = p => recoveryProjection(p, estimate).height;
    const direction = [Math.sin(pose.yaw), 0, Math.cos(pose.yaw)];
    const drive = truckDrive(job, elapsed);
    const pitch = clamp((ground(offset(pose, 0, 2.25)) - ground(offset(pose, 0, -2.25))) / 4.5, -0.4, 0.4) + drive.dive;
    const roll = clamp((ground(offset(pose, 1.02, 0)) - ground(offset(pose, -1.02, 0))) / 2.04, -0.3, 0.3) + drive.lean;
    const forward = unit([direction[0], pitch, direction[2]]);
    const right = unit(cross(add(up, scale(cross(up, direction), -roll)), forward));
    const vertical = unit(cross(forward, right));
    // The body rides on the average of its wheels; each wheel follows the ground within its spring travel.
    const wheels = [
      [-1.005, -2.34],
      [1.005, -2.34],
      [-1.005, -1.42],
      [1.005, -1.42],
      [-1.005, 2.31],
      [1.005, 2.31]
    ].map(([x, z]) => ({ x, z, height: ground(offset(pose, x, z)) - right[1] * x - forward[1] * z }));
    const mean = wheels.reduce((sum, wheel) => sum + wheel.height, 0) / 6,
      top = Math.max(...wheels.map(wheel => wheel.height));
    const truck = [pose.x, Math.max(mean, top - 0.14) + 0.017, pose.z];
    draw(rescue.truck, truck, right, vertical, forward);
    draw(truckKit.marks, truck, right, vertical, forward);
    draw(truckKit.lampHead, truck, right, vertical, forward);
    // Work lamps light the deck while the crew works; the outriggers steady the truck while it winches.
    if (WORK_PHASES.includes(job.phase)) draw(truckKit.lampLit, truck, right, vertical, forward);
    const rigWanted = RIG_PHASES.includes(job.phase) ? 1 : 0,
      rigDt = clamp((elapsed - (truckRig.time ?? elapsed)) / 1000, 0, 0.6);
    truckRig.time = elapsed;
    truckRig.out = motion && rigDt < 0.5 ? hold(truckRig.out, rigWanted, 1 - Math.exp(-2.2 * rigDt)) : rigWanted;
    const rig = truckRig;
    for (const side of [-1, 1]) {
      const across = scale(right, side),
        along = scale(forward, side);
      const root = add(add(add(truck, scale(right, side * 0.24)), scale(forward, -2.9)), scale(vertical, 0.55));
      draw(truckKit.beam, add(root, scale(across, rig.out * 0.55)), across, vertical, along);
      const tip = add(root, scale(across, 0.72 + rig.out * 0.55));
      const foot = ground({ x: tip[0], z: tip[2] });
      tip[1] = hold(tip[1] + 0.3, foot + 0.83, rig.out);
      draw(truckKit.leg, tip, across, up, unit(cross(across, up)));
    }
    for (const wheel of wheels) {
      const travel = clamp(wheel.height + 0.017 - truck[1], -0.12, 0.14);
      const hub = add(add(add(truck, scale(right, wheel.x)), scale(forward, wheel.z)), scale(vertical, 0.43 + travel));
      const turn = wheel.z > 0 ? drive.steer : 0,
        ahead = add(scale(forward, Math.cos(turn)), scale(right, Math.sin(turn)));
      const axle = add(scale(right, Math.cos(turn)), scale(forward, -Math.sin(turn)));
      draw(
        rescue.wheel,
        hub,
        axle,
        add(scale(vertical, Math.cos(drive.spin)), scale(ahead, Math.sin(drive.spin))),
        add(scale(ahead, Math.cos(drive.spin)), scale(vertical, -Math.sin(drive.spin)))
      );
    }
    const beaconAt = add(add(truck, scale(vertical, 2.27)), scale(forward, 2.24));
    for (const [side, start] of [
      [-0.34, 0],
      [0.34, Math.PI * 0.6]
    ]) {
      const sweep = motion ? elapsed * 0.0095 + start : start;
      draw(
        rescue.lamp,
        add(beaconAt, scale(right, side)),
        add(scale(right, Math.cos(sweep)), scale(forward, -Math.sin(sweep))),
        vertical,
        add(scale(forward, Math.cos(sweep)), scale(right, Math.sin(sweep)))
      );
      draw(rescue.beam, add(beaconAt, scale(right, side)), right, vertical, forward);
    }
    if (drive.braking) draw(rescue.brakeLights, truck, right, vertical, forward);
    if (job.reversing && (job.phase === 'approach' || job.phase === 'depart')) draw(rescue.reverseLights, truck, right, vertical, forward);
    // Articulated rear loading ramps: folded upright (ramp=0) -> angled down to snow (ramp=1).
    const rampOpen = job.ramp ?? 0;
    const rampAngle = hold(Math.PI * 0.48, -0.3, rampOpen);
    const rampFwd = add(scale(forward, Math.cos(rampAngle)), scale(vertical, -Math.sin(rampAngle)));
    const rampUp = add(scale(vertical, Math.cos(rampAngle)), scale(forward, Math.sin(rampAngle)));
    const rampHinge = add(add(truck, scale(forward, -3.32)), scale(vertical, 0.76));
    draw(rescue.ramp, rampHinge, right, rampUp, rampFwd);
    // Draw winch hook resting at the rear of the truck until Crew 1 grabs it.
    if (!job.carryingCable && !job.cable) {
      const restHook = add(add(truck, scale(forward, -3.42)), scale(vertical, 0.84));
      draw(rescue.hook, restHook, right, vertical, forward);
    }
    // Draw winch cable when carried (with hook!) by Crew 1 OR attached and pulling the car!
    const showCable = job.cable || job.showCarriedCable;
    if (showCable) {
      const anchor = offset(pose, 0, -rallyWinch.truckSize.long);
      const carPose = job.deckCar ?? job.wreck;
      const targetPt = job.cable ? offset(carPose, 0, job.plan.end * job.size.long) : job.worker;
      const liftEnd = job.cable ? (job.carLift ?? 0) : 0;
      const a = [anchor.x, ground(anchor) + 0.8, anchor.z];
      const b = [
        targetPt.x,
        ground(targetPt) + (job.cable ? 0.42 + liftEnd + (job.world.overturned ? (1 - (job.righting ?? 0)) * 0.62 : 0) : 0.95),
        targetPt.z
      ];
      const vertices = [];
      const color = rgb(job.tension > 6000 ? '#e6eef4' : '#8f9aa5');
      let previous = a;
      for (let i = 1; i <= 8; i++) {
        const t = i / 8,
          point = blend(a, b, t);
        const sag = job.cable ? (1 - Math.min(1, job.tension / 3000)) * 0.18 : 0.32;
        point[1] = Math.max(point[1] - sag * Math.sin(t * Math.PI), ground({ x: point[0], z: point[2] }) + 0.075);
        const span = unit(cross(up, subtract(point, previous)));
        quad(
          vertices,
          add(previous, scale(span, 0.026)),
          add(point, scale(span, 0.026)),
          add(point, scale(span, -0.026)),
          add(previous, scale(span, -0.026)),
          color
        );
        quad(
          vertices,
          add(previous, scale(up, 0.021)),
          add(point, scale(up, 0.021)),
          add(point, scale(up, -0.021)),
          add(previous, scale(up, -0.021)),
          color
        );
        previous = point;
      }
      upload(winchCable, new Float32Array(vertices));
      draw(winchCable, origin, east, up, north);
      // Draw the bright lime/metal tow hook right at the end of the wire!
      const hDir = unit(subtract(b, a));
      const hRight = unit(cross(up, hDir));
      draw(rescue.hook, b, hRight, unit(cross(hDir, hRight)), hDir);
    }
    const exitH =
      job.phase === 'exit' ? 0.46 * (1 - clamp(job.clock / 0.42, 0, 1)) : job.phase === 'board' ? 0.46 * clamp(job.clock / 0.42, 0, 1) : 0;
    const hooking = job.phase === 'attach' || (job.phase === 'walk' && !job.hasHook && (job.hookClock ?? 0) > 0);
    const folding = (job.phase === 'walk' || job.phase === 'attach' || job.phase === 'secure') && job.ramp > 0 && job.ramp < 1;
    drawActor(
      job.worker,
      rescue.crew,
      crewPose(drive, 0, job.walked, hooking ? 'kneel' : job.carryingCable ? 'carry' : ''),
      job.phase === 'secure' ? (job.w1Step ?? 0) : exitH
    );
    // The second crew member works the ramps, then guides the winch with raised arms.
    drawActor(
      job.worker2,
      rescue.crew2,
      crewPose(drive, 1, job.walked2, folding ? 'kneel' : ['return', 'winch', 'board', 'righting'].includes(job.phase) ? 'winch' : ''),
      job.phase === 'secure' ? (job.w2Step ?? 0) : exitH
    );
    // The driver waves the truck back to the car, and waves it off at the end.
    drawActor(
      job.driverActor,
      rescue.driver,
      crewPose(drive, 2, job.driverWalked, job.driverWaving ? 'wave' : job.phase === 'approach' && job.reversing ? 'guide' : ''),
      0
    );
    function drawActor(actor, suit, pose, lift) {
      if (!actor) return;
      const dir = [Math.sin(actor.yaw), 0, Math.cos(actor.yaw)],
        across = unit(cross(up, dir));
      const role = suit === rescue.driver ? 'driver' : 'recovery',
        seed = suit === rescue.driver ? 303 : suit === rescue.crew2 ? 202 : 101;
      const feet = [actor.x, ground(actor) + lift, actor.z];
      const away = eye ? Math.hypot(feet[0] - eye[0], feet[1] - eye[1], feet[2] - eye[2]) : 10;
      if (drawCrewMember(actor, role, seed, pose, feet, across, dir, elapsed, motion, away)) return;
      const { stride, kneel, phase, action, strength } = pose;
      // Kneeling puts the left knee on the snow and the right foot in front.
      const hips = 0.79 - kneel * 0.37 + Math.abs(Math.cos(phase)) * stride * 0.035;
      const floor = [actor.x, ground(actor) + lift, actor.z],
        lean = stride * 0.07 + kneel * 0.3;
      const torso = unit(add(up, scale(dir, lean))),
        torsoForward = unit(cross(across, torso));
      const hip = add(floor, scale(up, hips)),
        body = add(hip, scale(torso, -0.79));
      draw(suit.body, body, across, torso, torsoForward);
      // Angles are measured from straight down towards the front.
      const part = (net, at, swing, out = 0) => {
        const down = unit(add(add(scale(up, -Math.cos(swing)), scale(dir, Math.sin(swing))), scale(across, out)));
        const y = scale(down, -1),
          x = unit(cross(y, dir)),
          z = unit(cross(x, y));
        draw(net, at, x, y, z);
        return down;
      };
      const time = elapsed * 0.001;
      for (const side of [-1, 1]) {
        const swing = Math.sin(phase) * side * stride,
          bend = Math.max(0, Math.cos(phase) * side) * stride * 1.5;
        const thigh = hold(swing * 0.52, side > 0 ? 1.42 : 0.05, kneel),
          shin = hold(swing * 0.52 - bend * 0.75, side > 0 ? 0.02 : -1.42, kneel);
        const joint = add(hip, scale(across, side * 0.107)),
          leg = part(suit.thigh, joint, thigh);
        part(suit.shin, add(joint, scale(leg, 0.4)), shin);
        let upper = -swing * 0.46 + kneel * 0.75,
          fore = upper + 0.18 + stride * 0.3 + kneel * 0.45,
          out = side * 0.05,
          foreOut = out;
        const raise = (a, b, c, d) => {
          upper = hold(upper, a, strength);
          fore = hold(fore, b, strength);
          out = hold(out, c, strength);
          foreOut = hold(foreOut, d, strength);
        };
        if (action === 'guide') {
          const beat = Math.sin(time * 4.6) * 0.5 + 0.5;
          raise(1.75, 2.0 + beat * 0.95, side * 0.45, side * (0.35 - beat * 0.2));
        } else if (action === 'winch')
          side > 0 ? raise(2.6, 2.95, 0.3 + Math.sin(time * 5) * 0.16, Math.cos(time * 5) * 0.28) : raise(0.55, 1.45, -0.1, 0.1);
        else if (action === 'wave' && side > 0) raise(2.35, 2.85, 0.75, 0.35 + Math.sin(time * 7.5) * 0.65);
        else if (action === 'carry' && side > 0) raise(0.35, 1.25, 0.1, -0.05);
        const shoulder = add(body, add(scale(across, side * 0.262), scale(torso, 1.43))),
          arm = part(suit.upper, shoulder, upper, out);
        part(suit.fore, add(shoulder, scale(arm, 0.245)), fore, foreOut);
      }
    }
  }
  // --- The safety fleet (task 32) --------------------------------------------------------------------------
  const WORK_PHASES = ['park', 'exit', 'walk', 'attach', 'return', 'board', 'righting', 'winch', 'secure'],
    RIG_PHASES = ['righting', 'winch', 'secure'],
    ON_SCENE = ['park', 'exit', 'walk', 'attach', 'return', 'board', 'righting', 'winch'];
  const fleetDrawn = { safety: 0, rescue: 0, parked: 0 };
  const fleetMotion = new Map(),
    truckRig = { out: 0, time: null };
  /**
   * Draws a fleet vehicle at a ground pose, its body riding its four wheels and its wheels turning with how far
   * it moved since the last frame. `still` vehicles keep the basis worked out the first time.
   */
  function drawFleetVehicle(v, key, pose, estimate, elapsed, motion, { flash = true, lamps = true, braking = false, still = false } = {}) {
    let s = fleetMotion.get(key);
    const dt = s ? (elapsed - s.time) / 1000 : 0;
    if (!s || dt < 0 || dt > 0.6 || Math.hypot(pose.x - s.x, pose.z - s.z) > 8) {
      s = { x: pose.x, z: pose.z, time: elapsed, spin: 0, basis: null };
      fleetMotion.set(key, s);
    } else if (dt > 0) {
      s.spin += ((pose.x - s.x) * Math.sin(pose.yaw) + (pose.z - s.z) * Math.cos(pose.yaw)) / v.radius;
      s.x = pose.x;
      s.z = pose.z;
      s.time = elapsed;
    }
    if (!still || !s.basis) {
      const { offset } = rallyWinch;
      const ground = p => recoveryProjection(p, estimate).height;
      const front = v.wheels[0][1],
        back = v.wheels[2][1],
        half = v.wheels[1][0];
      const direction = [Math.sin(pose.yaw), 0, Math.cos(pose.yaw)];
      const pitch = clamp((ground(offset(pose, 0, front)) - ground(offset(pose, 0, back))) / (front - back), -0.4, 0.4);
      const roll = clamp((ground(offset(pose, half, 0)) - ground(offset(pose, -half, 0))) / (2 * half), -0.3, 0.3);
      const forward = unit([direction[0], pitch, direction[2]]);
      const right = unit(cross(add(up, scale(cross(up, direction), -roll)), forward));
      const vertical = unit(cross(forward, right));
      const heights = v.wheels.map(([x, z]) => ground(offset(pose, x, z)) - right[1] * x - forward[1] * z);
      const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
      const base = [pose.x, Math.max(mean, Math.max(...heights) - 0.1) + 0.01, pose.z];
      s.basis = { base, right, vertical, forward, heights };
    }
    const { base, right, vertical, forward, heights } = s.basis;
    if (still) {
      draw(v.parked, base, right, vertical, forward);
      if (flash) draw(motion && Math.floor(elapsed * 0.0064) % 2 ? v.barB : v.barA, base, right, vertical, forward);
      return base;
    }
    draw(v.body, base, right, vertical, forward);
    const spin = s.spin;
    v.wheels.forEach(([x, z], i) => {
      const hub = add(
        add(add(base, scale(right, x)), scale(forward, z)),
        scale(vertical, v.radius + clamp(heights[i] - base[1], -0.1, 0.1))
      );
      draw(
        v.wheel,
        hub,
        right,
        add(scale(vertical, Math.cos(spin)), scale(forward, Math.sin(spin))),
        add(scale(forward, Math.cos(spin)), scale(vertical, -Math.sin(spin)))
      );
    });
    if (lamps) {
      draw(v.head, base, right, vertical, forward);
      draw(v.tail, base, right, vertical, forward);
    }
    if (braking) draw(v.brake, base, right, vertical, forward);
    // Light-bar banks flash in turn, about three times a second.
    if (flash) draw(motion && Math.floor(elapsed * 0.0064) % 2 ? v.barB : v.barA, base, right, vertical, forward);
    return base;
  }
  /** Where a fleet vehicle stands on the road: a track distance and a lane (-1…1 across the road). */
  const roadPose = (distance, lane) => {
    const pose = recoveryPose(distance, lane);
    return { ...pose, distance };
  };
  // For a crash that needs the truck, a rescue 4x4 runs ahead of the recovery truck, parks past the car and its crew stand by it with
  // an extinguisher and a first-aid bag until the car is on the truck. Everything follows from the recorded job
  // (truck position, phase and phase clock), so replays show it too and saved replays need nothing new.
  let rescueRun = null;
  function drawRescueRun(job, player, elapsed, motion) {
    peopleDrawn.rescue = fleetDrawn.rescue = 0;
    if (!job?.initial || !job.truck || ['survey', 'blocked', 'complete'].includes(job.phase)) return;
    const key = job.initialDistance ?? job.distance;
    // A car that needs the truck is a big crash: the rescue 4x4 always comes too.
    if (!rescueRun || rescueRun.key !== key) rescueRun = { key, crew: [null, null], time: elapsed, gone: 0 };
    const run = rescueRun;
    const dt = motion ? clamp((elapsed - run.time) / 1000, 0, 0.1) : 0;
    run.time = elapsed;
    const m = unitsPerMeter,
      side = recoveryProjection(job.initial, key).lane >= 0 ? -1 : 1,
      park = key + 12 * m;
    const gap = Math.hypot(job.truck.x - job.initial.x, job.truck.z - job.initial.z);
    let distance = park,
      speed = 0;
    const aboard = run.crew.every(c => !c || c.aboard);
    if (job.phase === 'dispatch' || job.phase === 'approach') {
      distance = park - Math.max(0, gap - 16) * m;
      speed = gap > 16 ? 12 : 0;
    } else if (job.phase === 'depart' || (job.phase === 'secure' && aboard && run.gone > 0)) {
      if (aboard) run.gone += dt;
      distance = park + 0.5 * 2.6 * run.gone * run.gone * m;
      speed = run.gone * 2.6;
      if (run.gone > 16) return;
    }
    const pose = roadPose(distance, side * 0.55);
    if (Math.abs(distance - player.distance) > 1700) return;
    drawFleetVehicle(fleet.rescueCar, 'rescue-run', pose, distance, elapsed, motion, { braking: speed > 0 && speed < 4 });
    fleetDrawn.rescue = 1;
    // The crew: out once parked, to the wreck's near side, back in when the car is secured.
    const parked = ON_SCENE.includes(job.phase) || (job.phase === 'secure' && !aboard);
    const wreck = job.deckCar ?? job.wreck ?? job.initial;
    const across = [Math.cos(wreck.yaw), 0, -Math.sin(wreck.yaw)];
    const near = (pose.x - wreck.x) * across[0] + (pose.z - wreck.z) * across[2] >= 0 ? 1 : -1;
    const { offset } = rallyWinch;
    const stations = [offset(wreck, near * 2.1, 0.9), offset(wreck, near * 1.9, -1.1)];
    const doors = [offset(pose, 1.15, 0.6), offset(pose, -1.15, 0.6)];
    for (let i = 0; i < 2; i++) {
      let c = run.crew[i];
      const wanted = parked && !job.deckCar ? stations[i] : doors[i];
      if (!c) {
        if (!parked) continue;
        c = run.crew[i] = { x: doors[i].x, z: doors[i].z, yaw: pose.yaw, aboard: false };
      }
      const dx = wanted.x - c.x,
        dz = wanted.z - c.z,
        far = Math.hypot(dx, dz);
      if (far > 40) {
        c.x = wanted.x;
        c.z = wanted.z;
      } else if (far > 0.05 && dt > 0) {
        const step = Math.min(far, (far > 12 ? 3 : 1.5) * dt);
        c.x += (dx / far) * step;
        c.z += (dz / far) * step;
        c.yaw = Math.atan2(dx, dz);
      } else if (parked) c.yaw = Math.atan2(wreck.x - c.x, wreck.z - c.z);
      c.aboard = !parked && far < 0.3;
      if (parked) c.aboard = false;
      if (c.aboard) continue;
      const dir = [Math.sin(c.yaw), 0, Math.cos(c.yaw)],
        feet = [c.x, recoveryProjection(c, key).height, c.z];
      const away = eye ? Math.hypot(feet[0] - eye[0], feet[1] - eye[1], feet[2] - eye[2]) : 10;
      const medicKneels = i === 1 && parked && far < 0.3;
      drawCrewMember(
        c,
        'rescue',
        404 + i * 101,
        { kneel: medicKneels ? 1 : 0, action: i ? 'firstaid' : 'extinguisher', strength: 1 },
        feet,
        unit(cross(up, dir)),
        dir,
        elapsed,
        motion,
        away
      );
    }
  }
  /** Marshal 4x4s parked behind their posts and the rescue 4x4 at the service canopy. */
  function drawParkedFleet(elapsed, motion) {
    fleetDrawn.parked = 0;
    for (const spot of landscape.parkedFleet ?? []) {
      if (!eye || Math.hypot(spot.point[0] - eye[0], spot.point[2] - eye[2]) > 190) continue;
      const pose = { x: spot.point[0], z: spot.point[2], yaw: spot.yaw };
      drawFleetVehicle(spot.kind === 'rescue' ? fleet.rescueCar : fleet.marshalCar, spot, pose, spot.distance, elapsed, motion, {
        flash: spot.kind === 'marshal',
        lamps: false,
        still: true
      });
      fleetDrawn.parked++;
    }
  }
  // The "00" safety car runs the stage just before the start: seen pulling away ahead of the grid in the pre-race shot.
  function drawSafetyCar(frame, elapsed, motion) {
    fleetDrawn.safety = 0;
    if (!(frame.intro > 0) || !frame.player) return;
    fleetDrawn.safety = 1;
    const front = Math.max(frame.player.distance, ...(frame.racers ?? []).map(r => r.distance ?? 0));
    const gone = 1 - frame.intro,
      distance = front + (12 + 110 * Math.pow(gone, 1.6)) * unitsPerMeter;
    drawFleetVehicle(fleet.safetyCar, 'safety-car', roadPose(distance, 0), distance, elapsed, motion);
  }

  // Movement of the truck and its crew comes from how the recorded positions change, so replays show it too.
  let driveState = null;
  function truckDrive(job, elapsed) {
    const pose = job.truck;
    let s = driveState;
    const dt = s ? (elapsed - s.time) / 1000 : 0;
    if (!s || dt < 0 || dt > 0.6 || Math.hypot(pose.x - s.x, pose.z - s.z) > 4)
      return (driveState = {
        time: elapsed,
        x: pose.x,
        z: pose.z,
        yaw: pose.yaw,
        speed: 0,
        spin: 0,
        steer: 0,
        dive: 0,
        lean: 0,
        braking: job.phase !== 'depart',
        people: []
      });
    if (dt < 0.0005) return s;
    const travel = (pose.x - s.x) * Math.sin(pose.yaw) + (pose.z - s.z) * Math.cos(pose.yaw),
      turned = wrapAngle(pose.yaw - s.yaw);
    const speed = travel / dt,
      change = clamp((speed - s.speed) / dt, -5, 5),
      ease = rate => 1 - Math.exp(-rate * dt);
    s.spin = wrap(s.spin + travel / 0.43, 2 * Math.PI);
    if (Math.abs(travel) > 0.0015) s.steer = hold(s.steer, clamp(Math.atan((4.2 * turned) / travel), -0.55, 0.55), ease(5));
    s.dive = hold(s.dive, clamp(change * 0.007, -0.03, 0.03), ease(4));
    s.lean = hold(s.lean, clamp(((speed * turned) / dt) * 0.012, -0.03, 0.03), ease(4));
    const slowing = Math.abs(speed) < Math.abs(s.speed) - 0.12 * dt;
    s.braking =
      (job.phase !== 'depart' && Math.abs(speed) < 0.05) ||
      (Math.abs(speed) > 0.05 && (slowing || (s.braking && Math.abs(speed) <= Math.abs(s.speed) + 0.05 * dt)));
    s.speed = hold(s.speed, speed, ease(12));
    s.time = elapsed;
    s.x = pose.x;
    s.z = pose.z;
    s.yaw = pose.yaw;
    s.dt = dt;
    return s;
  }
  function crewPose(drive, index, walked = 0, wanted = '') {
    const p = (drive.people[index] ??= { walked, stride: 0, kneel: 0, phase: 0, action: '', strength: 0, time: drive.time });
    const dt = Math.max(0, drive.time - p.time) / 1000,
      ease = rate => 1 - Math.exp(-rate * dt);
    if (dt > 0) {
      p.stride = hold(p.stride, clamp((walked - p.walked) / dt / 1.5, 0, 1), ease(9));
      p.kneel = hold(p.kneel, wanted === 'kneel' ? 1 : 0, ease(7));
      const action = wanted === 'kneel' ? '' : wanted;
      if (action && (p.strength < 0.05 || !p.action)) p.action = action;
      p.strength = hold(p.strength, action && action === p.action ? 1 : 0, ease(6));
      p.walked = walked;
      p.time = drive.time;
    }
    p.phase = walked * 4.4;
    return p;
  }

  let workshop,
    garageYaw = 0.67,
    garageRadius = 7.3,
    garageModel = -1;
  const glowOf = (air, night) => air.sun.map((v, i) => v * [0.115, 0.085, 0.055][i] * (night > 0.7 ? 0.25 : 1));
  function lighting(air, sunDir, lightOrigin = origin, heading = north, night = 0, detail = 2, cover = 0, sky = skyOff) {
    const a = sky.strength > 0 ? skies.get(sky.a) : null,
      b = sky.strength > 0 ? skies.get(sky.b) : null;
    gl.uniform1f(uniforms.Ibl, a && b ? 1 : 0);
    if (a && b) {
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_2D, a.texture);
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, b.texture);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(uniforms.EnvA, 8);
      gl.uniform1i(uniforms.EnvB, 9);
      gl.uniform1f(uniforms.EnvMix, sky.mix);
      gl.uniform2f(uniforms.EnvYaw, Math.cos(sky.yaw), Math.sin(sky.yaw));
      gl.uniform1f(uniforms.IblReflect, sky.reflect);
      gl.uniform3fv(uniforms.IblDiffuse, sky.diffuse);
      shFlat.set(sky.sh);
      gl.uniform3fv(uniforms.SH, shFlat);
    }
    gl.uniform3fv(uniforms.FogColor, air.fog);
    gl.uniform3fv(uniforms.FogGlow, glowOf(air, night));
    gl.uniform3fv(uniforms.Sun, sunDir);
    gl.uniform3fv(uniforms.SunColor, air.sun);
    gl.uniform3fv(uniforms.Ambient, air.ambient);
    gl.uniform3fv(uniforms.Bounce, air.bounce);
    gl.uniform3fv(uniforms.EnvTop, air.top);
    gl.uniform3fv(uniforms.EnvMid, air.mid);
    gl.uniform3fv(uniforms.EnvLow, air.low);
    gl.uniform1f(uniforms.Exposure, air.exposure);
    gl.uniform3fv(uniforms.Lamp, lightOrigin);
    gl.uniform3fv(uniforms.Beam, heading);
    gl.uniform1f(uniforms.Night, night);
    gl.uniform1f(uniforms.FogDensity, air.density);
    gl.uniform1f(uniforms.FogBase, air.base ?? 0);
    gl.uniform1f(uniforms.Cover, cover);
    gl.uniform1f(uniforms.Directional, detail === 0 ? 0 : 1);
    gl.uniform1f(uniforms.Interior, 0);
  }
  function drawSky(viewRight, viewUp, viewForward, lensX, lensY, sunDir, air, night, seconds) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.useProgram(skyProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.disableVertexAttribArray(positions);
    gl.disableVertexAttribArray(colors);
    gl.enableVertexAttribArray(skyLoc.pos);
    gl.vertexAttribPointer(skyLoc.pos, 2, gl.FLOAT, false, 8, 0);
    gl.uniform3fv(skyLoc.right, viewRight);
    gl.uniform3fv(skyLoc.up, viewUp);
    gl.uniform3fv(skyLoc.forward, viewForward);
    gl.uniform3fv(skyLoc.sun, sunDir);
    gl.uniform2f(skyLoc.lens, lensX, lensY);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(skyLoc.noise, 7);
    gl.uniform1f(skyLoc.time, seconds % 4000);
    gl.uniform1f(skyLoc.overcast, air.overcast);
    gl.uniform3fv(skyLoc.glow, glowOf(air, night));
    const brightest = Math.max(...air.sun, 0.001);
    gl.uniform3fv(
      skyLoc.tint,
      air.sun.map(v => v / brightest)
    );
    gl.uniform1f(skyLoc.hdri, fx.hdri ? 1 : 0);
    gl.uniform1f(skyLoc.night, night);
    gl.uniform3fv(skyLoc.top, air.top);
    gl.uniform3fv(skyLoc.mid, air.mid);
    gl.uniform3fv(skyLoc.bot, air.low);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(skyLoc.pos);
    gl.useProgram(program);
    gl.enableVertexAttribArray(positions);
    gl.enableVertexAttribArray(colors);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  let lastShadowMat = identityLight,
    lastShadowTime = -Infinity,
    lastShadowCourse = null;
  function renderShadowMap(focus, sunDir, visible, vehicle, o, bodyOrigin, bodyRight, bodyUp, bodyForward, now, budget, wind) {
    if (!shadowReady || !fx.shadows || o.shadow === 0) return identityLight;
    const wanted = Math.min(renderLimit, [512, 1024, 2048][o.shadowMap ?? 1]);
    if (wanted !== shadowSize) {
      shadowSize = wanted;
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, wanted, wanted, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, shadowDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, wanted, wanted);
      lastShadowTime = -Infinity;
    }
    if (lastShadowCourse === course && now >= lastShadowTime && now - lastShadowTime < (budget > 0.8 ? 0 : 30)) return lastShadowMat;
    lastShadowTime = now;
    lastShadowCourse = course;
    const reach = o.shadow === 2 ? 48 : 42;
    const mat = buildLightMatrix(focus, sunDir, reach, 100);
    lastShadowMat = mat;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.viewport(0, 0, shadowSize, shadowSize);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(shadowProgram);
    gl.uniformMatrix4fv(shadowLoc.lightMatrix, false, mat);
    gl.disableVertexAttribArray(positions);
    gl.disableVertexAttribArray(colors);
    gl.enableVertexAttribArray(shadowLoc.pos);
    function sDraw(net, pos, r, u, f) {
      gl.uniform3fv(shadowLoc.origin, pos);
      gl.uniform3fv(shadowLoc.right, r);
      gl.uniform3fv(shadowLoc.up, u);
      gl.uniform3fv(shadowLoc.forward, f);
      gl.bindBuffer(gl.ARRAY_BUFFER, net.buffer);
      gl.vertexAttribPointer(shadowLoc.pos, 3, gl.FLOAT, false, 24, 0);
      gl.drawArrays(gl.TRIANGLES, 0, net.count);
    }
    for (const chunk of landscape.chunks) {
      const dx = chunk.x - focus[0],
        dz = chunk.z - focus[2];
      if (dx * dx + dz * dz > (reach + 14 + chunk.radius) ** 2) continue;
      sDraw(chunk.net, origin, east, up, north);
    }
    for (const pose of visible) {
      if (Math.hypot(pose.position[0] - focus[0], pose.position[2] - focus[2]) > reach + 8) continue;
      if (pose.car.id === 0 && vehicle) {
        sDraw(vehicle.simple, bodyOrigin, bodyRight, bodyUp, bodyForward);
      } else {
        sDraw(lod[pose.car.livery], pose.position, pose.right, pose.row.up, pose.forward);
      }
    }
    gl.disableVertexAttribArray(shadowLoc.pos);
    forest.shadow(mat, focus, reach + 16, wind);
    gl.useProgram(program);
    gl.enableVertexAttribArray(positions);
    gl.enableVertexAttribArray(colors);
    resume();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.activeTexture(gl.TEXTURE0);
    return mat;
  }

  let iceReflTime = -Infinity;
  function renderIceReflection(eye, viewRight, viewUp, viewForward, lensX, lensY, planeY, sunDir, air, night, now, o, visible, trees) {
    if (!iceReflReady || !fx.reflection) return false;
    if (now >= iceReflTime && now - iceReflTime < (o.world === 1 ? 48 : 0)) return true;
    iceReflTime = now;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, iceReflFbo);
    gl.viewport(0, 0, iceReflW, iceReflH);
    gl.clearColor(...air.fog, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const mirEye = [eye[0], 2 * planeY - eye[1], eye[2]];
    const mirFwd = [viewForward[0], -viewForward[1], viewForward[2]];
    const mirRight = [viewRight[0], -viewRight[1], viewRight[2]];
    const mirUp = [viewUp[0], -viewUp[1], viewUp[2]];
    drawSky(mirRight, mirUp, mirFwd, lensX, lensY, sunDir, air, night, now * 0.001);
    lighting(air, sunDir, origin, north, night, o.world, 0, frameSky);
    gl.uniform3fv(uniforms.Eye, mirEye);
    gl.uniform3fv(uniforms.ViewRight, mirRight);
    gl.uniform3fv(uniforms.ViewUp, mirUp);
    gl.uniform3fv(uniforms.ViewForward, mirFwd);
    gl.uniform2f(uniforms.Lens, lensX, lensY);
    gl.uniform2f(uniforms.Shift, 0, 0);
    gl.uniform1f(uniforms.Clip, 0.4);
    gl.uniform2f(uniforms.Oblique, planeY + 0.02, 1);
    gl.uniform1f(uniforms.LampStrength, 0);
    for (const name of ['FxReflection', 'FxShadows', 'FxRoughness', 'FxAO', 'FxSSS', 'HasIceRefl']) gl.uniform1f(uniforms[name], 0);
    gl.uniform1f(uniforms.FxHdri, fx.hdri ? 1 : 0);
    gl.uniform1f(uniforms.FxNoise, fx.noise ? 0.66 : 0);
    gl.uniform1f(uniforms.FxNormals, 0);
    gl.uniform1i(uniforms.Ground, 0);
    gl.uniform1i(uniforms.Snow, 0);
    gl.uniform1i(uniforms.Track, 0);
    const slope = lensX > 0 ? 1 / lensX : 1;
    const seen = (chunk, range) => {
      const dx = chunk.x - eye[0],
        dz = chunk.z - eye[2],
        ahead = dx * viewForward[0] + dz * viewForward[2];
      return (
        ahead > -chunk.radius &&
        ahead < range + chunk.radius &&
        Math.abs(dx * viewRight[0] + dz * viewRight[2]) < Math.max(0, ahead) * slope * 1.15 + chunk.radius * 1.5
      );
    };
    for (const chunk of terrainMeshes) if (seen(chunk, 900)) draw(chunk.net, origin, east, up, north);
    for (const chunk of landscape.chunks) if (seen(chunk, o.world > 1 ? 170 : 90)) draw(chunk.net, origin, east, up, north);
    gl.uniform1f(uniforms.CarPass, 1);
    for (const pose of visible)
      if (Math.abs(pose.position[1] - planeY) < 8) draw(lod[pose.car.livery ?? 0], pose.position, pose.right, pose.row.up, pose.forward);
    gl.uniform1f(uniforms.CarPass, 0);
    drawForest(
      {
        eye: mirEye,
        right: mirRight,
        up: mirUp,
        forward: mirFwd,
        lens: [lensX, lensY],
        clip: 0.4,
        oblique: [planeY + 0.02, 1],
        near: 0,
        middle: 34,
        range: 260
      },
      { ...trees, uShadows: 0, uLampStrength: 0 }
    );
    gl.uniform2f(uniforms.Oblique, 0, 0);
    gl.uniform1f(uniforms.FxReflection, 1);
    return true;
  }

  let drawing = 0,
    drawn = 0;
  const eyeKept = [0, 0, 0],
    aimKept = [0, 0, 0],
    keep = (store, v) => {
      store[0] = v[0];
      store[1] = v[1];
      store[2] = v[2];
      return store;
    };
  function render(frame) {
    used = rowsUsed = 0;
    models.nextFrame();
    pooling = true;
    try {
      return drawFrame(frame);
    } finally {
      pooling = false;
      drawn = drawing;
      drawing = 0;
      if (eye) eye = keep(eyeKept, eye);
      if (viewAim) viewAim = keep(aimKept, viewAim);
    }
  }
  function drawFrame(frame) {
    const {
      player,
      racers,
      recovery,
      state,
      motion,
      width,
      height,
      dt,
      elapsed,
      camera = { mode: 'chase', x: 0, y: 0 },
      steering = 0
    } = frame;
    if (!width || !height) return false;
    const { options: o, now, day, conditions, studio } = frame;
    if (frame.cameraCut) {
      lastShadowTime = iceReflTime = mirrorTime = -Infinity;
      effects.reset();
    }
    gl.useProgram(program);
    gl.uniform1i(uniforms.Materials, 6);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, materialsTex);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, noiseTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(uniforms.Noise, 7);
    gl.vertexAttrib3f(roadAttribute, 0, 0, -1);
    gl.vertexAttrib3f(normalAttribute, 0, 0, 0);
    // Track tiles are 10.24 m. Whole repeats close the loop without a seam.
    gl.uniform1f(uniforms.CourseMeters, Math.round(course.meters / 10.24));
    gl.uniform1f(uniforms.RoadWidth, course.width(0));
    gl.uniform2f(uniforms.Oblique, 0, 0);
    gl.uniform2f(uniforms.Coating, 0, 0);
    const special = studio && ['free', 'trackside', 'low'].includes(studio.view);
    const photo = studio?.mode === 'photo' ? studio.rig : null;
    if (state === 'countdown') prepareModels(player, racers);
    const vehicle = selectedMesh(player.vehicle);
    if (frame.garage) return renderWorkshop(frame, vehicle);
    const [sx, sy, sz] = player.spec?.size ?? [1, 1, 1];
    const suspension = (player.spec?.suspension ?? 1) * (1 - (player.damage?.suspension ?? 0) * 0.34);
    const menu = state === 'menu';
    const playerRow = track(player.distance);
    const playerPosition = surface(playerRow, player.x * 5, roadHeight(player.x * 5, player.distance));
    const speed = clamp(Math.abs(player.speed) / 235, 0, 1);
    const watchRecovery = !frame.showcase && player.crashed && recovery?.target === player && !recovery.condensed;
    const requested = studio
      ? special
        ? 'chase'
        : studio.view
      : state === 'menu' || frame.intro > 0 || (player.crashed && !camera.recoveryView)
        ? 'chase'
        : camera.mode;
    const reset = (player.recoveryStamp ?? 0) !== previousReset;
    const newRun = player !== previousPlayer;
    let cut = frame.cameraCut || !eye || newRun || Math.abs(player.distance - previousDistance) > 350 || reset;
    if (requested !== activeMode) {
      if (!motion || cut || (chaseView(requested) && chaseView(activeMode))) activeMode = requested;
      else {
        // Exterior/interior crossings dissolve through a short fade, so the
        // moving eye never travels through the dashboard or car body.
        veil = Math.min(1, veil + dt / 0.135);
        if (veil === 1) {
          activeMode = requested;
          cut = true;
        }
      }
    } else {
      veil = Math.max(0, veil - dt / 0.24);
    }
    if (!motion || newRun) veil = 0;
    else if (reset) veil = Math.max(veil, 0.78);
    const mode = activeMode;
    const interior = mode === 'cockpit' || mode === 'passenger';
    const playerYaw = (player.yaw * Math.PI) / 180;
    const carForward = unit(add(scale(playerRow.forward, Math.cos(playerYaw)), scale(playerRow.right, Math.sin(playerYaw))));
    const carRight = unit(cross(playerRow.up, carForward));
    const liveMotion = motion && o.shake && state !== 'menu' ? (o.shakeStrength ?? 100) / 100 : 0;
    const hit = player.impactVisual ?? 0;
    const jolt = liveMotion * Math.max(hit, Math.min(1.6, (frame.shake ?? 0) / 8.5));
    const push = !player.crashed ? liveMotion * (player.longitudinal ?? 0) : 0;
    const corner = !player.crashed ? liveMotion * (player.lateral ?? 0) : 0;
    const slide = !player.crashed ? liveMotion * (player.slip ?? 0) : 0;
    const vibration =
      liveMotion *
      ((!player.crashed ? Math.sin(player.distance * 0.098) * (0.012 + 0.035 * speed * speed) : 0) +
        Math.sin(elapsed * 0.075) * jolt * 0.11);
    const loadPitch = (player.loadPitch ?? 0) + (player.crashed ? 0 : (player.pitch ?? 0));
    const bodyForward = unit(add(carForward, scale(playerRow.up, loadPitch + (Math.sin(elapsed * 0.091) * jolt * 0.04) / suspension)));
    const physicalRoll = player.crashed ? 0 : (player.roll ?? 0);
    const stableUp = unit(
      cross(bodyForward, add(carRight, scale(playerRow.up, physicalRoll + (Math.cos(elapsed * 0.083) * jolt * 0.05) / suspension)))
    );
    const tilt = player.rollTilt ?? (player.rollover ?? 0) * 1.38;
    const bodyUp = unit(add(scale(stableUp, Math.cos(tilt)), scale(carRight, Math.sin(tilt))));
    const bodyRight = unit(cross(bodyUp, bodyForward));
    const bodyOrigin = add(
      playerPosition,
      scale(
        playerRow.up,
        (player.crashed ? 0 : (player.heave ?? 0)) + vibration * 0.28 + Math.abs(Math.sin(tilt)) * 0.75 + (player.loadLift ?? 0)
      )
    );
    const local = (x, y, z) => add(add(add(bodyOrigin, scale(bodyRight, x * sx)), scale(bodyUp, y * sy)), scale(bodyForward, z * sz));
    const easing = cut || !motion ? 1 : 1 - Math.exp(-12 * dt);
    headYaw = hold(headYaw, clamp(camera.x, -1, 1) * 0.92, easing);
    headPitch = hold(headPitch, clamp(camera.y, -1, 1) * 0.45, easing);
    const sway = motion && !menu ? (frame.options?.headMotion ?? 50) / 100 : 0;
    const swayRate = 1 - Math.exp(-5 * dt);
    headSway[0] = hold(headSway[0], -(player.lateral ?? 0) * 0.035 * sway, swayRate);
    headSway[1] = hold(headSway[1], clamp(-(player.heave ?? 0) * 0.12, -0.02, 0.02) * sway, swayRate);
    headSway[2] = hold(headSway[2], -(player.longitudinal ?? 0) * 0.03 * sway, swayRate);
    wheelAngle = hold(wheelAngle, player.crashed ? 0 : -steering * 1.12, easing);
    // Chase distance in metres from the middle of the car: Near, Normal or Far. Tall screens step back so the car still fits.
    const chaseSetting = o.chaseDistance ?? 1,
      portrait = Math.max(1, (0.95 * height) / width);
    const viewBack = (5.3 + (sz - 1) * 2.2 + speed + [-1, 0, 2][chaseSetting]) * portrait;
    const hFwd = horizontal(carForward),
      hRight = unit(cross(up, hFwd));
    const viewHeight = (1.8 + 0.3 * sy + [-0.08, 0, 0.38][chaseSetting]) * (1 + (portrait - 1) * 0.3);
    const truckPose = watchRecovery ? recovery.truck : null;
    const departingNow = watchRecovery && recovery.phase === 'depart' && recovery.initial;
    const anchorRow = departingNow ? track(recovery.initialDistance ?? player.distance) : playerRow;
    const anchorPark = departingNow && recovery.plan?.park;
    const focusPoint = departingNow
      ? anchorPark
        ? [(recovery.initial.x + anchorPark.x) * 0.5, anchorRow.point[1] + 1.35, (recovery.initial.z + anchorPark.z) * 0.5]
        : [recovery.initial.x, anchorRow.point[1] + 1.35, recovery.initial.z]
      : truckPose
        ? [(playerPosition[0] + truckPose.x) * 0.5, playerPosition[1] + 1.35, (playerPosition[2] + truckPose.z) * 0.5]
        : add(playerPosition, [0, 1.35, 0]);
    const sideStep = player.x > 0 ? -1 : 1;
    const truckLine =
      truckPose && !departingNow
        ? horizontal(unit(subtract([truckPose.x, 0, truckPose.z], [playerPosition[0], 0, playerPosition[2]])))
        : anchorRow.forward;
    const crossTruck = unit(cross(up, truckLine));
    const viewSide = dot(crossTruck, anchorRow.right) * sideStep < 0 ? -1 : 1;
    const rescueEye = add(add(focusPoint, scale(crossTruck, viewSide * 14)), add(scale(truckLine, -3.6), [0, 8.5, 0]));
    const following = chaseView(mode) && !special && !menu && !watchRecovery && !(frame.intro > 0 && motion);
    const chase = following
      ? followCar({
          position: playerPosition,
          forward: hFwd,
          slip: player.crashed ? 0 : (player.slip ?? 0),
          back: viewBack,
          height: viewHeight,
          aim: chaseSetting ? 0.95 : -0.2,
          dt,
          snap: cut || !motion || !chaseLive,
          distance: player.distance,
          lane: player.x
        })
      : null;
    chaseLive = following;
    const orbit = 0.68 + (motion ? 0.085 * Math.sin(now * 0.00026) : 0);
    const radius = 6.45 * Math.max(1, (1.69 * height) / width);
    let target =
      frame.intro > 0 && motion
        ? local(5 * frame.intro, viewHeight + 6 * frame.intro, -viewBack - 11.5 * frame.intro)
        : menu
          ? local(radius * Math.sin(orbit), 1.93, radius * Math.cos(orbit))
          : mode === 'hood'
            ? local(0, 1.43, 0.98 - push * 0.055)
            : mode === 'cockpit'
              ? local(
                  -0.39 + headYaw * 0.055 + headSway[0],
                  1.335 + (frame.options?.seatHeight ?? 0) / 100 + headPitch * 0.03 + headSway[1],
                  -0.495 + (frame.options?.seatForward ?? 0) / 100 + headSway[2]
                )
              : mode === 'passenger'
                ? local(0.424, 1.38, -0.66)
                : watchRecovery
                  ? rescueEye
                  : following
                    ? chase.eye
                    : add(playerPosition, add(scale(hFwd, -viewBack), [0, viewHeight, 0]));
    let cinemaFocus;
    // The title screen: a slow flight down the course, away from the parked car.
    if (frame.flyby != null) {
      const t = frame.flyby,
        d = wrap(trackLength * 0.05 + t * 8.5 * unitsPerMeter, trackLength),
        row = track(d);
      target = surface(row, Math.sin(t * 0.09) * 4.5, 4.2 + 1.3 * Math.sin(t * 0.05));
      target[1] = Math.max(target[1], snowHeight(target, d) + 2.6);
      const ahead = track(d + 30 * unitsPerMeter);
      cinemaFocus = surface(ahead, Math.sin(t * 0.09 + 0.6) * 1.5, 1.0);
    } else if (special) {
      const anchor = studio.view === 'trackside' ? track(studio.anchor) : playerRow;
      const side = anchor.bend < 0 ? -1 : 1;
      const rig = studio.rig;
      cinemaFocus = add(playerPosition, [0, 1.05, 0]);
      if (studio.view === 'trackside') target = surface(anchor, side * (course.width(studio.anchor) + 2.2), 2.9);
      else if (studio.view === 'low') target = local(-2.5, 0.62, -4.7);
      else {
        cinemaFocus = add(add(cinemaFocus, scale(hRight, rig.shift)), add(scale(hFwd, rig.advance), [0, rig.height, 0]));
        const orbit = add(scale(hFwd, -Math.cos(rig.yaw)), scale(hRight, Math.sin(rig.yaw)));
        target = add(add(cinemaFocus, scale(orbit, Math.cos(rig.pitch) * rig.distance)), [0, Math.sin(rig.pitch) * rig.distance, 0]);
      }
      const estimate = studio.view === 'trackside' ? studio.anchor : player.distance;
      const low = snowHeight(target, estimate) + 0.55;
      target[1] = Math.max(low, target[1]);
      if (Math.hypot(target[0] - playerPosition[0], target[2] - playerPosition[2]) < 2.8 && target[1] < playerPosition[1] + 2.45)
        target[1] = playerPosition[1] + 2.45;
      const hit = timberlinePhysics.sweepObstacle(
        [cinemaFocus[0], cinemaFocus[2]],
        [target[0], target[2]],
        landscape.nearby(target[0], target[2], 2),
        0.55
      );
      if (hit) {
        const clearance = hit.type === 'tree' ? 10 : 5.6;
        target[1] = Math.max(target[1], low + clearance);
      }
    }
    eye = menu || following || special || !chaseView(mode) || cut || !motion ? target : blend(eye, target, 1 - Math.exp(-9 * dt));
    if (chaseView(mode) && !special && !following) {
      const offset = subtract(eye, target);
      const lag = Math.hypot(...offset);
      if (!menu && lag > 3.0) eye = add(target, scale(offset, 3.0 / lag));
      if (!menu && !watchRecovery) {
        const from = add(playerPosition, [0, 1.48, 0]);
        const delta = subtract(eye, from);
        const hit = timberlinePhysics.sweepObstacle([from[0], from[2]], [eye[0], eye[2]], landscape.nearby(eye[0], eye[2]), 0.48);
        if (hit) {
          const t = Math.max(0, hit.t - 0.04);
          eye = add(add(from, scale(delta, t)), [0, (1 - t) * 1.75, 0]);
        }
      }
      eye[1] = Math.max(eye[1], snowHeight(eye, player.distance - viewBack * unitsPerMeter) + 0.7);
    }
    previousDistance = player.distance;
    previousPlayer = player;
    previousReset = player.recoveryStamp ?? 0;
    const focus =
      cinemaFocus ??
      (frame.intro > 0 && motion
        ? // The shot opens on the "00" safety car pulling away up the stage, then settles on the grid.
          local(0, 0.95, 8 + 3 * frame.intro + 24 * smooth01((frame.intro - 0.55) / 0.45))
        : menu
          ? local(0, 0.89, 0)
          : watchRecovery
            ? focusPoint
            : (chase?.focus ?? add(playerPosition, add(scale(hFwd, 8), [0, 0.95, 0]))));
    // Hood turns 10 degrees to each side and 5 up or down, the cockpit 90 and 20.
    const turned = headYaw / 0.92,
      raised = headPitch / 0.45;
    const lookYaw = mode === 'passenger' ? -0.39 : turned * (mode === 'hood' ? 0.1745 : 1.571);
    const lookPitch = mode === 'passenger' ? -0.15 : raised * (mode === 'hood' ? 0.0873 : 0.349) - (mode === 'hood' ? 0.075 : 0.115);
    const forwardLook = add(scale(bodyForward, Math.cos(lookYaw)), scale(bodyRight, Math.sin(lookYaw)));
    const aim =
      interior || mode === 'hood'
        ? unit(add(scale(forwardLook, Math.cos(lookPitch)), scale(bodyUp, Math.sin(lookPitch))))
        : unit(subtract(focus, eye));
    viewAim =
      !viewAim || cut || !motion || !chaseView(mode) || following || special ? aim : unit(blend(viewAim, aim, 1 - Math.exp(-13 * dt)));
    const viewForward = viewAim;
    const shakeRoll = jolt * Math.sin(elapsed * 0.13) * 0.055;
    const roll = clamp(corner * (following ? 0.012 : 0.021) - slide * (following ? 0.022 : 0.047) + shakeRoll, -0.11, 0.11);
    let viewRight = unit(cross(add(chaseView(mode) ? up : bodyUp, scale(carRight, roll)), viewForward));
    let viewUp = unit(cross(viewForward, viewRight));
    if (photo?.roll) {
      viewRight = add(scale(viewRight, Math.cos(photo.roll)), scale(viewUp, Math.sin(photo.roll)));
      viewUp = unit(cross(viewForward, viewRight));
    }
    // Apply punchy camera shock offset on collisions across every camera angle.
    if (jolt > 0.02) {
      eye = add(
        eye,
        add(
          scale(viewRight, Math.sin(elapsed * 0.11) * jolt * (interior ? 0.019 : 0.24)),
          scale(viewUp, Math.cos(elapsed * 0.14) * jolt * (interior ? 0.015 : 0.18))
        )
      );
    }
    const fov =
      frame.flyby != null
        ? 54
        : (photo?.fov ??
          (studio?.view === 'trackside'
            ? clamp((Math.atan(3.4 / Math.max(1, Math.hypot(...subtract(playerPosition, eye)))) * 360) / Math.PI, 15, 41)
            : studio?.view === 'low'
              ? 62
              : menu
                ? 43
                : { cockpit: frame.options?.cockpitFov ?? 72, passenger: 70, hood: 61, close: 57, chase: 57 }[mode]));
    const fovTarget = fov + (motion && !menu && !player.crashed ? speed * speed * (chaseView(mode) ? 5.5 : 3.5) : 0);
    cameraFov = cut || !motion ? fovTarget : hold(cameraFov, fovTarget, 1 - Math.exp(-6 * dt));
    const zoom = 1 / Math.tan((cameraFov * Math.PI) / 360);
    const toPlayer = subtract(playerPosition, eye);
    const depth = Math.max(0.3, dot(toPlayer, viewForward));
    playerScreen = chaseView(mode)
      ? {
          x: width / 2 + (dot(toPlayer, viewRight) * zoom * height) / (2 * depth),
          y: height / 2 - (dot(toPlayer, viewUp) * zoom * height) / (2 * depth),
          spread: (0.94 * zoom * height) / (2 * depth)
        }
      : null;
    const pixels = Math.min(
      renderLimit / Math.max(width, height),
      frame.captureScale ?? ((Math.min(window.devicePixelRatio || 1, 1.75) * o.res) / 100) * (frame.renderScale ?? 1)
    );
    const w = Math.max(1, Math.round(width * pixels)),
      h = Math.max(1, Math.round(height * pixels));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const fraction = wrap(player.distance, trackLength) / trackLength;
    const tunnel = course.kind === 'ridge' && fraction > 0.373 && fraction < 0.44 ? 1 : 0;
    const lampMode = Math.max(
      day.name === 'Night' ? 1 : day.name === 'Blue twilight' ? 0.66 : 0.14,
      tunnel * 0.73,
      Math.min(0.78, conditions.fog * 32)
    );
    const beam = lampMode;
    gl.uniform2f(uniforms.LampHealth, 1 - (player.damage?.lampLeft ?? 0) * 0.92, 1 - (player.damage?.lampRight ?? 0) * 0.92);
    // Build visible cars list early so shadow map & contact AO use all cars.
    const visible = [
      ...(menu ? [] : racers.filter(car => !car.retired && !car.finished && car.eliminatedAt == null)),
      ...(!player.retired ? [player] : [])
    ]
      .filter(
        car => car === player || Math.abs(wrap(car.distance - player.distance + trackLength / 2, trackLength) - trackLength / 2) < 1700
      )
      .map(car => {
        const row = track(car.distance);
        const lane = car === player ? car.x : car.lane;
        const yaw = car === player && state === 'menu' ? 0 : (car.yaw ?? 0);
        const angle = (yaw * Math.PI) / 180;
        const right = unit(add(scale(row.right, Math.cos(angle)), scale(row.forward, -Math.sin(angle))));
        const forward = unit(add(scale(row.forward, Math.cos(angle)), scale(row.right, Math.sin(angle))));
        return { car, row, position: surface(row, lane * 5, roadHeight(lane * 5, car.distance)), right, forward };
      });
    // Fixed world-space sunset sun direction (stays locked in the sky when steering!).
    const nightFlag = day.name === 'Night' ? 1 : day.name === 'Blue twilight' ? 0.46 : 0;
    gl.uniform1i(uniforms.StreetCount, 0);
    const sunDir = unit(day.sun);
    const air = geometry.atmosphere(day, conditions, tunnel);
    air.base = playerPosition[1] + 6;
    // Worked out again only when the time of day, the weather (in 1% steps), the preset or the loaded skies change.
    const skyKey =
      day.name + '|' + Math.round(overcastAmount(conditions) * 100) + '|' + (o.detail ?? 2) + '|' + Boolean(tunnel) + '|' + skies.size;
    if (skyKey !== frameSkyKey) {
      frameSkyKey = skyKey;
      frameSky = skyLighting(day, conditions, skies, air, sunDir, { detail: o.detail ?? 2, night: nightFlag, tunnel: Boolean(tunnel) });
    }
    const budget = frame.renderScale ?? 1;
    const windClock = [(elapsed * 0.001) % 125, motion ? Math.min(0.3, 0.012 + conditions.wind * 0.019) : 0];
    const shadowFocus = add(
      playerPosition,
      scale(horizontal(chaseView(mode) || special ? viewForward : carForward), special ? 0 : o.shadow === 2 ? 27 : 21)
    );
    const lightMat = renderShadowMap(
      shadowFocus,
      sunDir,
      visible,
      vehicle,
      o,
      bodyOrigin,
      bodyRight,
      bodyUp,
      bodyForward,
      now,
      budget,
      windClock
    );
    const street =
      nightFlag > 0.25
        ? landscape.lamps
            .map(point => ({ point, distance: Math.hypot(point[0] - eye[0], point[2] - eye[2]) }))
            .filter(lamp => lamp.distance < 80)
            .sort((a, b) => a.distance - b.distance)
            .slice(0, 3)
        : [];
    const lampOrigin = local(0, 0.68, 2.07),
      lampHealth = [1 - (player.damage?.lampLeft ?? 0) * 0.92, 1 - (player.damage?.lampRight ?? 0) * 0.92];
    const trees = {
      uSunDir: sunDir,
      uSunColor: air.sun,
      uAmbient: air.ambient,
      uBounce: air.bounce,
      uFogColor: air.fog,
      uFogGlow: glowOf(air, nightFlag),
      uLamp: lampOrigin,
      uBeam: carForward,
      uFogDensity: air.density,
      uFogBase: air.base,
      uSnowLoad: clamp(0.34 + (conditions.cover ?? 0.2) * 0.85 + (course.kind === 'ice' ? 0.15 : 0), 0, 1),
      uExposure: air.exposure,
      uShadows: fx.shadows && shadowReady && o.shadow > 0 && o.world > 0 ? 1 : 0,
      uShadowTexel: 1 / shadowSize,
      uAO: fx.ao && o.world > 0 ? 1 : 0,
      uSSS: fx.sss ? 1 : 0,
      uHdri: fx.hdri ? 1 : 0,
      uNoise: fx.noise && o.world > 0 ? 1 : 0,
      uNormals: fx.normals && o.world > 0 ? 1 : 0,
      uLampStrength: beam,
      uBeamReach: o.highBeam ? 112 : 56,
      uLampHealth: lampHealth,
      uWindClock: windClock,
      uLightMatrix: lightMat,
      street: street.flatMap(lamp => lamp.point)
    };
    const iceNearby =
      frame.testSurface === 'ice' ||
      course.kind === 'ice' ||
      course.bridgeAt(player.distance) ||
      course.surface(player.distance, 0) === 'ice' ||
      course.surface(player.distance + 40 * unitsPerMeter, 0) === 'ice';
    const hasIceRefl =
      !menu &&
      fx.reflection &&
      o.world > 0 &&
      budget > (o.world === 1 ? 0.79 : 0.65) &&
      iceNearby &&
      renderIceReflection(
        eye,
        viewRight,
        viewUp,
        viewForward,
        zoom / (w / h),
        zoom,
        playerPosition[1],
        sunDir,
        air,
        nightFlag,
        now,
        o,
        visible,
        trees
      );
    const volumetric = fx.volumetric && o.world > 0 && budget > 0.67;
    const blur = fx.motionBlur && motion && o.world > 0 && budget > 0.74;
    // Use the single-sample scene target while racing. The display pass is cheaper than multisampling the full landscape.
    const usePost = !menu && (!softwareRenderer || Boolean(studio)) && ensureSceneFbo(w, h, Boolean(photoDepthSupport));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (usePost) gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(uniforms.Oblique, 0, 0);
    const viewShift = [menu && width > 700 ? 0.355 : 0, menu ? (width > 700 ? -0.104 : 0.42) : watchRecovery ? -0.08 : 0];
    drawSky(viewRight, viewUp, viewForward, zoom / (w / h), zoom, sunDir, air, nightFlag, elapsed * 0.001);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    lighting(air, sunDir, lampOrigin, carForward, nightFlag, o.world, conditions.cover ?? 0, frameSky);
    const drift = motion ? clamp((conditions.wind - 3) / 11, 0, 1) : 0;
    gl.uniform3f(uniforms.Drift, (elapsed * 0.001 * (0.06 + conditions.wind * 0.03)) % 512, (elapsed * 0.001 * 0.11) % 512, drift);
    gl.uniform1f(uniforms.LampStrength, beam);
    gl.uniform1f(uniforms.BeamReach, o.highBeam ? 112 : 56);
    gl.uniform1i(uniforms.StreetCount, street.length);
    if (street.length)
      gl.uniform3fv(
        streetLoc,
        street.flatMap(lamp => lamp.point)
      );
    gl.uniform1f(uniforms.ShadowTexel, 1 / shadowSize);
    gl.uniform1f(uniforms.TestSurface, rallyWeather.materials.indexOf(frame.testSurface));
    gl.uniform1f(uniforms.SnowPack, frame.testSurface ? 0 : frame.roadState.cover);
    gl.uniform1i(uniforms.RoadData, 4);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, roadTexture);
    if (uploadedRoad !== frame.roadState || (roadRevision !== frame.roadState.revision && now - roadUploadAt > 95)) {
      uploadedRoad = frame.roadState;
      roadRevision = uploadedRoad.revision;
      roadUploadAt = now;
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, uploadedRoad.width, uploadedRoad.lanes, gl.LUMINANCE, gl.UNSIGNED_BYTE, uploadedRoad.pixels);
    }
    gl.uniform3fv(uniforms.Sun, sunDir);
    gl.uniformMatrix4fv(uniforms.LightMatrix, false, lightMat);
    gl.uniform2f(uniforms.Resolution, w, h);
    gl.uniform1f(uniforms.FxNoise, fx.noise ? (o.world === 0 ? 0 : o.world === 1 ? 0.66 : 1) : 0);
    gl.uniform1f(uniforms.FxNormals, fx.normals && o.world > 0 ? 1 : 0);
    gl.uniform1f(uniforms.FxRoughness, fx.roughness ? 1 : 0);
    gl.uniform1f(uniforms.FxAO, fx.ao && o.world > 0 ? 1 : 0);
    gl.uniform1f(uniforms.FxHdri, fx.hdri ? 1 : 0);
    gl.uniform1f(uniforms.FxShadows, fx.shadows && shadowReady && o.shadow > 0 ? (o.shadow === 1 ? 0.65 : 1) : 0);
    gl.uniform1f(uniforms.FxReflection, fx.reflection ? 1 : 0);
    gl.uniform1f(uniforms.FxSSS, fx.sss ? 1 : 0);
    gl.uniform1f(uniforms.CarPass, 0);
    gl.uniform1f(uniforms.HasIceRefl, hasIceRefl ? 1 : 0);
    gl.uniform1i(uniforms.SnowNormal, 1);
    gl.uniform1i(uniforms.RoadNormal, 2);
    gl.uniform1i(uniforms.ShadowMap, 3);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, snowNormalTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, roadNormalTex);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.activeTexture(gl.TEXTURE0);
    // Upload visible car transforms for grounded body + 4-tire contact AO shadows.
    const carCount = Math.min(6, visible.length);
    const cPos = new Float32Array(18),
      cFwd = new Float32Array(18),
      cRight = new Float32Array(18);
    for (let i = 0; i < carCount; i++) {
      const vp = visible[i];
      cPos.set(vp.position, i * 3);
      cFwd.set(vp.forward, i * 3);
      cRight.set(vp.right, i * 3);
    }
    gl.uniform1i(uniforms.CarCount, carCount);
    gl.uniform3fv(carPosLoc, cPos);
    gl.uniform3fv(carFwdLoc, cFwd);
    gl.uniform3fv(carRightLoc, cRight);
    gl.uniform3fv(uniforms.Eye, eye);
    gl.uniform3fv(uniforms.ViewRight, viewRight);
    gl.uniform3fv(uniforms.ViewUp, viewUp);
    gl.uniform3fv(uniforms.ViewForward, viewForward);
    gl.uniform2f(uniforms.Shift, ...viewShift);
    gl.uniform2f(uniforms.Lens, zoom / (w / h), zoom);
    gl.uniform1f(uniforms.Clip, interior ? 0.17 : 0.601);
    gl.uniform1i(uniforms.Snow, 0);
    gl.uniform1i(uniforms.Track, 0);
    function drawChunks(chunks, range) {
      for (const chunk of chunks) {
        const dx = chunk.x - eye[0],
          dz = chunk.z - eye[2];
        const depth = dx * viewForward[0] + dz * viewForward[2];
        if (depth < -chunk.radius || depth > range + chunk.radius) continue;
        if (Math.abs(dx * viewRight[0] + dz * viewRight[2]) > (Math.max(0, depth) * w) / h / zoom + chunk.radius * 1.6 + 10) continue;
        draw(chunk.net, origin, east, up, north);
      }
    }
    gl.uniform1i(uniforms.Ground, 1);
    if (hasIceRefl) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, iceReflTex);
      gl.uniform1i(uniforms.Reflection, 0);
    }
    const fogRange = Math.min(560, Math.max(110, 4.6 / air.density + 16));
    gl.uniform1f(uniforms.FrozenWater, 1);
    draw(landscape.frozenWater, origin, east, up, north);
    gl.uniform1f(uniforms.FrozenWater, 0);
    drawChunks(roadMeshes, fogRange);
    gl.uniform1i(uniforms.Ground, 0);
    drawChunks(terrainMeshes, 1000);
    drawChunks(landscape.chunks, Math.min(fogRange, [148, 231, 332][o.world]));
    const reach = (0.45 + 0.55 * budget) * (softwareRenderer ? 0.5 : 1);
    drawForest(
      {
        eye,
        right: viewRight,
        up: viewUp,
        forward: viewForward,
        lens: [zoom / (w / h), zoom],
        shift: viewShift,
        clip: interior ? 0.17 : 0.601,
        near: [9, 21, 40][o.world] * reach,
        middle: [30, 68, 124][o.world] * reach,
        range: Math.min(softwareRenderer ? 170 : [210, 340, 560][o.world], 5.2 / air.density + 16)
      },
      trees
    );
    if (frame.testActive && !menu) draw(landscape.testMarkers, origin, east, up, north);
    gl.disableVertexAttribArray(normalAttribute);
    const life = landscape.animate({
      eye,
      forward: viewForward,
      time: motion ? elapsed * 0.001 : 0,
      wind: motion ? conditions.wind : 0,
      snow: conditions.snow,
      motion: motion && !menu,
      detail: o.world,
      density: fx.particles && o.snow && budget > 0.66
    });
    if (life.solid.length) {
      upload(sceneryMesh, life.solid.data.subarray(0, life.solid.length));
      draw(sceneryMesh, origin, east, up, north);
    }
    const crowdDt = motion && crowdTime != null ? clamp((elapsed - crowdTime) / 1000, 0, 0.1) : 0;
    crowdTime = elapsed;
    peopleDrawn.crowd = peopleDrawn.flags = peopleDrawn.filming = peopleDrawn.recoiling = peopleDrawn.props = 0;
    // How fast the car is going past the crowd, from where it was last frame.
    // A jump faster than any car (a replay seek, a camera cut, a reset) is not a car going past.
    if (cut) carTrack.speed = 0;
    else if (crowdDt > 0 && carTrack.at) {
      const speed = Math.hypot(playerPosition[0] - carTrack.at[0], playerPosition[2] - carTrack.at[2]) / crowdDt;
      carTrack.speed = speed > 80 ? 0 : speed;
    }
    // Where the car was last frame, for the swept distance; none after a teleport.
    carTrack.from = carTrack.at && carTrack.speed > 0 ? keep((carTrack.before ??= [0, 0, 0]), carTrack.at) : null;
    carTrack.at = keep((carTrack.kept ??= [0, 0, 0]), playerPosition);
    // Incidents: a car stopped on the stage (not at the start), or being recovered.
    incidents.length = 0;
    if (state === 'racing')
      for (const racer of racers ?? []) {
        if (Math.abs(racer.speed ?? 0) > 4 || (racer.distance ?? 0) < 60 || racer.finished) continue;
        const row = track(racer.distance);
        incidents.push(surface(row, racer.x * 5, roadHeight(racer.x * 5, racer.distance)));
      }
    if (recovery) incidents.push(playerPosition);
    for (let i = 0; i < life.shown; i++) {
      const p = life.people[i];
      if (!drawCrowdMember(p, crowdDt, eye, playerPosition, o.world)) draw(landscape.figureOf(p), p.position, p.right, up, p.forward);
    }
    const gateDepth = dot(subtract(center(0), eye), viewForward);
    if (gateDepth > 10) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      draw(landscape.banner, origin, east, up, north, clamp((gateDepth - 10) / 7, 0, 1));
      gl.disable(gl.BLEND);
    }
    const world = (x, y, z) => add(add(add(playerPosition, scale(carRight, x)), scale(playerRow.up, y)), scale(carForward, z));
    const rivalVis = visible.filter(vp => vp.car !== player);
    for (const vp of rivalVis) vp.pivots = rivalMeshes[vp.car.livery]?.pivots;
    const weather = effects.update(
      {
        player,
        pivots: vehicle.pivots,
        rivals: rivalVis,
        particles: fx.particles,
        budget,
        density: o.snow,
        conditions,
        time: menu && motion ? now : elapsed,
        dt,
        state,
        motion,
        eye,
        position: playerPosition,
        right: carRight,
        forward: carForward,
        ground: snowHeight,
        unitsPerMeter
      },
      world
    );
    if (frame.guidance?.length > 1) {
      const ribbon = [];
      const point = (mark, side) => {
        const x = 5 * mark.lane + side * 0.14;
        return surface(track(mark.d), x, roadHeight(x, mark.d) + 0.056);
      };
      for (let i = 1; i < frame.guidance.length; i++) {
        const a = frame.guidance[i - 1],
          b = frame.guidance[i];
        quad(ribbon, point(a, -1), point(b, -1), point(b, 1), point(a, 1), rgb(a.color));
      }
      upload(guideMesh, new Float32Array(ribbon));
      draw(guideMesh, origin, east, up, north);
    }
    if (weather.tracks.length) {
      upload(tracksMesh, weather.tracks);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1i(uniforms.Track, 1);
      draw(tracksMesh, origin, east, up, north);
      gl.uniform1i(uniforms.Track, 0);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    // The occlusion pass already grounds cars. Blob shadows remain for presets that skip it.
    const grounded = fx.ao && o.world > 0;
    if (o.shadow === 2 && !grounded) for (const pose of visible) draw(shadow, pose.position, pose.right, pose.row.up, pose.forward, 0.64);
    if (!grounded)
      for (const pose of visible)
        draw(
          shadow,
          add(pose.position, scale(pose.right, 0.29)),
          pose.right,
          pose.row.up,
          scale(pose.forward, 1 + (1 - day.sun[1]) * 0.58),
          0.24
        );
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (wheelRun !== player) {
      wheelSpin.fill(0);
      wheelRun = player;
    }
    for (let i = 0; i < 4; i++)
      wheelSpin[i] = wrap(wheelSpin[i] + (((player.speed / 3.6) * dt) / (0.35 * sy)) * (1 + (player.wheels?.[i]?.slip ?? 0)), 2 * Math.PI);
    gl.uniform1f(uniforms.CarPass, 1);
    for (const pose of visible) {
      gl.uniform2f(uniforms.Coating, Math.max(pose.car.snowCoat ?? 0, pose.car.dirtCoat ?? 0), pose.car.dirtCoat ?? 0);
      if (pose.car !== player) {
        const car = pose.car;
        if (Math.abs(car.distance - player.distance) > [45, 105, 240][o.detail] * (0.5 + 0.5 * budget)) {
          setWear(car);
          draw(lod[car.livery], pose.position, pose.right, pose.row.up, pose.forward);
          setWear(null);
        } else {
          const spins = [0, 1, 2, 3].map(i => car.wheelSpin?.[i] ?? car.wheels?.[i]?.angle ?? 0);
          const far = Math.abs(car.distance - player.distance) / unitsPerMeter;
          if (drawModelCar(car, pose.position, pose.right, pose.row.up, pose.forward, (car.steer ?? 0) * 0.46, spins, far)) continue;
          const model = rivalMesh(car.livery);
          drawShell(model, car, pose.position, pose.right, pose.row.up, pose.forward, elapsed);
          for (const { pivot, net } of model.wheels) {
            const i = (pivot.front ? 0 : 2) + (pivot.x > 0 ? 1 : 0);
            const steer = pivot.front ? (car.steer ?? 0) * 0.46 : 0;
            const spin = car.wheelSpin?.[i] ?? car.wheels?.[i]?.angle ?? 0;
            const forward = add(scale(pose.forward, Math.cos(steer)), scale(pose.right, Math.sin(steer)));
            const right = add(scale(pose.right, Math.cos(steer)), scale(pose.forward, -Math.sin(steer)));
            const center = add(
              add(add(pose.position, scale(pose.right, pivot.x)), scale(pose.forward, pivot.z)),
              scale(pose.row.up, (pivot.y ?? 0.34) + (car.wheels?.[i]?.compression ?? 0))
            );
            draw(
              net,
              center,
              right,
              add(scale(pose.row.up, Math.cos(spin)), scale(forward, Math.sin(spin))),
              add(scale(forward, Math.cos(spin)), scale(pose.row.up, -Math.sin(spin)))
            );
          }
        }
      } else if (!interior) {
        const spins = [0, 1, 2, 3].map(i => player.wheelSpin?.[i] ?? wheelSpin[i]);
        const modelled = drawModelCar(player, bodyOrigin, bodyRight, bodyUp, bodyForward, player.crashed ? 0 : steering * 0.46, spins, 0);
        for (const { pivot, net } of modelled ? [] : vehicle.wheels) {
          const axleDamage = player.damage?.suspension ?? 0;
          const tireDamage = player.damage?.tires ?? 0;
          const damagedSide = pivot.x < 0 ? (player.damage?.left ?? 0) : (player.damage?.right ?? 0);
          const angle =
            (pivot.front && !player.crashed ? steering * 0.46 : 0) + Math.sign(pivot.x) * (axleDamage * 0.2 + damagedSide * 0.11);
          const axis = add(scale(pose.right, Math.cos(angle)), scale(pose.forward, -Math.sin(angle)));
          const roll = add(scale(pose.forward, Math.cos(angle)), scale(pose.right, Math.sin(angle)));
          const index = (pivot.front ? 0 : 2) + (pivot.x > 0 ? 1 : 0);
          const travel = player.crashed ? 0 : (player.wheels?.[index]?.compression ?? 0);
          const center = add(
            add(add(bodyOrigin, scale(bodyRight, pivot.x)), scale(bodyUp, (pivot.y ?? 0.34) + travel - tireDamage * 0.044)),
            scale(bodyForward, pivot.z)
          );
          const spin = player.wheelSpin?.[index] ?? wheelSpin[index];
          const wheelS = Math.sin(spin),
            wheelC = Math.cos(spin);
          draw(
            net,
            center,
            axis,
            add(scale(pose.row.up, wheelC), scale(roll, wheelS)),
            add(scale(roll, wheelC), scale(pose.row.up, -wheelS))
          );
        }
        if (!modelled) drawShell(vehicle, player, bodyOrigin, bodyRight, bodyUp, bodyForward, elapsed, frame.serviceCondition);
        setWear(player, frame.serviceCondition);
        const braking = player.brake > 0.18 || player.handbrake > 0.25;
        if (braking || lampMode > 0.55) {
          gl.uniform1f(uniforms.Display, braking ? 0.92 : 0.4);
          draw(vehicle.brake, bodyOrigin, bodyRight, bodyUp, bodyForward);
        }
        if (o.highBeam && lampMode > 0.44) {
          gl.uniform1f(uniforms.Display, 0.91);
          draw(vehicle.aux, bodyOrigin, bodyRight, bodyUp, bodyForward);
        }
        if (player.gear < 0) {
          gl.uniform1f(uniforms.Display, 0.85);
          draw(vehicle.reverse, bodyOrigin, bodyRight, bodyUp, bodyForward);
        }
        setWear(null);
        if ((frame.flame ?? 0) > 0.1 && motion && fx.particles) {
          // A short burst of burning fuel from each tailpipe. It glows at night and stays faint by day.
          const size = frame.flame * (0.55 + 0.45 * Math.random()),
            strength = nightFlag > 0.25 ? 1 : 0.55;
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
          gl.depthMask(false);
          gl.uniform1f(uniforms.Display, 1);
          for (const side of [-1, 1])
            draw(
              flameMesh,
              local(0.46 * side, 0.3, -2.02),
              scale(bodyRight, 0.7 + size * 0.5),
              scale(bodyUp, 0.7 + size * 0.5),
              scale(bodyForward, 0.35 + size),
              strength * Math.min(1, 0.35 + size)
            );
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
        gl.uniform1f(uniforms.Display, 0);
      }
    }
    if (parts.length) drawParts(elapsed, eye, motion);
    gl.uniform1f(uniforms.CarPass, 0);
    if (frame.ghost && Math.abs(frame.ghost.distance - player.distance) > 3) {
      const pose = frame.ghost,
        row = track(pose.distance);
      const position = surface(row, pose.lane * 5, roadHeight(pose.lane * 5, pose.distance));
      const angle = (pose.yaw * Math.PI) / 180;
      const right = add(scale(row.right, Math.cos(angle)), scale(row.forward, -Math.sin(angle)));
      const forward = add(scale(row.forward, Math.cos(angle)), scale(row.right, Math.sin(angle)));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      for (const net of [vehicle.body, vehicle.frontBumper, vehicle.rearBumper]) draw(net, position, right, row.up, forward, 0.36);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    if (interior) {
      // Live mirrors render a second view of the world; Low (no reflections) skips it and shows plain glass.
      if (fx.reflection)
        renderMirrors({
          player,
          visible,
          eye,
          viewRight,
          viewUp,
          viewForward,
          zoom,
          w,
          h,
          landscape,
          roadMeshes,
          now,
          o,
          row: playerRow,
          carForward,
          air,
          beam,
          nightFlag,
          trees
        });
      if (usePost) gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
      gl.uniform1f(uniforms.Interior, 1);
      drawCabin(bodyOrigin, bodyRight, bodyUp, bodyForward, mode, player, dt, frame);
      gl.uniform1f(uniforms.Interior, 0);
    }
    if (recovery && Math.abs(recovery.distance - player.distance) < 1700) drawRecovery(recovery, elapsed, motion);
    drawRescueRun(recovery, player, elapsed, motion);
    drawParkedFleet(elapsed, motion);
    drawSafetyCar(frame, elapsed, motion);
    // Snow and spray use the scene depth buffer, including opaque cockpit trim.
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.uniform1i(uniforms.Snow, 1);
    if (life.particles.length) {
      upload(airMesh, life.particles.data.subarray(0, life.particles.length));
      gl.uniform1f(uniforms.SnowSize, 82 * pixels);
      draw(airMesh, origin, east, up, north, 0.44, gl.POINTS);
    }
    upload(flakeMesh, weather.flakes);
    gl.uniform1f(uniforms.SnowSize, (34 + conditions.snow * 16) * pixels);
    draw(flakeMesh, origin, east, up, north, 0.92, gl.POINTS);
    if (weather.plume.length) {
      upload(sprayMesh, weather.plume);
      gl.uniform1f(uniforms.SnowSize, 72 * pixels);
      draw(sprayMesh, origin, east, up, north, 0.72, gl.POINTS);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.uniform1i(uniforms.Snow, 0);

    // Unified final post-process pass (volumetric light, motion blur, bloom & ACES color grade).
    if (usePost) {
      const sunDepth = dot(sunDir, viewForward);
      const sunScreenX = sunDepth > 0.05 ? 0.5 + ((dot(sunDir, viewRight) * zoom) / (w / h) / sunDepth) * 0.5 : 0.5;
      const sunScreenY = sunDepth > 0.05 ? 0.5 + ((dot(sunDir, viewUp) * zoom) / sunDepth) * 0.5 : 0.5;
      const sunVisible = sunDepth > 0.1 ? clamp(sunDepth, 0, 1) * (1 - air.overcast) : 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.useProgram(postProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(postLoc.scene, 0);
      gl.uniform4f(postLoc.photo, photo?.exposure ?? 0, photo?.contrast ?? 1, photo?.tone ?? 0, photo ? 1 : 0);
      gl.uniform3f(postLoc.photoDOF, usingDepthTexture ? (photo?.blur ?? 0) : 0, photo?.focus ?? 9, interior ? 0.17 : 0.601);
      gl.uniform1i(postLoc.depth, 5);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, usingDepthTexture ? sceneDepthTex : sceneTex);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(postLoc.texel, 1 / w, 1 / h);
      gl.uniform2f(postLoc.sunScreen, sunScreenX, sunScreenY);
      gl.uniform2f(postLoc.blurDir, steering * 0.25, 0.08);
      gl.uniform1f(postLoc.volumetric, volumetric ? 1 : 0);
      gl.uniform1f(postLoc.screenAO, usingDepthTexture && fx.ao && o.world === 2 && budget > 0.8 ? 1 : 0);
      gl.uniform1f(postLoc.near, interior ? 0.17 : 0.601);
      gl.uniform1f(postLoc.smooth, o.world > 0 ? 1 : 0);
      const strongest = Math.max(...air.sun, 0.001);
      gl.uniform3fv(
        postLoc.tint,
        air.sun.map(v => v / strongest)
      );
      gl.uniform1f(postLoc.motionBlur, blur ? (o.blurStrength ?? 65) / 100 : 0);
      gl.uniform1f(postLoc.grade, fx.grade ? (o.world > 1 && budget > 0.73 ? 1 : 0.65) : 0);
      gl.uniform1f(postLoc.speed, speed);
      gl.uniform1f(postLoc.time, (now * 0.001) % 100);
      gl.uniform1f(postLoc.night, nightFlag);
      gl.uniform1f(postLoc.sunVisible, sunVisible);
      gl.uniform1f(postLoc.snowCover, conditions.cover ?? 0.2);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.disableVertexAttribArray(positions);
      gl.disableVertexAttribArray(colors);
      gl.enableVertexAttribArray(postLoc.pos);
      gl.vertexAttribPointer(postLoc.pos, 2, gl.FLOAT, false, 8, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(postLoc.pos);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.useProgram(program);
      gl.enableVertexAttribArray(positions);
      gl.enableVertexAttribArray(colors);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
    }
    return true;
  }

  loading = courseSteps(course);
  const api = {
    render,
    loadCourse,
    prepare,
    get photoDepth() {
      return Boolean(photoDepthSupport);
    },
    get software() {
      return softwareRenderer;
    },
    draws: () => drawn,
    get unitsPerMeter() {
      return unitsPerMeter;
    },
    movePlayer,
    recoveryProjection,
    recoveryPose,
    crowdNear: pose => {
      const p = surface(track(pose.distance), pose.x * 5);
      return landscape.watchers.some(({ point }) => Math.hypot(p[0] - point[0], p[2] - point[2]) < 22);
    },
    recoveryObstacles: (pose, radius = 5) => landscape.nearby(pose.x, pose.z, radius),
    bend: distance => track(distance).bend,
    heading: distance => trackHeading(track(distance)),
    mapPosition: distance => course.mapPoint(center(distance)),
    playerScreen: () => playerScreen,
    viewState: () => ({ mode: activeMode, veil, yaw: (headYaw / 0.92) * 1.571, pitch: (headPitch / 0.45) * 0.349, fov: cameraFov }),
    // Where the eye is and what it sees, for the camera tests.
    eyeState: () =>
      eye && viewAim
        ? { eye: [...eye], aim: [...viewAim], fov: cameraFov, ground: snowHeight(eye, previousDistance), reach: chaseReach }
        : null,
    solidNear: point => landscape.nearby(point[0], point[2]),
    sky: () => ({ loaded: [...skies.keys()].sort(), strength: frameSky.strength, a: frameSky.a, b: frameSky.b, mix: frameSky.mix }),
    skiesLoaded: () => skiesLoaded,
    carModels: () => [...rallyCarModels].map(([index, m]) => ({ index, faces: m.faces?.length ?? 0, simple: m.simple?.length ?? 0 })),
    fleet: () => ({ ...fleetDrawn, marshals: (landscape.parkedFleet ?? []).filter(s => s.kind === 'marshal').length }),
    // Models that are drawn instead of procedural meshes; tests add generated ones.
    models: {
      // A car model added by hand becomes that car's body straight away.
      add: async (id, files) => {
        await models.add(id, files);
        if (CAR_MODELS.includes(id)) useCarModels();
      },
      has: id => models.has(id),
      lodFor: models.lodFor
    },
    people: {
      ready: () => people.ready(),
      drawn: () => ({ ...peopleDrawn }),
      look: (role, seed) => people.lookFor(role, seed),
      cabin: () => ({ ...cabinCrew }),
      gaits: () => people.gaits()
    }
  };
  // Anything that needs the world finishes loading it first.
  for (const [name, { value }] of Object.entries(Object.getOwnPropertyDescriptors(api)))
    if (typeof value === 'function' && !['loadCourse', 'prepare', 'draws'].includes(name))
      api[name] = (...input) => {
        finish();
        return value(...input);
      };
  return api;
}
