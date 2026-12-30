// Component conditions are normalized loss values (0 = intact, 1 = failed).
export const rallyDamage = (() => {
  const labels={engine:'Engine',transmission:'Transmission',suspension:'Suspension',steering:'Steering',
    brakes:'Brakes',tires:'Tires',front:'Front bodywork',rear:'Rear bodywork',left:'Left bodywork',
    right:'Right bodywork',glass:'Windshield',lampLeft:'Left headlight',lampRight:'Right headlight'};
  const modes=['Disabled','Cosmetic','Standard','Realistic'];
  const clean=()=>Object.fromEntries(Object.keys(labels).map(key=>[key,0]));
  const clamp=(n,low,high)=>Math.max(low,Math.min(high,n));
  function validate(value){
    const result=clean();
    for(const key in result)if(Number.isFinite(value?.[key]))result[key]=clamp(value[key],0,1);
    return result;
  }
  function service(raw){
    return {version:1,cars:Array.from({length:4},(_,i)=>{
      const stored=raw?.version===1?raw.cars?.[i]:undefined;
      return {condition:validate(stored?.condition),health:Number.isFinite(stored?.health)?clamp(stored.health,0,100):100};
    })};
  }
  function impact(damage,energy,contact={}){
    const {nx=0,nz=-1,type='vehicle',offset=0}=contact;
    if(type==='landing'){
      damage.suspension=Math.min(1,damage.suspension+energy*1.6);
      damage.tires=Math.min(1,damage.tires+energy*.35);
      return 'suspension';
    }
    const zone=Math.abs(nz)>=.64?(nz<0?'front':'rear'):nx<0?'right':'left';
    const side=Math.abs(nx)>.27?(nx<0?'Right':'Left'):offset>0?'Right':'Left';
    const hard=type==='snowbank'?.36:type==='vehicle'?.87:1;
    const severity=clamp(energy,0,.82)*hard;
    const add=(key,factor)=>damage[key]=Math.min(1,damage[key]+severity*factor);
    add(zone,1.4);
    if(zone==='front'){
      add('engine',.77);add('steering',.46);add('suspension',.54);
      if(severity>.10)add('lamp'+side,2.15);
      if(severity>.11)add('glass',1.5);
      if(severity>.17)add('brakes',.32);
    }else if(zone==='rear'){
      add('transmission',.86);add('suspension',.57);add('tires',.23);
    }else{
      add('suspension',.88);add('steering',.60);add('tires',.62);
      if(severity>.16)add('brakes',.35);
    }
    return zone;
  }
  function factors(condition,mode){
    const scale=mode===3?1:mode===2?.63:0;
    if(!scale||!condition)return null;
    return {power:1-condition.engine*.72*scale,shift:1-condition.transmission*.46*scale,
      brake:1-condition.brakes*.67*scale,grip:1-condition.tires*.66*scale,
      steering:1-condition.steering*.65*scale,stable:1-condition.suspension*.61*scale,
      pull:(condition.right-condition.left)*.13*scale};
  }
  // What a condition looks like. The renderer reads these numbers for every car, live and in replays,
  // so nothing has to be rebuilt when a car is hit. Early hits show clearly, later ones add less.
  const sound=Object.freeze({dent:[0,0,0,0],glass:0,lamps:[1,1],front:'on',rear:'on',steam:0,smoke:0});
  function appearance(condition){
    if(!condition)return sound;
    const dent=['front','rear','left','right'].map(key=>Math.pow(clamp(condition[key]??0,0,1),.72));
    const hold=loss=>loss>.82?'gone':loss>.46?'hanging':'on',engine=condition.engine??0;
    return {dent,glass:condition.glass??0,lamps:[condition.lampLeft>.30?0:1,condition.lampRight>.30?0:1],
      front:hold(condition.front??0),rear:hold(condition.rear??0),
      // Coolant boils off first. Oil smoke follows when the engine itself suffers.
      steam:clamp((engine-.10)/.25,0,1)*clamp((.62-engine)/.2,0,1),smoke:clamp((engine-.40)/.45,0,1)};
  }
  return {labels,modes,clean,validate,service,impact,factors,appearance};
})();
