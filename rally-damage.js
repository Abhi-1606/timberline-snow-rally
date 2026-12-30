// Component conditions are normalized loss values (0 = intact, 1 = failed).
window.rallyDamage = (() => {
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
  function zoneKey(condition){
    return Object.keys(labels).map(key=>Math.round((condition?.[key]??0)*5)).join('');
  }
  function deform(faces,damage,spec){
    if(!damage)return faces;
    const [sx,sy,sz]=spec.size;
    const paint=[];
    for(const face of faces){
      if(face.wheelPart){paint.push(face);continue;}
      const center=face.points.reduce((sum,p)=>sum.map((n,i)=>n+p[i]/face.points.length),[0,0,0]);
      const front=center[2]>1.31*sz,rear=center[2]<-1.31*sz,side=Math.abs(center[0])>.77*sx;
      const sideDamage=center[0]<0?damage.left:damage.right;
      const damageAtFace=front?damage.front:rear?damage.rear:side?sideDamage:0;
      const blueLamp=['#f6fcff','#ccf6ff'].includes(face.color)&&front&&center[1]<.8*sy;
      const broken=blueLamp&&(center[0]<0?damage.lampLeft:damage.lampRight)>.30;
      let color=broken?'#29313a':face.color;
      if(damageAtFace>.45&&center[1]<.52*sy&&Math.abs(center[0])>.55*sx&&!blueLamp)color='#434c52';
      const points=face.points.map(([x,y,z])=>{
        const dent=sideDamage*Math.max(0,Math.abs(x)-.72*sx)*.26*(1-Math.min(1,Math.max(0,y-.65)));
        const bumper=damageAtFace*Math.max(0,Math.abs(z)-1.45*sz)*.40;
        return [x-Math.sign(x)*dent,y-(front||rear?bumper*.38:0),z-(front||rear?Math.sign(z)*bumper:0)];
      });
      paint.push({...face,color,points});
    }
    // Long scrapes follow the dented door skin instead of the individual body facets.
    for(const [side,loss] of [[-1,damage.left],[1,damage.right]]){
      if(!(loss>.23))continue;
      const skin=(y,z)=>{
        let best=null,near=.02;
        for(const face of paint){
          if(face.wheelPart||face.kind!=null&&face.kind!=='paint')continue;
          for(const p of face.points){
            if(p[0]*side<.5*sx)continue;
            const d=(p[1]-y)**2+(p[2]-z)**2;
            if(d<near||d<near+.0004&&best&&p[0]*side>best){near=d;best=p[0]*side;}
          }
        }
        return best;
      };
      for(const [y,z,length,rise] of [[.60,-.72,1.25,.05],[.68,-.35,.85,-.03],[.53,-.10,.72,.02]].slice(0,loss>.6?3:loss>.4?2:1)){
        let last=null;
        for(let i=0;i<=8;i++){
          const at=[y*sy+rise*i/8,(z+length*i/8)*sz],x=skin(at[0],at[1]);
          if(x!=null&&last)paint.push({color:'#aab1b6',points:[
            [side*(last[2]+.010),last[0]-.012,last[1]],[side*(x+.010),at[0]-.012,at[1]],
            [side*(x+.010),at[0]+.012,at[1]],[side*(last[2]+.010),last[0]+.012,last[1]]]});
          last=x==null?null:[at[0],at[1],x];
        }
      }
    }
    if(damage.glass>.12){
      const p=(x,y,z)=>[x*sx,y*sy,z*sz];
      const center=p(.23,1.19,.86);
      for(const [x,y,z] of [[.52,1.05,1.12],[-.14,1.35,.57],[.48,1.35,.57]]){
        const end=p(x,y,z);
        paint.push({color:'#9cbbc9',points:[center,end,[end[0]+.013,end[1]-.012,end[2]+.008]]});
      }
    }
    return paint;
  }
  return {labels,modes,clean,validate,service,impact,factors,zoneKey,deform};
})();
