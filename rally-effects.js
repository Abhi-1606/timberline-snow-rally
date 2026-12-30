import { rallyDamage } from './rally-damage.js';
export const createTimberlineEffects = function (hash) {
  const limit = 1100, stride = 36, plumes = 620, ORDER = [2,3,0,1];
  const trails = Array.from({length:limit},()=>({since:-Infinity,points:new Float32Array(12),strength:.5,color:.5,pitch:.5,phase:.5}));
  const trailData = new Float32Array(limit*stride);
  const flakes = new Float32Array(3300*6);
  const plumeData = new Float32Array(plumes*6);
  const plume = Array.from({length:plumes},()=>({age:.5,lifetime:.1,x:.5,y:.5,z:.5,vx:.5,vy:.5,vz:.5,shade:.5,size:.46}));
  const wheelCarry=[0,0,0,0],patchCache=new WeakMap(),CORNERS=[0,1,3,0,3,2];
  // Fixed traits of every snowflake: start x, y, z, wind share, sway phase, fall speed, shade, size, light.
  const traits=new Float32Array(3300*9);
  for(let i=0;i<3300;i++){const k=i*6;[13,2,43,19,81,10,21,57,75].forEach((n,j)=>{traits[i*9+j]=hash(k+n);});}
  let rivalPrior=new WeakMap();
  let trailCursor=0, plumeCursor=0, trailTime=-Infinity, prior=null, burstCarry=0, rivalCarry=0, exhaust=0, run=null, impact=null;
  function reset(player) {
    for (const strip of trails) strip.since=-Infinity;
    for (const particle of plume) particle.lifetime=0;
    trailCursor=plumeCursor=0;
    trailTime=-Infinity;
    prior=null;
    burstCarry=exhaust=rivalCarry=smokeCarry=0;
    wheelCarry.fill(0);
    rivalPrior=new WeakMap();
    run=player;
    impact=null;
  }

  // The loops below run for every particle on every frame. They take plain numbers and fill fixed arrays.
  function movePlume(dt,px,pz){
    const smoke=Math.pow(.982,dt*60),powder=Math.pow(.984,dt*60),grain=Math.pow(.978,dt*60);
    let count=0;
    for(let i=0;i<plumes;i++){
      const p=plume[i];
      p.age+=dt;
      if(p.age>=p.lifetime)continue;
      const isSmoke=p.shade<.37||p.steam,damping=isSmoke?smoke:p.size>.5?powder:grain;
      p.vx*=damping;p.vz*=damping;
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
      p.vy-=(isSmoke?-.62:p.size<.32?9.4:3.0)*dt;
      if(Math.abs(p.x-px)+Math.abs(p.z-pz)>85)continue;
      const o=count++*6;
      plumeData[o]=p.x;plumeData[o+1]=p.y;plumeData[o+2]=p.z;plumeData[o+3]=p.shade;
      plumeData[o+4]=p.size>.40?p.size*(.55+1.25*p.age/p.lifetime):p.size;
      plumeData[o+5]=1-p.age/p.lifetime;
    }
    return count;
  }
  function fadeTrails(time,retention,px,pz){
    let count=0;
    for(let i=0;i<limit;i++){
      const strip=trails[i],age=time-strip.since;
      if(age>retention)continue;
      const a=strip.points;
      if(Math.abs(a[0]-px)+Math.abs(a[2]-pz)>120)continue;
      for(let c=0;c<6;c++){
        const index=CORNERS[c],o=count++*6;
        trailData[o]=a[index*3];trailData[o+1]=a[index*3+1];trailData[o+2]=a[index*3+2];
        trailData[o+3]=strip.strength*(1-age/retention);
        trailData[o+4]=strip.color;
        trailData[o+5]=(strip.phase+(index>=2?strip.pitch:0)+(index%2)*.42)/64;
      }
    }
    return count;
  }
  const within=(n,m)=>((n%m)+m)%m;
  function dropSnow(count,seconds,wind,gust,ex,ey,ez){
    for(let i=0;i<count;i++){
      const k=i*6,t=i*9,close=i%3===0,width=close?13:36,tall=close?9:20;
      const drift=seconds*(wind*.8+traits[t+3]*1.1)+Math.sin(seconds*.65+traits[t+4]*6)*.42;
      flakes[k]=ex+within(traits[t]*width+drift-ex,width)-width*.5;
      flakes[k+1]=ey+within(traits[t+1]*tall-seconds*(.91+traits[t+5]*2.05)-ey,tall)-tall*.42;
      flakes[k+2]=ez+within(traits[t+2]*width+drift*.39-ez,width)-width*.5;
      flakes[k+3]=.54+traits[t+6]*.45;
      flakes[k+4]=Math.min(.395,.10+traits[t+7]*.17+(close?.05:0)+gust*.008);
      flakes[k+5]=.47+traits[t+8]*.46;
    }
  }

  let smokeCarry=0;
  function update(frame, world) {
    const {player,time,dt,state,motion,eye,position,right,forward,ground} = frame;
    if (run!==player) reset(player);
    const speed=Math.abs(player.speed);
    const rolling=state==='racing' && !player.crashed;
    const drift=Math.abs(player.slip);
    const conditions=frame.conditions;
    const budget=frame.budget??1, density=[.48,.75,1][frame.density??2]*budget;
    const retention=14500-(conditions?.snow??0)*5400;
    const isHard=surface=>surface==='gravel'||surface==='asphalt'||surface==='wood';
    const isLoose=surface=>surface==='offroad'||surface==='loose';
    // Contact patches sit under the drawn wheel hubs. Physics axle dimensions are the fallback.
    // Order: rear left, rear right, front left, front right.
    const patches=(spec,pivots)=>{
      const key=pivots??spec??patchCache;
      if(!patchCache.has(key))patchCache.set(key,findPatches(spec,pivots));
      return patchCache.get(key);
    };
    const findPatches=(spec,pivots)=>{
      if(pivots)return ORDER.map(i=>{
        const pivot=pivots.find(p=>(p.front?0:2)+(p.x>0?1:0)===i);
        return [pivot.x,pivot.z,i];
      });
      const x=.865*(spec?.size?.[0]??1),z=(spec?.wheelbase??2.53)*.5;
      return [[-x,-z,2],[x,-z,3],[-x,z,0],[x,z,1]];
    };
    const wheelAt=(car,i)=>car.wheels?.[i];
    function lay(before,ends,surfaces,strengths,distance){
      let moved=0;
      for(let i=0;i<ends.length;i++){
        const a=before.ends[i],b=ends[i];
        const span=Math.hypot(b[0]-a[0],b[2]-a[2]);
        moved=Math.max(moved,span);
        if(strengths[i]<=0||before.strengths[i]<=0||span>9)continue;
        const strip=trails[trailCursor++%limit];
        strip.since=time;
        strip.strength=strengths[i];
        strip.pitch=span/.21;
        strip.phase=before.phase;
        strip.points.set(a,0);
        strip.points.set(b,6);
        strip.color=surfaces[i]==='asphalt'?.4:isHard(surfaces[i])?.75:0;
      }
      return (before.phase+moved/.21)%1;
    }
    function footprint(car,spec,pivots,place,wheels){
      const ends=[],surfaces=[],strengths=[];
      const slide=Math.abs(car.slip??0);
      for(const [x,z,i] of patches(spec,pivots).slice(0,wheels)){
        const wheel=wheelAt(car,i),surface=wheel?.surface??car.surface??'snow';
        const spin=Math.abs(wheel?.slip??0),hard=isHard(surface);
        const half=surface==='ice'?.066:hard?.052:.093+slide*.08;
        ends.push([...place(x-half,z),...place(x+half,z)]);
        surfaces.push(surface);
        // Load, wheel slip and sliding decide how deeply each tire presses the surface.
        const press=Math.min(.80,.24+slide*.62+spin*.55+((wheel?.load??.25)-.25)*.5+(car.brake??0)*.14+(isLoose(surface)?.13:0));
        strengths.push((wheel?.contact??1)<.25?0:press*(surface==='ice'?.50:hard?.60:1));
      }
      return {ends,surfaces,strengths};
    }
    if (prior && prior.stamp!==player.recoveryStamp) prior=null;
    if (!rolling || speed<3) prior=null;
    if (rolling && speed>=3 && time-trailTime>Math.max(46,145-speed*.57)) {
      const place=(x,z)=>{
        const p=world(x,.02,z);
        p[1]=ground(p,player.distance+z*frame.unitsPerMeter)+.052;
        return p;
      };
      const next=footprint(player,player.spec,frame.pivots,place,density>.3?4:2);
      const joined=prior&&prior.ends.length===next.ends.length&&Math.abs(prior.distance-player.distance)<85;
      const phase=joined?lay(prior,next.ends,next.surfaces,next.strengths):0;
      prior={...next,phase,stamp:player.recoveryStamp,distance:player.distance};
      if(density>.6)for(const rival of frame.rivals??[]){
        const car=rival.car,away=Math.abs(rival.position[0]-position[0])+Math.abs(rival.position[2]-position[2]);
        const before=rivalPrior.get(car);
        if(away>75||Math.abs(car.speed)<4||car.crashed){rivalPrior.delete(car);continue;}
        const spot=(x,z)=>{
          const {position:o,right:r,forward:f}=rival,p=[o[0]+r[0]*x+f[0]*z,o[1]+r[1]*x+f[1]*z,o[2]+r[2]*x+f[2]*z];
          p[1]=ground(p,car.distance+z*frame.unitsPerMeter)+.050;
          return p;
        };
        const mark=footprint(car,car.spec,rival.pivots,spot,2);
        const linked=before&&time-before.time<400&&Math.abs(before.distance-car.distance)<85;
        rivalPrior.set(car,{...mark,time,distance:car.distance,phase:linked?lay(before,mark.ends,mark.surfaces,mark.strengths):0});
      }
      trailTime=time;
    }

    function emit(position, yaw, vertical, along, lifetime, shade, size=.46, rx=right, fwd=forward, steam=false) {
      const p=plume[plumeCursor++%plume.length];
      p.x=position[0];p.y=position[1];p.z=position[2];
      p.age=0;p.lifetime=lifetime;
      p.vx=rx[0]*yaw+fwd[0]*along;
      p.vz=rx[2]*yaw+fwd[2]*along;
      p.vy=vertical;
      p.shade=shade;
      p.size=size;
      p.steam=steam;
    }
    const burst=player.impactVisual>.09 && player.impactUntil!==impact;
    const fxParticles=frame.particles!==false;
    // Every wheel throws snow according to its own speed, slip, contact and surface.
    const thrown={snow:1,loose:1.5,offroad:1.45,ice:.30,gravel:.34,wood:.18,asphalt:.10};
    function wheelSpray(car,spec,i,x,z,at,rx,fwd,scale,carry){
      const wheel=wheelAt(car,i),surface=wheel?.surface??car.surface??'snow',front=i<2;
      const pace=Math.abs(car.speed),spin=Math.abs(wheel?.slip??0),slide=Math.abs(car.slip??0);
      if((wheel?.contact??1)<.2)return carry;
      const looseness=1.25-Math.min(.9,wheel?.grip??car.grip??.7)*.55;
      const work=.16+spin*2.1+slide*2.0+(front?Math.abs(car.steer??0)*.45+(car.brake??0)*.30:(car.throttle??0)*.24+(car.handbrake??0)*.55);
      carry+=dt*scale*(thrown[surface]??1)*looseness*work*Math.min(1.5,pace/80+spin)*150;
      const number=Math.min(14,Math.floor(carry));
      const side=x<0?-1:1;
      for(let k=0;k<number;k++){
        const n=plumeCursor*1.37+i*31+k*73;
        const grain=k%4===3||surface==='ice';
        const soil=surface==='gravel';
        const push=side*(.25+hash(n)*1.1)-(car.slip??0)*pace*.075+(front?(car.steer??0)*-1.3:0);
        // Powder is dragged along in the wake. Heavy grains drop out almost at once.
        const lift=.8+hash(n+1)*(1.1+pace*.016)+spin*2.4+slide*1.8;
        emit(at(x+side*.06,.10+hash(n+4)*.10,z-.27),push,lift,(grain?.05+hash(n+2)*.12:.12+hash(n+2)*.11)*pace-spin*3.0,
          grain?.38+hash(n+3)*.25:.42+hash(n+3)*.50,soil?.50:grain?.98:.90,grain?.16+hash(n+5)*.12:.62+hash(n+5)*.62+slide*1.1,rx,fwd);
      }
      return carry-Math.floor(carry);
    }
    if (fxParticles && motion) {
      if(rolling && speed>6)for(const [x,z,i] of patches(player.spec,frame.pivots))
        wheelCarry[i]=wheelSpray(player,player.spec,i,x,z,world,right,forward,density,wheelCarry[i]);
      if(burst) {
        impact=player.impactUntil;
        const [sx,,sz]=player.spec?.size??[1,1,1];
        const count=Math.min(44,Math.floor((18+36*player.impactVisual)*density));
        for(let i=0;i<count;i++){
          const n=plumeCursor+i*73,side=i%2?1:-1;
          emit(world(.7*side*sx*hash(n+6),.30,(i%3?1.9:-1.6)*sz),side*(.6+hash(n)*3.2),1.3+hash(n+1)*4.4,-1.2-speed*.02+hash(n+2)*2,
            .5+hash(n+3)*.6,i%4?.92:.60,i%4?.62+hash(n+4)*.5:.26);
        }
      }
      for(const rival of frame.rivals??[]){
        const car=rival.car;
        if(Math.abs(car.speed)<12||Math.abs(rival.position[0]-position[0])+Math.abs(rival.position[2]-position[2])>80)continue;
        const {position:o,right:r,forward:f}=rival,at=(x,y,z)=>[o[0]+r[0]*x+f[0]*z,o[1]+r[1]*x+f[1]*z+y,o[2]+r[2]*x+f[2]*z];
        const rear=patches(car.spec,rival.pivots);
        const w=rear[plumeCursor%2];
        rivalCarry=wheelSpray(car,car.spec,w[2],w[0],w[1],at,rival.right,rival.forward,density*1.5,rivalCarry);
      }
    }
    if(motion && rolling) {
      exhaust+=dt*(7+player.throttle*4);
      if(exhaust>1){
        exhaust-=1;
        emit(world(.42,.29,-1.99),.15,.42,-.9,.62,.56,.26);
      }
    }

    // A holed radiator steams white. A failing engine smokes, darker as it gets worse.
    if(motion){
      const wrecked=(player.health??100)<=0,amount=[.45,.75,1][frame.density??2];
      const look=rallyDamage.appearance(player.damage);
      smokeCarry=fume(look.steam,wrecked?1.5:look.smoke,smokeCarry,(x,y,z)=>world(x,y,z),speed,right,forward);
      for(const rival of frame.rivals??[]){
        const {car,position:o,right:r,forward:f}=rival;
        if((car.damage?.engine??0)<.1||Math.abs(o[0]-position[0])+Math.abs(o[2]-position[2])>90)continue;
        const seen=rallyDamage.appearance(car.damage);
        car.fumes=fume(seen.steam,car.health<=0?1.2:seen.smoke,car.fumes??0,(x,y,z)=>[o[0]+r[0]*x+f[0]*z,o[1]+r[1]*x+f[1]*z+y,o[2]+r[2]*x+f[2]*z],Math.abs(car.speed),r,f);
      }
      function fume(steam,smoke,carry,at,pace,rx,fwd){
        if(steam+smoke<.02)return 0;
        carry+=dt*amount*(steam*17+smoke*30);
        const number=Math.min(10,Math.floor(carry));
        for(let i=0;i<number;i++){
          const k=plumeCursor*1.7+i*17,white=hash(k+6)*(steam+smoke)<steam;
          const spot=at((hash(k)-.5)*(smoke>1?.85:.5),.86,1.30+hash(k+7)*.3);
          if(white)emit(spot,(hash(k+1)-.5)*.8,.8+hash(k+4)*1.1,-pace*.03,.7+hash(k+5)*.7,.86,.34+hash(k+3)*.3+steam*.18,rx,fwd,true);
          else emit(spot,(hash(k+1)-.5)*(smoke>1?1.8:.9),1+smoke*.9+hash(k+4)*1.5,-pace*.028,
            1.1+smoke*.5+hash(k+5)*.9,smoke>1?.04+hash(k+2)*.14:Math.max(.08,.34-smoke*.26),.45+smoke*.35+hash(k+3)*.25,rx,fwd);
        }
        return carry-Math.floor(carry);
      }
    }
    const plumeCount=movePlume(dt,position[0],position[2]);
    const trailCount=fadeTrails(time,retention,position[0],position[2]);
    const count=Math.round((motion?2400:900)*[.26,.6,1.35][frame.density??2]*(conditions?.snow??1)*budget*(fxParticles?1:.30));
    dropSnow(count,time*.001,conditions?.wind??1.4,conditions?.wind??0,eye[0],eye[1],eye[2]);
    return { flakes:flakes.subarray(0,count*6), plume:plumeData.subarray(0,plumeCount*6), tracks:trailData.subarray(0,trailCount*6) };
  }
  return {update,reset:()=>reset(null),flakes,plumeData,trailData};
};
