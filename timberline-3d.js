import { createRallyFleet } from './rally-cars.js';
import { createRallyCockpit } from './rally-cockpit.js';
import { rallyCompetition } from './rally-competition.js';
import { rallyDamage } from './rally-damage.js';
import { createTimberlineEffects } from './rally-effects.js';
import { rallyGarage } from './rally-garage.js';
import { timberlinePhysics } from './rally-physics.js';
import { createRecoveryMeshes } from './rally-recovery.js';
import { rallyWeather } from './rally-weather.js';
import { rallyWinch } from './rally-winch.js';
import { createTimberlineForest } from './timberline-forest.js';
import { createTimberlineFX } from './timberline-fx.js';
import { timberlineGeometry } from './timberline-geometry.js';
import { buildTimberlineLandscape } from './timberline-landscape.js';
import { buildTimberlineTerrain } from './timberline-terrain.js';
export const createTimberline3D = function(canvas,course){
  let engine=createTimberlineRenderer(canvas,course);
  if(!engine)return null;
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    engine=null;
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    try{engine=createTimberlineRenderer(canvas,course);}
    catch(error){console.warn('Timberline could not restore WebGL. The Canvas view remains available.',error);}
  });
  return {
    loadCourse(next){course=next;engine?.loadCourse(next);},
    prepare:()=>engine?.prepare()??[],
    render:frame=>engine?.render(frame)??false,
    get ready(){return Boolean(engine);},
    get photoDepth(){return Boolean(engine?.photoDepth);},
    get software(){return Boolean(engine?.software);},
    draws:()=>engine?.draws?.()??null,
    get unitsPerMeter(){return course.ratio;},
    movePlayer:(...args)=>engine?.movePlayer(...args),
    recoveryProjection:(...args)=>engine?.recoveryProjection(...args),
    recoveryPose:(...args)=>engine?.recoveryPose(...args),
    crowdNear:car=>engine?.crowdNear(car)??false,
    recoveryObstacles:(...args)=>engine?.recoveryObstacles(...args)??[],
    bend:distance=>engine?.bend(distance)??course.bend(distance),
    heading:distance=>engine?.heading(distance)??course.heading(distance),
    mapPosition:distance=>engine?.mapPosition(distance)??course.mapPoint(course.center(distance)),
    playerScreen:()=>engine?.playerScreen()??null,
    viewState:()=>engine?.viewState()??{mode:'chase',veil:0},
    eyeState:()=>engine?.eyeState()??null,
    solidNear:point=>engine?.solidNear(point)??[]
  };
};

