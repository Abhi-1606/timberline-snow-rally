window.createTimberlineEffects = function (hash) {
  const limit = 1100, stride = 36, plumes = 620, ORDER = [2,3,0,1];
  const trails = Array.from({length:limit},()=>({since:-Infinity,points:new Float32Array(12),strength:0}));
  const trailData = new Float32Array(limit*stride);
  const flakes = new Float32Array(3300*6);
  const plumeData = new Float32Array(plumes*6);
  const plume = Array.from({length:plumes},()=>({age:0,lifetime:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,shade:0,size:.46}));
  const wheelCarry=[0,0,0,0];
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
          const p=[0,1,2].map(i=>rival.position[i]+rival.right[i]*x+rival.forward[i]*z);
          p[1]=ground(p,car.distance+z*frame.unitsPerMeter)+.050;
          return p;
        };
        const mark=footprint(car,car.spec,rival.pivots,spot,2);
        const linked=before&&time-before.time<400&&Math.abs(before.distance-car.distance)<85;
        rivalPrior.set(car,{...mark,time,distance:car.distance,phase:linked?lay(before,mark.ends,mark.surfaces,mark.strengths):0});
      }
      trailTime=time;
    }

    function emit(position, yaw, vertical, along, lifetime, shade, size=.46, rx=right, fwd=forward) {
      const p=plume[plumeCursor++%plume.length];
      p.x=position[0];p.y=position[1];p.z=position[2];
      p.age=0;p.lifetime=lifetime;
      p.vx=rx[0]*yaw+fwd[0]*along;
      p.vz=rx[2]*yaw+fwd[2]*along;
      p.vy=vertical;
      p.shade=shade;
      p.size=size;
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
        const at=(x,y,z)=>[0,1,2].map(i=>rival.position[i]+rival.right[i]*x+rival.forward[i]*z+(i===1?y:0));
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

    // Progressive engine damage smoke: faint wisps below 82% health -> thick dark billowing smoke at 0%.
    const health=player.health??100;
    const wrecked=health<=0;
    const smokeSeverity=wrecked?1:Math.max(player.damage?.engine??0,Math.max(0,(82-health)/82));
    if(motion&&smokeSeverity>.05){
      const rate=wrecked?46:smokeSeverity*[12,20,28][frame.density??2];
      smokeCarry+=dt*rate;
      const number=Math.min(wrecked?12:6,Math.floor(smokeCarry));
      smokeCarry-=number;
      for(let i=0;i<number;i++){
        const k=plumeCursor+i*17;
        const ox=(hash(k)-.5)*(wrecked?.85:.38);
        const shade=wrecked?.04+hash(k+2)*.14:Math.max(.08,.36-smokeSeverity*.28);
        const size=wrecked?.92+hash(k+3)*.58:.45+smokeSeverity*.45;
        emit(world(ox,.84,1.38),(hash(k+1)-.5)*(wrecked?1.8:.9),
          (wrecked?2.2:1.0)+hash(k+4)*(wrecked?2.8:1.2),-speed*.028,
          (wrecked?1.9:1.1)+hash(k+5)*.9,shade,size);
      }
    }
    let plumeCount=0;
    for(const p of plume) {
      p.age+=dt;
      if(p.age>=p.lifetime)continue;
      const isSmoke=p.shade<.37;
      const drag=isSmoke?0.982:p.size>.5?0.984:0.978;
      const damping=Math.pow(drag,dt*60);
      p.vx*=damping;p.vz*=damping;
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
      p.vy-=(isSmoke?-.62:p.size<.32?9.4:3.0)*dt;
      if(Math.abs(p.x-position[0])+Math.abs(p.z-position[2])>85) continue;
      const offset=plumeCount++*6;
      plumeData[offset]=p.x;plumeData[offset+1]=p.y;plumeData[offset+2]=p.z;
      plumeData[offset+3]=p.shade;
      plumeData[offset+4]=p.size>.40?p.size*(.55+1.25*p.age/p.lifetime):p.size;
      plumeData[offset+5]=1-p.age/p.lifetime;
    }

    let trailCount=0;
    for (const strip of trails) {
      const age=time-strip.since;
      if(age>retention)continue;
      const a=strip.points;
      if(Math.abs(a[0]-position[0])+Math.abs(a[2]-position[2])>120)continue;
      for (const index of [0,1,3,0,3,2]){
        const offset=trailCount++*6;
        trailData[offset]=a[index*3];
        trailData[offset+1]=a[index*3+1];
        trailData[offset+2]=a[index*3+2];
        trailData[offset+3]=strip.strength*(1-age/retention);
        trailData[offset+4]=strip.color;
        trailData[offset+5]=(strip.phase+(index>=2?strip.pitch:0)+(index%2)*.42)/64;
      }
    }
    const wrap=(n,m)=>((n%m)+m)%m;
    const seconds=time*.001;
    const count=Math.round((motion?2400:900)*[.26,.6,1.35][frame.density??2]*(conditions?.snow??1)*budget*(fxParticles?1:.30));
    for(let i=0;i<count;i++){
      const k=i*6;
      const close=i%3===0;
      const width=close?13:36,tall=close?9:20;
      const wind=seconds*((conditions?.wind??1.4)*.8+hash(k+19)*1.1)+Math.sin(seconds*.65+hash(k+81)*6)*.42;
      flakes[k]=eye[0]+wrap(hash(k+13)*width+wind-eye[0],width)-width*.5;
      flakes[k+1]=eye[1]+wrap(hash(k+2)*tall-seconds*(.91+hash(k+10)*2.05)-eye[1],tall)-tall*.42;
      flakes[k+2]=eye[2]+wrap(hash(k+43)*width+wind*.39-eye[2],width)-width*.5;
      flakes[k+3]=.54+hash(k+21)*.45;
      flakes[k+4]=Math.min(.395,.10+hash(k+57)*.17+(close?.05:0)+(conditions?.wind??0)*.008);
      flakes[k+5]=.47+hash(k+75)*.46;
    }
    return { flakes:flakes.subarray(0,count*6), plume:plumeData.subarray(0,plumeCount*6), tracks:trailData.subarray(0,trailCount*6) };
  }
  return {update,reset:()=>reset(null),flakes,plumeData,trailData};
};
