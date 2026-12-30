// Instanced winter forest. Trees use modelled boughs near the camera, simplified boughs in the
// middle distance and impostors rendered from the same models beyond that.
export const createTimberlineForest = function ({ gl, instancing, hash, derivatives, anisotropy }) {
  const TAU = Math.PI * 2,
    STRIDE = 9,
    VARIANTS = 8,
    CELL = 128;
  const mix = (a, b, t) => a + (b - a) * t,
    clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---- Needle textures: R brightness, G snow, B wood, A coverage ---- */
  function boughTexture() {
    const size = 512,
      tile = 256,
      data = new Uint8Array(size * size * 4);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = tile;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let seed = 7;
    const rnd = () => hash(seed++ * 1.37);
    for (let t = 0; t < 4; t++) {
      const strokes = [],
        snow = [];
      const needles = (x0, y0, x1, y1, length, density) => {
        const dx = x1 - x0,
          dy = y1 - y0,
          len = Math.hypot(dx, dy),
          count = Math.floor(len * density);
        for (let i = 0; i < count; i++) {
          const s = (i + rnd()) / count,
            x = x0 + dx * s,
            y = y0 + dy * s,
            side = i % 2 ? 1 : -1;
          const lean = 0.55 + rnd() * 0.55,
            angle = Math.atan2(dy, dx) + side * lean,
            l = length * (0.65 + rnd() * 0.5) * (1 - s * 0.35);
          strokes.push([x, y, x + Math.cos(angle) * l, y + Math.sin(angle) * l, 1.15 + rnd() * 0.7, 90 + rnd() * 120]);
          if (rnd() < 0.62)
            snow.push([
              x + Math.cos(angle) * l * 0.12,
              y + Math.sin(angle) * l * 0.12,
              x + Math.cos(angle) * l * 0.72,
              y + Math.sin(angle) * l * 0.72,
              1.3 + rnd() * 1.7
            ]);
        }
      };
      const twigs = [];
      if (t < 3) {
        // A fir bough seen from above. It grows from the bottom edge to the top.
        const pairs = [11, 9, 13][t];
        needles(128, 250, 128, 14, 20, 1.8);
        twigs.push([128, 254, 128, 16, 4.2]);
        for (let i = 0; i < pairs; i++)
          for (const side of [-1, 1]) {
            const s = (i + 0.35 + rnd() * 0.35) / pairs,
              y = 244 - s * 220;
            const l = (1 - s * 0.8) * (t === 1 ? 100 : 112) * (0.7 + rnd() * 0.38) * Math.min(1, 0.42 + s * 4);
            const angle = -Math.PI / 2 + side * (0.92 + rnd() * 0.26);
            const x1 = 128 + Math.cos(angle) * l,
              y1 = y + Math.sin(angle) * l;
            needles(128, y, x1, y1, 17 - s * 4, 1.7);
            twigs.push([128, y, x1, y1, 2.1]);
            if (l > 45)
              for (const fork of [-1, 1]) {
                const q = 0.45 + rnd() * 0.2,
                  fx = 128 + Math.cos(angle) * l * q,
                  fy = y + Math.sin(angle) * l * q,
                  a = angle + fork * 0.62,
                  fl = l * 0.36;
                needles(fx, fy, fx + Math.cos(a) * fl, fy + Math.sin(a) * fl, 14, 1.6);
              }
          }
      } else {
        // Bare winter scrub.
        const branch = (x, y, a, l, w, depth) => {
          const x1 = x + Math.cos(a) * l,
            y1 = y + Math.sin(a) * l;
          twigs.push([x, y, x1, y1, w]);
          if (depth)
            for (let k = 0; k < 3; k++)
              branch(
                mix(x, x1, 0.4 + k * 0.28),
                mix(y, y1, 0.4 + k * 0.28),
                a + (rnd() - 0.5) * 1.5,
                l * (0.48 + rnd() * 0.24),
                w * 0.62,
                depth - 1
              );
        };
        for (let k = 0; k < 7; k++) branch(104 + k * 8, 254, -Math.PI / 2 + (k - 3) * 0.19 + (rnd() - 0.5) * 0.2, 82 + rnd() * 62, 3.1, 3);
        for (const [x0, y0, x1, y1, w] of twigs) if (rnd() < 0.45) snow.push([x0, y0 - 1, x1, y1 - 1, w * 0.7]);
      }
      const pass = draw => {
        ctx.clearRect(0, 0, tile, tile);
        ctx.lineCap = 'round';
        draw();
        return ctx.getImageData(0, 0, tile, tile).data;
      };
      const line = ([x0, y0, x1, y1, w], color) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      };
      const body = pass(() => {
        for (const twig of twigs) line(twig, 'rgb(120,0,255)');
        for (const s of strokes) line(s, `rgb(${s[5] | 0},0,0)`);
      });
      const crust = pass(() => {
        for (const s of snow) line(s, 'rgba(255,255,255,.80)');
        if (t < 3)
          for (const twig of twigs.slice(1))
            line([twig[0], twig[1], mix(twig[0], twig[2], 0.82), mix(twig[1], twig[3], 0.82), 6.5], 'rgba(255,255,255,.55)');
      });
      const ox = (t % 2) * tile,
        oy = (t >> 1) * tile;
      for (let y = 0; y < tile; y++)
        for (let x = 0; x < tile; x++) {
          const i = (y * tile + x) * 4,
            o = ((oy + y) * size + ox + x) * 4;
          const alpha = Math.max(body[i + 3], crust[i + 3] * 0.92);
          data[o] = body[i + 3] > 8 ? body[i] : t === 3 ? 90 : 110;
          data[o + 1] = crust[i + 3];
          data[o + 2] = body[i + 3] > 8 ? body[i + 2] : 0;
          data[o + 3] = alpha;
        }
    }
    return { data, size };
  }

  function texture(width, height, data, unit) {
    const handle = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, handle);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.generateMipmap(gl.TEXTURE_2D);
    return handle;
  }

  /* ---- Models. Height is one unit. Vertex: position, uv, normal, occlusion/bark ---- */
  const species = [
    { whorls: 23, bare: 0.05, reach: 0.215, droop: 0.34, curve: 0.9, gap: 0.03, lean: 0.0 }, // full spruce
    { whorls: 25, bare: 0.06, reach: 0.165, droop: 0.46, curve: 0.8, gap: 0.05, lean: 0.02 }, // narrow spruce
    { whorls: 20, bare: 0.04, reach: 0.262, droop: 0.22, curve: 1.02, gap: 0.03, lean: 0.0 }, // broad fir
    { whorls: 17, bare: 0.26, reach: 0.195, droop: 0.24, curve: 0.66, gap: 0.12, lean: 0.05 }, // old pine, bare lower trunk
    { whorls: 21, bare: 0.03, reach: 0.235, droop: 0.6, curve: 0.98, gap: 0.04, lean: 0.02 }, // snow-loaded spruce
    { whorls: 21, bare: 0.1, reach: 0.18, droop: 0.38, curve: 0.86, gap: 0.14, lean: 0.07 }, // weathered ridge tree
    { whorls: 11, bare: 0.02, reach: 0.3, droop: 0.1, curve: 0.95, gap: 0.04, lean: 0.0 }, // sapling
    { scrub: true }
  ];
  function model(index, detail) {
    const kind = species[index],
      out = [];
    const rnd = (() => {
      let n = index * 977 + 13;
      return () => hash(n++ * 0.713);
    })();
    const vertex = (p, u, v, n, a) => out.push(p[0], p[1], p[2], u, v, n[0], n[1], n[2], a);
    const uv = (t, u, v) => [((t % 2) + 0.008 + u * 0.984) * 0.5, ((t >> 1) + 0.008 + v * 0.984) * 0.5];
    const face = (a, b, c, d) => {
      for (const q of [a, b, c, a, c, d]) vertex(...q);
    };
    if (kind.scrub) {
      for (let i = 0; i < (detail ? 2 : 3); i++) {
        const a = (i * Math.PI) / (detail ? 2 : 3) + 0.3,
          x = Math.cos(a) * 0.62,
          z = Math.sin(a) * 0.62,
          n = [0.0, 1, 0.0];
        const [u0, v0] = uv(3, 0, 0),
          [u1, v1] = uv(3, 1, 1);
        face([[-x, -0.04, -z], u0, v1, n, 0.55], [[x, -0.04, z], u1, v1, n, 0.55], [[x, 1, z], u1, v0, n, 1], [[-x, 1, -z], u0, v0, n, 1]);
      }
      return new Float32Array(out);
    }
    const stem = y => [Math.sin(y * 2.1) * kind.lean * y, y, Math.cos(y * 3.3 + index) * kind.lean * y * 0.6];
    const radius = y => 0.0135 * Math.pow(1 - y * 0.96, 0.8) + (y < 0.05 ? (0.05 - y) * 0.16 : 0);
    const sides = detail ? 4 : 7,
      levels = detail ? [0, 0.45, 0.97] : [0, 0.025, 0.09, 0.28, 0.55, 0.8, 0.985];
    for (let j = 1; j < levels.length; j++)
      for (let i = 0; i < sides; i++) {
        const at = (y, k) => {
          const a = (k * TAU) / sides,
            c = stem(y),
            n = [Math.cos(a), 0.1, Math.sin(a)],
            r = radius(y);
          return [[c[0] + n[0] * r, y - 0.012, c[2] + n[2] * r], k / sides, y, n, -1];
        };
        face(at(levels[j - 1], i), at(levels[j - 1], i + 1), at(levels[j], i + 1), at(levels[j], i));
      }
    const step = detail ? 2 : 1;
    for (let w = 0; w < kind.whorls; w += step) {
      const t = (w + 0.35 * rnd()) / kind.whorls,
        y = mix(kind.bare, 0.975, Math.pow(t, 0.94));
      const shape = Math.pow(1 - t, kind.curve) * (t < 0.1 ? 0.8 + t * 2 : 1);
      const count = Math.max(3, Math.round((detail ? 5.2 : 7.2) * (1 - t * 0.42)));
      const turn = w * 2.399 + rnd();
      for (let b = 0; b < count; b++) {
        const miss = rnd(),
          reach = kind.reach * (shape + 0.045) * (0.74 + rnd() * 0.42);
        const angle = turn + ((b + (rnd() - 0.5) * 0.55) * TAU) / count,
          jitter = (rnd() - 0.5) * 0.018,
          tone = rnd();
        if (miss < kind.gap) continue;
        const c = stem(y),
          dx = Math.cos(angle),
          dz = Math.sin(angle);
        const rise = mix(-kind.droop * 0.35, 0.95, Math.pow(t, 1.5)),
          sag = kind.droop * (1 - t * 0.75);
        const half = reach * (detail ? 0.78 : 0.6),
          tile = Math.floor(tone * 3);
        const segments = detail ? 2 : 3,
          rows = [];
        for (let s = 0; s <= segments; s++) {
          const q = s / segments,
            r = reach * (q * 1.06 - 0.03);
          const lift = y + jitter + reach * (rise * q - sag * q * q + 0.1 * q * q * q);
          const width = half * (s === 0 ? 0.55 : 1),
            fold = width * (detail ? 0.18 : 0.34);
          const base = [c[0] + dx * r, lift, c[2] + dz * r];
          rows.push([
            [base[0] - dz * width, lift - fold, base[2] + dx * width],
            base,
            [base[0] + dz * width, lift - fold, base[2] - dx * width],
            q
          ]);
        }
        const inner = 0.3 + 0.1 * t;
        const normal = (q, side) => {
          const n = [dx * (0.35 + q * 0.5) - dz * side * 0.45, 0.72 + t * 0.2, dz * (0.35 + q * 0.5) + dx * side * 0.45],
            l = Math.hypot(...n);
          return n.map(v => v / l);
        };
        for (let s = 0; s < segments; s++) {
          const a = rows[s],
            d = rows[s + 1];
          for (const side of [0, 1]) {
            const l = side ? 1 : 0,
              r = side ? 2 : 1,
              ul = side ? 0.5 : 0,
              ur = side ? 1 : 0.5;
            const point = (row, k, u) => {
              const [x, v] = uv(tile, u, 1 - row[3]);
              return [row[k], x, v, normal(row[3], k === 0 ? 1 : k === 2 ? -1 : 0), clamp(inner + row[3] * 0.72, 0, 1) * mix(0.74, 1, t)];
            };
            face(point(a, l, ul), point(a, r, ur), point(d, r, ur), point(d, l, ul));
          }
        }
      }
    }
    return new Float32Array(out);
  }
  function impostor(index) {
    const out = [],
      u0 = (index % 4) / 4,
      v0 = (index >> 2) / 2,
      wide = 0.5;
    for (let i = 0; i < 2; i++) {
      const a = (i * Math.PI) / 2,
        x = Math.cos(a) * wide,
        z = Math.sin(a) * wide;
      const vertex = (s, y) => {
        const n = [x * s * 1.1, 0.62, z * s * 1.1],
          l = Math.hypot(...n);
        out.push(x * s, y * 1.06 - 0.04, z * s, u0 + (s * 0.5 + 0.5) * 0.25, v0 + y * 0.5, n[0] / l, n[1] / l, n[2] / l, 2);
      };
      vertex(-1, 0);
      vertex(1, 0);
      vertex(1, 1);
      vertex(-1, 0);
      vertex(1, 1);
      vertex(-1, 1);
    }
    return new Float32Array(out);
  }

  /* ---- Shaders ---- */
  const vertex = `
    attribute vec3 aPosition;
    attribute vec2 aUv;
    attribute vec3 aNormal;
    attribute float aShade;
    attribute vec4 aPlace;
    attribute vec4 aForm;
    uniform vec3 uEye,uViewRight,uViewUp,uViewForward;
    uniform vec2 uLens,uShift,uWindClock;
    uniform vec2 uOblique;
    uniform float uClip,uShadowPass;
    uniform mat4 uLightMatrix;
    varying vec3 vWorld,vNormal;
    varying vec4 vLight,vLeaf;
    varying vec2 vUv;
    varying float vDepth;
    void main(){
      float h=aPlace.w;
      vec3 p=vec3(aPosition.x*aForm.z,aPosition.y,aPosition.z*aForm.z);
      p=vec3(p.x*aForm.y+p.z*aForm.x,p.y,p.z*aForm.y-p.x*aForm.x)*h;
      float reach=length(aPosition.xz);
      float sway=sin(uWindClock.x*1.3+aPlace.x*.11+aPlace.z*.07);
      float flutter=sin(uWindClock.x*4.1+aPlace.x+aPosition.y*31.0+aPosition.x*17.0);
      p.x+=uWindClock.y*(sway*aPosition.y*aPosition.y*h*.11+flutter*reach*.42);
      p.y+=uWindClock.y*flutter*reach*.30;
      vec3 world=aPlace.xyz+p;
      vec3 delta=world-uEye;
      float depth=dot(delta,uViewForward);
      vec4 view=vec4(dot(delta,uViewRight)*uLens.x,dot(delta,uViewUp)*uLens.y,depth*1.0001-uClip,depth);
      view.xy+=uShift*depth;
      if(uOblique.y>.5)view.z=(world.y-uOblique.x)*1.2-depth;
      vLight=uLightMatrix*vec4(world,1.0);
      gl_Position=uShadowPass>.5?vLight:view;
      vNormal=vec3(aNormal.x*aForm.y+aNormal.z*aForm.x,aNormal.y,aNormal.z*aForm.y-aNormal.x*aForm.x);
      vWorld=world;vUv=aUv;vDepth=depth;
      vLeaf=vec4(aShade,fract(aForm.w),floor(aForm.w)/16.0,aPosition.y);
    }`;
  const fragment = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec3 vWorld,vNormal;
    varying vec4 vLight,vLeaf;
    varying vec2 vUv;
    varying float vDepth;
    uniform sampler2D uBough,uImpostor,uShadowMap;
    uniform vec3 uEye,uSunDir,uSunColor,uAmbient,uBounce,uFogColor,uLamp,uBeam,uFogGlow;
    uniform vec3 uStreet[3];
    uniform vec2 uLampHealth;
    uniform float uShadowPass,uCapture,uFogDensity,uSnowLoad,uExposure,uShadows,uShadowTexel,uAO,uSSS,uHdri,uNoise,uNormals,uLampStrength,uBeamReach,uFogBase;
    uniform int uStreetCount;
    float unpackDepth(vec4 c){return dot(c,vec4(1.0,1.0/255.0,1.0/65025.0,1.0/16581375.0));}
    vec4 packDepth(float v){vec4 e=fract(vec4(1.0,255.0,65025.0,16581375.0)*v);e-=e.yzww*vec4(1.0/255.0,1.0/255.0,1.0/255.0,0.0);return e;}
    float dither(vec2 p){return fract(52.9829189*fract(dot(floor(p),vec2(.06711056,.00583715))));}
    void main(){
      bool bark=vLeaf.x<0.0, card=vLeaf.x>1.5;
      vec4 t=bark?vec4(.55+.45*sin(vUv.x*44.0+sin(vUv.y*90.0)*1.7),0.0,1.0,1.0):card?texture2D(uImpostor,vUv):texture2D(uBough,vUv);
      if(t.a<(card?.42:.36))discard;
      if(uShadowPass>.5){gl_FragColor=packDepth(gl_FragCoord.z);return;}
      if(vLeaf.z>.03&&dither(gl_FragCoord.xy)<vLeaf.z)discard;
      vec3 N=normalize(vNormal);
      float occlusion=bark?mix(.45,.85,vLeaf.w):card?t.b:vLeaf.x;
      if(uCapture>.5){
        // Impostors store the same surface data the near models use.
        float snow=bark?0.0:smoothstep(.30,.75,t.g*1.15)*occlusion;
        gl_FragColor=vec4(bark?.10:t.b>.5?.20:t.r*.72+.12,snow,occlusion,1.0);return;
      }
      float load=uSnowLoad*(.62+vLeaf.y*.72);
      float snow=card?smoothstep(.62-load*.55,.95-load*.35,t.g):
        bark?smoothstep(.80,.98,N.x*.72+N.y*.4+load*.18):smoothstep(.72-load*.62,1.02-load*.48,t.g*(.62+occlusion*.55));
      float wood=bark?1.0:card?step(t.r,.17):t.b*step(t.g,.4);
      vec3 needle=mix(vec3(.014,.034,.027),vec3(.046,.078,.046),t.r)*mix(vec3(.86,1.02,1.18),vec3(1.24,1.06,.72),uNoise>.5?vLeaf.y:.5);
      vec3 albedo=mix(needle,vec3(.078,.058,.046)*(.5+t.r*.7),wood);
      albedo=mix(albedo,vec3(.80,.85,.90),snow);
      if(uNormals<.5)N=normalize(vec3(N.x*.4,1.0,N.z*.4));
      float ndl=dot(N,uSunDir),wrap=clamp(ndl*.72+.28,0.0,1.0);
      float sh=1.0;
      if(uShadows>.5&&vDepth<96.0){
        vec3 q=vLight.xyz*.5+.5;
        if(q.x>.01&&q.x<.99&&q.y>.01&&q.y<.99&&q.z<.995){
          float z=q.z-.0042,s=1.8*uShadowTexel;
          sh=(step(z,unpackDepth(texture2D(uShadowMap,q.xy+vec2(-s,s*.4))))+step(z,unpackDepth(texture2D(uShadowMap,q.xy+vec2(s,-s*.3))))+
            step(z,unpackDepth(texture2D(uShadowMap,q.xy+vec2(s*.2,s)))))/3.0;
          sh=mix(sh,1.0,smoothstep(70.0,96.0,vDepth));
        }
      }
      float ao=uAO>.5?mix(.30,1.0,occlusion*occlusion):.86;
      vec3 V=normalize(uEye-vWorld);
      vec3 sky=uHdri>.5?mix(uBounce,uAmbient,N.y*.5+.5):vec3(dot(uAmbient,vec3(.33)));
      vec3 light=sky*ao+uSunColor*wrap*sh*mix(1.0,ao,.62);
      if(uSSS>.5){
        float through=pow(max(0.0,dot(-V,uSunDir)),4.0);
        light+=uSunColor*through*sh*(.55+snow*.5)*occlusion;
      }
      if(uLampStrength>0.0){
        vec3 rel=vWorld-uLamp;float along=dot(rel,uBeam),range=length(rel);
        vec3 side=normalize(cross(vec3(0.0,1.0,0.0),uBeam));
        float ax=dot(rel,side)/max(along,.4),ay=rel.y/max(along,.4);
        float beam=step(.3,along)*exp(-ax*ax*5.5)*smoothstep(.34,-.02,ay)*(1.0-smoothstep(uBeamReach*.3,uBeamReach,range))/(1.0+range*range*.0011);
        light+=vec3(1.0,.93,.80)*beam*uLampStrength*2.3*max(uLampHealth.x,uLampHealth.y)*(.4+.6*ao);
      }
      for(int i=0;i<3;i++){
        if(i>=uStreetCount)break;
        vec3 ray=vWorld-uStreet[i];
        light+=vec3(1.0,.66,.34)*1.5*(1.0-smoothstep(1.0,13.0,length(ray)))*ao;
      }
      vec3 color=sqrt(1.0-exp(-albedo*light*uExposure));
      float haze=(1.0-exp(-max(0.0,vDepth-16.0)*uFogDensity))*exp(-max(0.0,vWorld.y-uFogBase)*.0045);
      vec3 fog=uFogColor+uFogGlow*pow(max(0.0,dot(-V,uSunDir)),5.0);
      gl_FragColor=vec4(mix(color,fog,clamp(haze,0.0,1.0)),1.0);
    }`;
  function compile(type, code) {
    const handle = gl.createShader(type);
    gl.shaderSource(handle, code);
    gl.compileShader(handle);
    if (!gl.getShaderParameter(handle, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(handle));
    return handle;
  }
  const program = gl.createProgram();
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment]
  ]) {
    const handle = compile(type, code);
    gl.attachShader(program, handle);
    gl.deleteShader(handle);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const attributes = [
    ['aPosition', 3, 0],
    ['aUv', 2, 12],
    ['aNormal', 3, 20],
    ['aShade', 1, 32]
  ].map(([name, size, offset]) => ({ loc: gl.getAttribLocation(program, name), size, offset }));
  const place = gl.getAttribLocation(program, 'aPlace'),
    form = gl.getAttribLocation(program, 'aForm');
  const U = new Proxy({}, { get: (cache, name) => (name in cache ? cache[name] : (cache[name] = gl.getUniformLocation(program, name))) });

  function buffer(data) {
    const handle = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, handle);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { buffer: handle, count: data.length / STRIDE };
  }
  const models = species.map((_, i) => [buffer(model(i, 0)), buffer(model(i, 1)), i === 7 ? buffer(model(i, 1)) : buffer(impostor(i))]);
  const bough = (() => {
    const { data, size } = boughTexture();
    return texture(size, size, data, 0);
  })();
  const atlas = texture(CELL * 4, CELL * 4, null, 0);

  function geometry(net) {
    gl.bindBuffer(gl.ARRAY_BUFFER, net.buffer);
    for (const { loc, size, offset } of attributes) if (loc >= 0) gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, offset);
  }
  function enable(on) {
    for (const { loc } of attributes) if (loc >= 0) on ? gl.enableVertexAttribArray(loc) : gl.disableVertexAttribArray(loc);
  }
  // Render every species once into the impostor atlas.
  (function capture() {
    const target = gl.createFramebuffer(),
      depth = gl.createRenderbuffer(),
      w = CELL * 4,
      h = CELL * 4;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, atlas, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.45, 0.35, 0.6, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    for (let i = 0; i < gl.getParameter(gl.MAX_VERTEX_ATTRIBS); i++) gl.disableVertexAttribArray(i);
    gl.useProgram(program);
    enable(true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bough);
    // The impostor sampler must not alias the texture being written.
    gl.uniform1i(U.uBough, 0);
    gl.uniform1i(U.uImpostor, 0);
    gl.uniform1i(U.uShadowMap, 0);
    gl.uniform1f(U.uCapture, 1);
    gl.uniform1f(U.uShadowPass, 0);
    gl.uniform3f(U.uEye, 0, 0.49, -4);
    gl.uniform3f(U.uViewRight, 1, 0, 0);
    gl.uniform3f(U.uViewUp, 0, 1, 0);
    gl.uniform3f(U.uViewForward, 0, 0, 1);
    gl.uniform2f(U.uShift, 0, 0);
    gl.uniform2f(U.uWindClock, 0, 0);
    gl.uniform1f(U.uClip, 3);
    // A distant camera approximates an orthographic view over one unit of tree.
    gl.uniform2f(U.uLens, 8, 4 / 0.53);
    gl.vertexAttrib4f(place, 0, 0, 0, 1);
    gl.vertexAttrib4f(form, 0, 1, 1, 0.5);
    for (let i = 0; i < VARIANTS - 1; i++) {
      gl.viewport((i % 4) * CELL, (i >> 2) * CELL * 2, CELL, CELL * 2);
      geometry(models[i][0]);
      gl.drawArrays(gl.TRIANGLES, 0, models[i][0].count);
    }
    enable(false);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.deleteRenderbuffer(depth);
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1f(U.uCapture, 0);
  })();

  /* ---- Placement, culling and drawing ---- */
  let trees = [],
    total = 0,
    groups,
    capacity = 0;
  const instances = gl.createBuffer();
  function plant(list) {
    total = list.length;
    trees = Array.from({ length: VARIANTS }, () => []);
    for (const [x, y, z, h, seed, variant] of list) {
      const angle = hash(seed + 0.7) * TAU;
      trees[variant].push(x, y, z, h, Math.sin(angle), Math.cos(angle), 0.86 + hash(seed + 3.1) * 0.34, 0.04 + hash(seed + 5.7) * 0.9);
    }
    trees = trees.map(data => new Float32Array(data));
    const most = Math.max(1, ...trees.map(data => data.length / 8));
    if (most > capacity) {
      capacity = most;
      groups = Array.from({ length: 4 }, () => new Float32Array(capacity * 8));
    }
  }
  const counts = [0, 0, 0, 0];
  function push(level, data, i, fade) {
    const target = groups[level],
      o = counts[level]++ * 8;
    for (let k = 0; k < 8; k++) target[o + k] = data[i + k];
    target[o + 7] += Math.floor(fade * 15.99);
  }
  function upload(level) {
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, groups[level].subarray(0, counts[level] * 8), gl.DYNAMIC_DRAW);
  }
  function submit(net, level) {
    if (!counts[level]) return;
    if (instancing) {
      upload(level);
      gl.enableVertexAttribArray(place);
      gl.enableVertexAttribArray(form);
      gl.vertexAttribPointer(place, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(form, 4, gl.FLOAT, false, 32, 16);
      instancing.vertexAttribDivisorANGLE(place, 1);
      instancing.vertexAttribDivisorANGLE(form, 1);
      geometry(net);
      instancing.drawArraysInstancedANGLE(gl.TRIANGLES, 0, net.count, counts[level]);
      instancing.vertexAttribDivisorANGLE(place, 0);
      instancing.vertexAttribDivisorANGLE(form, 0);
      gl.disableVertexAttribArray(place);
      gl.disableVertexAttribArray(form);
    } else {
      geometry(net);
      for (let i = 0; i < counts[level]; i++) {
        gl.vertexAttrib4fv(place, groups[level].subarray(i * 8, i * 8 + 4));
        gl.vertexAttrib4fv(form, groups[level].subarray(i * 8 + 4, i * 8 + 8));
        gl.drawArrays(gl.TRIANGLES, 0, net.count);
      }
    }
  }
  const stats = { near: 0, middle: 0, far: 0 };
  // `view`: eye, right, up, forward, lens, shift, clip, range, near, middle and an optional half-width.
  function begin(view) {
    gl.useProgram(program);
    enable(true);
    gl.uniform3fv(U.uEye, view.eye);
    gl.uniform3fv(U.uViewRight, view.right);
    gl.uniform3fv(U.uViewUp, view.up);
    gl.uniform3fv(U.uViewForward, view.forward);
    gl.uniform2fv(U.uLens, view.lens);
    gl.uniform2fv(U.uShift, view.shift ?? [0, 0]);
    gl.uniform2fv(U.uOblique, view.oblique ?? [0, 0]);
    gl.uniform1f(U.uClip, view.clip);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bough);
    gl.uniform1i(U.uBough, 0);
  }
  function end() {
    enable(false);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  // Culls one species and sorts it into detail levels. Plain numbers in, typed arrays out: no garbage.
  function sort(data, scrub, ex, ez, fx, fz, rx, rz, slope, nearRange, middleRange, range) {
    counts[0] = counts[1] = counts[2] = 0;
    for (let i = 0; i < data.length; i += 8) {
      const dx = data[i] - ex,
        dz = data[i + 2] - ez,
        h = data[i + 3],
        ahead = dx * fx + dz * fz,
        wide = h * 0.34 + 1;
      if (ahead < -wide || ahead > range) continue;
      if (Math.abs(dx * rx + dz * rz) > Math.max(0, ahead) * slope + wide * 1.3 + Math.max(0, -ahead)) continue;
      const d = Math.sqrt(dx * dx + dz * dz),
        scale = clamp(h / 8, 0.5, 1.35),
        near = nearRange * scale,
        middle = middleRange * scale;
      if (scrub) {
        if (d < middleRange * 0.75) push(d < nearRange ? 0 : 1, data, i, clamp((d / (middleRange * 0.75) - 0.75) * 4, 0, 1));
        continue;
      }
      // Detail levels dissolve through each other to hide the switch.
      if (d < near) push(0, data, i, clamp((d / near - 0.8) * 5, 0, 1));
      if (d >= near * 0.78 && d < middle) push(1, data, i, clamp((d / middle - 0.8) * 5, 0, 1));
      if (d >= middle * 0.78) push(2, data, i, clamp((d / range - 0.88) * 8, 0, 1));
    }
  }
  function draw(view, env) {
    if (!total) return;
    begin(view);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.uniform1i(U.uImpostor, 5);
    gl.uniform1i(U.uShadowMap, 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(U.uShadowPass, 0);
    gl.uniform1f(U.uCapture, 0);
    for (const name of ['uSunDir', 'uSunColor', 'uAmbient', 'uBounce', 'uFogColor', 'uFogGlow', 'uLamp', 'uBeam'])
      gl.uniform3fv(U[name], env[name]);
    for (const name of [
      'uFogDensity',
      'uFogBase',
      'uSnowLoad',
      'uExposure',
      'uShadows',
      'uShadowTexel',
      'uAO',
      'uSSS',
      'uHdri',
      'uNoise',
      'uNormals',
      'uLampStrength',
      'uBeamReach'
    ])
      gl.uniform1f(U[name], env[name]);
    gl.uniform2fv(U.uLampHealth, env.uLampHealth);
    gl.uniform2fv(U.uWindClock, env.uWindClock);
    gl.uniformMatrix4fv(U.uLightMatrix, false, env.uLightMatrix);
    gl.uniform1i(U.uStreetCount, env.street.length / 3);
    if (env.street.length) gl.uniform3fv(U['uStreet[0]'], env.street);
    const [ex, , ez] = view.eye,
      f = view.forward,
      r = view.right,
      flat = Math.hypot(f[0], f[2]) || 1;
    const fx = f[0] / flat,
      fz = f[2] / flat,
      rx = r[0],
      rz = r[2],
      slope = (1 + Math.abs(view.shift?.[0] ?? 0)) / view.lens[0];
    stats.near = stats.middle = stats.far = 0;
    for (let v = 0; v < VARIANTS; v++) {
      sort(trees[v], v === 7, ex, ez, fx, fz, rx, rz, slope, view.near, view.middle, view.range);
      stats.near += counts[0];
      stats.middle += counts[1];
      stats.far += counts[2];
      for (let level = 0; level < 3; level++) submit(models[v][level], level);
    }
    end();
  }
  function shadow(matrix, center, radius, wind) {
    if (!total) return;
    begin({ eye: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, 1], lens: [1, 1], clip: 0 });
    gl.uniform1i(U.uImpostor, 0);
    gl.uniform1i(U.uShadowMap, 0);
    gl.uniform1f(U.uShadowPass, 1);
    gl.uniform1f(U.uCapture, 0);
    gl.uniform2fv(U.uWindClock, wind);
    gl.uniformMatrix4fv(U.uLightMatrix, false, matrix);
    for (let v = 0; v < VARIANTS - 1; v++) {
      const data = trees[v];
      counts[3] = 0;
      for (let i = 0; i < data.length; i += 8) {
        const dx = data[i] - center[0],
          dz = data[i + 2] - center[2];
        if (dx * dx + dz * dz < radius * radius) push(3, data, i, 0);
      }
      submit(models[v][1], 3);
    }
    end();
  }
  return {
    plant,
    draw,
    shadow,
    stats,
    get count() {
      return total;
    },
    triangles: models.map(set => set.map(net => net.count / 3))
  };
};