// Asked once on a throwaway canvas, because antialiasing must be chosen before the real context exists.
const timberlineSoftware=(()=>{
  let known;
  return ()=>{
    if(known!==undefined)return known;
    const probe=document.createElement('canvas').getContext('webgl');
    if(!probe)return known=false;
    const info=probe.getExtension('WEBGL_debug_renderer_info');
    known=/swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(probe.getParameter(info?info.UNMASKED_RENDERER_WEBGL:probe.RENDERER)));
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    return known;
  };
})();
function createTimberlineRenderer(canvas,course){
  const softwareRenderer=timberlineSoftware();
  const gl = canvas.getContext('webgl', { alpha: true, antialias: !softwareRenderer, premultipliedAlpha: false });
  if (!gl) return null;
  const renderLimit=Math.min(3840,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  const photoDepthSupport=gl.getExtension('WEBGL_depth_texture');
  const instancing=gl.getExtension("ANGLE_instanced_arrays");
  const anisoExt=gl.getExtension('EXT_texture_filter_anisotropic')||gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const fxHelper=createTimberlineFX();
  const fx=fxHelper.state;

  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aColor;
    attribute vec3 aRoad;
    attribute vec3 aNormal;
    uniform vec3 uOrigin, uRight, uUp, uForward;
    uniform vec3 uEye, uViewRight, uViewUp, uViewForward;
    uniform vec2 uLens, uShift;
    uniform float uClip;
    uniform float uSnowSize;
    uniform vec2 uOblique;
    uniform vec4 uDent;
    uniform vec3 uBody;
    uniform mat4 uLightMatrix;
    varying vec3 vColor;
    varying float vDepth;
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying vec3 vLocal;
    varying vec4 vLightPos;
    varying vec3 vRoad;
    // Bodywork crushed at the front, rear, left and right, in proportion to the damage there.
    vec3 crumple(vec3 p) {
      vec3 q=p/uBody;
      float n=sin(q.x*7.3+q.y*11.0+1.3)*sin(q.z*9.1-q.y*6.7+q.x*3.1)*.65+sin(q.x*17.0+q.z*13.0)*sin(q.y*19.0+q.x*5.0+2.0)*.35;
      float low=smoothstep(1.05,.50,q.y);
      float front=smoothstep(.85,1.95,q.z)*uDent.x,back=smoothstep(.95,1.95,-q.z)*uDent.y*(1.0-.75*smoothstep(1.02,1.16,q.y));
      // The bonnet folds up in a ridge while the nose is pushed in, one corner more than the other.
      float fold=exp(-pow((q.z-1.20)/.24,2.0))*smoothstep(.70,.84,q.y)*(1.0-smoothstep(1.03,1.12,q.y))*smoothstep(1.0,.45,abs(q.x));
      q.z-=front*(.27+.17*n+.05*q.x)*(.55+.45*low);
      q.y+=uDent.x*fold*(.15+.05*sin(q.x*5.0+.6))+front*n*.055-front*low*.035;
      q.x+=front*n*.045;
      float lid=exp(-pow((q.z+1.62)/.20,2.0))*smoothstep(.72,.90,q.y)*(1.0-smoothstep(1.02,1.12,q.y));
      q.z+=back*(.24+.16*n-.05*q.x)*(.6+.4*low);
      q.y+=uDent.y*lid*(.09+.04*sin(q.x*6.0))+back*n*.06;
      float side=q.x<0.0?uDent.z:uDent.w;
      float door=smoothstep(.52,.90,abs(q.x))*exp(-pow((q.z+.10)/.92,2.0))*smoothstep(.12,.36,q.y)*(1.0-smoothstep(.98,1.24,q.y));
      q.x-=sign(q.x)*side*door*(.155+.085*n);
      return q*uBody;
    }
    void main() {
      vec3 place=aPosition,facing=aNormal;
      if(dot(uDent,vec4(1.0))>.002){
        place=crumple(aPosition);
        if(dot(aNormal,aNormal)>.1){
          vec3 t=normalize(abs(aNormal.y)<.9?cross(vec3(0.0,1.0,0.0),aNormal):cross(vec3(1.0,0.0,0.0),aNormal)),b=cross(aNormal,t);
          facing=normalize(cross(crumple(aPosition+t*.03)-place,crumple(aPosition+b*.03)-place));
        }
      }
      vec3 world = uOrigin + uRight * place.x + uUp * place.y + uForward * place.z;
      vec3 delta = world - uEye;
      float depth = dot(delta, uViewForward);
      gl_Position = vec4(dot(delta, uViewRight) * uLens.x, dot(delta, uViewUp) * uLens.y,
                         depth * 1.0001 - uClip, depth);
      gl_Position.xy += uShift*depth;
      // The ice mirror clips everything below its plane without a fragment discard.
      if(uOblique.y>.5)gl_Position.z=(world.y-uOblique.x)*1.2-depth;
      vLocal=aPosition;
      // Car meshes pack their surface class above the red channel's color range.
      float surfaceClass=floor(aColor.r*.5);
      vColor=vec3(aColor.r-2.0*surfaceClass,aColor.gb);
      vDepth = depth;
      vWorld = world;
      vNormal = uRight*facing.x+uUp*facing.y+uForward*facing.z;
      vLightPos = uLightMatrix * vec4(world, 1.0);
      vRoad=surfaceClass>.5?vec3(0.0,0.0,-surfaceClass):aRoad;
      float pSize = uSnowSize * (vColor.r < 0.36 ? 2.6 + aColor.g * 2.1 : aColor.g > .40 ? aColor.g * 8.2 : (.42 + aColor.g)) / max(depth, 1.0);
      gl_PointSize = clamp(pSize, 1.0, vColor.r < 0.36 || aColor.g > .40 ? 240.0 : 30.0);
    }`;
  const derivatives=gl.getExtension('OES_standard_derivatives');
  const fullFragment = (derivatives?'#extension GL_OES_standard_derivatives : enable\n':'')+`
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec3 vColor;
    varying float vDepth;
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying vec3 vLocal;
    varying vec4 vLightPos;
    varying vec3 vRoad;
    uniform float uOpacity;
    uniform bool uMirror;
    uniform sampler2D uReflection,uSnowNormal,uRoadNormal,uShadowMap,uRoadData,uMaterials,uNoise;
    uniform float uFrozenWater,uCourseMeters,uShadowTexel,uRoadWidth;
    uniform vec2 uCoating;
    uniform vec4 uWear;
    uniform vec3 uBroken;
    uniform vec3 uShell;
    uniform vec3 uFogColor,uFogGlow,uSun,uSunColor,uAmbient,uBounce,uEnvTop,uEnvMid,uEnvLow,uLamp,uBeam,uEye;
    uniform float uFogDensity,uFogBase,uExposure,uCover,uNight,uDirectional,uInterior;
    uniform float uSnowPack,uTestSurface,uBeamReach,uLampStrength,uDisplay;
    uniform vec3 uStreet[3];
    uniform int uStreetCount;
    uniform vec3 uDrift;
    uniform vec2 uResolution,uLampHealth;
    uniform float uFxNoise,uFxNormals,uFxRoughness,uFxAO,uFxHdri,uFxShadows,uFxReflection,uFxSSS;
    uniform float uCarPass,uHasIceRefl;
    uniform vec3 uCarPos[6];
    uniform vec3 uCarFwd[6];
    uniform vec3 uCarRight[6];
    uniform int uCarCount;
    uniform bool uSnow,uGround,uTrack;
    float unpackDepth(vec4 c){return dot(c,vec4(1.0,1.0/255.0,1.0/65025.0,1.0/16581375.0));}
    float dither(vec2 p){return fract(52.9829189*fract(dot(floor(p),vec2(.06711056,.00583715))));}
    vec4 noiseAt(vec2 p){return texture2D(uNoise,p);}
    float sampleShadow(vec3 N,float ndl){
      vec3 q=vLightPos.xyz*.5+.5;
      if(q.x<.01||q.x>.99||q.y<.01||q.y>.99||q.z>.995||q.z<0.0)return 1.0;
      float z=q.z-mix(.0034,.0009,ndl),t=uShadowTexel;
      if(uFxShadows<.80){
        float lit=step(z,unpackDepth(texture2D(uShadowMap,q.xy+vec2(-t*.7,-t*.4))))+step(z,unpackDepth(texture2D(uShadowMap,q.xy+vec2(t*.7,-t*.3))))+
          step(z,unpackDepth(texture2D(uShadowMap,q.xy+vec2(-t*.2,t*.8))));
        return lit/3.0;
      }
      // Eight taps on a rotated disc give a soft, dithered penumbra.
      float a=dither(gl_FragCoord.xy)*6.2831853,c=cos(a),s=sin(a),lit=0.0;
      mat2 turn=mat2(c,s,-s,c);t*=2.1;
      lit+=step(z,unpackDepth(texture2D(uShadowMap,q.xy+turn*vec2(.95,.10)*t)));
      lit+=step(z,unpackDepth(texture2D(uShadowMap,q.xy+turn*vec2(-.62,.72)*t)));
      lit+=step(z,unpackDepth(texture2D(uShadowMap,q.xy+turn*vec2(-.35,-.90)*t)));
      lit+=step(z,unpackDepth(texture2D(uShadowMap,q.xy+turn*vec2(.42,.50)*t)));
      lit+=step(z,unpackDepth(texture2D(uShadowMap,q.xy+turn*vec2(.30,-.42)*t)));
      lit+=step(z,unpackDepth(texture2D(uShadowMap,q.xy+turn*vec2(-.52,.05)*t)));
      lit+=step(z,unpackDepth(texture2D(uShadowMap,q.xy+turn*vec2(.02,.98)*t)));
      lit+=step(z,unpackDepth(texture2D(uShadowMap,q.xy+turn*vec2(.08,.05)*t)));
      return lit*.125;
    }
    // Procedural environment: snowfield, tree line, horizon haze and sky, blurred by roughness.
    vec3 environment(vec3 R,float rough){
      if(uFxHdri<.5)return vec3(dot(uAmbient,vec3(.34)))*1.1;
      vec3 sky=mix(uEnvLow,uEnvMid,smoothstep(0.0,.34,R.y));
      sky=mix(sky,uEnvTop,smoothstep(.24,.92,R.y));
      sky*=sky*1.55;
      float soft=.02+rough*.55,angle=atan(R.x,R.z);
      float ridge=.07+.055*sin(angle*3.0+1.0)+.035*sin(angle*7.0)+.022*sin(angle*23.0)*(1.0-rough);
      vec3 trees=uAmbient*vec3(.055,.075,.08)+uFogColor*uFogColor*.18;
      vec3 snow=uBounce*.85+uSunColor*.22*max(0.0,uSun.y);
      vec3 c=mix(snow,trees,smoothstep(-.10-soft,-.02+soft,R.y)*(1.0-rough*.6));
      c=mix(c,sky,smoothstep(ridge-soft,ridge+soft,R.y));
      float s=max(0.0,dot(R,uSun));
      return c+uSunColor*(pow(s,mix(220.0,9.0,rough))*mix(1.4,.10,rough)+pow(s,7.0)*.10);
    }
    vec3 bend(vec3 N,vec3 p,vec2 uv,vec2 n){
      ${derivatives?`vec3 dpx=dFdx(p),dpy=dFdy(p);vec2 dux=dFdx(uv),duy=dFdy(uv);
      vec3 px=cross(dpy,N),py=cross(N,dpx);
      vec3 T=px*dux.x+py*duy.x,B=px*dux.y+py*duy.y;
      float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12));
      return normalize(N+(T*n.x+B*n.y)*k);`:'return normalize(N+vec3(n.x,0.0,n.y));'}
    }
    void finish(vec3 light,float haze,float alpha,vec3 V){
      vec3 shown=sqrt(1.0-exp(-max(light,0.0)*uExposure));
      float air=(1.0-exp(-max(0.0,vDepth-16.0)*uFogDensity))*exp(-max(0.0,vWorld.y-uFogBase)*.0045);
      vec3 fog=uFogColor+uFogGlow*pow(max(0.0,dot(-V,uSun)),5.0);
      gl_FragColor=vec4(mix(shown,fog,clamp(air-haze,0.0,1.0)),alpha);
    }
    vec3 headlights(vec3 N,out float glow){
      glow=0.0;
      if(uLampStrength<=0.0)return vec3(0.0);
      vec3 rel=vWorld-uLamp;float along=dot(rel,uBeam);
      if(along<.25)return vec3(0.0);
      vec3 side=normalize(cross(vec3(0.0,1.0,0.0),uBeam));
      float lateral=dot(rel,side),range=length(rel),ay=(rel.y+.10)/along,light=0.0;
      for(int i=0;i<2;i++){
        float offset=i==0?-.62:.62,health=i==0?uLampHealth.x:uLampHealth.y,ax=(lateral-offset)/along;
        light+=health*(exp(-ax*ax*30.0)*1.15+exp(-ax*ax*5.0)*.38);
      }
      // A soft cut-off sits just above the horizon. The lower spill lights the snow ahead of the bumper.
      light*=smoothstep(uBeamReach>80.0?.16:.055,-.035,ay)*(.30+.70*smoothstep(-.42,-.05,ay));
      light*=(1.0-smoothstep(uBeamReach*.35,uBeamReach*1.15,range))/(1.0+range*range*.0010);
      glow=light*uLampStrength;
      return vec3(1.0,.94,.82)*glow*2.6*(.35+.65*max(0.0,dot(N,-normalize(rel))+.35));
    }
    void main(){
      if(uMirror){gl_FragColor=vec4(texture2D(uReflection,vColor.xy).rgb*.92+vec3(.012,.018,.024),1.0);return;}
      vec3 V=normalize(uEye-vWorld);
      if(uSnow){
        vec2 q=gl_PointCoord-.5;float r=length(q);
        bool smoke=vColor.r<.36;
        float puff=vColor.g>.40||smoke?texture2D(uNoise,gl_PointCoord*.31+vec2(vColor.r*7.3,vColor.g*3.1)).r:.6;
        bool cloud=smoke||vColor.g>.40;
        float shape=cloud?smoothstep(.50,.06,r+(.5-puff)*.34)*(smoke?.62:.50):1.0-smoothstep(.10,.50,r);
        vec3 albedo=smoke?mix(vec3(.03),vec3(.16,.17,.18),vColor.r/.36):cloud?vec3(.84,.88,.93):vec3(1.02,1.06,1.10);
        vec3 light=albedo*(uAmbient*.95+uBounce*.35+uSunColor*(smoke?.35:cloud?.30+.46*smoothstep(.34,-.30,q.y+(puff-.5)*.6):.55));
        if(uFxSSS>.5&&!smoke)light+=uSunColor*pow(max(0.0,dot(-V,uSun)),5.0)*.85;
        float glow;light+=albedo*headlights(-uBeam,glow)*.35;
        finish(light,0.0,uOpacity*shape*vColor.b*(cloud?smoothstep(.8,4.2,vDepth):1.0),V);return;
      }
      vec3 face=vec3(0.0,1.0,0.0);
      ${derivatives?'face=normalize(cross(dFdx(vWorld),dFdy(vWorld)));if(dot(face,V)<0.0)face=-face;':''}
      vec3 N=face;
      if(dot(vNormal,vNormal)>.2){N=normalize(vNormal);if(dot(N,face)<-.05)N=-N;}
      float cls=vRoad.z<-1.5||uCarPass>.5?-vRoad.z:0.0;
      vec3 albedo=vColor,emission=vec3(0.0);
      float rough=.86,metal=0.0,ao=1.0,snowy=0.0,ice=0.0,coat=0.0,contact=1.0;
      float press01=0.0;
      bool detail=uDirectional>.5;
      bool noisy=uFxNoise>.5&&detail,bumpy=uFxNormals>.5&&detail;
      vec2 wp=vWorld.xz;

      if(uTrack){
        // Pressed ribbons: vColor holds strength, soil and distance along the tire.
        float lug=smoothstep(-.25,.45,cos(vColor.b*402.124));
        albedo=mix(vec3(.60,.67,.74),vec3(.30,.26,.22),vColor.g);
        vec3 light=albedo*albedo*(uAmbient*.80+uSunColor*max(0.0,uSun.y)*(.55+.35*lug));
        finish(light,0.0,uOpacity*vColor.r*mix(.52,.88,lug),V);return;
      }
      if(uGround&&cls<.5){
        bool ribbon=vRoad.z>=0.0;
        vec4 n1=vec4(.5,.5,0.0,.5),n2=n1,n3=n1;
        if(noisy){n1=noiseAt(wp*.0173);n2=noiseAt(wp*.097+.37);if(uFxNoise>.8)n3=noiseAt(wp*.43+.11);else n3=n2;}
        float across=vRoad.y,edge=min(across,1.0-across);
        float lane=ribbon?smoothstep(-.006,.030,edge+(n2.r-.5)*.070):0.0;
        // Zone ends fade over a few metres instead of stopping on a straight line.
        float sid=floor(vRoad.z+.01),blendIn=clamp((vRoad.z-sid)*2.1,0.0,1.0);
        if(uTestSurface>=0.0){sid=uTestSurface;blendIn=1.0;}
        if(uFrozenWater>.5){sid=3.0;blendIn=1.0;lane=1.0;}
        float zone=smoothstep(.0,.30,blendIn*1.30-n2.a*.9-.05+step(.99,blendIn));
        vec3 fresh=vec3(.915,.940,.972)*mix(.955,1.035,n1.r)*mix(.975,1.02,n3.g);
        float wear=0.0,press=0.0,height=.5;vec2 tilt=vec2(0.0);
        vec2 uv=vec2((across-.5)*.977*uRoadWidth/5.0+.5+(n1.g-.5)*.050,vRoad.x*uCourseMeters);
        if(lane>.01&&uFrozenWater<.5){
          wear=texture2D(uRoadData,vec2(fract(vRoad.x),across)).r;
          vec4 rt=texture2D(uRoadNormal,uv);
          press=rt.a;height=rt.b;tilt=rt.rg*2.0-1.0;
          // A second, wandering set of tracks hides the tile.
          vec4 rs=texture2D(uRoadNormal,vec2(uv.x+.31+(n1.r-.5)*.34,uv.y+.27));
          float other=smoothstep(.45,.62,n1.a);
          press=mix(press,max(press*.55,rs.a),other);height=mix(height,rs.b,other);tilt=mix(tilt,rs.rg*2.0-1.0,other);
        }
        press01=max(press,lane*.5);
        vec3 firm=mix(vec3(.775,.825,.880),vec3(.835,.875,.918),n2.r);
        firm=mix(firm,vec3(.640,.710,.775),clamp(press*.62+wear*.42,0.0,.90));
        firm=mix(firm,vec3(.585,.560,.530),.34*press*smoothstep(.52,.86,n1.g+n2.g*.25));
        rough=mix(.84,mix(.66,.38,clamp(press*.7+wear*.6,0.0,1.0)),lane);
        // Polished glaze shows through where cars have braked and turned.
        float glaze=smoothstep(.60,.80,n1.a)*smoothstep(.15,.75,press+wear*.8)*lane;
        firm=mix(firm,vec3(.50,.605,.690),glaze*.55);rough=mix(rough,.20,glaze*.8);
        vec3 road=firm;
        float loose=uSnowPack*(1.0-wear*.88);
        if(sid>.5&&sid<1.5)road=mix(vec3(.875,.905,.945),firm,.30+press*.45);
        else if(sid>1.5&&sid<2.5)road=vec3(.87,.91,.95);
        else if(sid>3.5){
          bool deck=sid>4.5&&sid<5.5,tar=sid>5.5;
          vec3 bare=tar?mix(vec3(.205,.222,.245),vec3(.300,.310,.325),n3.g*.7+n2.r*.3):
            deck?vec3(.430,.335,.250)*mix(.72,1.16,n3.r):mix(vec3(.360,.318,.275),vec3(.560,.515,.455),n3.g);
          float show=smoothstep(.30,.58,press*.50+wear*.35+n2.g*.42+n1.r*.40-loose*.60+(tar?.06:deck?.35:.02)-smoothstep(.11,.0,edge)*.45);
          if(uFxNoise<.5)show=.80;
          // Damp slush collects between the bare patches and the snow.
          float slush=show*(1.0-show)*4.0;
          vec3 mixed=mix(firm*vec3(.93,.94,.95),bare,show);
          road=mix(mixed,vec3(.455,.470,.485),slush*.46);
          rough=mix(mix(rough,tar?.62:.88,show),.26,slush*.62+(tar?show*.25*n1.b:0.0));
          tilt*=mix(1.0,tar?.22:.60,show);height=mix(height,n3.g,show);
          if(!tar&&!deck)tilt+=(vec2(n3.r,n3.a)-.5)*1.1*show;
        }
        road=mix(road,vec3(.895,.925,.958),loose*.52*(1.0-press*.45));
        ice=(sid>2.5&&sid<3.5)?(uFrozenWater>.5?1.0:lane*zone):0.0;
        road=mix(firm,road,sid<2.5||sid>3.5?zone:1.0);
        albedo=mix(fresh,road,lane);
        if(ice>.0){
          float veins=noisy?max(n2.b*.85,noiseAt(wp*.031+.13).b):0.0;
          vec4 blown=noisy?noiseAt(vec2(uv.x*.21+n1.r*.25,uv.y*.055)):vec4(.5);
          float dust=noisy?clamp(smoothstep(.50,.98,blown.r*.52+n3.g*.30+n2.a*.20+(1.0-min(1.0,edge*8.0+uFrozenWater))*.42-wear*.25+uSnowPack*.35)+n3.r*.10-.03,0.0,1.0):.12;
          vec3 deep=mix(vec3(.205,.290,.345),vec3(.365,.470,.535),n1.r*.6+n3.r*.35);
          deep=mix(deep,vec3(.80,.87,.92),veins*.50);
          vec3 frozen=mix(deep,vec3(.86,.90,.945),dust*.82);
          albedo=mix(albedo,frozen,ice);
          rough=mix(rough,mix(.060,.62,dust),ice);
          tilt*=1.0-ice*.94;height=mix(height,.5,ice);ice*=1.0-dust*.88;
        }
        if(vColor.r<.60&&!ribbon&&uFrozenWater<.5)albedo=vColor;
        snowy=1.0-ice;
        if(bumpy&&vDepth<120.0){
          float fade=1.0-smoothstep(55.0,120.0,vDepth),soft=(1.0-lane*.72)*(1.0-ice);
          vec2 sn=(texture2D(uSnowNormal,wp*.34).rg*2.0-1.0)*.62+(texture2D(uSnowNormal,wp*.052+.4).rg*2.0-1.0)*.85;
          N=normalize(N+vec3(sn.x,0.0,sn.y)*fade*soft*.62);
          if(lane>.01&&uFrozenWater<.5)N=normalize(mix(N,bend(N,vWorld,vec2(-uv.x,uv.y),vec2(-tilt.x,tilt.y)*1.15),lane*fade));
        }
        if(uFxAO>.5&&detail){
          ao*=mix(1.0,mix(.58,1.10,smoothstep(.18,.62,height)),lane*(1.0-ice)*(1.0-smoothstep(40.0,95.0,vDepth)));
          ao*=mix(.86,1.05,n2.r);
        }
        if(uDrift.z>.05&&detail&&vDepth<95.0){
          // Wind-blown spindrift snakes across the surface in strong weather.
          float stream=noiseAt(vec2(wp.x*.045-uDrift.x,wp.y*.16-uDrift.y)).a*noiseAt(vec2(wp.x*.021-uDrift.x*.7,wp.y*.05+.3)).r;
          float veil=smoothstep(.16,.62,stream)*uDrift.z*.8;
          albedo=mix(albedo,vec3(.93,.95,.98),veil*.75);rough=mix(rough,.9,veil);ice*=1.0-veil;
        }
        // Occlusion below every visible car: a wide sill shadow and four tight contact patches.
        if(uFxAO>.5&&detail&&vDepth<90.0){
          for(int i=0;i<6;i++){
            if(i>=uCarCount)break;
            vec3 rel=vWorld-uCarPos[i];
            if(abs(rel.y)>2.2)continue;
            float lx=abs(dot(rel,uCarRight[i])),lz=dot(rel,uCarFwd[i]);
            vec2 gap=max(vec2(lx-.72,abs(lz)-1.78),0.0);
            float d=length(gap);
            if(d>1.2)continue;
            float under=1.0-smoothstep(-.02,1.02,d);
            float az=abs(lz)-1.23;
            float spot=1.0-smoothstep(.10,.44,length(vec2((lx-.86)*1.35,az)));
            contact*=(1.0-.80*under*under)*(1.0-.62*spot);
          }
        }
      }else if(cls>7.5&&cls<8.5){
        // Rock and snow, blended by slope, height and drift noise.
        float forest=clamp(vColor.g,0.0,1.0);
        vec4 broad=vec4(.5),fine=vec4(.5);
        if(noisy){
          vec3 w=abs(N);w=w*w;w/=w.x+w.y+w.z;
          vec4 a=noiseAt(vWorld.zy*.0091),b=noiseAt(wp*.0091),c=noiseAt(vWorld.xy*.0091);broad=a*w.x+b*w.y+c*w.z;
          a=noiseAt(vWorld.zy*.083);b=noiseAt(wp*.083);c=noiseAt(vWorld.xy*.083);fine=a*w.x+b*w.y+c*w.z;
          if(bumpy){
            vec2 k=(texture2D(uSnowNormal,(w.x>w.z?vWorld.zy:vWorld.xy)*.11).rg*2.0-1.0)*(1.0-w.y)+(texture2D(uSnowNormal,wp*.021).rg*2.0-1.0)*w.y;
            float f=.75*(1.0-smoothstep(160.0,620.0,vDepth));
            N=normalize(N+(w.x>w.z?vec3(0.0,k.y,k.x):vec3(k.x,k.y,0.0))*(1.0-w.y)*f+vec3(k.x,0.0,k.y)*w.y*.42*f);
          }
        }
        float strata=noisy?noiseAt(vec2(vWorld.y*.031+broad.r*.35,wp.x*.0021+wp.y*.0017)).g:.5;
        vec3 rock=mix(vec3(.225,.240,.270),vec3(.430,.425,.430),fine.r*.55+strata*.50);
        rock=mix(rock,vec3(.330,.290,.255),smoothstep(.62,.85,broad.a)*.4);
        rock*=mix(1.0,.55,fine.b*.7);
        float line=.655-(vColor.b-.5)*1.15+(broad.g-.5)*.34+(fine.r-.5)*.22;
        snowy=smoothstep(line-.075,line+.095,N.y);
        albedo=mix(rock,vec3(.885,.918,.960)*mix(.94,1.03,broad.r),snowy);
        if(forest>.02){
          // Distant woodland is a dark, broken canopy over the snow.
          float leaf=noisy?noiseAt(vec2(wp.x+wp.y*.31,wp.y-wp.x*.23)*.29+vWorld.y*.05).g:.5;
          float canopy=smoothstep(.10,.62,forest)*mix(.45,1.0,smoothstep(.25,.62,leaf*.7+broad.g*.35));
          albedo=mix(albedo,mix(vec3(.170,.225,.225),vec3(.400,.460,.475),leaf*.75),canopy*smoothstep(150.0,330.0,vDepth)*.78);
          snowy*=1.0-canopy*.7;
        }
        rough=mix(.80,.86,snowy);
        if(uFxAO>.5)ao*=mix(1.0,mix(.56,1.08,fine.r*.6+broad.r*.4),1.0-snowy*.75);
      }else if(cls>8.5&&cls<9.5){
        // Glacial ice: dark core, bright rims and trapped air.
        float rim=pow(1.0-abs(dot(N,V)),1.6);
        vec4 grainy=noisy?noiseAt(vec2(vWorld.x+vWorld.z,vWorld.y*.7)*.23):vec4(.5,.5,0.0,.5);
        albedo=mix(vec3(.270,.520,.640),vec3(.700,.870,.935),clamp(rim*.75+grainy.r*.45+grainy.b*.5,0.0,1.0));
        float cap=smoothstep(.45,.80,N.y+(grainy.g-.5)*.4);
        albedo=mix(albedo,vec3(.90,.935,.97),cap);
        if(bumpy)N=normalize(N+(vec3(grainy.r,grainy.g,grainy.a)-.5)*.34);
        rough=mix(.11,.8,cap);snowy=.55;ice=0.0;coat=1.0-cap;
      }else if(cls>9.5&&cls<10.5){
        // Stacked logs with dark chinking.
        float log=fract(vWorld.y*3.1),round=1.0-pow(abs(log*2.0-1.0),3.0);
        float grainy=noisy?noiseAt(vec2((vWorld.x+vWorld.z)*.09,vWorld.y*1.7)).g:.5;
        albedo=vColor*mix(.62,1.12,grainy)*mix(.35,1.0,smoothstep(0.0,.28,round));
        if(bumpy)N=normalize(N+vec3(0.0,(.5-log)*1.25,0.0));
        rough=.86;if(uFxAO>.5)ao*=mix(.6,1.0,round);
      }else if(cls>10.5){
        albedo=vec3(.905,.935,.970);snowy=1.0;
        if(bumpy)N=normalize(N+vec3(texture2D(uSnowNormal,wp*.31).rg-.5,0.0).xzy*.6);
      }else if(uCarPass>.5){
        vec4 flake=noisy?noiseAt(vLocal.xz*1.7+vLocal.y):vec4(.5);
        if(cls<1.5){albedo=vec3(.035,.050,.062);rough=.045;coat=1.0;}
        else if(cls<2.5){albedo=vColor*mix(.70,1.05,flake.g);rough=.90;}
        else if(cls<3.5){albedo=vColor*1.02;rough=.30;metal=.82;coat=.25;}
        else if(cls<4.5){
          albedo=vColor;rough=.40;coat=1.0;
          if(uFxNoise>.5)albedo*=mix(.975,1.025,noiseAt(vLocal.zy*9.0).g);
        }else if(cls<5.5){albedo=vColor;rough=.10;coat=1.0;emission=vColor*(.32+uNight*2.4);}
        else if(cls<6.5){albedo=vColor*mix(.86,1.08,flake.g);rough=.54;coat=.12;}
        else {albedo=vColor*.82;rough=.12;coat=1.0;emission=vColor*vColor*(.16+uNight*.55);}
        if(uWear.x+uWear.y+uWear.z+uWear.w+uBroken.x>.002){
          vec3 q=vLocal/uShell;
          float side=q.x<0.0?uWear.z:uWear.w;
          float hurt=max(max(smoothstep(.75,1.75,q.z)*uWear.x,smoothstep(.85,1.75,-q.z)*uWear.y),
            side*smoothstep(.62,.86,abs(q.x))*(1.0-smoothstep(1.2,1.7,abs(q.z))));
          if(cls<1.5){
            // Cracks run out from the point of impact and cross in rings. Then the pane turns to crumbs with holes in it.
            bool screen=q.z>.05&&abs(q.x)<.78;
            float loss=screen?uBroken.x:max(q.z<-.75?uWear.y*1.05-.22:0.0,side*1.05-.30);
            vec2 c=screen?vec2(q.x-.22,(q.y-1.12)*1.7):vec2(q.z*.8+.2,(q.y-1.12)*1.6);
            float r=length(c),a=atan(c.y,c.x),jag=sin(a*5.0+r*19.0)*.10+sin(a*11.0-r*31.0)*.05;
            float spoke=abs(fract(a*2.23+jag)-.5),ring=abs(fract(r*6.5+jag*1.6)-.5),reach=loss*1.25;
            float line=max(smoothstep(.055/(.35+r*2.2),.0,spoke),smoothstep(.07,.0,ring)*step(.35,fract(a*1.1+floor(r*6.5)*.37)));
            line*=smoothstep(reach,reach*.45,r)*step(.05,loss);
            float crumbs=smoothstep(.62,.80,loss);
            vec2 id=floor((c+jag*.05)*26.0);float bit=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5);
            line=max(line,crumbs*(.35+.5*bit));
            albedo=mix(albedo,vec3(.70,.78,.82),line*.85);rough=mix(rough,.55,line);coat*=1.0-line*.7;
            float hole=crumbs*step(r+bit*.16,.10+(loss-.62)*1.05);
            if(hole>.5){albedo=vec3(.012,.015,.018);rough=1.0;coat=0.0;}
          }else{
            if(cls>4.5&&cls<5.5&&q.z>.5&&q.y<1.0&&(q.x<0.0?uBroken.y:uBroken.z)<.5||cls>6.5&&uWear.y>.62&&q.x<0.0){
              albedo=vec3(.055,.065,.075);emission=vec3(0.0);rough=.62;coat=.25;
            }
            if(noisy&&hurt>.04&&cls<4.5){
              // Long scrapes down to primer and bare metal, with chips around them.
              float line=noiseAt(vec2(vLocal.z*.16+vLocal.x*.10,vLocal.y*2.6+vLocal.x*.22)).g*.62+noiseAt(vLocal.zy*vec2(.6,4.4)+vLocal.x*.7).r*.38;
              float chip=noiseAt(vLocal.zy*1.9+vLocal.x*1.3).b;
              float gone=smoothstep(.80-hurt*.30,.86-hurt*.28,line+.10*chip);
              vec3 bare=cls<2.5?vec3(.12,.13,.14):mix(vec3(.30,.31,.32),vec3(.58,.60,.62),chip);
              albedo=mix(albedo,bare,gone*.9);rough=mix(rough,.58,gone);coat*=1.0-gone*.85;
              albedo*=1.0-hurt*.16;coat*=1.0-hurt*.25;
            }
          }
        }
        if(uCoating.x>.004&&cls>1.5&&cls<7.5&&cls!=5.0){
          // Spray collects behind the arches, along the sills, on the tail and on flat ledges.
          float low=1.0-smoothstep(.20,.72,vLocal.y);
          float arch=0.0;
          for(int i=0;i<2;i++){vec2 d=vec2(vLocal.z-(i==0?-1.34:1.10),vLocal.y-.34);arch=max(arch,1.0-smoothstep(.40,.82,length(d)));}
          float tail=smoothstep(-1.55,-2.0,vLocal.z)*smoothstep(1.30,.60,vLocal.y);
          float ledge=smoothstep(.55,.95,abs(N.y))*.50;
          float cake=cls<2.5?.62:max(max(low*.85,arch*.95),max(tail*.95,ledge));
          float broken=noisy?noiseAt(vLocal.zy*.55+vLocal.x*.21).r*.55+noiseAt(vLocal.zy*2.3+vLocal.x).g*.45:.5;
          float deposit=smoothstep(.72,.98,cake*uCoating.x*1.15+broken*.62);
          vec3 slush=mix(vec3(.85,.89,.93),mix(vec3(.36,.31,.26),vec3(.52,.50,.48),broken),uCoating.y);
          albedo=mix(albedo,slush,deposit*.94);rough=mix(rough,.84,deposit);metal*=1.0-deposit;coat*=1.0-deposit;
          emission*=1.0-deposit*.6;snowy=deposit*(1.0-uCoating.y)*.6;
          if(bumpy)N=normalize(N+(vec3(flake.r,flake.g,flake.a)-.5)*deposit*.5);
        }
        if(uFxAO>.5)ao*=mix(.42,1.0,smoothstep(.10,.62,vLocal.y+(cls<2.5?.45:0.0)));
      }else if(detail){
        float lum=dot(vColor,vec3(.30,.55,.15));
        float tile=vColor.r>vColor.b*1.23?4.0:(lum>.30&&lum<.56&&abs(vColor.r-vColor.b)<.045)?5.0:3.0;
        vec2 uv=abs(N.y)>.55?wp:abs(N.x)>.55?vWorld.zy:vWorld.xy;
        vec4 m=texture2D(uMaterials,vec2((tile+.01+.98*fract(uv.x*.62))/8.0,fract(uv.y*.62)));
        if(noisy)albedo*=mix(.88,1.10,m.r);
        rough=uFxRoughness>.5?m.g:.8;metal=uInterior>.5?0.0:m.b*.6;
        if(uFxAO>.5)ao*=mix(.62,1.0,m.a);
        if(lum>.80)snowy=.8;
      }

      vec3 base=albedo*albedo;
      float ndl=max(0.0,dot(N,uSun)),shade=1.0;
      if(uFxShadows>.5&&detail&&vDepth<100.0&&uSunColor.r>.02)
        shade=mix(sampleShadow(N,max(0.0,dot(face,uSun))),1.0,smoothstep(74.0,100.0,vDepth));
      vec3 sky=uFxHdri>.5?mix(uBounce,uAmbient,smoothstep(-.9,.9,N.y)):vec3(dot(uAmbient,vec3(.34)));
      if(uInterior>.5)sky=sky*.95+uSunColor*.10;
      float direct=ndl;
      vec3 bleed=vec3(0.0);
      if(uFxSSS>.5&&snowy>.01){
        // Light enters snow and ice, softens the terminator and returns cooler from the shadows.
        float wrapped=clamp((dot(N,uSun)+.34)/1.34,0.0,1.0);
        direct=mix(ndl,wrapped,.55*snowy);
        bleed=uAmbient*vec3(.02,.075,.17)*snowy*(1.0-ndl*shade);
        bleed+=uSunColor*vec3(.95,.80,.62)*pow(max(0.0,dot(-V,uSun)),4.0)*snowy*shade*.16*(1.0-N.y*.6);
      }
      vec3 light=base*(1.0-metal)*(sky*ao*contact+uSunColor*direct*shade*mix(1.0,ao*contact,.45)+bleed);

      float gloss=uFxRoughness>.5?rough:.9;
      if(!detail)gloss=max(gloss,.35);
      vec3 H=normalize(uSun+V);
      float nv=max(.001,dot(N,V)),power=mix(420.0,7.0,sqrt(gloss));
      vec3 f0=mix(vec3(.042),base,metal);
      float fresnel=pow(1.0-nv,5.0);
      if(uFxRoughness>.5){
        float spec=pow(max(0.0,dot(N,H)),power)*(power+6.0)*.030*(1.0-gloss*.72);
        light+=uSunColor*f0*spec*ndl*shade*2.2*contact;
        if(snowy>.3&&noisy&&vDepth<34.0&&uCarPass<.5){
          // Individual crystals catch the light as the camera moves.
          float cellSize=vDepth<8.0?110.0:vDepth<17.0?62.0:34.0;vec2 id=floor(wp*cellSize);
          vec3 h=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));h+=dot(h,h.yzx+33.33);
          vec3 facet=normalize(fract((h.xxy+h.yzz)*h.zyx)*2.0-1.0);
          float glint=smoothstep(.986,.999,abs(dot(facet,H)))*(1.0-smoothstep(18.0,34.0,vDepth));
          glint*=1.0-smoothstep(.12,.42,length(fract(wp*cellSize)-.5));
          light+=uSunColor*glint*shade*snowy*1.1*(1.0-.75*press01);
        }
      }
      vec3 R=reflect(-V,N);
      if(uCarPass>.5||coat>.0||metal>.0){
        vec3 mirror=environment(R,gloss*.8);
        if(uFxReflection>.5){
          float amount=uCarPass>.5?coat*(cls<1.5?.20+.80*fresnel:.045+.72*fresnel):coat*(.05+.6*fresnel);
          vec3 clear=environment(R,.06);
          light=light*(1.0-amount*.55)+clear*amount*(.35+.65*contact);
        }
        light+=mirror*f0*metal*(.35+.65*ao);
      }else if(uFxRoughness>.5&&detail){
        light+=environment(R,gloss)*(.018+fresnel*.30)*(1.0-gloss)*ao;
      }
      if(uGround&&ice>.02&&uFxReflection>.5){
        vec3 mirror=environment(R,.05);
        if(uHasIceRefl>.5){
          vec2 suv=gl_FragCoord.xy/max(uResolution,vec2(1.0));
          vec2 ripple=(vec2(noiseAt(wp*.11).g,noiseAt(wp*.11+.4).g)-.5)*.018;
          vec3 planar=texture2D(uReflection,clamp(suv+ripple,.004,.996)).rgb;
          // The mirror image is stored for display. Return it to light before blending.
          mirror=-log(max(vec3(.02),1.0-min(planar*planar,.97)))/uExposure;
        }
        float amount=ice*clamp(.10+.82*pow(1.0-nv,2.6),0.0,.86)*(1.0-smoothstep(.10,.60,gloss)*.8);
        light=mix(light,mirror*vec3(.90,.96,1.0),amount);
      }

      float glow;
      light+=base*(1.0-metal*.5)*headlights(N,glow)*mix(1.0,contact,.7);
      for(int i=0;i<3;i++){
        if(i>=uStreetCount)break;
        vec3 ray=vWorld-uStreet[i];float d=length(ray);
        float pool=(1.0-smoothstep(1.0,15.0,d))*smoothstep(.2,2.4,-ray.y)*max(.15,dot(N,-ray/d));
        light+=base*vec3(1.0,.64,.32)*pool*2.0*contact;
      }
      if(uNight>0.0&&cls<.5&&!uGround){
        float lit=smoothstep(.19,.47,vColor.r-vColor.b)*smoothstep(.42,.69,vColor.g);
        emission+=vec3(1.0,.62,.24)*lit*1.7*uNight;
      }
      light+=emission;
      if(uDisplay>0.0)light=mix(light,vColor*vColor*2.6/uExposure,uDisplay);
      finish(light,glow*.10,uOpacity,V);
    }`;
  // Without a graphics processor every pixel is worked out by the CPU, so that case gets a much shorter shader:
  // the same colors, sun, sky light, fog and headlights, without bumps, reflections, soft shadows or glints.
  const liteBody=`
      vec3 N=dot(vNormal,vNormal)>.2?normalize(vNormal):vec3(0.0,1.0,0.0);
      float cls=vRoad.z<-1.5||uCarPass>.5?-vRoad.z:0.0,contact=1.0;
      vec3 albedo=vColor,emission=vec3(0.0);
      if(uTrack){
        albedo=mix(vec3(.60,.67,.74),vec3(.30,.26,.22),vColor.g);
        finish(albedo*albedo*(uAmbient*.80+uSunColor*max(0.0,uSun.y)*.75),0.0,uOpacity*vColor.r*.72,V);return;
      }
      if(uGround&&cls<.5){
        bool ribbon=vRoad.z>=0.0;
        float across=vRoad.y,lane=ribbon?smoothstep(-.006,.030,min(across,1.0-across)):0.0,sid=floor(vRoad.z+.01);
        if(uTestSurface>=0.0)sid=uTestSurface;
        vec3 fresh=ribbon||vColor.r>=.60?vec3(.905,.932,.966):vColor;
        if(uFrozenWater>.5)albedo=vec3(.62,.71,.78);
        else if(lane>.01){
          float wear=texture2D(uRoadData,vec2(fract(vRoad.x),across)).r;
          float press=texture2D(uRoadNormal,vec2((across-.5)*.977*uRoadWidth/5.0+.5,vRoad.x*uCourseMeters)).a;
          vec3 road=mix(vec3(.805,.850,.900),vec3(.640,.710,.775),clamp(press*.62+wear*.42,0.0,.90));
          if(sid>.5&&sid<2.5)road=mix(vec3(.875,.908,.947),road,.35);
          else if(sid>2.5&&sid<3.5)road=mix(vec3(.47,.57,.64),vec3(.70,.78,.84),press);
          else if(sid>3.5)road=mix(road,sid>5.5?vec3(.27,.285,.30):sid>4.5?vec3(.43,.335,.25):vec3(.46,.42,.37),clamp(.35+press*.6-uSnowPack*.5,0.0,1.0));
          albedo=mix(fresh,road,lane);
        }else albedo=fresh;
        if(vDepth<45.0)for(int i=0;i<6;i++){
          if(i>=uCarCount)break;
          vec3 rel=vWorld-uCarPos[i];
          vec2 gap=max(vec2(abs(dot(rel,uCarRight[i]))-.72,abs(dot(rel,uCarFwd[i]))-1.78),0.0);
          contact*=1.0-.72*(1.0-smoothstep(0.0,.9,length(gap)))*step(abs(rel.y),2.2);
        }
      }else if(cls>7.5&&cls<8.5){
        float snow=smoothstep(.56,.74,N.y-(vColor.b-.5)*-1.15);
        albedo=mix(vec3(.33,.335,.35),vec3(.875,.905,.945),snow);
        albedo=mix(albedo,vec3(.28,.34,.35),smoothstep(.10,.62,vColor.g)*smoothstep(150.0,330.0,vDepth)*.55);
      }else if(cls>8.5&&cls<9.5)albedo=mix(vec3(.36,.60,.71),vec3(.88,.92,.96),smoothstep(.45,.80,N.y));
      else if(cls>10.5)albedo=vec3(.905,.935,.970);
      else if(uCarPass>.5){
        if(cls<1.5)albedo=vec3(.10,.14,.17);
        else if(cls>4.5&&cls<5.5||cls>6.5)emission=vColor*vColor*(.25+uNight*1.2);
        albedo=mix(albedo,vec3(.72,.75,.78),uCoating.x*.45*(1.0-smoothstep(.20,.80,vLocal.y)));
      }
      vec3 light=albedo*albedo*contact*(mix(uBounce,uAmbient,N.y*.5+.5)+uSunColor*max(0.0,dot(N,uSun)));
      if(uLampStrength>0.0){float glow;light+=albedo*albedo*headlights(N,glow)*contact;}
      for(int i=0;i<3;i++){
        if(i>=uStreetCount)break;
        light+=albedo*albedo*vec3(1.0,.64,.32)*1.4*(1.0-smoothstep(1.0,14.0,length(vWorld-uStreet[i])));
      }
      finish(light+emission,0.0,uOpacity,V);
    }`;
  const fragmentSource=softwareRenderer?fullFragment.slice(0,fullFragment.indexOf('      vec3 face=vec3('))+liteBody:fullFragment;

  // Compact RGBA8 depth shadow map shader (universal WebGL 1.0).
  const shadowVert = `
    attribute vec3 aPosition;
    uniform vec3 uOrigin, uRight, uUp, uForward;
    uniform mat4 uLightMatrix;
    void main(){
      vec3 world = uOrigin + uRight * aPosition.x + uUp * aPosition.y + uForward * aPosition.z;
      gl_Position = uLightMatrix * vec4(world, 1.0);
    }`;
  const shadowFrag = `
    precision mediump float;
    vec4 packDepth(float v){
      vec4 enc = vec4(1.0, 255.0, 65025.0, 16581375.0) * v;
      enc = fract(enc);
      enc -= enc.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
      return enc;
    }
    void main(){ gl_FragColor = packDepth(gl_FragCoord.z); }`;

  // Fullscreen sky dome + post-process (volumetric fog/shafts, motion blur, bloom, ACES color grade).
  const quadVert = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
  const skyFrag = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vUv;
    uniform sampler2D uNoise;
    uniform vec3 uViewRight,uViewUp,uViewForward,uSun,uSunTint;
    uniform vec2 uLens;
    uniform float uFxHdri,uNight,uTime,uOvercast;
    uniform vec3 uSkyTop,uSkyMid,uSkyBot,uFogGlow;
    void main(){
      vec2 ndc=vUv*2.0-1.0;
      vec3 dir=normalize(uViewForward+uViewRight*(ndc.x/uLens.x)+uViewUp*(ndc.y/uLens.y));
      vec3 sun=normalize(uSun);
      float h=clamp(dir.y,0.0,1.0);
      vec3 col=mix(uSkyBot,uSkyMid,smoothstep(0.0,.26,h));
      col=mix(col,uSkyTop,smoothstep(.18,.85,h));
      if(uFxHdri>.5){
        float sd=max(0.0,dot(dir,sun)),clear=1.0-uOvercast;
        if(uNight>.4&&dir.y>.02){
          // Stars thin out toward the horizon.
          vec2 p=dir.xz/(dir.y+.35)*92.0,id=floor(p);
          vec3 q=fract(vec3(id.xyx)*.1031);q+=dot(q,q.yzx+33.33);float r=fract((q.x+q.y)*q.z);
          float star=step(.972,r)*(1.0-smoothstep(.03,.26,length(fract(p)-.5)));
          col+=vec3(.80,.88,1.0)*star*(.3+.7*fract(r*91.0))*smoothstep(.02,.3,dir.y)*clear*smoothstep(.4,1.0,uNight);
        }
        // Two cloud decks: high cirrus streaks and broken cumulus lit from the sun side.
        if(dir.y>.004){
          vec2 plane=dir.xz/(dir.y+.13);
          float wisps=texture2D(uNoise,plane*vec2(.045,.13)+uTime*.0011).r*texture2D(uNoise,plane*vec2(.11,.29)-uTime*.0013).g;
          col=mix(col,mix(col,vec3(1.0),.55)+uFogGlow*.5,smoothstep(.22,.62,wisps)*.42*clear*smoothstep(.03,.25,h)*(1.0-uNight*.8));
          vec2 q=plane*.062+uTime*.0019;
          float body=texture2D(uNoise,q).r*.62+texture2D(uNoise,q*2.7+.3).g*.27+texture2D(uNoise,q*7.0).g*.11;
          float ahead=texture2D(uNoise,q+sun.xz*.022).r;
          float cover=smoothstep(.56-uOvercast*.40,.82-uOvercast*.25,body);
          vec3 tint=mix(uSkyMid*vec3(.80,.83,.90),mix(vec3(1.0),uSunTint,.55)*(1.0-uNight*.86),clamp((body-ahead)*2.4+.55,0.0,1.0));
          tint=mix(tint,uSkyBot*.93,uOvercast*.75);
          col=mix(col,tint,cover*smoothstep(.02,.22,h)*mix(.78,.62,uOvercast));
        }
        vec3 halo=uNight>.7?vec3(.34,.46,.70):uSunTint;
        col+=halo*(pow(sd,9.0)*.13+pow(sd,70.0)*.26)*clear;
        col=mix(col,uNight>.7?vec3(.90,.94,1.0):vec3(1.0,.985,.94),smoothstep(uNight>.7?.99972:.99925,uNight>.7?.99980:.99968,sd)*clear);
        col+=uFogGlow*pow(sd,5.0)*(1.0-smoothstep(0.0,.3,h))*.6;
      }
      gl_FragColor=vec4(col,1.0);
    }`;
  const postFrag = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vUv;
    uniform sampler2D uScene,uSceneDepth;
    uniform vec4 uPhoto;
    uniform vec3 uPhotoDOF,uSunTint;
    uniform vec2 uTexel,uSunScreen,uBlurDir;
    uniform float uScreenAO,uNear,uSmooth;
    uniform float uFxVolumetric,uFxMotionBlur,uFxGrade;
    uniform float uSpeed,uTime,uNight,uSunVisible,uSnowCover;
    float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
    float metres(vec2 uv){return uNear/max(.00012,2.0001-2.0*texture2D(uSceneDepth,uv).r);}
    // Edge-directed smoothing for branches, rails and bodywork.
    vec3 antialias(vec2 uv){
      vec3 m=texture2D(uScene,uv).rgb;
      if(uSmooth<.5)return m;
      float nw=luma(texture2D(uScene,uv+vec2(-1.0,-1.0)*uTexel).rgb),ne=luma(texture2D(uScene,uv+vec2(1.0,-1.0)*uTexel).rgb);
      float sw=luma(texture2D(uScene,uv+vec2(-1.0,1.0)*uTexel).rgb),se=luma(texture2D(uScene,uv+vec2(1.0,1.0)*uTexel).rgb),c=luma(m);
      float low=min(c,min(min(nw,ne),min(sw,se))),high=max(c,max(max(nw,ne),max(sw,se)));
      if(high-low<max(.035,high*.09))return m;
      vec2 dir=vec2(-((nw+ne)-(sw+se)),(nw+sw)-(ne+se));
      float shrink=1.0/(min(abs(dir.x),abs(dir.y))+max((nw+ne+sw+se)*.03125,.0078));
      dir=clamp(dir*shrink,-8.0,8.0)*uTexel;
      vec3 a=.5*(texture2D(uScene,uv+dir*(-1.0/6.0)).rgb+texture2D(uScene,uv+dir*(1.0/6.0)).rgb);
      vec3 b=a*.5+.25*(texture2D(uScene,uv-dir*.5).rgb+texture2D(uScene,uv+dir*.5).rgb);
      float l=luma(b);return l<low||l>high?a:b;
    }
    void main(){
      vec2 uv=vUv;
      vec3 col=antialias(uv);
      if(uScreenAO>.5){
        float d=metres(uv);
        if(d<140.0){
          float reach=clamp(.42/d/max(uTexel.y,.0001)*.9,2.5,46.0),spin=hash(gl_FragCoord.xy)*6.2831853,hidden=0.0;
          for(int i=0;i<8;i++){
            float a=spin+float(i)*2.39996,r=reach*sqrt((float(i)+.7)/8.0);
            vec2 at=vec2(cos(a),sin(a))*r*uTexel;
            // Opposite taps cancel the slope of flat ground.
            float m0=metres(uv+at),m1=metres(uv-at),gap=d-.5*(m0+m1),jump=max(abs(d-m0),abs(d-m1));
            hidden+=smoothstep(.012,.16,gap/max(1.0,d*.035))*(1.0-smoothstep(.28+d*.012,.95+d*.03,jump));
          }
          col*=1.0-min(.50,hidden*.070)*(1.0-smoothstep(70.0,140.0,d));
        }
      }
      if(uFxMotionBlur>.01&&uSpeed>.18){
        vec2 c=uv-vec2(.5,.42);
        float edge=clamp(length(c*vec2(1.0,1.35))*1.45-.18,0.0,1.0),road=smoothstep(.58,.08,uv.y)*.85+.15;
        float strength=clamp(uSpeed*uSpeed*.034*uFxMotionBlur*edge*road,0.0,.055);
        vec2 vel=normalize(c+uBlurDir+vec2(.0001))*strength;
        vec3 acc=col;float total=1.0,jitter=hash(gl_FragCoord.xy+3.0)*.8;
        for(int i=1;i<=6;i++){float t=(float(i)-jitter)/6.0,w=1.0-t*.5;acc+=texture2D(uScene,clamp(uv-vel*t,.002,.998)).rgb*w;total+=w;}
        col=acc/total;
      }
      if(uFxVolumetric>.5){
        float low=smoothstep(.62,.30,uv.y)*smoothstep(.0,.42,uv.y)*(.022+uSnowCover*.060);
        col+=mix(vec3(.42,.50,.62),uSunTint*.8,uSunVisible*.55)*low*(1.0-uNight*.80);
        if(uSunVisible>.01){
          vec2 d=uSunScreen-uv;float dist=length(d*vec2(1.5,1.0)),shafts=0.0,jitter=hash(gl_FragCoord.xy);
          for(int i=0;i<10;i++){
            float t=(float(i)+jitter)/10.0;
            float l=luma(texture2D(uScene,clamp(uv+d*t*.86,.002,.998)).rgb);
            shafts+=smoothstep(.74,.99,l)*(1.0-t*.35);
          }
          col+=(1.0-col)*uSunTint*shafts*.1*smoothstep(1.15,.02,dist)*.55*uSunVisible*(1.0-uNight*.7);
        }
      }
      if(uFxGrade>.5){
        vec3 bloom=vec3(0.0);
        for(int i=0;i<8;i++){
          float a=float(i)*.7854+.3,r=(i<4?5.0:13.0);vec2 o=vec2(cos(a),sin(a))*r*uTexel*max(1.0,1.0/(uTexel.y*900.0));
          vec3 t=texture2D(uScene,uv+o).rgb;bloom+=max(vec3(0.0),t-.90)*(i<4?1.4:.8)+max(0.0,max(t.r,max(t.g,t.b))-.80)*t*uNight*.40;
        }
        col+=bloom*.16;
        // Gentle film curve, saturation, split tone and vignette.
        col=clamp(col,0.0,1.0);
        col=mix(col,col*col*(3.0-2.0*col),.34);
        float l=luma(col);
        col=mix(vec3(l),col,1.13);
        col+=mix(vec3(-.012,.000,.026),vec3(.016,.007,-.010),smoothstep(.18,.86,l));
        vec2 v=(uv-.5)*vec2(1.05,1.15);
        col*=clamp(1.0-dot(v,v)*.34,.72,1.0);
        col+=(hash(gl_FragCoord.xy+fract(uTime)*97.0)-.5)*.012;
      }
      if(uPhoto.w>.5){
        if(uPhotoDOF.x>.001){
          float m=uPhotoDOF.z/max(.00012,2.0001-2.0*texture2D(uSceneDepth,uv).r);
          float radius=min(9.0,abs(m-uPhotoDOF.y)/max(2.0,m)*7.0)*uPhotoDOF.x;
          vec2 tap=uTexel*radius;
          vec3 soft=texture2D(uScene,uv+vec2(tap.x,0.0)).rgb+texture2D(uScene,uv-vec2(tap.x,0.0)).rgb+
            texture2D(uScene,uv+vec2(0.0,tap.y)).rgb+texture2D(uScene,uv-vec2(0.0,tap.y)).rgb+
            texture2D(uScene,uv+tap*.7).rgb+texture2D(uScene,uv-tap*.7).rgb+texture2D(uScene,uv+vec2(tap.x,-tap.y)*.7).rgb+texture2D(uScene,uv+vec2(-tap.x,tap.y)*.7).rgb;
          col=mix(col,soft*.125,smoothstep(0.0,4.0,radius)*.85);
        }
        col=clamp((col*exp2(uPhoto.x)-.5)*uPhoto.y+.5,0.,1.);
        if(uPhoto.z>.5&&uPhoto.z<1.5)col*=vec3(.88,1.,1.14);
        if(uPhoto.z>1.5&&uPhoto.z<2.5)col*=vec3(1.12,1.01,.88);
        if(uPhoto.z>2.5)col=vec3(dot(col,vec3(.25,.60,.15)));
      }
      gl_FragColor=vec4(col,1.0);
    }`;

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
  const roadAttribute=gl.getAttribLocation(program,'aRoad');
  const normalAttribute=gl.getAttribLocation(program,'aNormal');
  gl.vertexAttrib3f(roadAttribute,0,0,-1);
  gl.vertexAttrib3f(normalAttribute,0,0,0);
  gl.enableVertexAttribArray(positions);
  gl.enableVertexAttribArray(colors);
  const uniforms = Object.fromEntries(
    ['Oblique','Noise','RoadWidth','FogGlow','FogBase','SunColor','Ambient','Bounce','EnvTop','EnvMid','EnvLow','Exposure','Drift','Interior','FrozenWater','Materials','CourseMeters','ShadowTexel','Coating','Origin','Right','Up','Forward','Eye','ViewRight','ViewUp','ViewForward','Lens','Shift','Opacity','Clip','Snow','SnowSize','Ground','Track','FogColor','Sun','Lamp','Beam','FogDensity','Cover','Night','Directional','Mirror','Reflection','SnowNormal','RoadNormal','ShadowMap','LightMatrix','Resolution','FxNoise','FxNormals','FxRoughness','FxAO','FxHdri','FxShadows','FxReflection','FxSSS','CarPass','HasIceRefl','CarCount']
      .concat(['RoadData','SnowPack','TestSurface','BeamReach','LampStrength','StreetCount','Display','LampHealth','Dent','Body','Wear','Broken','Shell']).map(name => [name, gl.getUniformLocation(program, 'u' + name)])
  );
  const streetLoc=gl.getUniformLocation(program,'uStreet[0]');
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
    photo:gl.getUniformLocation(postProgram,'uPhoto'),
    photoDOF:gl.getUniformLocation(postProgram,'uPhotoDOF'),
    depth:gl.getUniformLocation(postProgram,'uSceneDepth'),
    pos: gl.getAttribLocation(postProgram, 'aPos'),
    scene: gl.getUniformLocation(postProgram, 'uScene'),
    texel: gl.getUniformLocation(postProgram, 'uTexel'),
    sunScreen: gl.getUniformLocation(postProgram, 'uSunScreen'),
    blurDir: gl.getUniformLocation(postProgram, 'uBlurDir'),
    volumetric: gl.getUniformLocation(postProgram, 'uFxVolumetric'),
    screenAO:gl.getUniformLocation(postProgram,"uScreenAO"),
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
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);

  function uploadCanvasTex(canvasEl, unitIndex) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unitIndex);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if(canvasEl.data)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,canvasEl.size,canvasEl.size,0,gl.RGBA,gl.UNSIGNED_BYTE,canvasEl.data);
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
  const materialsTex=uploadCanvasTex(fxHelper.createMaterialAtlas(),6);
  const noiseTex=uploadCanvasTex(fxHelper.createNoiseAtlas(),7);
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
  const iceReflW = 768, iceReflH = 432;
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
  let sceneFbo = null, sceneTex = null, sceneDepth = null, sceneDepthTex = null, sceneW = 0, sceneH = 0, sceneReady = false, usingDepthTexture=false;
  let rejectedDepthSize=null;
  function ensureSceneFbo(w, h, depthTexture=false) {
    if(rejectedDepthSize?.[0]===w&&rejectedDepthSize[1]===h)depthTexture=false;
    if (sceneFbo && sceneW === w && sceneH === h&&depthTexture===usingDepthTexture) return sceneReady;
    usingDepthTexture=depthTexture;
    if (!sceneFbo) {
      sceneFbo = gl.createFramebuffer();
      sceneTex = gl.createTexture();
      sceneDepth = gl.createRenderbuffer();
    }
    sceneW = w; sceneH = h;
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
    if(depthTexture){
      sceneDepthTex??=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,sceneDepthTex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT,w,h,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,sceneDepthTex,0);
    }else{
      gl.bindRenderbuffer(gl.RENDERBUFFER, sceneDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sceneDepth);
    }
    sceneReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if(!sceneReady&&depthTexture){
      rejectedDepthSize=[w,h];
      return ensureSceneFbo(w,h,false);
    }
    return sceneReady;
  }

  // Minimal 4x4 orthographic light-view-projection matrix builder (column-major).
  function buildLightMatrix(centerPos, lightDir, halfSpan = 56, halfDepth = 92) {
    const f = unit(lightDir.map(v => -v)); // looking from sun toward centerPos
    const r = unit(cross(up, f));
    const u = cross(f, r);
    const e = add(centerPos, scale(f, -40));
    const sx = 1 / halfSpan, sy = 1 / halfSpan, sz = 1 / halfDepth;
    // Whole-texel steps keep static shadows from shimmering as the camera travels.
    const texel=2*halfSpan/shadowSize,snap=v=>Math.round(v/texel)*texel;
    const tx = snap(-dot(r, e)), ty = snap(-dot(u, e)), tz = -dot(f, e);
    return new Float32Array([
      r[0]*sx, u[0]*sy, f[0]*sz, 0,
      r[1]*sx, u[1]*sy, f[1]*sz, 0,
      r[2]*sx, u[2]*sy, f[2]*sz, 0,
      tx*sx,   ty*sy,   tz*sz,   1
    ]);
  }
  const identityLight = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);

  const up = [0, 1, 0], east = [1, 0, 0], north = [0, 0, 1], origin = [0, 0, 0];
  // Vectors made while drawing or moving a car come from a pool that is reused every frame, so a race creates
  // almost no garbage. Anything that must outlive the frame is copied out in render(). Outside those calls
  // (building models, tests) every vector is new.
  const pool=[],rowPool=[];
  let pooling=false,used=0,rowsUsed=0;
  const vec=(x,y,z)=>{
    if(!pooling)return [x,y,z];
    const v=used<pool.length?pool[used]:(pool[used]=[.5,.5,.5]);
    used++;v[0]=x;v[1]=y;v[2]=z;
    return v;
  };
  // Models built on first sight keep their vectors.
  const unpooled=make=>{const before=pooling;pooling=false;try{return make();}finally{pooling=before;}};
  const add = (a, b) => vec(a[0]+b[0],a[1]+b[1],a[2]+b[2]);
  const subtract = (a, b) => vec(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const scale = (a, k) => vec(a[0]*k,a[1]*k,a[2]*k);
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const cross = (a, b) => vec(a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]);
  const unit = a => scale(a, 1 / (Math.sqrt(a[0]*a[0]+a[1]*a[1]+a[2]*a[2]) || 1));
  const wrap = (n, size) => ((n % size) + size) % size;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hold = (a, b, t) => a + (b - a) * t;
  const blend = (a, b, t) => vec(hold(a[0],b[0],t),hold(a[1],b[1],t),hold(a[2],b[2],t));

  let rows,rowCount,trackLength,unitsPerMeter;
  let roadMeshes=[],terrainMeshes=[],landscape;
  const center=distance=>course.centerInto(distance,vec(0,0,0));
  function track(distance) {
    const point = center(distance);
    const heading = unit(subtract(center(distance + 18), center(distance - 18)));
    const incoming = unit(subtract(point, center(distance - 92)));
    const outgoing = unit(subtract(center(distance + 92), point));
    const bend = clamp(dot(cross(incoming, outgoing), up) * 6, -1, 1);
    const right = unit(add(unit(cross(up, heading)), scale(up, -course.bank * bend)));
    const above=unit(cross(heading, right));
    if(!pooling)return { point, right, forward: heading, up: above, bend };
    const row=rowPool[rowsUsed]??=({point,right,forward:heading,up:above,bend:.5});
    rowsUsed++;row.point=point;row.right=right;row.forward=heading;row.up=above;row.bend=bend;
    return row;
  }

  function surface(row, lateral, elevation = 0) {
    return add(add(row.point, scale(row.right, lateral)), scale(row.up, elevation));
  }


  const horizontal = v => unit(vec(v[0],0,v[2]));
  const trackHeading = row => Math.atan2(row.forward[0],row.forward[2]);
  const wrapAngle = angle => wrap(angle + Math.PI,2*Math.PI) - Math.PI;

  function locate(point, estimate) {
    let distance = estimate, row;
    for (let i = 0; i < 4; i++) {
      row = track(distance);
      const correction = dot(subtract(point,row.point),horizontal(row.forward))*unitsPerMeter;
      if (Math.abs(correction)<.12) break;
      distance += correction;
    }
    row = track(distance);
    const lateral = dot(subtract(point,row.point),horizontal(row.right))/Math.hypot(row.right[0],row.right[2]);
    return { distance, lateral, row };
  }

  function movePlayer(player, rotation, distanceStep) {
    const before=pooling,mark=used,rowMark=rowsUsed;
    pooling=true;
    try{return timberlinePhysics.sweepSteps(player,rotation,distanceStep,course,sweepPlayer);}
    finally{pooling=before;used=mark;rowsUsed=rowMark;}
  }
  function sweepPlayer(player, rotation, distanceStep) {
    const lane=player.x??player.lane;
    const physics=timberlinePhysics;
    const row = track(player.distance);
    const heading = wrapAngle((player.heading ?? trackHeading(row) + player.yaw*Math.PI/180) + rotation);
    const direction = heading + player.slip;
    const travel = [Math.sin(direction),0,Math.cos(direction)];
    const start=surface(row,lane*5);
    const point = add(start,scale(travel,distanceStep/unitsPerMeter));
    const estimate=player.distance + dot(travel,horizontal(row.forward))*distanceStep;
    const next = locate(point,estimate);
    const angle=wrapAngle(heading-trackHeading(next.row));
    const [sx,,sz]=player.spec?.size??[1,1,1];
    const limit=Math.min(physics.FIELD_LIMIT*5,
      boundary(estimate)-.94*sx*Math.abs(Math.cos(angle))-1.87*sz*Math.abs(Math.sin(angle)));
    const delta=next.lateral-lane*5;
    let hit=null;
    if(Math.abs(next.lateral)>limit && Math.sign(next.lateral)*delta>0){
      const side=Math.sign(next.lateral);
      const normal=scale(horizontal(next.row.right),-side);
      hit={ id:'fence-'+side,type:boundary(estimate)<8?'bridge':'fence',nx:normal[0],nz:normal[2],
        t:clamp((side*limit-lane*5)/delta,0,1) };
    }
    if(Math.abs(lane*5)>course.width(player.distance)-1 || Math.abs(next.lateral)>course.width(player.distance)-1){
      const obstacles=landscape.nearby(point[0],point[2]);
      for(const z of [-1.13*sz,0,1.13*sz]){
        const x=Math.sin(heading)*z, y=Math.cos(heading)*z;
        const contact=physics.sweepObstacle([start[0]+x,start[2]+y],[point[0]+x,point[2]+y],obstacles,.93*sx,hit?.t??1);
        if(contact)hit={...contact,offset:z};
      }
    }
    const clearance=Math.min(.22,.025+(hit?.penetration??0));
    const moved=hit ? locate(add(blend(start,point,hit.t),[hit.nx*clearance,0,hit.nz*clearance]),
      hold(player.distance,estimate,hit.t)) : next;
    const impact=hit ? {...hit,
      nx:hit.nx*Math.cos(heading)-hit.nz*Math.sin(heading),
      nz:hit.nx*Math.sin(heading)+hit.nz*Math.cos(heading)} : null;
    return {
      heading, distance:moved.distance,
      x:clamp(moved.lateral/5,-physics.FIELD_LIMIT,physics.FIELD_LIMIT),
      yaw:wrapAngle(heading-trackHeading(moved.row)) * 180/Math.PI,
      impact:impact??(Math.abs(lane)*5<=course.width(player.distance)+.65&&Math.abs(moved.lateral)>course.width(moved.distance)+.65
        ?{id:'snowbank-'+Math.sign(moved.lateral),type:'snowbank',nx:-Math.sign(moved.lateral)*Math.cos(angle),
          nz:-Math.sign(moved.lateral)*Math.sin(angle),offset:0}:null)
    };
  }

  function rgb(hex) {
    const h = hex.slice(1);
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  }

  function triangle(out, a, b, c, color) {
    const normal = unit(cross(subtract(b, a), subtract(c, a)));
    const brightness = .79 + Math.max(0, (normal[0]*-.38+normal[1]*.83+normal[2]*-.39)) * .21;
    const r=color[0]*brightness,g=color[1]*brightness,l=color[2]*brightness;
    out.push(a[0],a[1],a[2],r,g,l);out.push(b[0],b[1],b[2],r,g,l);out.push(c[0],c[1],c[2],r,g,l);
  }

  function quad(out, a, b, c, d, color) {
    triangle(out, a, b, c, color);
    triangle(out, a, c, d, color);
  }

  const geometry=timberlineGeometry;
  function upload3(data){
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    return buffer;
  }
  function mesh(data, dynamic = false) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    return { buffer, count: data.length / 6 };
  }
  // Static models get welded normals, so curved parts shade smoothly and corners stay crisp.
  function smoothMesh(source,crease=42,options){
    if(!source.length)return mesh(source);
    const {data,normals}=geometry.smooth(source,crease,options);
    const net=mesh(data);
    net.normalBuffer=upload3(normals);
    return net;
  }
  const release=net=>{for(const key of ['buffer','roadBuffer','normalBuffer'])if(net?.[key])gl.deleteBuffer(net[key]);};

  const boundary=d=>course.fence(d);
  const roadScale=d=>course.width(d)/5;
  // Shoulder heights soften the lip of the ploughed road before dropping into terrain.
  // The outermost pair is a skirt that buries the edge of the ribbon in the terrain mesh.
  const half=[1.3,2.4,3.5,4.85,5.15,5.55,6.1,6.7,7.4,8.4,10.4,13,16,20,26,33,42,47];
  const widths=[...half.slice().reverse().map(v=>-v),0,...half];
  const roadHeight=(lateral,distance=0)=>course.shoulderHeight(lateral,distance);

  function snowHeight(point, distance) {
    const pose = locate(point,distance);
    return surface(pose.row,pose.lateral,roadHeight(pose.lateral,pose.distance))[1];
  }
  const hash = n => {
    const value = Math.sin(n * 127.1 + 11.27) * 43758.5453123;
    return value - Math.floor(value);
  };
  function boundMesh(data,net=smoothMesh(data,38)) {
    let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
    for(let i=0;i<data.length;i+=6) {
      minX=Math.min(minX,data[i]);maxX=Math.max(maxX,data[i]);
      minZ=Math.min(minZ,data[i+2]);maxZ=Math.max(maxZ,data[i+2]);
    }
    return {net,x:(minX+maxX)/2,z:(minZ+maxZ)/2,radius:Math.hypot(maxX-minX,maxZ-minZ)/2};
  }
  const materialNames=['snow','loose','offroad','ice','gravel','wood','asphalt'];
  function buildRoad(){
    const count=rowCount*2,step=trackLength/count,columns=widths.length;
    const road=Array.from({length:count},(_,i)=>track(step*i));
    const materials=Array.from({length:count},(_,i)=>materialNames.indexOf(course.surface(step*(i+.5),0)));
    // Snow lumps along the ploughed lip are visual only. They fade out before the drivable lane.
    const lump=(lane,d,x,z)=>{
      const a=Math.abs(lane);
      if(a<5.2||a>41)return 0;
      const rise=Math.min(1,(a-5.2)/.9),crest=Math.exp(-(((a-6.5)/1.15)**2));
      return rise*((fxHelper.noise(x*.62,z*.62)-.45)*(.13+crest*.24)+(fxHelper.noise(x*1.9,z*1.9)-.5)*(.045+crest*.10));
    };
    const points=road.map((row,i)=>{
      const d=step*i,k=roadScale(d);
      return widths.map(w=>{
        const x=w*k,skirt=Math.abs(w)>42;
        const p=surface(row,x,skirt?-13:roadHeight(x,d));
        p[1]+=lump(w,d,p[0],p[2]);
        return p;
      });
    });
    const fade=(i,id,direction)=>{
      for(let n=0;n<6;n++)if(materials[wrap(i+direction*n,count)]!==id)return n;
      return 6;
    };
    const quads=count*(columns-1),data=new Float32Array(quads*36),lane=new Float32Array(quads*18);
    let o=0,r=0;
    for(let i=0;i<count;i++){
      const next=(i+1)%count,id=materials[i];
      const blendA=Math.min(fade(i-1,id,-1),fade(i,id,1))/6*.47,blendB=Math.min(fade(i,id,-1),fade(i+1,id,1))/6*.47;
      for(let j=0;j<columns-1;j++){
        const y0=.5+widths[j]*.1,y1=.5+widths[j+1]*.1;
        for(const [row,k,u,v,z] of [[i,j,i,y0,blendA],[next,j,i+1,y0,blendB],[next,j+1,i+1,y1,blendB],[i,j,i,y0,blendA],[next,j+1,i+1,y1,blendB],[i,j+1,i,y1,blendA]]){
          const p=points[row][k];
          data[o++]=p[0];data[o++]=p[1];data[o++]=p[2];data[o++]=.90;data[o++]=.93;data[o++]=.97;
          lane[r++]=u/count;lane[r++]=v;lane[r++]=id+z;
        }
      }
    }
    const {normals}=geometry.smooth(data,75,{unbake:false,upward:true});
    const rowsPerChunk=40,span=rowsPerChunk*(columns-1);
    roadMeshes=Array.from({length:Math.ceil(count/rowsPerChunk)},(_,i)=>{
      const part=data.subarray(i*span*36,(i+1)*span*36),net=mesh(part);
      net.normalBuffer=upload3(normals.subarray(i*span*18,(i+1)*span*18));
      net.roadBuffer=upload3(lane.subarray(i*span*18,(i+1)*span*18));
      return boundMesh(part,net);
    });
  }
  // A course is built in stages, so the loading screen can show progress between them.
  function* courseSteps(nextCourse){
    if(landscape){
      for(const net of [landscape.frozenWater,landscape.banner,landscape.testMarkers,...landscape.figures(),
        ...terrainMeshes.map(c=>c.net),...roadMeshes.map(c=>c.net),...landscape.chunks.map(c=>c.net)])release(net);
    }
    course=nextCourse;
    ({rows,length:trackLength,ratio:unitsPerMeter}=course);
    rowCount=rows.length;
    buildRoad();
    yield 'terrain';
    const terrain=buildTimberlineTerrain({course,rows,noise:fxHelper.noise,fbm:fxHelper.fbm,hash});
    terrainMeshes=terrain.tiles.map(({data,normals})=>{
      const net=mesh(data);net.normalBuffer=upload3(normals);
      return boundMesh(data,net);
    });
    yield 'terrain';
    landscape=buildTimberlineLandscape({mesh:smoothMesh,triangle,quad,rgb,hash,surface,track,rows,course,
      heightAt:roadHeight,fieldGround:terrain.ground,wooded:terrain.wooded,length:trackLength,unitsPerMeter,fieldFence:timberlinePhysics.FIELD_FENCE,
      gates:timberlinePhysics.GATES_PER_LAP,boundMesh});
    yield 'forest';
    forest.plant(landscape.trees);
    eye=null;viewAim=null;
  }

  let loading=null;
  function loadCourse(nextCourse){
    // A course chosen while the first one is still loading simply takes its place.
    if(loading){loading=courseSteps(nextCourse);return;}
    for(const _ of courseSteps(nextCourse));
  }
  function finish(){
    if(!loading)return;
    const rest=loading;loading=null;
    for(const _ of rest);
    while(lod.length<vehicles.length)lod.push(carMesh(createRallyFleet(true,vehicles[lod.length],true)[0]));
  }
  // Steps the first load one stage at a time and tells how far it has got.
  function* prepare(){
    const stages=[];
    for(const stage of loading??[]){stages.push(stage);yield {stage,share:Math.min(.7,stages.length*.16)};}
    loading=null;
    while(lod.length<vehicles.length){
      lod.push(unpooled(()=>carMesh(createRallyFleet(true,vehicles[lod.length],true)[0])));
      yield {stage:'models',share:.7+.3*lod.length/vehicles.length};
    }
  }
  const forest=createTimberlineForest({gl,instancing,hash,anisotropy:anisoExt});
  resume();
  const vehicleSurfaces={glass:1,rubber:2,metal:3,brake:3,paint:4,lens:5,trim:6,tail:7};
  function carMesh(faces) {
    let count=0;
    for(const {points} of faces)count+=points.length-2;
    const data=new Float32Array(count*18);
    let o=0;
    for (const {color,points,kind} of faces) {
      const paint=vehicleColor(color),surfaceClass=vehicleSurfaces[kind]??4;
      for (let i = 1; i + 1 < points.length; i++) for(const p of [points[0],points[i],points[i+1]]){
        data[o++]=p[0];data[o++]=p[1];data[o++]=p[2];
        data[o++]=paint[0]+2*surfaceClass;data[o++]=paint[1];data[o++]=paint[2];
      }
    }
    return smoothMesh(data,36,{unbake:false});
  }
  const colorCache=new Map();
  function vehicleColor(color){
    if(!colorCache.has(color))colorCache.set(color,rgb(color));
    return colorCache.get(color);
  }
  const wheelNets=faces=>{
    const groups=new Map();
    for(const face of faces)if(face.wheelPart){
      if(!groups.has(face.wheelPivot))groups.set(face.wheelPivot,[]);
      groups.get(face.wheelPivot).push(face);
    }
    return [...groups].map(([pivot,parts])=>({pivot,net:carMesh(parts.map(face=>({...face,
      points:face.points.map(([x,y,z])=>[x-pivot.x,y-(pivot.y??.34),z-pivot.z])})))}));
  };
  const vehicles=[{index:0,build:rallyGarage.defaults(0)},
    ...rallyCompetition.drivers.map((_,index)=>rallyCompetition.opponentVehicle(index))];
  const standardFaces=createRallyFleet(true,vehicles[0])[0];
  // Detailed rivals are built one per frame behind the countdown, so none has to be built mid-race.
  const rivalMeshes=[];
  function rivalMesh(livery){
    return rivalMeshes[livery]??=unpooled(()=>{
      const faces=createRallyFleet(true,vehicles[livery])[0];
      const wheels=wheelNets(faces);
      return {...shellNets(faces.filter(face=>!face.wheelPart)),wheels,pivots:wheels.map(wheel=>wheel.pivot)};
    });
  }
  function prepareModels(player,racers){
    for(let i=0;i<racers.length;i++)if(!rivalMeshes[racers[i].livery]){rivalMesh(racers[i].livery);return;}
    interior(player.vehicle?.index??0);
  }
  // The bumpers are separate meshes, so they can hang or fall off. Behind them sits the crash beam.
  function shellNets(faces){
    const low=Math.min(...faces.flatMap(f=>f.kind==='metal'?[]:f.points.map(p=>p[2]))),high=Math.max(...faces.flatMap(f=>f.points.map(p=>p[2])));
    const tall=Math.max(...faces.flatMap(f=>f.points.map(p=>p[2]>high-.4?p[1]:0)))/.80;
    const front=[],rear=[],body=[];
    for(const face of faces){
      const all=test=>face.points.every(test);
      if(all(([,y,z])=>z>high-.36&&y<.50*tall))front.push(face);
      else if(face.kind!=='metal'&&all(([,y,z])=>z<low+.34&&y<.63*tall&&y>.17))rear.push(face);
      else body.push(face);
    }
    const plate=(z,y0,y1,color,kind)=>body.push({color,kind,points:[[-.74,y0*tall,z],[.74,y0*tall,z],[.74,y1*tall,z],[-.74,y1*tall,z]]});
    for(const [end,sign] of [[high,-1],[low,1]]){
      plate(end+sign*.40,.20,.60,'#0b0e11','trim');plate(end+sign*.36,.34,.45,'#7b8790','metal');
      plate(end+sign*.365,.24,.27,'#4a545c','metal');
    }
    return {body:carMesh(body),frontBumper:carMesh(front),rearBumper:carMesh(rear),ends:[high,low],tall};
  }
  // Simple models for distant cars and shadows; built while the game loads.
  const lod=[];
  let playerMesh, previousVehicle;
  const wheelSpin=[0,0,0,0];
  let wheelRun = null;
  const interiors = new Map();
  let playerFaces=null;
  function selectedMesh(vehicle){
    return playerMesh&&previousVehicle===vehicle?playerMesh:unpooled(()=>buildSelected(vehicle));
  }
  function buildSelected(vehicle){
    if(playerMesh){
      for(const net of [playerMesh.body,playerMesh.frontBumper,playerMesh.rearBumper,playerMesh.brake,playerMesh.reverse,playerMesh.aux,
        playerMesh.simple,...playerMesh.wheels.map(w=>w.net)])release(net);
    }
    {
      const rimHex=vehicle?.rimColor;
      const bright=color=>{const c=vehicleColor(color);return (c[0]+c[1]+c[2])/3>=.34;};
      playerFaces=(vehicle?createRallyFleet(true,vehicle)[0]:standardFaces).map(face=>
        // Only tint bright metallic rim/spoke faces; keep rubber, discs and pins as they are.
        rimHex&&face.wheelPart&&face.kind==='metal'&&bright(face.color)?{...face,color:rimHex}:face);
    }
    const standard=playerFaces.filter(face=>!face.wheelPart);
    const lamps=standard.filter(face=>face.color==='#ff4652');
    const tail=Math.min(...lamps.flatMap(face=>face.points.map(p=>p[2])));
    const [sx,sy,sz]=vehicle?rallyGarage.cars[vehicle.index].size:[1,1,1];
    let lensDepth=1.84*sz;
    for(const face of standard)for(const p of face.points)if(p[1]>.48*sy&&p[1]<.84*sy&&Math.abs(p[0])<.6)lensDepth=Math.max(lensDepth,p[2]);
    const aux=carMesh([-.41,-.18,.18,.41].map(x=>({color:'#fff4c7',kind:'lens',points:Array.from({length:18},(_,i)=>{
      const angle=i*Math.PI/9;
      return [x*sx+Math.cos(angle)*.076,.592*sy+Math.sin(angle)*.071,lensDepth+.013];
    })})));
    const brakeLights=carMesh(lamps.map(face=>({color:'#ff6553',kind:'tail',points:face.points.map(([x,y,z])=>[x,y,z-.009])})));
    const reverseLights=carMesh([-1,1].map(side=>({color:'#efffff',kind:'lens',
      points:[[side*.46*sx,.70*sy,tail-.012],[side*.62*sx,.70*sy,tail-.012],
        [side*.62*sx,.742*sy,tail-.012],[side*.46*sx,.742*sy,tail-.012]]})));
    playerMesh={
      ...shellNets(standard),
      wheels:wheelNets(playerFaces),
      simple:carMesh(createRallyFleet(true,vehicle??vehicles[0],true)[0]),
      brake:brakeLights,reverse:reverseLights,aux
    };
    playerMesh.pivots=playerMesh.wheels.map(wheel=>wheel.pivot);
    previousVehicle=vehicle;
    return playerMesh;
  }
  const shadow = mesh(Array.from({length: 18}, (_, i) => {
    const edge = step => [Math.sin(step * Math.PI / 9) * 1.21, .028, Math.cos(step * Math.PI / 9) * 2.27];
    return [0,.028,0,.16,.22,.28, ...edge(i),.16,.22,.28, ...edge(i+1),.16,.22,.28];
  }).flat());
  const rescue = createRecoveryMeshes({mesh:smoothMesh,quad,rgb});
  const effects = createTimberlineEffects(hash);
  const flakeMesh = mesh(effects.flakes,true);
  const sprayMesh = mesh(effects.plumeData,true);
  const tracksMesh = mesh(effects.trailData,true);
  const winchCable=mesh(new Float32Array(8*2*36),true);
  const sceneryMesh=mesh(new Float32Array(180000),true);
  const airMesh=mesh(new Float32Array(380*6),true);
  const guideMesh=mesh(new Float32Array(29*36),true);

  function upload(net,data) {
    gl.bindBuffer(gl.ARRAY_BUFFER,net.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,data);
    net.count=data.length/6;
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
    if(net.normalBuffer){
      gl.bindBuffer(gl.ARRAY_BUFFER,net.normalBuffer);
      gl.enableVertexAttribArray(normalAttribute);
      gl.vertexAttribPointer(normalAttribute,3,gl.FLOAT,false,0,0);
    }
    if(net.roadBuffer){
      gl.bindBuffer(gl.ARRAY_BUFFER,net.roadBuffer);
      gl.enableVertexAttribArray(roadAttribute);
      gl.vertexAttribPointer(roadAttribute,3,gl.FLOAT,false,0,0);
    }
    gl.drawArrays(mode, 0, net.count);drawing++;
    if(net.roadBuffer)gl.disableVertexAttribArray(roadAttribute);
    if(net.normalBuffer)gl.disableVertexAttribArray(normalAttribute);
  }

  let eye = null;
  let previousDistance = null;
  let previousPlayer = null;
  let previousReset = 0;
  let activeMode = 'chase', veil = 0, cameraFov = 53;
  let viewAim = null;
  const flameMesh=(()=>{
    const out=[],hot=rgb('#ffe9b0'),orange=rgb('#ff8a2a'),blue=rgb('#5a86ff');
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3,b=a+Math.PI/3;
      const ring=(r,z,t)=>[Math.cos(t)*r,Math.sin(t)*r,z];
      triangle(out,ring(.045,0,a),ring(.045,0,b),ring(.075,-.16,a),blue);
      triangle(out,ring(.045,0,b),ring(.075,-.16,b),ring(.075,-.16,a),hot);
      triangle(out,ring(.075,-.16,a),ring(.075,-.16,b),[0,0,-.62],orange);
    }
    return mesh(out);
  })();
  let wheelAngle = 0, headYaw = 0, headPitch = 0;
  // Chase camera. It is fixed to the car along the road, so speed never pulls it away. Only its swing,
  // the ride over bumps and the distance to obstacles are eased.
  let chaseLive=false,chaseHeading=0,chaseRide=0,chaseReach=1,chaseLift=0,chaseTurn=0,chaseBack=0;
  function followCar({position,forward,slip,back,height,aim,dt,snap,distance,lane}){
    const heading=Math.atan2(forward[0],forward[2]);
    // Follow the direction of travel rather than the nose: the lag swings the view to the outside of a corner
    // and shows the car's angle in a slide.
    const travel=heading+clamp(slip,-.6,.6)*.62;
    if(snap){chaseHeading=travel;chaseRide=position[1];chaseReach=1;chaseLift=0;chaseTurn=0;chaseBack=back;}
    // A crash changes the speed at once; the distance follows gently.
    back=chaseBack=hold(chaseBack,back,1-Math.exp(-4*dt));
    const turnTo=wrapAngle(travel-chaseHeading);
    chaseHeading=wrapAngle(chaseHeading+turnTo*(1-Math.exp(-5.2*dt)));
    const off=clamp(wrapAngle(chaseHeading-heading),-.42,.42);
    chaseHeading=heading+off;
    chaseRide=clamp(hold(chaseRide,position[1],1-Math.exp(-11*dt)),position[1]-.22,position[1]+.22);
    const direction=[Math.sin(chaseHeading),0,Math.cos(chaseHeading)];
    const pivot=[position[0],chaseRide+1.25,position[2]];
    const place=reach=>[position[0]-direction[0]*back*reach,chaseRide+height+(1-reach)*.55,position[2]-direction[2]*back*reach];
    // Anything solid between the car and the camera pulls the camera in. The wide sweep starts early; the narrow one is final.
    const full=place(1),middle=place(.5);
    // Slim posts and trunks hide nothing, so the camera only steps around them instead of coming in.
    const around=[...new Set([...landscape.nearby(full[0],full[2]),...landscape.nearby(middle[0],middle[2])])];
    const slim=o=>o.type==='marker'||o.radius<.2,solid=around.filter(o=>!slim(o));
    const reachOf=padding=>{
      const hit=timberlinePhysics.sweepObstacle([pivot[0],pivot[2]],[full[0],full[2]],solid,padding);
      return hit?clamp(hit.t-.03,.24,1):1;
    };
    let goal=reachOf(.95),near=8;
    // The fence line is a wall for the camera too.
    const spot=locate(full,distance-back*unitsPerMeter),edge=boundary(spot.distance)-.55,own=lane*5;
    if(Math.abs(spot.lateral)>edge&&Math.abs(spot.lateral)>Math.abs(own)){
      const inside=clamp((edge-Math.abs(own))/Math.max(.1,Math.abs(spot.lateral)-Math.abs(own)),.35,1);
      // An open fence hides nothing, so the camera comes in from it at an easy pace.
      if(inside<goal){goal=inside;near=2.8;}
    }
    chaseReach=snap?goal:hold(chaseReach,goal,1-Math.exp(-(goal<chaseReach?near:2.6)*dt));
    chaseReach=Math.min(chaseReach,reachOf(.42));
    const eye=place(chaseReach);
    for(const o of around)if(slim(o)){
      const x=eye[0]-o.x,z=eye[2]-o.z,gap=Math.hypot(x,z),room=o.radius+.12;
      if(gap<room){eye[0]+=(gap?x/gap:1)*(room-gap);eye[2]+=(gap?z/gap:0)*(room-gap);}
    }
    // Snowbanks and rises: stay above the ground at the camera and along the line to the car.
    const lengthwise=-back*unitsPerMeter*chaseReach*Math.cos(chaseHeading-trackHeading(track(distance)));
    let lift=Math.max(0,snowHeight(eye,distance+lengthwise)+.75-eye[1]);
    for(const t of [.35,.65]){
      const p=blend(eye,pivot,t);
      lift=Math.max(lift,(snowHeight(p,distance+lengthwise*(1-t))+.30-p[1])/(1-t));
    }
    chaseLift=snap?lift:hold(chaseLift,lift,1-Math.exp(-(lift>chaseLift?14:3)*dt));
    eye[1]+=Math.max(chaseLift,snowHeight(eye,distance+lengthwise)+.45-eye[1]);
    // Look down the road, leaning a little towards where it goes next.
    const ahead=8+back*.1,next=track(distance+ahead*2.1*unitsPerMeter),row=track(distance);
    const bend=clamp(wrapAngle(Math.atan2(next.point[0]-row.point[0],next.point[2]-row.point[2])-trackHeading(row)),-.5,.5);
    chaseTurn=snap?bend:hold(chaseTurn,bend,1-Math.exp(-4*dt));
    const gaze=heading*1+off*.55+chaseTurn*.30+headYaw/.92*.1745*(1+back/ahead);
    const rise=clamp((track(distance+ahead*unitsPerMeter).point[1]-position[1]),-1.6,1.6);
    const focus=[position[0]+Math.sin(gaze)*ahead,chaseRide+aim+rise*.6,position[2]+Math.cos(gaze)*ahead];
    focus[1]+=Math.tan(headPitch/.45*.087)*(ahead+back);
    return {eye,focus,reach:chaseReach};
  }
  let interiorPlayer,observedGear=0,selectorOffset=[0,0],gearReach=0,leverAngle=0,brakeReach=0;
  let playerScreen = null;
  const chaseView = mode => mode === 'chase';
  let mirrorTarget=null,mirrorTime=-Infinity;
  function mirrorBuffer(){
    const framebuffer=gl.createFramebuffer(),texture=gl.createTexture(),depth=gl.createRenderbuffer();
    const width=256,height=72;
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,width,height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    return {framebuffer,texture,width,height,complete};
  }
  const roadTexture=gl.createTexture();
  let uploadedRoad,roadRevision=-1,roadUploadAt=-Infinity;
  gl.bindTexture(gl.TEXTURE_2D,roadTexture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,256,16,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  // The forest uses its own program. Restore this renderer's state afterwards.
  function resume(){
    gl.useProgram(program);
    gl.enableVertexAttribArray(positions);
    gl.enableVertexAttribArray(colors);
    gl.vertexAttrib3f(roadAttribute,0,0,-1);
    gl.vertexAttrib3f(normalAttribute,0,0,0);
  }
  function drawForest(view,light){
    gl.disableVertexAttribArray(positions);
    gl.disableVertexAttribArray(colors);
    forest.draw(view,light);
    resume();
  }
  function renderMirrors(frame){
    const {player,visible,eye,viewRight,viewUp,viewForward,zoom,w,h,landscape,roadMeshes,now,o,row,carForward,air,beam,nightFlag,trees}=frame;
    const target=mirrorTarget??=mirrorBuffer();
    if(!target.complete||now>=mirrorTime&&now-mirrorTime<[140,70,40][o.world])return;
    mirrorTime=now;
    const back=scale(carForward,-1);
    const rearEye=surface(row,player.x*5,1.32);
    const right=unit(cross(up,back)),vertical=unit(cross(back,right));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,target.framebuffer);
    gl.viewport(0,0,target.width,target.height);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearColor(...air.fog,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(uniforms.Eye,rearEye);
    gl.uniform3fv(uniforms.ViewRight,right);
    gl.uniform3fv(uniforms.ViewUp,vertical);
    gl.uniform3fv(uniforms.ViewForward,back);
    gl.uniform2f(uniforms.Lens,.72,1.95);
    gl.uniform2f(uniforms.Shift,0,.05);
    gl.uniform1f(uniforms.Clip,.38);
    gl.uniform1i(uniforms.Mirror,0);
    gl.uniform1i(uniforms.Ground,0);
    gl.uniform1i(uniforms.Snow,0);
    gl.uniform1i(uniforms.Track,0);
    // Skip derivatives and forward headlight cones in the compact mirror pass.
    gl.uniform1f(uniforms.Directional,0);
    gl.uniform1f(uniforms.LampStrength,0);
    gl.uniform1f(uniforms.FogDensity,air.density*(1.2+(player.frost??0)*.65));
    gl.uniform1f(uniforms.Interior,0);
    gl.uniform1f(uniforms.FxShadows,0);
    gl.uniform1f(uniforms.FxReflection,0);
    gl.uniform1f(uniforms.FxRoughness,0);
    gl.uniform1f(uniforms.FxAO,0);
    gl.uniform1f(uniforms.HasIceRefl,0);
    function reflected(chunks,range){
      for(const chunk of chunks){
        const dx=chunk.x-rearEye[0],dz=chunk.z-rearEye[2];
        const ahead=dx*back[0]+dz*back[2];
        if(ahead < -chunk.radius||ahead>range+chunk.radius)continue;
        if(Math.abs(dx*right[0]+dz*right[2])>Math.max(0,ahead)*1.38+chunk.radius)continue;
        draw(chunk.net,origin,east,up,north);
      }
    }
    gl.uniform1i(uniforms.Ground,1);
    reflected(roadMeshes,[72,92,110][o.world]);
    gl.uniform1i(uniforms.Ground,0);
    reflected(terrainMeshes,[160,420,900][o.world]);
    if(o.world)reflected(landscape.chunks,[0,52,72][o.world]);
    for(const pose of visible){
      if(pose.car===player)continue;
      const relative=subtract(pose.position,rearEye);
      const dist=dot(relative,back);
      if(dist>2&&dist<100)draw(lod[pose.car.livery],pose.position,pose.right,pose.row.up,pose.forward);
    }
    drawForest({eye:rearEye,right,up:vertical,forward:back,lens:[.72,1.95],shift:[0,.05],clip:.38,near:0,middle:[0,26,44][o.world],range:[60,110,170][o.world]},{...trees,uShadows:0,uLampStrength:0});
    gl.uniform1f(uniforms.Directional,o.world===0?0:1);
    gl.uniform1f(uniforms.Night,nightFlag);
    gl.uniform1f(uniforms.LampStrength,beam);
    gl.uniform1f(uniforms.FogDensity,air.density);
    gl.uniform1f(uniforms.FxShadows,fx.shadows&&shadowReady&&o.shadow>0?(o.shadow===1?.65:1):0);
    gl.uniform1f(uniforms.FxReflection,fx.reflection?1:0);
    gl.uniform1f(uniforms.FxRoughness,fx.roughness?1:0);
    gl.uniform1f(uniforms.FxAO,fx.ao?1:0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,w,h);
    gl.uniform3fv(uniforms.Eye,eye);
    gl.uniform3fv(uniforms.ViewRight,viewRight);
    gl.uniform3fv(uniforms.ViewUp,viewUp);
    gl.uniform3fv(uniforms.ViewForward,viewForward);
    gl.uniform2f(uniforms.Lens,zoom/(w/h),zoom);
    gl.uniform2f(uniforms.Shift,0,0);
    gl.uniform1f(uniforms.Clip,.17);
  }

  function interior(index){
    if(!interiors.has(index))unpooled(()=>interiors.set(index,createRallyCockpit({mesh:smoothMesh,triangle,quad,rgb},index)));
    return interiors.get(index);
  }
  function drawCabin(position, right, vertical, forward, mode, player, dt, frame) {
    const index=player.vehicle?.index??0;
    const cockpit=interior(index);
    const [sx,sy,sz]=player.spec?.size??[1,1,1];
    right=scale(right,sx);vertical=scale(vertical,sy);forward=scale(forward,sz);
    const place = ([x,y,z]) => add(add(add(position,scale(right,x)),scale(vertical,y)),scale(forward,z));
    draw(cockpit.cabin, position, right, vertical, forward);
    draw(cockpit.body, position, right, vertical, forward);
    if(mirrorTarget?.complete){
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,mirrorTarget.texture);
      gl.uniform1i(uniforms.Reflection,0);
      gl.uniform1i(uniforms.Mirror,1);
      draw(cockpit.mirrors,position,right,vertical,forward);
      gl.uniform1i(uniforms.Mirror,0);
    }
    const revs=timberlinePhysics.rpm(player);
    gl.uniform1f(uniforms.Display,1);
    for(let i=0;i<8;i++)if(revs>(i+1)*880)
      draw(cockpit.rpmLamp,place([-.497+i*.031,1.193,.505]),right,vertical,forward);
    if(player.damage?.engine>.38||player.damage?.brakes>.38||player.damage?.tires>.38)
      draw(cockpit.warning,place([-.245,1.158,.503]),right,vertical,forward);
    gl.uniform1f(uniforms.Display,0);
    for(const [index,pressure] of [player.brakePedal??player.brake,player.gasPedal??player.throttle].entries()){
      const a=clamp(pressure,0,1)*.37;
      const pedalUp=add(scale(vertical,Math.cos(a)),scale(forward,Math.sin(a)));
      const pedalForward=add(scale(forward,Math.cos(a)),scale(vertical,-Math.sin(a)));
      draw(cockpit.pedal,place([-.50+index*.17,.57,.477]),right,pedalUp,pedalForward);
    }
    for(const [index,x] of [-.55,.19].entries()){
      const a=-.05+(player.wiperAngle??0)*(index?1.08:1.29);
      const across=add(scale(right,Math.cos(a)),scale(vertical,Math.sin(a)));
      const raised=add(scale(right,-Math.sin(a)),scale(vertical,Math.cos(a)));
      draw(cockpit.wiper,place([x,.985,1.067]),across,raised,forward);
    }
    const speed = String(Math.round(player.displaySpeed ?? Math.abs(player.speed))).padStart(3,'0');
    const digitRight=scale(right,1.18),digitUp=scale(vertical,1.28);
    gl.uniform1f(uniforms.Display,1);
    for (let i=0;i<3;i++) draw(cockpit.glyphs[speed[i]],place([-.476+i*.040,1.138,.508]),digitRight,digitUp,forward);
    const gear = player.gear < 0 ? 'R' : player.gear || 'N';
    draw(cockpit.glyphs[gear],place([-.302,1.138,.508]),digitRight,digitUp,forward);
    gl.uniform1f(uniforms.Display,0);
    const gate=[[-.075,-.048],[0,0],[-.054,.067],[-.054,-.055],[0,.067],[0,-.055],[.054,.067],[.054,-.055]];
    const marks=['R','N','1','2','3','4','5','6'];
    const desired=gate[(player.gear||0)+1];
    if(interiorPlayer!==player){
      interiorPlayer=player;observedGear=player.gear;
      selectorOffset=desired.slice();gearReach=0;leverAngle=.15+player.handbrake*.78;brakeReach=0;
    }
    if(observedGear!==player.gear){observedGear=player.gear;gearReach=.46;}
    gearReach=Math.max(0,gearReach-dt);
    const blendRate=1-Math.exp(-15*dt);
    selectorOffset=selectorOffset.map((value,i)=>hold(value,desired[i],blendRate));
    leverAngle=hold(leverAngle,.15+player.handbrake*.78,blendRate);
    brakeReach=hold(brakeReach,player.handbrake>.17?1:0,1-Math.exp(-9*dt));
    const selector=cockpit.selector;
    const stem=add(vertical,add(scale(right,selectorOffset[0]/.22),scale(forward,selectorOffset[1]/.22)));
    draw(cockpit.shifter,place(selector),right,stem,forward);
    gate.forEach(([x,z],i)=>{
      const base=[selector[0]+x,selector[1]+.018,selector[2]+z+(i>1?.013:0)];
      draw(cockpit.glyphs[marks[i]],place(base),scale(right,.29),scale(forward,.26),scale(vertical,.29));
    });
    const brakeAxis=add(scale(forward,Math.cos(leverAngle)),scale(vertical,Math.sin(leverAngle)));
    const brakeUp=add(scale(vertical,Math.cos(leverAngle)),scale(forward,-Math.sin(leverAngle)));
    draw(cockpit.brakeLever,place(cockpit.brakePivot),right,brakeUp,brakeAxis);
    const gearGrip=[selector[0]+selectorOffset[0],selector[1]+.212,selector[2]+selectorOffset[1]-.023];
    const brakeGrip=[cockpit.brakePivot[0],cockpit.brakePivot[1]+Math.sin(leverAngle)*.26+.017,
      cockpit.brakePivot[2]+Math.cos(leverAngle)*.26-.022];
    if (mode !== 'cockpit') {
      const face = unit(add(scale(forward,Math.cos(headYaw)),scale(right,Math.sin(headYaw))));
      const headRight = unit(cross(vertical,face));
      const gaze = unit(add(scale(face,Math.cos(headPitch)),scale(vertical,Math.sin(headPitch))));
      draw(cockpit.helmet, place([-.40,1.30,-.61]), headRight, unit(cross(gaze,headRight)), gaze);
    }
    if(frame.options.notesModel&&mode==='cockpit'){
      const movement=frame.motion;
      const lean=movement?Math.min(.08,Math.abs(player.longitudinal??0)*.045+(player.impactVisual??0)*.048):0;
      const talking=movement&&frame.calling;
      const pageLook=movement?(talking?.21+.035*Math.sin(frame.elapsed*.022):.12+.08*Math.sin(frame.elapsed*.0012)):.13;
      const bend=unit(add(forward,scale(vertical,-pageLook)));
      const verticalHead=unit(cross(bend,right));
      const shift=.45;
      draw(cockpit.reader,place([shift,0,-.62+lean]),right,vertical,forward);
      draw(cockpit.helmet,place([shift,1.235,-.376+lean]),right,verticalHead,bend);
      const page=.16+(talking?.033*Math.sin(frame.elapsed*.018):0);
      const notebookUp=unit(add(vertical,scale(forward,-.29)));
      const notebookForward=unit(cross(right,notebookUp));
      draw(cockpit.tablet,place([shift,.76,page]),right,notebookUp,notebookForward);
      for(const side of [-1,1]){
        const joint=place([shift+side*.18,.92,-.54+lean]);
        const grip=place([shift+side*.116,.759,page-.05]);
        const axis=subtract(grip,joint),across=unit(cross(vertical,axis));
        draw(cockpit.arm,joint,across,unit(cross(axis,across)),axis);
        draw(cockpit.glove,grip,scale(right,side*.64),scale(vertical,.65),scale(forward,.76));
      }
    }
    const center = [-.39,.937,.20];
    const c = Math.cos(wheelAngle), s = Math.sin(wheelAngle);
    const wheelRight = add(scale(right,c),scale(vertical,s));
    const wheelUp = add(scale(right,-s),scale(vertical,c));
    draw(cockpit.wheel, place(center), wheelRight, wheelUp, forward);
    function sleeve(a,b,factor) {
      const axis = subtract(place(b),place(a));
      const across = unit(cross(vertical,axis));
      draw(cockpit.arm, place(a), scale(across,factor),
        scale(unit(cross(axis,across)),factor), axis);
    }
    for (const side of [-1,1]) {
      const wheelX = side*.187, wheelY = .078;
      let hand = [center[0] + c*wheelX-s*wheelY, center[1] + s*wheelX+c*wheelY, center[2]-.033];
      if(side>0){
        const reach=Math.max(brakeReach,Math.sin(gearReach/.46*Math.PI)*.96);
        hand=blend(hand,brakeReach>.12?brakeGrip:gearGrip,reach);
      }
      const shoulder = [-.40+side*.198,1.031,-.68];
      const elbow = [-.40+side*.259+wheelAngle*.035+(.5*(hand[0]-center[0])-side*.09),.785+(hand[1]-center[1])*.31,-.305];
      sleeve(shoulder,elbow,1.12);
      sleeve(elbow,hand,.86);
      draw(cockpit.glove, place(hand), scale(wheelRight,side), wheelUp, forward);
    }
  }

  function recoveryPose(distance,lane,yaw){
    const row=track(distance);
    const p=surface(row,lane*5,roadHeight(lane*5,distance));
    return {x:p[0],z:p[2],yaw:yaw??trackHeading(row)};
  }
  function recoveryProjection(point,estimate){
    const {distance,lateral,row}=locate([point.x,0,point.z],estimate);
    return {distance,lane:lateral/5,height:surface(row,lateral,roadHeight(lateral,distance))[1]};
  }
  // Sets how damaged the next bodywork is drawn. Wheels and everything else are drawn undamaged.
  const looks=new WeakMap();
  function setWear(car,condition=car?.damage){
    const look=rallyDamage.appearance(car?condition:null),size=car?.spec?.size;
    gl.uniform4fv(uniforms.Dent,look.dent);gl.uniform4fv(uniforms.Wear,look.dent);
    if(size){gl.uniform3fv(uniforms.Body,size);gl.uniform3fv(uniforms.Shell,size);}
    gl.uniform3f(uniforms.Broken,look.glass,look.lamps[0],look.lamps[1]);
    return look;
  }
  function drawShell(model,car,position,right,vertical,forward,elapsed,condition=car.damage){
    const look=setWear(car,condition),known=looks.get(car);
    draw(model.body,position,right,vertical,forward);
    const at=([x,y,z])=>add(add(add(position,scale(right,x)),scale(vertical,y)),scale(forward,z));
    for(const [name,index] of [['front',0],['rear',1]]){
      const net=index?model.rearBumper:model.frontBumper,state=look[name];
      if(state==='gone'){
        // Only a part that was still on a moment ago falls off here. After a jump in a replay it is simply missing.
        if(known&&known[name]!=='gone'&&elapsed>=known.time&&elapsed-known.time<400)
          dropPart(net,position,right,vertical,forward,car,[0,.34*model.tall,model.ends[index]]);
        continue;
      }
      if(state==='on'){draw(net,position,right,vertical,forward);continue;}
      // Held by one end, the bumper drags and shakes with the speed of the car.
      const side=(condition.left??0)>(condition.right??0)?1:-1,pace=Math.min(1,Math.abs(car.speed??0)/90);
      const angle=side*(.13+.025*pace*Math.sin(elapsed*.031)),c=Math.cos(angle),n=Math.sin(angle);
      const r=add(scale(right,c),scale(vertical,n)),v=add(scale(vertical,c),scale(right,-n));
      const pivot=[side*.70,.40*model.tall,0],from=at(pivot);
      draw(net,subtract(from,add(scale(r,pivot[0]),scale(v,pivot[1]))),r,v,forward);
    }
    const sum=look.dent[0]+look.dent[1]+look.dent[2]+look.dent[3];
    if(known&&elapsed>=known.time&&elapsed-known.time<400&&sum>known.sum+.10){
      const worst=look.dent.map((d,i)=>d-known.dent[i]),i=worst.indexOf(Math.max(...worst));
      const spot=[[0,.5,1.8],[0,.5,-1.8],[-.9,.6,0],[.9,.6,0]][i];
      for(let k=0;k<Math.min(8,2+Math.round((sum-known.sum)*9));k++)dropPart(chips[k%chips.length],position,right,vertical,forward,car,spot,k+1);
    }
    looks.set(car,{time:elapsed,front:look.front,rear:look.rear,dent:look.dent,sum});
    setWear(null);
  }
  // Parts that come off tumble, land on the road and stay for a while.
  const chipFaces=(w,h,d,color)=>{
    const p=[[-w,-h,-d],[w,-h,-d],[w,h,-d],[-w,h,-d],[-w,-h,d],[w,-h,d],[w,h,d*.4],[-w*.7,h,d]];
    return [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]].map(f=>({color,kind:'trim',points:f.map(i=>p[i])}));
  };
  const chips=[[.09,.012,.05,'#1b2128'],[.05,.02,.07,'#d5dde2'],[.13,.01,.03,'#2b343c'],[.04,.03,.04,'#7b8790']].map(c=>carMesh(chipFaces(...c)));
  const parts=[];
  function dropPart(net,position,right,vertical,forward,car,spot,seed=0){
    unpooled(()=>{
      const at=add(add(add(position,scale(right,spot[0])),scale(vertical,spot[1])),scale(forward,spot[2])),speed=(car.speed??0)/3.6;
      const rand=k=>hash(seed*7.3+k+parts.length*3.1)-.5,whole=!seed;
      parts.push({net,whole,centre:whole?spot.slice():[0,0,0],at,distance:car.distance,time:null,rest:false,since:null,tint:car,
        velocity:add(add(scale(forward,speed*(whole?.72:.45)+(spot[2]>0?1:-1)*(whole?.4:1.5)),scale(right,rand(1)*(whole?1:5)+spot[0]*1.6)),[0,whole?1.6:2.2+rand(2)*3,0]),
        axes:[[...right],[...vertical],[...forward]],turn:[rand(3)*(whole?3:14),rand(4)*(whole?2.4:14),rand(5)*(whole?3:14)]});
      if(parts.length>44)parts.shift();
    });
  }
  function drawParts(elapsed,eye,moving){
    for(let i=parts.length-1;i>=0;i--){
      const p=parts[i];
      const dt=p.time==null?.016:(elapsed-p.time)/1000;
      p.since??=elapsed;p.time=elapsed;
      if(dt<0||dt>2||elapsed-p.since>(p.whole?40000:14000)){parts.splice(i,1);continue;}
      if(!p.rest&&moving&&dt>0){
        const step=Math.min(.05,dt);
        p.velocity[1]-=9.81*step;
        for(let k=0;k<3;k++)p.at[k]+=p.velocity[k]*step;
        const floor=snowHeight(p.at,p.distance)+(p.whole?.10:.02);
        const [x,y,z]=p.turn.map(n=>n*step);
        // Small rotations about the part's own axes.
        const [a,b,c]=p.axes,na=unit(add(add(a,scale(b,z)),scale(c,-y))),nc=unit(add(add(c,scale(a,y)),scale(b,-x))),nb=unit(cross(nc,na));
        p.axes=[[...na],[...nb],[...unit(cross(na,nb))]];
        if(p.at[1]<floor){
          p.at[1]=floor;p.velocity[1]*=-.22;p.velocity[0]*=.62;p.velocity[2]*=.62;p.turn=p.turn.map(n=>n*.5);
          if(Math.hypot(...p.velocity)<.5)p.rest=true;
        }
      }
      if(Math.hypot(p.at[0]-eye[0],p.at[2]-eye[2])>90)continue;
      const [r,v,f]=p.axes,c=p.centre,origin=subtract(p.at,add(add(scale(r,c[0]),scale(v,c[1])),scale(f,c[2])));
      if(p.whole)setWear(p.tint);
      draw(p.net,origin,r,v,f);
      if(p.whole)setWear(null);
    }
  }

  function drawRecovery(job,elapsed,motion){
    if(!job?.truck||job.phase==='dispatch')return;
    const pose=job.truck,estimate=job.distance;
    const {offset}=rallyWinch;
    const ground=p=>recoveryProjection(p,estimate).height;
    const direction=[Math.sin(pose.yaw),0,Math.cos(pose.yaw)];
    const drive=truckDrive(job,elapsed);
    const pitch=clamp((ground(offset(pose,0,2.25))-ground(offset(pose,0,-2.25)))/4.5,-.4,.4)+drive.dive;
    const roll=clamp((ground(offset(pose,1.02,0))-ground(offset(pose,-1.02,0)))/2.04,-.3,.3)+drive.lean;
    const forward=unit([direction[0],pitch,direction[2]]);
    const right=unit(cross(add(up,scale(cross(up,direction),-roll)),forward));
    const vertical=unit(cross(forward,right));
    // The body rides on the average of its wheels; each wheel follows the ground within its spring travel.
    const wheels=[[-1.005,-2.34],[1.005,-2.34],[-1.005,-1.42],[1.005,-1.42],[-1.005,2.31],[1.005,2.31]]
      .map(([x,z])=>({x,z,height:ground(offset(pose,x,z))-right[1]*x-forward[1]*z}));
    const mean=wheels.reduce((sum,wheel)=>sum+wheel.height,0)/6,top=Math.max(...wheels.map(wheel=>wheel.height));
    const truck=[pose.x,Math.max(mean,top-.14)+.017,pose.z];
    draw(rescue.truck,truck,right,vertical,forward);
    for(const wheel of wheels){
      const travel=clamp(wheel.height+.017-truck[1],-.12,.14);
      const hub=add(add(add(truck,scale(right,wheel.x)),scale(forward,wheel.z)),scale(vertical,.43+travel));
      const turn=wheel.z>0?drive.steer:0,ahead=add(scale(forward,Math.cos(turn)),scale(right,Math.sin(turn)));
      const axle=add(scale(right,Math.cos(turn)),scale(forward,-Math.sin(turn)));
      draw(rescue.wheel,hub,axle,add(scale(vertical,Math.cos(drive.spin)),scale(ahead,Math.sin(drive.spin))),
        add(scale(ahead,Math.cos(drive.spin)),scale(vertical,-Math.sin(drive.spin))));
    }
    const beaconAt=add(add(truck,scale(vertical,2.27)),scale(forward,2.24));
    for(const [side,start] of [[-.34,0],[.34,Math.PI*.6]]){
      const sweep=motion?elapsed*.0095+start:start;
      draw(rescue.lamp,add(beaconAt,scale(right,side)),add(scale(right,Math.cos(sweep)),scale(forward,-Math.sin(sweep))),vertical,
        add(scale(forward,Math.cos(sweep)),scale(right,Math.sin(sweep))));
      draw(rescue.beam,add(beaconAt,scale(right,side)),right,vertical,forward);
    }
    if(drive.braking)draw(rescue.brakeLights,truck,right,vertical,forward);
    if(job.reversing&&(job.phase==='approach'||job.phase==='depart'))draw(rescue.reverseLights,truck,right,vertical,forward);
    // Articulated rear loading ramps: folded upright (ramp=0) -> angled down to snow (ramp=1).
    const rampOpen=job.ramp??0;
    const rampAngle=hold(Math.PI*.48, -.30, rampOpen);
    const rampFwd=add(scale(forward,Math.cos(rampAngle)),scale(vertical,-Math.sin(rampAngle)));
    const rampUp=add(scale(vertical,Math.cos(rampAngle)),scale(forward,Math.sin(rampAngle)));
    const rampHinge=add(add(truck,scale(forward,-3.32)),scale(vertical,.76));
    draw(rescue.ramp,rampHinge,right,rampUp,rampFwd);
    // Draw winch hook resting at the rear of the truck until Crew 1 grabs it.
    if(!job.carryingCable && !job.cable){
      const restHook=add(add(truck,scale(forward,-3.42)),scale(vertical,.84));
      draw(rescue.hook,restHook,right,vertical,forward);
    }
    // Draw winch cable when carried (with hook!) by Crew 1 OR attached and pulling the car!
    const showCable=job.cable||job.showCarriedCable;
    if(showCable){
      const anchor=offset(pose,0,-rallyWinch.truckSize.long);
      const carPose=job.deckCar??job.wreck;
      const targetPt=job.cable?offset(carPose,0,job.plan.end*job.size.long):job.worker;
      const liftEnd=job.cable?(job.carLift??0):0;
      const a=[anchor.x,ground(anchor)+.80,anchor.z];
      const b=[targetPt.x,ground(targetPt)+(job.cable?.42+liftEnd+(job.world.overturned?(1-(job.righting??0))*.62:0):.95),targetPt.z];
      const vertices=[];
      const color=rgb(job.tension>6000?'#e6eef4':'#8f9aa5');
      let previous=a;
      for(let i=1;i<=8;i++){
        const t=i/8,point=blend(a,b,t);
        const sag=job.cable?(1-Math.min(1,job.tension/3000))*.18:.32;
        point[1]=Math.max(point[1]-sag*Math.sin(t*Math.PI),ground({x:point[0],z:point[2]})+.075);
        const span=unit(cross(up,subtract(point,previous)));
        quad(vertices,add(previous,scale(span,.026)),add(point,scale(span,.026)),
          add(point,scale(span,-.026)),add(previous,scale(span,-.026)),color);
        quad(vertices,add(previous,scale(up,.021)),add(point,scale(up,.021)),
          add(point,scale(up,-.021)),add(previous,scale(up,-.021)),color);
        previous=point;
      }
      upload(winchCable,new Float32Array(vertices));
      draw(winchCable,origin,east,up,north);
      // Draw the bright lime/metal tow hook right at the end of the wire!
      const hDir=unit(subtract(b,a));
      const hRight=unit(cross(up,hDir));
      draw(rescue.hook,b,hRight,unit(cross(hDir,hRight)),hDir);
    }
    const exitH=job.phase==='exit'?.46*(1-clamp(job.clock/.42,0,1)):job.phase==='board'?.46*clamp(job.clock/.42,0,1):0;
    const hooking=job.phase==='attach'||job.phase==='walk'&&!job.hasHook&&(job.hookClock??0)>0;
    const folding=(job.phase==='walk'||job.phase==='attach'||job.phase==='secure')&&job.ramp>0&&job.ramp<1;
    drawActor(job.worker,rescue.crew,crewPose(drive,0,job.walked,hooking?'kneel':job.carryingCable?'carry':''),job.phase==='secure'?(job.w1Step??0):exitH);
    // The second crew member works the ramps, then guides the winch with raised arms.
    drawActor(job.worker2,rescue.crew2,crewPose(drive,1,job.walked2,folding?'kneel':['return','winch','board','righting'].includes(job.phase)?'winch':''),job.phase==='secure'?(job.w2Step??0):exitH);
    // The driver waves the truck back to the car, and waves it off at the end.
    drawActor(job.driverActor,rescue.driver,crewPose(drive,2,job.driverWalked,
      job.driverWaving?'wave':job.phase==='approach'&&job.reversing?'guide':''),0);
    function drawActor(actor,suit,pose,lift){
      if(!actor)return;
      const dir=[Math.sin(actor.yaw),0,Math.cos(actor.yaw)],across=unit(cross(up,dir));
      const {stride,kneel,phase,action,strength}=pose;
      // Kneeling puts the left knee on the snow and the right foot in front.
      const hips=.79-kneel*.37+Math.abs(Math.cos(phase))*stride*.035;
      const floor=[actor.x,ground(actor)+lift,actor.z],lean=stride*.07+kneel*.30;
      const torso=unit(add(up,scale(dir,lean))),torsoForward=unit(cross(across,torso));
      const hip=add(floor,scale(up,hips)),body=add(hip,scale(torso,-.79));
      draw(suit.body,body,across,torso,torsoForward);
      // Angles are measured from straight down towards the front.
      const part=(net,at,swing,out=0)=>{
        const down=unit(add(add(scale(up,-Math.cos(swing)),scale(dir,Math.sin(swing))),scale(across,out)));
        const y=scale(down,-1),x=unit(cross(y,dir)),z=unit(cross(x,y));
        draw(net,at,x,y,z);
        return down;
      };
      const time=elapsed*.001;
      for(const side of [-1,1]){
        const swing=Math.sin(phase)*side*stride,bend=Math.max(0,Math.cos(phase)*side)*stride*1.5;
        const thigh=hold(swing*.52,side>0?1.42:.05,kneel),shin=hold(swing*.52-bend*.75,side>0?.02:-1.42,kneel);
        const joint=add(hip,scale(across,side*.107)),leg=part(suit.thigh,joint,thigh);
        part(suit.shin,add(joint,scale(leg,.40)),shin);
        let upper=-swing*.46+kneel*.75,fore=upper+.18+stride*.30+kneel*.45,out=side*.05,foreOut=out;
        const raise=(a,b,c,d)=>{upper=hold(upper,a,strength);fore=hold(fore,b,strength);out=hold(out,c,strength);foreOut=hold(foreOut,d,strength);};
        if(action==='guide'){const beat=Math.sin(time*4.6)*.5+.5;raise(1.75,2.0+beat*.95,side*.45,side*(.35-beat*.2));}
        else if(action==='winch')side>0?raise(2.6,2.95,.30+Math.sin(time*5)*.16,Math.cos(time*5)*.28):raise(.55,1.45,-.10,.10);
        else if(action==='wave'&&side>0)raise(2.35,2.85,.75,.35+Math.sin(time*7.5)*.65);
        else if(action==='carry'&&side>0)raise(.35,1.25,.10,-.05);
        const shoulder=add(body,add(scale(across,side*.262),scale(torso,1.43))),arm=part(suit.upper,shoulder,upper,out);
        part(suit.fore,add(shoulder,scale(arm,.245)),fore,foreOut);
      }
    }
  }
  // Movement of the truck and its crew comes from how the recorded positions change, so replays show it too.
  let driveState=null;
  function truckDrive(job,elapsed){
    const pose=job.truck;
    let s=driveState;
    const dt=s?(elapsed-s.time)/1000:0;
    if(!s||dt<0||dt>.6||Math.hypot(pose.x-s.x,pose.z-s.z)>4)
      return driveState={time:elapsed,x:pose.x,z:pose.z,yaw:pose.yaw,speed:0,spin:0,steer:0,dive:0,lean:0,braking:job.phase!=='depart',people:[]};
    if(dt<.0005)return s;
    const travel=(pose.x-s.x)*Math.sin(pose.yaw)+(pose.z-s.z)*Math.cos(pose.yaw),turned=wrapAngle(pose.yaw-s.yaw);
    const speed=travel/dt,change=clamp((speed-s.speed)/dt,-5,5),ease=rate=>1-Math.exp(-rate*dt);
    s.spin=wrap(s.spin+travel/.43,2*Math.PI);
    if(Math.abs(travel)>.0015)s.steer=hold(s.steer,clamp(Math.atan(4.2*turned/travel),-.55,.55),ease(5));
    s.dive=hold(s.dive,clamp(change*.007,-.03,.03),ease(4));
    s.lean=hold(s.lean,clamp(speed*turned/dt*.012,-.03,.03),ease(4));
    const slowing=Math.abs(speed)<Math.abs(s.speed)-.12*dt;
    s.braking=job.phase!=='depart'&&Math.abs(speed)<.05||Math.abs(speed)>.05&&(slowing||s.braking&&Math.abs(speed)<=Math.abs(s.speed)+.05*dt);
    s.speed=hold(s.speed,speed,ease(12));
    s.time=elapsed;s.x=pose.x;s.z=pose.z;s.yaw=pose.yaw;s.dt=dt;
    return s;
  }
  function crewPose(drive,index,walked=0,wanted=''){
    const p=drive.people[index]??={walked,stride:0,kneel:0,phase:0,action:'',strength:0,time:drive.time};
    const dt=Math.max(0,drive.time-p.time)/1000,ease=rate=>1-Math.exp(-rate*dt);
    if(dt>0){
      p.stride=hold(p.stride,clamp((walked-p.walked)/dt/1.5,0,1),ease(9));
      p.kneel=hold(p.kneel,wanted==='kneel'?1:0,ease(7));
      const action=wanted==='kneel'?'':wanted;
      if(action&&(p.strength<.05||!p.action))p.action=action;
      p.strength=hold(p.strength,action&&action===p.action?1:0,ease(6));
      p.walked=walked;p.time=drive.time;
    }
    p.phase=walked*4.4;
    return p;
  }

  let workshop, garageYaw=.67, garageRadius=7.3, garageModel=-1;
  function buildWorkshop(){
    const structure=[], metal='#252e36', rubber='#14191f', concrete='#404c58';
    const box=(x,y,z,w,h,d,color)=>{
      const a=[x-w/2,y,z-d/2],b=[x+w/2,y,z-d/2],c=[x+w/2,y,z+d/2],e=[x-w/2,y,z+d/2];
      const [A,B,C,E]=[a,b,c,e].map(([x,y,z])=>[x,y+h,z]);
      const paint=rgb(color);
      for(const face of [[a,b,B,A],[b,c,C,B],[c,e,E,C],[e,a,A,E],[A,B,C,E]])quad(structure,...face,paint);
    };
    const studioShadow=[];
    for(let x=-12;x<12;x+=2)for(let z=-12;z<12;z+=2)
      box(x,-.31,z,1.987,.015,1.987,(x+z)%4?concrete:'#46515c');
    for(const side of [-1,1]){
      box(side*9,-.3,0,.28,5,18,'#364651');
      box(0,-.3,side*9,18,5,.26,'#303d49');
      for(let x=-8;x<=8;x+=2){
        box(x,-.3,side*8.83,.12,5,.24,'#55636c');
        box(x,1.95,side*8.79,1.84,.04,.06,'#83a24c');
      }
      for(let z=-7;z<=7;z+=3.5){
        box(side*8.73,4.3,z,.28,.15,1.9,'#d4f4ff');
        box(0,4.5,z,18,.19,.20,metal);
        box(0,4.36,z,4,.095,.28,'#e1f4ff');
      }
      for(let i=0;i<3;i++){
        box(side*(3.7+i*.95),-.29,-4.35,.86,.83,.65,i%2?'#364959':'#32403d');
        for(let j=0;j<3;j++)box(side*(3.7+i*.95),-.14+j*.23,-3.998,.38,.046,.04,'#aabdc6');
        box(side*4.65,.54,-4.35,2.77,.092,.81,metal);
        box(side*4.65,1.32,-4.72,2.71,.99,.08,'#263945');
        box(side*(3.66+i*.51),1.54,-4.65,.10,.43+i*.05,.06,'#9bafbc');
        box(side*(3.66+i*.51),1.78+i*.05,-4.65,.20,.09,.07,'#bdd1da');
      }
      for(let i=0;i<3;i++){
        const center=[side*4.15,-.18+i*.35,3.65];
        for(let j=0;j<20;j++){
          const edge=(n,r,y)=>[center[0]+r*Math.cos(n*Math.PI/10),center[1]+y,center[2]+r*Math.sin(n*Math.PI/10)];
          quad(structure,edge(j,.45,0),edge(j+1,.45,0),edge(j+1,.45,.30),edge(j,.45,.30),rgb(rubber));
          quad(structure,edge(j,.45,.30),edge(j+1,.45,.30),edge(j+1,.26,.30),edge(j,.26,.30),rgb('#37424b'));
        }
      }
    }
    // Workshop detailing: pit floor markings, glowing back-wall banner, red tool chest, floor jack, oil drums, laptop cart.
    for(let x=-5;x<=5;x+=2) box(x,-.295,-5.8,1.2,.012,.22,'#c8ef47');
    for(let z=-6;z<=6;z+=2.2){
      box(-3.6,-.295,z,.14,.012,1.15,'#d4f54e');
      box(3.6,-.295,z,.14,.012,1.15,'#d4f54e');
    }
    // Back hero accent wall with motorsport stripe and light bar.
    box(0,2.55,-8.72,11.6,1.65,.09,'#18242e');
    box(0,3.26,-8.65,10.8,.12,.06,'#d8ff4f');
    box(0,1.82,-8.65,10.8,.08,.06,'#52b8df');
    for(let i=-3;i<=3;i++) box(i*1.45,2.55,-8.64,.22,1.1,.06,i%2?'#2c3f4e':'#c8ef47');
    // Rolling red mechanic tool chest & diagnostic laptop cart.
    box(-4.2,-.29,-1.2,1.25,1.02,.58,'#b7322d');
    for(let j=0;j<4;j++) box(-4.2,-.12+j*.21,-.89,.98,.045,.04,'#dde6ea');
    box(-3.1,-.29,-2.6,.68,.95,.54,'#222c35');
    box(-3.1,.72,-2.72,.52,.34,.04,'#193c52');
    box(-3.1,.72,-2.69,.46,.28,.02,'#49d8f5');
    // Hydraulic floor jack (parked cleanly outside the turntable) & workshop oil drums.
    box(4.15,-.27,1.4,.36,.16,.88,'#c83c2c');
    box(4.15,-.14,1.8,.05,.72,.05,'#dde6ea');
    for(const [dx,dz,col] of [[5.6,-2.1,'#245c8a'],[6.25,-2.3,'#b83a2d'],[5.9,-1.5,'#2d6e54']]){
      for(let j=0;j<12;j++){
        const a=j*Math.PI/6,b=(j+1)*Math.PI/6,r=.29;
        quad(structure,[dx+Math.cos(a)*r,-.29,dz+Math.sin(a)*r],[dx+Math.cos(b)*r,-.29,dz+Math.sin(b)*r],
          [dx+Math.cos(b)*r,.62,dz+Math.sin(b)*r],[dx+Math.cos(a)*r,.62,dz+Math.sin(a)*r],rgb(col));
      }
      box(dx,.62,dz,.42,.03,.42,'#b8c6ce');
    }
    for(let i=0;i<40;i++){
      const point=(j,r,y)=>[Math.cos(j*Math.PI/20)*r,y,Math.sin(j*Math.PI/20)*r];
      triangle(structure,[0,-.045,0],point(i,3.16,-.045),point(i+1,3.16,-.045),rgb('#52646e'));
      quad(structure,point(i,3.16,-.045),point(i+1,3.16,-.045),point(i+1,3.16,-.26),point(i,3.16,-.26),rgb(i%4?'#27353d':'#b1db51'));
      quad(structure,point(i,3,-.042),point(i+1,3,-.042),point(i+1,3.025,-.042),point(i,3.025,-.042),rgb('#a8d649'));
      triangle(studioShadow,[0,-.022,0],point(i,2,-.022),point(i+1,2,-.022),rgb('#273440'));
    }
    return {structure:smoothMesh(structure,30),shadow:mesh(studioShadow)};
  }
  const glowOf=(air,night)=>air.sun.map((v,i)=>v*[.115,.085,.055][i]*(night>.7?.25:1));
  const square=c=>c.map(v=>v*v);
  function lighting(air,sunDir,lightOrigin=origin,heading=north,night=0,detail=2,cover=0){
    gl.uniform3fv(uniforms.FogColor,air.fog);
    gl.uniform3fv(uniforms.FogGlow,glowOf(air,night));
    gl.uniform3fv(uniforms.Sun,sunDir);
    gl.uniform3fv(uniforms.SunColor,air.sun);
    gl.uniform3fv(uniforms.Ambient,air.ambient);
    gl.uniform3fv(uniforms.Bounce,air.bounce);
    gl.uniform3fv(uniforms.EnvTop,air.top);
    gl.uniform3fv(uniforms.EnvMid,air.mid);
    gl.uniform3fv(uniforms.EnvLow,air.low);
    gl.uniform1f(uniforms.Exposure,air.exposure);
    gl.uniform3fv(uniforms.Lamp,lightOrigin);
    gl.uniform3fv(uniforms.Beam,heading);
    gl.uniform1f(uniforms.Night,night);
    gl.uniform1f(uniforms.FogDensity,air.density);
    gl.uniform1f(uniforms.FogBase,air.base??0);
    gl.uniform1f(uniforms.Cover,cover);
    gl.uniform1f(uniforms.Directional,detail===0?0:1);
    gl.uniform1f(uniforms.Interior,0);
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
    gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,noiseTex);gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(skyLoc.noise,7);
    gl.uniform1f(skyLoc.time,seconds%4000);
    gl.uniform1f(skyLoc.overcast,air.overcast);
    gl.uniform3fv(skyLoc.glow,glowOf(air,night));
    const brightest=Math.max(...air.sun,.001);
    gl.uniform3fv(skyLoc.tint,air.sun.map(v=>v/brightest));
    gl.uniform1f(skyLoc.hdri, fx.hdri ? 1 : 0);
    gl.uniform1f(skyLoc.night, night);
    gl.uniform3fv(skyLoc.top,air.top);
    gl.uniform3fv(skyLoc.mid,air.mid);
    gl.uniform3fv(skyLoc.bot,air.low);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(skyLoc.pos);
    gl.useProgram(program);
    gl.enableVertexAttribArray(positions);
    gl.enableVertexAttribArray(colors);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  let lastShadowMat = identityLight, lastShadowTime = -Infinity, lastShadowCourse = null;
  function renderShadowMap(focus, sunDir, visible, vehicle, o, bodyOrigin, bodyRight, bodyUp, bodyForward, now, budget, wind) {
    if (!shadowReady || !fx.shadows || o.shadow === 0) return identityLight;
    const wanted=Math.min(renderLimit,[512,1024,2048][o.shadowMap??1]);
    if(wanted!==shadowSize){
      shadowSize=wanted;
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D,shadowTex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,wanted,wanted,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.bindRenderbuffer(gl.RENDERBUFFER,shadowDepth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,wanted,wanted);
      lastShadowTime=-Infinity;
    }
    if (lastShadowCourse === course && now>=lastShadowTime && now-lastShadowTime < (budget>.8?0:30)) return lastShadowMat;
    lastShadowTime = now;
    lastShadowCourse = course;
    const reach=o.shadow===2?48:42;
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
      const dx = chunk.x - focus[0], dz = chunk.z - focus[2];
      if (dx * dx + dz * dz > (reach + 14 + chunk.radius) ** 2) continue;
      sDraw(chunk.net, origin, east, up, north);
    }
    for (const pose of visible) {
      if(Math.hypot(pose.position[0]-focus[0],pose.position[2]-focus[2])>reach+8)continue;
      if (pose.car.id === 0 && vehicle) {
        sDraw(vehicle.simple, bodyOrigin, bodyRight, bodyUp, bodyForward);
      } else {
        sDraw(lod[pose.car.livery], pose.position, pose.right, pose.row.up, pose.forward);
      }
    }
    gl.disableVertexAttribArray(shadowLoc.pos);
    forest.shadow(mat,focus,reach+16,wind);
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
    if (now>=iceReflTime&&now-iceReflTime<(o.world===1?48:0)) return true;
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
    drawSky(mirRight, mirUp, mirFwd, lensX, lensY, sunDir, air, night, now*.001);
    lighting(air,sunDir,origin,north,night,o.world);
    gl.uniform3fv(uniforms.Eye, mirEye);
    gl.uniform3fv(uniforms.ViewRight, mirRight);
    gl.uniform3fv(uniforms.ViewUp, mirUp);
    gl.uniform3fv(uniforms.ViewForward, mirFwd);
    gl.uniform2f(uniforms.Lens, lensX, lensY);
    gl.uniform2f(uniforms.Shift,0,0);
    gl.uniform1f(uniforms.Clip,.4);
    gl.uniform2f(uniforms.Oblique,planeY+.02,1);
    gl.uniform1f(uniforms.LampStrength,0);
    for(const name of ['FxReflection','FxShadows','FxRoughness','FxAO','FxSSS','HasIceRefl'])gl.uniform1f(uniforms[name],0);
    gl.uniform1f(uniforms.FxHdri,fx.hdri?1:0);
    gl.uniform1f(uniforms.FxNoise,fx.noise?.66:0);
    gl.uniform1f(uniforms.FxNormals,0);
    gl.uniform1i(uniforms.Ground, 0);
    gl.uniform1i(uniforms.Snow, 0);
    gl.uniform1i(uniforms.Track, 0);
    const slope=lensX>0?1/lensX:1;
    const seen=(chunk,range)=>{
      const dx=chunk.x-eye[0],dz=chunk.z-eye[2],ahead=dx*viewForward[0]+dz*viewForward[2];
      return ahead>-chunk.radius&&ahead<range+chunk.radius&&Math.abs(dx*viewRight[0]+dz*viewRight[2])<Math.max(0,ahead)*slope*1.15+chunk.radius*1.5;
    };
    for(const chunk of terrainMeshes)if(seen(chunk,900))draw(chunk.net,origin,east,up,north);
    for(const chunk of landscape.chunks)if(seen(chunk,o.world>1?170:90))draw(chunk.net,origin,east,up,north);
    gl.uniform1f(uniforms.CarPass,1);
    for(const pose of visible)if(Math.abs(pose.position[1]-planeY)<8)
      draw(lod[pose.car.livery??0],pose.position,pose.right,pose.row.up,pose.forward);
    gl.uniform1f(uniforms.CarPass,0);
    drawForest({eye:mirEye,right:mirRight,up:mirUp,forward:mirFwd,lens:[lensX,lensY],clip:.4,oblique:[planeY+.02,1],near:0,middle:34,range:260},{...trees,uShadows:0,uLampStrength:0});
    gl.uniform2f(uniforms.Oblique,0,0);
    gl.uniform1f(uniforms.FxReflection,1);
    return true;
  }

  function renderWorkshop(frame,vehicle){
    const {garage,dt,motion,width,height,options}=frame;
    workshop ??= buildWorkshop();
    gl.uniform1f(uniforms.LampStrength,0);
    gl.uniform1i(uniforms.StreetCount,0);
    // Overhead softboxes light the garage. The same values shape the paint reflections.
    const studio={sun:[1.30,1.24,1.16],ambient:[.80,.86,.96],bounce:[.26,.27,.30],top:[.93,.96,1],mid:[.42,.47,.53],low:[.17,.20,.24],fog:[.10,.13,.16],exposure:.82,density:0,base:0};
    lighting(studio,unit([-.42,.86,.36]),origin,north,0,2);
    gl.uniform2f(uniforms.Oblique,0,0);
    if (garageModel!==frame.player.vehicle.index){
      garageModel=frame.player.vehicle.index;
      if(motion)garageYaw-=.34;
    }
    const follow=motion?1-Math.exp(-9*dt):1;
    garageYaw=hold(garageYaw,garage.yaw,follow);
    garageRadius=hold(garageRadius,garage.zoom,follow);
    const radius=garageRadius;
    const eye=[radius*Math.sin(garageYaw),2.6+radius*.11,radius*Math.cos(garageYaw)];
    const forward=unit(subtract([0,.86,0],eye));
    const right=unit(cross(up,forward));
    const vertical=cross(forward,right);
    const pixels=Math.min(window.devicePixelRatio||1,1.75)*options.res/100;
    const w=Math.max(1,Math.round(width*pixels)),h=Math.max(1,Math.round(height*pixels));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    gl.viewport(0,0,w,h);
    gl.clearColor(.06,.09,.12,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.uniform3fv(uniforms.Eye,eye);
    gl.uniform3fv(uniforms.ViewForward,forward);
    gl.uniform3fv(uniforms.ViewRight,right);
    gl.uniform3fv(uniforms.ViewUp,vertical);
    const lens=2.87*Math.min(1,(w/h)/1.10);
    gl.uniform2f(uniforms.Lens,lens/(w/h),lens);
    gl.uniform2f(uniforms.Shift,width>800?.32:0,width>800?.04:.48);
    gl.uniform1f(uniforms.Clip,.35);
    gl.uniform1i(uniforms.Ground,0);
    gl.uniform1i(uniforms.Snow,0);
    gl.uniform1i(uniforms.Track,0);
    gl.uniform1f(uniforms.HasIceRefl,0);
    gl.uniform1f(uniforms.FxNoise,0);
    gl.uniform1f(uniforms.FxNormals,0);
    gl.uniform1f(uniforms.FxAO,0);
    gl.uniform1f(uniforms.FxHdri,1);
    gl.uniform1f(uniforms.FxShadows,0);
    gl.uniform1f(uniforms.FxReflection,1);
    gl.uniform1f(uniforms.FxSSS,0);
    gl.uniform1f(uniforms.FxRoughness,fx.roughness?1:0);
    gl.uniform1f(uniforms.CarPass,0);
    gl.uniformMatrix4fv(uniforms.LightMatrix,false,identityLight);
    gl.uniform1i(uniforms.CarCount,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    draw(workshop.structure,origin,east,up,north);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    draw(workshop.shadow,origin,scale(east,.59),up,scale(north,1.2),.31);
    draw(workshop.shadow,[0,.004,0],scale(east,.48),up,north,.20);
    if(options.shadow)for(const net of [vehicle.body,vehicle.frontBumper,vehicle.rearBumper])draw(net,[0,-.026,0],east,[0,-.009,0],north,.12);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.uniform1f(uniforms.CarPass,1);
    for(const net of [vehicle.body,vehicle.frontBumper,vehicle.rearBumper])draw(net,origin,east,up,north);
    for(const {pivot,net} of vehicle.wheels)draw(net,[pivot.x,pivot.y,pivot.z],east,up,north);
    gl.uniform1f(uniforms.CarPass,0);
    veil=0;
    return true;
  }
  let drawing=0,drawn=0;
  const eyeKept=[0,0,0],aimKept=[0,0,0],keep=(store,v)=>{store[0]=v[0];store[1]=v[1];store[2]=v[2];return store;};
  function render(frame) {
    used=rowsUsed=0;pooling=true;
    try{return drawFrame(frame);}
    finally{
      pooling=false;
      drawn=drawing;drawing=0;
      if(eye)eye=keep(eyeKept,eye);
      if(viewAim)viewAim=keep(aimKept,viewAim);
    }
  }
  function drawFrame(frame) {
    const {player,racers,recovery,state,motion,width,height,dt,elapsed,camera = {mode:'chase',x:0,y:0},steering = 0} = frame;
    if (!width || !height) return false;
    const {options:o,now,day,conditions,studio}=frame;
    if(frame.cameraCut){
      lastShadowTime=iceReflTime=mirrorTime=-Infinity;
      effects.reset();
    }
    gl.useProgram(program);
    gl.uniform1i(uniforms.Materials,6);
    gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,materialsTex);
    gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,noiseTex);gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(uniforms.Noise,7);
    gl.vertexAttrib3f(roadAttribute,0,0,-1);
    gl.vertexAttrib3f(normalAttribute,0,0,0);
    // Track tiles are 10.24 m. Whole repeats close the loop without a seam.
    gl.uniform1f(uniforms.CourseMeters,Math.round(course.meters/10.24));
    gl.uniform1f(uniforms.RoadWidth,course.width(0));
    gl.uniform2f(uniforms.Oblique,0,0);
    gl.uniform2f(uniforms.Coating,0,0);
    const special=studio&&['free','trackside','low'].includes(studio.view);
    const photo=studio?.mode==='photo'?studio.rig:null;
    if(state==='countdown')prepareModels(player,racers);
    const vehicle=selectedMesh(player.vehicle);
    if(frame.garage) return renderWorkshop(frame,vehicle);
    const [sx,sy,sz]=player.spec?.size??[1,1,1];
    const suspension=(player.spec?.suspension??1)*(1-(player.damage?.suspension??0)*.34);
    const menu=state==='menu';
    const playerRow = track(player.distance);
    const playerPosition = surface(playerRow,player.x*5,roadHeight(player.x*5,player.distance));
    const speed = clamp(Math.abs(player.speed) / 235, 0, 1);
    const watchRecovery = !frame.showcase && player.crashed && recovery?.target === player&&!recovery.condensed;
    const requested = studio?(special?'chase':studio.view):state === 'menu' || frame.intro>0 || (player.crashed && !camera.recoveryView) ? 'chase' : camera.mode;
    const reset = (player.recoveryStamp ?? 0) !== previousReset;
    const newRun = player !== previousPlayer;
    let cut = frame.cameraCut || !eye || newRun || Math.abs(player.distance-previousDistance)>350 || reset;
    if (requested !== activeMode) {
      if (!motion || cut || (chaseView(requested) && chaseView(activeMode))) activeMode = requested;
      else {
        // Exterior/interior crossings dissolve through a short fade, so the
        // moving eye never travels through the dashboard or car body.
        veil = Math.min(1,veil+dt/.135);
        if (veil === 1) {
          activeMode = requested;
          cut = true;
        }
      }
    } else {
      veil = Math.max(0,veil-dt/.24);
    }
    if (!motion || newRun) veil = 0;
    else if (reset) veil = Math.max(veil,.78);
    const mode = activeMode;
    const interior = mode === 'cockpit' || mode === 'passenger';
    const playerYaw = player.yaw * Math.PI / 180;
    const carForward = unit(add(scale(playerRow.forward,Math.cos(playerYaw)),scale(playerRow.right,Math.sin(playerYaw))));
    const carRight = unit(cross(playerRow.up,carForward));
    const liveMotion = motion && o.shake && state !== 'menu' ? (o.shakeStrength??100)/100 : 0;
    const hit = player.impactVisual ?? 0;
    const jolt = liveMotion*Math.max(hit, Math.min(1.6, (frame.shake ?? 0) / 8.5));
    const push = !player.crashed ? liveMotion*(player.longitudinal??0) : 0;
    const corner = !player.crashed ? liveMotion*(player.lateral??0) : 0;
    const slide = !player.crashed ? liveMotion*(player.slip??0) : 0;
    const vibration = liveMotion*((!player.crashed ? Math.sin(player.distance*.098) * (.012+.035*speed*speed) : 0) +
      Math.sin(elapsed*.075)*jolt*.11);
    const loadPitch=(player.loadPitch??0)+(player.crashed?0:player.pitch??0);
    const bodyForward=unit(add(carForward,scale(playerRow.up,loadPitch+Math.sin(elapsed*.091)*jolt*.04/suspension)));
    const physicalRoll=player.crashed?0:player.roll??0;
    const stableUp=unit(cross(bodyForward,add(carRight,scale(playerRow.up,physicalRoll+Math.cos(elapsed*.083)*jolt*.05/suspension))));
    const tilt=player.rollTilt??(player.rollover??0)*1.38;
    const bodyUp=unit(add(scale(stableUp,Math.cos(tilt)),scale(carRight,Math.sin(tilt))));
    const bodyRight = unit(cross(bodyUp,bodyForward));
    const bodyOrigin=add(playerPosition,scale(playerRow.up,(player.crashed?0:player.heave??0)+vibration*.28+
      Math.abs(Math.sin(tilt))*.75+(player.loadLift??0)));
    const local = (x,y,z) => add(add(add(bodyOrigin,scale(bodyRight,x*sx)),scale(bodyUp,y*sy)),scale(bodyForward,z*sz));
    const easing = cut || !motion ? 1 : 1 - Math.exp(-12 * dt);
    headYaw = hold(headYaw, clamp(camera.x,-1,1) * .92, easing);
    headPitch = hold(headPitch, clamp(camera.y,-1,1) * .45, easing);
    wheelAngle = hold(wheelAngle, player.crashed ? 0 : -steering * 1.12, easing);
    // Chase distance in metres from the middle of the car: Near, Normal or Far. Tall screens step back so the car still fits.
    const chaseSetting=o.chaseDistance??1,portrait=Math.max(1,.95*height/width);
    const viewBack=(5.3+(sz-1)*2.2+speed+[-1,0,2][chaseSetting])*portrait;
    const hFwd = horizontal(carForward), hRight = unit(cross(up, hFwd));
    const viewHeight=(1.80+.30*sy+[-.08,0,.38][chaseSetting])*(1+(portrait-1)*.30);
    const truckPose=watchRecovery?recovery.truck:null;
    const departingNow=watchRecovery&&recovery.phase==='depart'&&recovery.initial;
    const anchorRow=departingNow?track(recovery.initialDistance??player.distance):playerRow;
    const anchorPark=departingNow&&recovery.plan?.park;
    const focusPoint=departingNow
      ? (anchorPark
          ? [(recovery.initial.x+anchorPark.x)*.5, anchorRow.point[1]+1.35, (recovery.initial.z+anchorPark.z)*.5]
          : [recovery.initial.x, anchorRow.point[1]+1.35, recovery.initial.z])
      : (truckPose?[(playerPosition[0]+truckPose.x)*.5,playerPosition[1]+1.35,(playerPosition[2]+truckPose.z)*.5]:
        add(playerPosition,[0,1.35,0]));
    const sideStep=player.x>0?-1:1;
    const truckLine=truckPose&&!departingNow?horizontal(unit(subtract([truckPose.x,0,truckPose.z],
      [playerPosition[0],0,playerPosition[2]]))):anchorRow.forward;
    const crossTruck=unit(cross(up,truckLine));
    const viewSide=dot(crossTruck,anchorRow.right)*sideStep<0?-1:1;
    const rescueEye=add(add(focusPoint,scale(crossTruck,viewSide*14)),add(scale(truckLine,-3.6),[0,8.5,0]));
    const following=chaseView(mode)&&!special&&!menu&&!watchRecovery&&!(frame.intro>0&&motion);
    const chase=following?followCar({position:playerPosition,forward:hFwd,slip:player.crashed?0:player.slip??0,back:viewBack,height:viewHeight,aim:chaseSetting?.95:-.20,dt,
      snap:cut||!motion||!chaseLive,distance:player.distance,lane:player.x}):null;
    chaseLive=following;
    const orbit=.68+(motion?.085*Math.sin(now*.00026):0);
    const radius=6.45*Math.max(1,1.69*height/width);
    let target = frame.intro>0&&motion?local(5*frame.intro,viewHeight+6*frame.intro,-viewBack-11.5*frame.intro):menu ? local(radius*Math.sin(orbit),1.93,radius*Math.cos(orbit)) : mode === 'hood' ? local(0,1.43,.98-push*.055)
      : mode === 'cockpit' ? local(-.39 + headYaw*.055,1.335+headPitch*.030,-.495)
      : mode === 'passenger' ? local(.424,1.38,-.66)
      : watchRecovery ? rescueEye
      : following ? chase.eye : add(playerPosition,add(scale(hFwd,-viewBack),[0,viewHeight,0]));
    let cinemaFocus;
    // The title screen: a slow flight down the course, away from the parked car.
    if(frame.flyby!=null){
      const t=frame.flyby,d=wrap(trackLength*.05+t*8.5*unitsPerMeter,trackLength),row=track(d);
      target=surface(row,Math.sin(t*.09)*4.5,4.2+1.3*Math.sin(t*.05));
      target[1]=Math.max(target[1],snowHeight(target,d)+2.6);
      const ahead=track(d+30*unitsPerMeter);
      cinemaFocus=surface(ahead,Math.sin(t*.09+.6)*1.5,1.0);
    }else if(special){
      const anchor=studio.view==='trackside'?track(studio.anchor):playerRow;
      const side=anchor.bend<0?-1:1;
      const rig=studio.rig;
      cinemaFocus=add(playerPosition,[0,1.05,0]);
      if(studio.view==='trackside')target=surface(anchor,side*(course.width(studio.anchor)+2.2),2.9);
      else if(studio.view==='low')target=local(-2.5,.62,-4.7);
      else{
        cinemaFocus=add(add(cinemaFocus,scale(hRight,rig.shift)),add(scale(hFwd,rig.advance),[0,rig.height,0]));
        const orbit=add(scale(hFwd,-Math.cos(rig.yaw)),scale(hRight,Math.sin(rig.yaw)));
        target=add(add(cinemaFocus,scale(orbit,Math.cos(rig.pitch)*rig.distance)),[0,Math.sin(rig.pitch)*rig.distance,0]);
      }
      const estimate=studio.view==='trackside'?studio.anchor:player.distance;
      const low=snowHeight(target,estimate)+.55;
      target[1]=Math.max(low,target[1]);
      if(Math.hypot(target[0]-playerPosition[0],target[2]-playerPosition[2])<2.8&&target[1]<playerPosition[1]+2.45)target[1]=playerPosition[1]+2.45;
      const hit=timberlinePhysics.sweepObstacle([cinemaFocus[0],cinemaFocus[2]],[target[0],target[2]],
        landscape.nearby(target[0],target[2],2),.55);
      if(hit){const clearance=hit.type==='tree'?10:5.6;target[1]=Math.max(target[1],low+clearance);}
    }
    eye = menu || following || special || !chaseView(mode) || cut || !motion ? target : blend(eye,target,1-Math.exp(-9*dt));
    if (chaseView(mode)&&!special&&!following) {
      const offset = subtract(eye,target);
      const lag = Math.hypot(...offset);
      if (!menu && lag > 3.0) eye = add(target,scale(offset,3.0/lag));
      if(!menu && !watchRecovery){
        const from=add(playerPosition,[0,1.48,0]);
        const delta=subtract(eye,from);
        const hit=timberlinePhysics.sweepObstacle([from[0],from[2]],[eye[0],eye[2]],
          landscape.nearby(eye[0],eye[2]),.48);
        if(hit){
          const t=Math.max(0,hit.t-.04);
          eye=add(add(from,scale(delta,t)),[0,(1-t)*1.75,0]);
        }
      }
      eye[1] = Math.max(eye[1],snowHeight(eye,player.distance-viewBack*unitsPerMeter)+.70);
    }
    previousDistance = player.distance;
    previousPlayer = player;
    previousReset = player.recoveryStamp ?? 0;
    const focus = cinemaFocus??(frame.intro>0&&motion?local(0,.95,8+3*frame.intro):menu ? local(0,.89,0) : watchRecovery
      ? focusPoint
      : chase?.focus??add(playerPosition,add(scale(hFwd,8),[0,.95,0])));
    // Hood turns 10 degrees to each side and 5 up or down, the cockpit 90 and 20.
    const turned=headYaw/.92,raised=headPitch/.45;
    const lookYaw = mode === 'passenger' ? -.39 : turned*(mode === 'hood' ? .1745 : 1.571);
    const lookPitch = mode === 'passenger' ? -.15 : raised*(mode === 'hood' ? .0873 : .349)-(mode === 'hood' ? .075 : .115);
    const forwardLook = add(scale(bodyForward,Math.cos(lookYaw)),scale(bodyRight,Math.sin(lookYaw)));
    const aim = interior || mode === 'hood' ? unit(add(scale(forwardLook,Math.cos(lookPitch)),scale(bodyUp,Math.sin(lookPitch))))
      : unit(subtract(focus, eye));
    viewAim = !viewAim || cut || !motion || !chaseView(mode) || following || special ? aim : unit(blend(viewAim,aim,1-Math.exp(-13*dt)));
    const viewForward = viewAim;
    const shakeRoll = jolt * Math.sin(elapsed * 0.13) * 0.055;
    const roll=clamp(corner*(following?.012:.021)-slide*(following?.022:.047)+shakeRoll,-.11,.11);
    let viewRight=unit(cross(add(chaseView(mode)?up:bodyUp,scale(carRight,roll)),viewForward));
    let viewUp=unit(cross(viewForward,viewRight));
    if(photo?.roll){
      viewRight=add(scale(viewRight,Math.cos(photo.roll)),scale(viewUp,Math.sin(photo.roll)));
      viewUp=unit(cross(viewForward,viewRight));
    }
    // Apply punchy camera shock offset on collisions across every camera angle.
    if (jolt > 0.02) {
      eye = add(eye, add(scale(viewRight, Math.sin(elapsed * 0.11) * jolt * (interior?.019:.24)),
        scale(viewUp, Math.cos(elapsed * 0.14) * jolt * (interior?.015:.18))));
    }
    const fov = frame.flyby!=null?54:photo?.fov??(studio?.view==='trackside'?clamp(Math.atan(3.4/Math.max(1,Math.hypot(...subtract(playerPosition,eye))))*360/Math.PI,15,41):studio?.view==='low'?62:menu ? 43 : {cockpit:72,passenger:70,hood:61,close:57,chase:57}[mode]);
    const fovTarget = fov + (motion && !menu && !player.crashed ? speed*speed*(chaseView(mode) ? 5.5 : 3.5) : 0);
    cameraFov = cut || !motion ? fovTarget : hold(cameraFov,fovTarget,1-Math.exp(-6*dt));
    const zoom = 1 / Math.tan(cameraFov * Math.PI / 360);
    const toPlayer = subtract(playerPosition, eye);
    const depth = Math.max(.3, dot(toPlayer, viewForward));
    playerScreen = chaseView(mode) ? {
      x: width / 2 + dot(toPlayer,viewRight) * zoom * height / (2 * depth),
      y: height / 2 - dot(toPlayer,viewUp) * zoom * height / (2 * depth),
      spread: .94 * zoom * height / (2 * depth)
    } : null;
    const pixels=Math.min(renderLimit/Math.max(width,height),frame.captureScale??Math.min(window.devicePixelRatio||1,1.75)*o.res/100*(frame.renderScale??1));
    const w = Math.max(1,Math.round(width * pixels)), h = Math.max(1,Math.round(height * pixels));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const fraction=wrap(player.distance,trackLength)/trackLength;
    const tunnel=course.kind==='ridge'&&fraction>.373&&fraction<.44?1:0;
    const lampMode=Math.max(day.name==='Night'?1:day.name==='Blue twilight'?.66:.14,tunnel*.73,Math.min(.78,conditions.fog*32));
    const beam=lampMode;
    gl.uniform2f(uniforms.LampHealth,1-(player.damage?.lampLeft??0)*.92,1-(player.damage?.lampRight??0)*.92);
    // Build visible cars list early so shadow map & contact AO use all cars.
    const visible = [...(menu?[]:racers.filter(car => !car.retired && !car.finished && car.eliminatedAt==null)), ...(!player.retired ? [player] : [])]
      .filter(car => car === player || Math.abs(wrap(car.distance-player.distance+trackLength/2,trackLength)-trackLength/2)<1700)
      .map(car => {
        const row = track(car.distance);
        const lane = car === player ? car.x : car.lane;
        const yaw = car === player && state === 'menu' ? 0 : car.yaw??0;
        const angle = yaw * Math.PI / 180;
        const right = unit(add(scale(row.right, Math.cos(angle)), scale(row.forward, -Math.sin(angle))));
        const forward = unit(add(scale(row.forward, Math.cos(angle)), scale(row.right, Math.sin(angle))));
        return { car, row, position: surface(row,lane*5,roadHeight(lane*5,car.distance)), right, forward };
      });
    // Fixed world-space sunset sun direction (stays locked in the sky when steering!).
    const nightFlag = day.name === 'Night' ? 1 : day.name==='Blue twilight'?.46:0;
    gl.uniform1i(uniforms.StreetCount,0);
    const sunDir=unit(day.sun);
    const air=geometry.atmosphere(day,conditions,tunnel);
    air.base=playerPosition[1]+6;
    const budget=frame.renderScale??1;
    const windClock=[(elapsed*.001)%125,motion?Math.min(.30,.012+conditions.wind*.019):0];
    const shadowFocus=add(playerPosition,scale(horizontal(chaseView(mode)||special?viewForward:carForward),special?0:o.shadow===2?27:21));
    const lightMat = renderShadowMap(shadowFocus, sunDir, visible, vehicle, o, bodyOrigin, bodyRight, bodyUp, bodyForward, now, budget, windClock);
    const street=nightFlag>.25?landscape.lamps.map(point=>({point,distance:Math.hypot(point[0]-eye[0],point[2]-eye[2])}))
      .filter(lamp=>lamp.distance<80).sort((a,b)=>a.distance-b.distance).slice(0,3):[];
    const lampOrigin=local(0,.68,2.07),lampHealth=[1-(player.damage?.lampLeft??0)*.92,1-(player.damage?.lampRight??0)*.92];
    const trees={uSunDir:sunDir,uSunColor:air.sun,uAmbient:air.ambient,uBounce:air.bounce,uFogColor:air.fog,uFogGlow:glowOf(air,nightFlag),
      uLamp:lampOrigin,uBeam:carForward,uFogDensity:air.density,uFogBase:air.base,uSnowLoad:clamp(.34+(conditions.cover??.2)*.85+(course.kind==='ice'?.15:0),0,1),
      uExposure:air.exposure,uShadows:fx.shadows&&shadowReady&&o.shadow>0&&o.world>0?1:0,uShadowTexel:1/shadowSize,uAO:fx.ao&&o.world>0?1:0,uSSS:fx.sss?1:0,
      uHdri:fx.hdri?1:0,uNoise:fx.noise&&o.world>0?1:0,uNormals:fx.normals&&o.world>0?1:0,uLampStrength:beam,uBeamReach:o.highBeam?112:56,
      uLampHealth:lampHealth,uWindClock:windClock,uLightMatrix:lightMat,street:street.flatMap(lamp=>lamp.point)};
    const iceNearby = frame.testSurface==='ice' || course.kind === 'ice' || course.bridgeAt(player.distance) || course.surface(player.distance, 0) === 'ice' || course.surface(player.distance + 40*unitsPerMeter, 0) === 'ice';
    const hasIceRefl = !menu && fx.reflection && o.world>0 && budget>(o.world===1?.79:.65) && iceNearby &&
      renderIceReflection(eye, viewRight, viewUp, viewForward, zoom/(w/h), zoom, playerPosition[1], sunDir, air, nightFlag, now, o, visible, trees);
    const volumetric=fx.volumetric&&o.world>0&&budget>.67;
    const blur=fx.motionBlur&&motion&&o.world>0&&budget>.74;
    // Use the single-sample scene target while racing. The display pass is cheaper than multisampling the full landscape.
    const usePost=!menu&&(!softwareRenderer||Boolean(studio))&&ensureSceneFbo(w,h,Boolean(photoDepthSupport));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (usePost) gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0,0,w,h);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(uniforms.Oblique,0,0);
    const viewShift=[menu && width>700?.355:0,menu?(width>700?-.104:.42):watchRecovery?-.08:0];
    drawSky(viewRight, viewUp, viewForward, zoom/(w/h), zoom, sunDir, air, nightFlag,elapsed*.001);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    lighting(air,sunDir,lampOrigin,carForward,nightFlag,o.world,conditions.cover??0);
    const drift=motion?clamp((conditions.wind-3)/11,0,1):0;
    gl.uniform3f(uniforms.Drift,(elapsed*.001*(.06+conditions.wind*.030))%512,(elapsed*.001*.11)%512,drift);
    gl.uniform1f(uniforms.LampStrength,beam);
    gl.uniform1f(uniforms.BeamReach,o.highBeam?112:56);
    gl.uniform1i(uniforms.StreetCount,street.length);
    if(street.length)gl.uniform3fv(streetLoc,street.flatMap(lamp=>lamp.point));
    gl.uniform1f(uniforms.ShadowTexel,1/shadowSize);
    gl.uniform1f(uniforms.TestSurface,rallyWeather.materials.indexOf(frame.testSurface));
    gl.uniform1f(uniforms.SnowPack,frame.testSurface?0:frame.roadState.cover);
    gl.uniform1i(uniforms.RoadData,4);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D,roadTexture);
    if(uploadedRoad!==frame.roadState||(roadRevision!==frame.roadState.revision&&now-roadUploadAt>95)){
      uploadedRoad=frame.roadState;roadRevision=uploadedRoad.revision;roadUploadAt=now;
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,uploadedRoad.width,uploadedRoad.lanes,gl.LUMINANCE,gl.UNSIGNED_BYTE,uploadedRoad.pixels);
    }
    gl.uniform3fv(uniforms.Sun, sunDir);
    gl.uniformMatrix4fv(uniforms.LightMatrix, false, lightMat);
    gl.uniform2f(uniforms.Resolution, w, h);
    gl.uniform1f(uniforms.FxNoise,fx.noise?(o.world===0?0:o.world===1?.66:1):0);
    gl.uniform1f(uniforms.FxNormals, fx.normals&&o.world>0 ? 1 : 0);
    gl.uniform1f(uniforms.FxRoughness, fx.roughness ? 1 : 0);
    gl.uniform1f(uniforms.FxAO, fx.ao&&o.world>0 ? 1 : 0);
    gl.uniform1f(uniforms.FxHdri, fx.hdri ? 1 : 0);
    gl.uniform1f(uniforms.FxShadows,fx.shadows&&shadowReady&&o.shadow>0?(o.shadow===1?.65:1):0);
    gl.uniform1f(uniforms.FxReflection, fx.reflection ? 1 : 0);
    gl.uniform1f(uniforms.FxSSS, fx.sss ? 1 : 0);
    gl.uniform1f(uniforms.CarPass, 0);
    gl.uniform1f(uniforms.HasIceRefl, hasIceRefl ? 1 : 0);
    gl.uniform1i(uniforms.SnowNormal, 1);
    gl.uniform1i(uniforms.RoadNormal, 2);
    gl.uniform1i(uniforms.ShadowMap, 3);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, snowNormalTex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, roadNormalTex);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.activeTexture(gl.TEXTURE0);
    // Upload visible car transforms for grounded body + 4-tire contact AO shadows.
    const carCount = Math.min(6, visible.length);
    const cPos = new Float32Array(18), cFwd = new Float32Array(18), cRight = new Float32Array(18);
    for (let i = 0; i < carCount; i++) {
      const vp = visible[i];
      cPos.set(vp.position, i*3); cFwd.set(vp.forward, i*3); cRight.set(vp.right, i*3);
    }
    gl.uniform1i(uniforms.CarCount, carCount);
    gl.uniform3fv(carPosLoc, cPos);
    gl.uniform3fv(carFwdLoc, cFwd);
    gl.uniform3fv(carRightLoc, cRight);
    gl.uniform3fv(uniforms.Eye, eye);
    gl.uniform3fv(uniforms.ViewRight, viewRight);
    gl.uniform3fv(uniforms.ViewUp, viewUp);
    gl.uniform3fv(uniforms.ViewForward, viewForward);
    gl.uniform2f(uniforms.Shift,...viewShift);
    gl.uniform2f(uniforms.Lens, zoom / (w/h), zoom);
    gl.uniform1f(uniforms.Clip, interior ? .17 : .601);
    gl.uniform1i(uniforms.Snow, 0);
    gl.uniform1i(uniforms.Track, 0);
    function drawChunks(chunks, range) {
      for(const chunk of chunks){
        const dx=chunk.x-eye[0], dz=chunk.z-eye[2];
        const depth=dx*viewForward[0]+dz*viewForward[2];
        if(depth < -chunk.radius || depth > range+chunk.radius) continue;
        if(Math.abs(dx*viewRight[0]+dz*viewRight[2]) > Math.max(0,depth)*w/h/zoom + chunk.radius*1.6+10) continue;
        draw(chunk.net,origin,east,up,north);
      }
    }
    gl.uniform1i(uniforms.Ground,1);
    if (hasIceRefl) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, iceReflTex); gl.uniform1i(uniforms.Reflection, 0); }
    const fogRange=Math.min(560,Math.max(110,4.6/air.density+16));
    gl.uniform1f(uniforms.FrozenWater,1);
    draw(landscape.frozenWater,origin,east,up,north);
    gl.uniform1f(uniforms.FrozenWater,0);
    drawChunks(roadMeshes,fogRange);
    gl.uniform1i(uniforms.Ground,0);
    drawChunks(terrainMeshes,1000);
    drawChunks(landscape.chunks,Math.min(fogRange,[148,231,332][o.world]));
    const reach=(.45+.55*budget)*(softwareRenderer?.5:1);
    drawForest({eye,right:viewRight,up:viewUp,forward:viewForward,lens:[zoom/(w/h),zoom],shift:viewShift,clip:interior?.17:.601,
      near:[9,21,40][o.world]*reach,middle:[30,68,124][o.world]*reach,range:Math.min(softwareRenderer?170:[210,340,560][o.world],5.2/air.density+16)},trees);
    if(frame.testActive&&!menu)draw(landscape.testMarkers,origin,east,up,north);
    gl.disableVertexAttribArray(normalAttribute);
    const life=landscape.animate({eye,forward:viewForward,time:motion?elapsed*.001:0,wind:motion?conditions.wind:0,
      snow:conditions.snow,motion:motion&&!menu,detail:o.world,density:fx.particles&&o.snow&&budget>.66});
    if(life.solid.length){
      upload(sceneryMesh,life.solid.data.subarray(0,life.solid.length));
      draw(sceneryMesh,origin,east,up,north);
    }
    for(let i=0;i<life.shown;i++){const p=life.people[i];draw(p.net,p.position,p.right,up,p.forward);}
    const gateDepth=dot(subtract(center(0),eye),viewForward);
    if(gateDepth>10){
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      draw(landscape.banner,origin,east,up,north,clamp((gateDepth-10)/7,0,1));
      gl.disable(gl.BLEND);
    }
    const world=(x,y,z)=>add(add(add(playerPosition,scale(carRight,x)),scale(playerRow.up,y)),scale(carForward,z));
    const rivalVis=visible.filter(vp=>vp.car!==player);
    for(const vp of rivalVis)vp.pivots=rivalMeshes[vp.car.livery]?.pivots;
    const weather=effects.update({player,pivots:vehicle.pivots,rivals:rivalVis,particles:fx.particles,budget,density:o.snow,conditions,time:menu && motion?now:elapsed,dt,state,motion,eye,position:playerPosition,
      right:carRight,forward:carForward,ground:snowHeight,unitsPerMeter},world);
    if(frame.guidance?.length>1){
      const ribbon=[];
      const point=(mark,side)=>{
        const x=5*mark.lane+side*.14;
        return surface(track(mark.d),x,roadHeight(x,mark.d)+.056);
      };
      for(let i=1;i<frame.guidance.length;i++){
        const a=frame.guidance[i-1],b=frame.guidance[i];
        quad(ribbon,point(a,-1),point(b,-1),point(b,1),point(a,1),rgb(a.color));
      }
      upload(guideMesh,new Float32Array(ribbon));
      draw(guideMesh,origin,east,up,north);
    }
    if(weather.tracks.length){
      upload(tracksMesh,weather.tracks);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1i(uniforms.Track,1);
      draw(tracksMesh,origin,east,up,north);
      gl.uniform1i(uniforms.Track,0);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    // The occlusion pass already grounds cars. Blob shadows remain for presets that skip it.
    const grounded=fx.ao&&o.world>0;
    if(o.shadow===2&&!grounded) for(const pose of visible)
      draw(shadow,pose.position,pose.right,pose.row.up,pose.forward,.64);
    if(!grounded) for (const pose of visible) draw(shadow,add(pose.position,scale(pose.right,.29)),pose.right,pose.row.up,
      scale(pose.forward,1+(1-day.sun[1])*.58),.24);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if(wheelRun!==player){wheelSpin.fill(0);wheelRun=player;}
    for(let i=0;i<4;i++)wheelSpin[i]=wrap(wheelSpin[i]+player.speed/3.6*dt/(.35*sy)*(1+(player.wheels?.[i]?.slip??0)),2*Math.PI);
    gl.uniform1f(uniforms.CarPass, 1);
    for (const pose of visible) {
      gl.uniform2f(uniforms.Coating,Math.max(pose.car.snowCoat??0,pose.car.dirtCoat??0),pose.car.dirtCoat??0);
      if(pose.car!==player){
        const car=pose.car;
        if(Math.abs(car.distance-player.distance)>[45,105,240][o.detail]*(.5+.5*budget)){setWear(car);draw(lod[car.livery],pose.position,pose.right,pose.row.up,pose.forward);setWear(null);}
        else{
          const model=rivalMesh(car.livery);
          drawShell(model,car,pose.position,pose.right,pose.row.up,pose.forward,elapsed);
          for(const {pivot,net} of model.wheels){
            const i=(pivot.front?0:2)+(pivot.x>0?1:0);
            const steer=pivot.front?(car.steer??0)*.46:0;
            const spin=car.wheelSpin?.[i]??car.wheels?.[i]?.angle??0;
            const forward=add(scale(pose.forward,Math.cos(steer)),scale(pose.right,Math.sin(steer)));
            const right=add(scale(pose.right,Math.cos(steer)),scale(pose.forward,-Math.sin(steer)));
            const center=add(add(add(pose.position,scale(pose.right,pivot.x)),scale(pose.forward,pivot.z)),
              scale(pose.row.up,(pivot.y??.34)+(car.wheels?.[i]?.compression??0)));
            draw(net,center,right,add(scale(pose.row.up,Math.cos(spin)),scale(forward,Math.sin(spin))),
              add(scale(forward,Math.cos(spin)),scale(pose.row.up,-Math.sin(spin))));
          }
        }
      } else if (!interior) {
        for(const {pivot,net} of vehicle.wheels){
          const axleDamage=player.damage?.suspension??0;
          const tireDamage=player.damage?.tires??0;
          const damagedSide=pivot.x<0?(player.damage?.left??0):(player.damage?.right??0);
          const angle=(pivot.front&&!player.crashed?steering*.46:0)+Math.sign(pivot.x)*(axleDamage*.2+damagedSide*.11);
          const axis=add(scale(pose.right,Math.cos(angle)),scale(pose.forward,-Math.sin(angle)));
          const roll=add(scale(pose.forward,Math.cos(angle)),scale(pose.right,Math.sin(angle)));
          const index=(pivot.front?0:2)+(pivot.x>0?1:0);
          const travel=player.crashed?0:player.wheels?.[index]?.compression??0;
          const center=add(add(add(bodyOrigin,scale(bodyRight,pivot.x)),scale(bodyUp,(pivot.y??.34)+travel-tireDamage*.044)),
            scale(bodyForward,pivot.z));
          const spin=player.wheelSpin?.[index]??wheelSpin[index];
          const wheelS=Math.sin(spin),wheelC=Math.cos(spin);
          draw(net,center,axis,add(scale(pose.row.up,wheelC),scale(roll,wheelS)),
            add(scale(roll,wheelC),scale(pose.row.up,-wheelS)));
        }
        drawShell(vehicle,player,bodyOrigin,bodyRight,bodyUp,bodyForward,elapsed,frame.serviceCondition);
        setWear(player,frame.serviceCondition);
        const braking=player.brake>.18||player.handbrake>.25;
        if(braking||lampMode>.55){
          gl.uniform1f(uniforms.Display,braking?.92:.40);
          draw(vehicle.brake,bodyOrigin,bodyRight,bodyUp,bodyForward);
        }
        if(o.highBeam&&lampMode>.44){
          gl.uniform1f(uniforms.Display,.91);
          draw(vehicle.aux,bodyOrigin,bodyRight,bodyUp,bodyForward);
        }
        if(player.gear<0){
          gl.uniform1f(uniforms.Display,.85);
          draw(vehicle.reverse,bodyOrigin,bodyRight,bodyUp,bodyForward);
        }
        setWear(null);
        if((frame.flame??0)>.10&&motion&&fx.particles){
          // A short burst of burning fuel from each tailpipe. It glows at night and stays faint by day.
          const size=frame.flame*(.55+.45*Math.random()),strength=nightFlag>.25?1:.55;
          gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);
          gl.uniform1f(uniforms.Display,1);
          for(const side of [-1,1])draw(flameMesh,local(.46*side,.30,-2.02),scale(bodyRight,.7+size*.5),scale(bodyUp,.7+size*.5),scale(bodyForward,.35+size),strength*Math.min(1,.35+size));
          gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(true);gl.disable(gl.BLEND);
        }
        gl.uniform1f(uniforms.Display,0);
      }
    }
    if(parts.length)drawParts(elapsed,eye,motion);
    gl.uniform1f(uniforms.CarPass, 0);
    if(frame.ghost&&Math.abs(frame.ghost.distance-player.distance)>3){
      const pose=frame.ghost,row=track(pose.distance);
      const position=surface(row,pose.lane*5,roadHeight(pose.lane*5,pose.distance));
      const angle=pose.yaw*Math.PI/180;
      const right=add(scale(row.right,Math.cos(angle)),scale(row.forward,-Math.sin(angle)));
      const forward=add(scale(row.forward,Math.cos(angle)),scale(row.right,Math.sin(angle)));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      for(const net of [vehicle.body,vehicle.frontBumper,vehicle.rearBumper])draw(net,position,right,row.up,forward,.36);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    if(interior){
      renderMirrors({player,visible,eye,viewRight,viewUp,viewForward,zoom,w,h,landscape,roadMeshes,now,o,row:playerRow,carForward,air,beam,nightFlag,trees});
      if(usePost)gl.bindFramebuffer(gl.FRAMEBUFFER,sceneFbo);
      gl.uniform1f(uniforms.Interior,1);
      drawCabin(bodyOrigin,bodyRight,bodyUp,bodyForward,mode,player,dt,frame);
      gl.uniform1f(uniforms.Interior,0);
    }
    if (recovery && Math.abs(recovery.distance - player.distance) < 1700) drawRecovery(recovery,elapsed,motion);
    // Snow and spray use the scene depth buffer, including opaque cockpit trim.
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.uniform1i(uniforms.Snow,1);
    if(life.particles.length){
      upload(airMesh,life.particles.data.subarray(0,life.particles.length));
      gl.uniform1f(uniforms.SnowSize,82*pixels);
      draw(airMesh,origin,east,up,north,.44,gl.POINTS);
    }
    upload(flakeMesh,weather.flakes);
    gl.uniform1f(uniforms.SnowSize,(34+conditions.snow*16)*pixels);
    draw(flakeMesh,origin,east,up,north,.92,gl.POINTS);
    if(weather.plume.length){
      upload(sprayMesh,weather.plume);
      gl.uniform1f(uniforms.SnowSize,72*pixels);
      draw(sprayMesh,origin,east,up,north,.72,gl.POINTS);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.uniform1i(uniforms.Snow,0);

    // Unified final post-process pass (volumetric light, motion blur, bloom & ACES color grade).
    if (usePost) {
      const sunDepth = dot(sunDir, viewForward);
      const sunScreenX = sunDepth > 0.05 ? 0.5 + dot(sunDir, viewRight) * zoom / (w/h) / sunDepth * 0.5 : 0.5;
      const sunScreenY = sunDepth > 0.05 ? 0.5 + dot(sunDir, viewUp) * zoom / sunDepth * 0.5 : 0.5;
      const sunVisible = sunDepth > 0.1 ? clamp(sunDepth, 0, 1)*(1-air.overcast) : 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.useProgram(postProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(postLoc.scene,0);
      gl.uniform4f(postLoc.photo,photo?.exposure??0,photo?.contrast??1,photo?.tone??0,photo?1:0);
      gl.uniform3f(postLoc.photoDOF,usingDepthTexture?photo?.blur??0:0,photo?.focus??9,interior?.17:.601);
      gl.uniform1i(postLoc.depth,5);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D,usingDepthTexture?sceneDepthTex:sceneTex);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform2f(postLoc.texel, 1 / w, 1 / h);
      gl.uniform2f(postLoc.sunScreen, sunScreenX, sunScreenY);
      gl.uniform2f(postLoc.blurDir, steering * 0.25, 0.08);
      gl.uniform1f(postLoc.volumetric, volumetric ? 1 : 0);
      gl.uniform1f(postLoc.screenAO,usingDepthTexture&&fx.ao&&o.world===2&&budget>.80?1:0);
      gl.uniform1f(postLoc.near,interior?.17:.601);
      gl.uniform1f(postLoc.smooth,o.world>0?1:0);
      const strongest=Math.max(...air.sun,.001);
      gl.uniform3fv(postLoc.tint,air.sun.map(v=>v/strongest));
      gl.uniform1f(postLoc.motionBlur,blur?(o.blurStrength??65)/100:0);
      gl.uniform1f(postLoc.grade,fx.grade?(o.world>1&&budget>.73?1:.65):0);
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

  loading=courseSteps(course);
  const api={
    render,loadCourse,prepare,
    get photoDepth(){return Boolean(photoDepthSupport);},
    get software(){return softwareRenderer;},
    draws:()=>drawn,
    get unitsPerMeter(){return unitsPerMeter;},
    movePlayer,recoveryProjection,recoveryPose,
    crowdNear:pose=>{
      const p=surface(track(pose.distance),pose.x*5);
      return landscape.watchers.some(({point})=>Math.hypot(p[0]-point[0],p[2]-point[2])<22);
    },
    recoveryObstacles:(pose,radius=5)=>landscape.nearby(pose.x,pose.z,radius),
    bend:distance=>track(distance).bend,
    heading:distance=>trackHeading(track(distance)),
    mapPosition:distance=>course.mapPoint(center(distance)),
    playerScreen:()=>playerScreen,
    viewState:()=>({mode:activeMode,veil,yaw:headYaw/.92*1.571,pitch:headPitch/.45*.349}),
    // Where the eye is and what it sees, for the camera tests.
    eyeState:()=>eye&&viewAim?{eye:[...eye],aim:[...viewAim],fov:cameraFov,ground:snowHeight(eye,previousDistance),reach:chaseReach}:null,
    solidNear:point=>landscape.nearby(point[0],point[2])
  };
  // Anything that needs the world finishes loading it first.
  for(const [name,{value}] of Object.entries(Object.getOwnPropertyDescriptors(api)))
    if(typeof value==='function'&&!['loadCourse','prepare','draws'].includes(name))api[name]=(...input)=>{finish();return value(...input);};
  return api;
};
