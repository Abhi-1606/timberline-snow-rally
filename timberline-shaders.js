// GLSL for the WebGL renderer: the scene, its simpler version for computers without a graphics processor,
// shadows, sky and the final picture. The text is exactly what timberline-3d.js used to hold inline.
export const vertexSource = `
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
const fullFragment = derivatives =>
  (derivatives ? '#extension GL_OES_standard_derivatives : enable\n' : '') +
  `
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
    // 1: a live mirror showing uReflection; 2: plain dark mirror glass when the live view is off (Low).
    uniform int uMirror;
    uniform sampler2D uReflection,uSnowNormal,uRoadNormal,uShadowMap,uRoadData,uMaterials,uNoise;
    // Image-based light from a real sky (timberline-sky.js): two pictures of eight blur levels, blended by uEnvMix.
    uniform sampler2D uEnvA,uEnvB;
    uniform float uIbl,uEnvMix,uIblReflect;
    uniform vec2 uEnvYaw;
    uniform vec3 uIblDiffuse,uSH[9];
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
    vec3 toSky(vec3 d){return vec3(d.x*uEnvYaw.x+d.z*uEnvYaw.y,d.y,d.z*uEnvYaw.x-d.x*uEnvYaw.y);}
    vec3 skyTexel(sampler2D map,vec2 uv,float level){vec4 t=texture2D(map,vec2(uv.x,(level+uv.y)*.125));vec3 c=t.rgb*t.a*4.0;return c*c;}
    vec3 skyPicture(vec3 R,float rough){
      vec3 d=toSky(R);
      vec2 uv=vec2(.5+atan(d.x,d.z)*.1591549,clamp(acos(clamp(d.y,-1.0,1.0))*.3183099,.0078125,.9921875));
      float level=clamp(rough*7.0,0.0,6.999),l0=floor(level),f=level-l0;
      vec3 c=vec3(0.0);
      if(uEnvMix<.99)c+=mix(skyTexel(uEnvA,uv,l0),skyTexel(uEnvA,uv,l0+1.0),f)*(1.0-uEnvMix);
      if(uEnvMix>.01)c+=mix(skyTexel(uEnvB,uv,l0),skyTexel(uEnvB,uv,l0+1.0),f)*uEnvMix;
      return c;
    }
    vec3 skyIrradiance(vec3 n){
      n=toSky(n);
      vec3 e=uSH[0]*.282095+(uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x)*.488603+(uSH[4]*n.x*n.y+uSH[5]*n.y*n.z+uSH[7]*n.x*n.z)*1.092548
        +uSH[6]*(.315392*(3.0*n.z*n.z-1.0))+uSH[8]*(.546274*(n.x*n.x-n.y*n.y));
      return max(e,vec3(0.0));
    }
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
      if(uIbl>.5)c=skyPicture(R,rough)*uIblReflect;
      float s=max(0.0,dot(R,uSun));
      return c+uSunColor*(pow(s,mix(220.0,9.0,rough))*mix(1.4,.10,rough)+pow(s,7.0)*.10);
    }
    vec3 bend(vec3 N,vec3 p,vec2 uv,vec2 n){
      ${
        derivatives
          ? `vec3 dpx=dFdx(p),dpy=dFdy(p);vec2 dux=dFdx(uv),duy=dFdy(uv);
      vec3 px=cross(dpy,N),py=cross(N,dpx);
      vec3 T=px*dux.x+py*duy.x,B=px*dux.y+py*duy.y;
      float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12));
      return normalize(N+(T*n.x+B*n.y)*k);`
          : 'return normalize(N+vec3(n.x,0.0,n.y));'
      }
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
      if(uMirror==1){gl_FragColor=vec4(texture2D(uReflection,vColor.xy).rgb*.92+vec3(.012,.018,.024),1.0);return;}
      if(uMirror==2){
        // Tinted glass: almost black, with a faint, soft reflection of the sky that brightens towards grazing angles.
        vec3 E=normalize(uEye-vWorld),G=dot(vNormal,vNormal)>.2?normalize(vNormal):E;
        if(dot(G,E)<0.0)G=-G;
        float edge=pow(1.0-max(0.0,dot(G,E)),3.0);
        vec3 sky=environment(reflect(-E,G),.35)*(.07+.25*edge);
        finish(vec3(.010,.013,.017)+sky,0.0,1.0,E);return;
      }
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
      ${derivatives ? 'face=normalize(cross(dFdx(vWorld),dFdy(vWorld)));if(dot(face,V)<0.0)face=-face;' : ''}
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
      // The real sky's light: blue from a clear sky above, warm towards the sun, brighter off sunlit snow below.
      // Snow scatters the sky's blue back out, so its shade is bluer than the sky light alone.
      if(uIbl>.5&&uFxHdri>.5){
        sky=skyIrradiance(N)*uIblDiffuse;
        float grey=dot(sky,vec3(.2126,.7152,.0722));
        sky=max(vec3(0.0),grey+(sky-grey)*(1.0+.6*snowy));
      }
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
const liteBody = `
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

// Compact RGBA8 depth shadow map shader (universal WebGL 1.0).
export const shadowVert = `
    attribute vec3 aPosition;
    uniform vec3 uOrigin, uRight, uUp, uForward;
    uniform mat4 uLightMatrix;
    void main(){
      vec3 world = uOrigin + uRight * aPosition.x + uUp * aPosition.y + uForward * aPosition.z;
      gl_Position = uLightMatrix * vec4(world, 1.0);
    }`;
export const shadowFrag = `
    precision mediump float;
    vec4 packDepth(float v){
      vec4 enc = vec4(1.0, 255.0, 65025.0, 16581375.0) * v;
      enc = fract(enc);
      enc -= enc.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
      return enc;
    }
    void main(){ gl_FragColor = packDepth(gl_FragCoord.z); }`;

// Fullscreen sky dome + post-process (volumetric fog/shafts, motion blur, bloom, ACES color grade).
export const quadVert = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
export const skyFrag = `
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
export const postFrag = `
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

// The scene shader. Computers without a graphics processor get the same start with a shorter lighting body.
export function sceneFragment(derivatives, software) {
  const full = fullFragment(derivatives);
  return software ? full.slice(0, full.indexOf('      vec3 face=vec3(')) + liteBody : full;
}
