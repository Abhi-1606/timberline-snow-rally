// Original procedural scenery for Timberline’s five routes. All coordinates are in metres.
import { rallyTesting } from './rally-testing.js';

export const buildTimberlineLandscape = function ({mesh,triangle,quad,rgb,hash,surface,track,rows,heightAt,fieldGround,length,unitsPerMeter,fieldFence,gates,boundMesh,course,wooded}) {
  const chunks = Array.from({length:24},()=>[]);
  const frozenWater=[],banner=[],testMarkers=[],flags=[],watchers=[],sources=[],lamps=[];
  // Tree entries are [x, y, z, height, seed, species]. The forest module draws them.
  const trees=[];
  const obstacles = new Map();
  const cellSize = 12;
  function register(point,radius,type,id,box) {
    const x=point[0],z=point[2];
    const key=Math.floor(x/cellSize)+':'+Math.floor(z/cellSize);
    if(!obstacles.has(key))obstacles.set(key,[]);
    obstacles.get(key).push(box?{x,z,type,id,...box}:{ x,z,radius,type,id });
  }
  const tau = 2*Math.PI;
  const paint = Object.fromEntries(Object.entries({
    bark:'#463e3c', pine:'#1b4140', pineDark:'#173332', pineLight:'#35605b', pineBlue:'#295054',
    bank:'#dceaf3', snow:'#eff7fb', blueSnow:'#b9cfdc', rock:'#697986', slate:'#445866',
    metal:'#8fa5b1', shade:'#adc3d1', ink:'#11252e', lime:'#caee43',
    ice:'#579bb9', red:'#cc443f', white:'#f0f3e6', amber:'#f0ac45', wood:'#745b48'
  }).map(([key, value])=>[key,rgb(value)]));
  const mix = (a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  const box = (out,point,w,h,d,color) => {
    const [x,y,z]=point;
    const v=[[-1,0,-1],[1,0,-1],[1,1,-1],[-1,1,-1],[-1,0,1],[1,0,1],[1,1,1],[-1,1,1]]
      .map(([a,b,c])=>[x+a*w/2,y+b*h,z+c*d/2]);
    for(const face of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2]]) {
      quad(out,...face.map(i=>v[i]),color);
    }
  };
  // Unlit faces for surfaces with a material class above the red color range.
  const face=(out,a,b,c,color)=>{for(const p of [a,b,c])out.push(p[0],p[1],p[2],color[0],color[1],color[2]);};
  const ROCK=[16.9,0,.62], ICE=[18.9,.5,.5], SNOW=[22.9,1,1];
  const wood=color=>[20+color[0],color[1],color[2]];
  function species(h,seed,edge){
    const pick=hash(seed+61);
    if(h<2.4)return 6;
    if(course.kind==='ridge')return pick<.42?5:pick<.72?1:pick<.88?3:4;
    if(course.kind==='ice')return pick<.5?5:pick<.8?1:4;
    if(course.kind==='alpine')return pick<.28?0:pick<.50?1:pick<.66?2:pick<.80?4:pick<.92?5:3;
    return pick<.30?0:pick<.48?1:pick<.66?2:pick<.80?3:pick<.93?4:5;
  }
  const evergreen=(p,h,seed)=>trees.push([p[0],p[1],p[2],h,seed,species(h,seed)]);
  // A shared icosphere, cut by random planes into fractured boulders.
  const sphere=(level=>{
    const g=(1+Math.sqrt(5))/2,norm=p=>{const l=Math.hypot(...p);return p.map(v=>v/l);};
    const v=[[-1,g,0],[1,g,0],[-1,-g,0],[1,-g,0],[0,-1,g],[0,1,g],[0,-1,-g],[0,1,-g],[g,0,-1],[g,0,1],[-g,0,-1],[-g,0,1]].map(norm);
    let faces=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]]
      .map(f=>f.map(i=>v[i]));
    const levels=[faces];
    for(let i=0;i<level;i++){
      faces=faces.flatMap(([a,b,c])=>{
        const m=(p,q)=>norm(p.map((v,k)=>v+q[k])),ab=m(a,b),bc=m(b,c),ca=m(c,a);
        return [[a,ab,ca],[b,bc,ab],[c,ca,bc],[ab,bc,ca]];
      });
      levels.push(faces);
    }
    return levels;
  })(3);
  function boulder(out,point,r,h,seed) {
    const [x,y,z]=point,level=r>3.4?3:r>.9?2:1;
    const cuts=Array.from({length:9},(_,i)=>{
      const a=hash(seed+i*5.1)*tau,t=hash(seed+i*2.7)*1.5-.35,c=Math.sqrt(Math.max(0,1-Math.min(1,t*t)));
      return [Math.cos(a)*c,t,Math.sin(a)*c,.60+hash(seed+i*9.3)*.30];
    });
    const turn=hash(seed+17)*tau,cos=Math.cos(turn),sin=Math.sin(turn),stretch=.80+hash(seed+23)*.42;
    const shape=p=>{
      let k=1;
      for(const [a,b,c,d] of cuts){const q=p[0]*a+p[1]*b+p[2]*c;if(q*k>d)k=d/q;}
      const rough=1+.07*Math.sin(p[0]*9+seed)*Math.sin(p[2]*8-seed)+.05*Math.sin(p[1]*14+seed*2);
      const px=p[0]*k*rough*r*1.12*stretch,pz=p[2]*k*rough*r*1.12/stretch;
      return [x+px*cos-pz*sin,y+h*(p[1]*k*rough*1.25+.10),z+px*sin+pz*cos];
    };
    for(const [a,b,c] of sphere[level]){
      if(Math.max(a[1],b[1],c[1])<-.42)continue;
      face(out,shape(a),shape(b),shape(c),ROCK);
    }
  }
  // Hexagonal ice shards with ground facets and off-axis points.
  function crystal(out,p,r,h,tiltX,tiltZ,seed) {
    const sides=6,turn=hash(seed)*tau;
    const ring=(t,k)=>Array.from({length:sides},(_,i)=>{
      const a=turn+i*tau/sides,q=r*k*(.80+hash(seed+i*3.3)*.34);
      return [p[0]+Math.cos(a)*q+tiltX*h*t,p[1]+h*t*(1+(t>.5?(hash(seed+i*7)-.5)*.13:0)),p[2]+Math.sin(a)*q+tiltZ*h*t];
    });
    const rings=[ring(-.05,1.05),ring(.30,.98),ring(.72,.74)],tip=[p[0]+tiltX*h+r*.12,p[1]+h,p[2]+tiltZ*h];
    for(let j=1;j<rings.length;j++)for(let i=0;i<sides;i++){
      const n=(i+1)%sides;
      face(out,rings[j-1][i],rings[j-1][n],rings[j][n],ICE);face(out,rings[j-1][i],rings[j][n],rings[j][i],ICE);
    }
    for(let i=0;i<sides;i++)face(out,rings[2][i],rings[2][(i+1)%sides],tip,ICE);
  }
  // A frozen fall is a run of fused, bulging columns.
  function fallColumn(out,p,r,h,seed){
    const sides=11,levels=9,ring=j=>Array.from({length:sides},(_,i)=>{
      const t=j/levels,a=i*tau/sides,q=r*(1.12-t*.42)*(1+.17*Math.sin(j*2.1+seed+i*2)+.14*hash(seed+j*11+i*3));
      return [p[0]+Math.cos(a)*q,p[1]-.4+(h+.4)*t,p[2]+Math.sin(a)*q];
    });
    let last=ring(0);
    for(let j=1;j<=levels;j++){
      const row=ring(j);
      for(let i=0;i<sides;i++){const n=(i+1)%sides;face(out,last[i],last[n],row[n],ICE);face(out,last[i],row[n],row[i],ICE);}
      last=row;
    }
    const top=[p[0],p[1]+h+r*.5,p[2]];
    for(let i=0;i<sides;i++)face(out,last[i],last[(i+1)%sides],top,SNOW);
  }
  const glyph={
    T:[31,4,4,4,4,4,4],I:[31,4,4,4,4,4,31],M:[17,27,21,17,17,17,17],B:[30,17,17,30,17,17,30],
    E:[31,16,16,30,16,16,31],R:[30,17,17,30,20,18,17],L:[16,16,16,16,16,16,31],N:[17,25,21,19,17,17,17],
    S:[15,16,16,14,1,1,30],A:[14,17,17,31,17,17,17],F:[31,16,16,30,16,16,16],H:[17,17,17,31,17,17,17],
    C:[14,17,16,16,16,17,14],P:[30,17,17,30,16,16,16],
    K:[17,18,20,24,20,18,17],D:[30,17,17,17,17,17,30],O:[14,17,17,17,17,17,14],
    V:[17,17,17,17,17,10,4],W:[17,17,17,21,21,27,17],U:[17,17,17,17,17,17,14],
    G:[14,17,16,23,17,17,15],'0':[14,17,19,21,25,17,14],
    '1':[4,12,4,4,4,4,14],'2':[14,17,1,2,4,8,31],'3':[30,1,1,14,1,1,30],'4':[2,6,10,18,31,2,2],
    '5':[31,16,16,30,1,1,30],'6':[14,16,16,30,17,17,14],'7':[31,1,2,4,8,8,8],'8':[14,17,17,14,17,17,14]
  };
  function lettering(out,row,text,lateral,y,z,unit,color) {
    for(const [k,ch] of Array.from(text).entries()){
      if(!glyph[ch])continue;
      const left=lateral+(k*6-text.length*3)*unit;
      for(let j=0;j<7;j++) for(let i=0;i<5;i++){
        if (!(glyph[ch][j] & (16>>i))) continue;
        const x=left+i*unit, top=y-j*unit;
        quad(out,at(row,x,top,z),at(row,x+.96*unit,top,z),at(row,x+.96*unit,top-.96*unit,z),at(row,x,top-.96*unit,z),color);
      }
    }
  }
  const at=(row,x,y,z)=> {
    const p=surface(row,x,y);
    return p.map((v,i)=>v+row.forward[i]*z);
  };
  function panel(out,row,x,y,w,h,z,color) {
    quad(out,at(row,x-w/2,y,z),at(row,x+w/2,y,z),at(row,x+w/2,y+h,z),at(row,x-w/2,y+h,z),color);
  }
  const rail=d=>course.id==='whiteout'?fieldFence:course.width(d)+7.2;
  const gateEdge=d=>course.id==='whiteout'?fieldFence:course.width(d)+1.1;
  const chunkAt=d=>chunks[Math.floor((((d%length)+length)%length)/length*chunks.length)];
  const props=course.kind==='forest'?630:course.kind==='ice'?330:510;
  for(let i=0;i<props;i++){
    const distance=(i+hash(i*6))*length/props;
    const f=distance/length;
    const forest=course.kind==='forest'||course.kind!=='ice'&&(f>.075&&f<.28||f>.55&&f<.77);
    const rockCut=course.kind==='ice'||course.kind==='ridge'||f>.27&&f<.43;
    const clearing = !forest && (f<.074 || f>.82 || hash(Math.floor(i/9)+5)<.30);
    const row=track(distance);
    const out=chunkAt(distance);
    for(const side of [-1,1]){
      const seed=i*23+side*77;
      const far=hash(seed+6)>.59;
      const lane=side*((course.id==='whiteout'?11.6:course.width(f*length)+3.4)+hash(seed+2)*(far?31:10));
      const p=surface(row,lane,heightAt(lane,distance)-.03);
      if(rows.some(center=>(center[0]-p[0])**2+(center[2]-p[2])**2<(course.id==='whiteout'?11.3:course.width(distance)+2.45)**2))continue;
      const grove=.5+.5*Math.sin(p[0]*.088+Math.sin(p[2]*.052)*2.3)*Math.cos(p[2]*.071);
      if(!clearing && hash(seed+8)>(forest?.08:.32)+grove*.40){
        const h=3.0+hash(seed+1)*7.9;
        const r=h*(.17+hash(seed+3)*.092);
        evergreen(p,h,seed);
        if(course.kind==='forest'&&!far&&i%8===0)sources.push({point:[p[0]+r*.3,p[1]+h*.60,p[2]],seed,type:'branch'});
        if(Math.abs(lane)<fieldFence+2)register(p,Math.max(.15,r*.09),'tree','tree-'+seed);
      }else if(hash(seed+3)>(rockCut?.17:.61)){
        const r=.45+hash(seed+45)*(rockCut?2.5:1.4);
        if(course.kind==='ice'){
          const h=1.7+r*(1.4+hash(seed+100)*2.2);
          crystal(out,p,r*.62,h,(hash(seed+90)-.5)*.16,(hash(seed+94)-.5)*.16,seed);
          const shards=3+Math.floor(hash(seed+91)*4);
          for(let j=0;j<shards;j++){
            const a=hash(seed+j*13.7)*tau,q=r*(.42+hash(seed+j*3.9)*.34);
            crystal(out,[p[0]+Math.cos(a)*q,p[1],p[2]+Math.sin(a)*q],r*(.20+hash(seed+j*5.3)*.20),h*(.26+hash(seed+j*8.1)*.42),
              Math.cos(a)*.28,Math.sin(a)*.28,seed+j*31);
          }
        }else boulder(out,p,r,.37+r*.63,seed);
        if(Math.abs(lane)<fieldFence+3)register(p,r*.78,'rock','rock-'+seed);
      }else if(hash(seed+4)>.63){
        evergreen(p,.75+hash(seed+5)*1.05,seed);
      }else if(hash(seed+1)>.77) {
        const point=surface(row,lane,heightAt(lane,distance));
        quad(out,point,at(row,lane+.2,heightAt(lane,distance)+.065,.17),
          at(row,lane+1.15,heightAt(lane,distance)+.11,1.6),
          at(row,lane+1,heightAt(lane,distance)+.035,1.62),paint.bark);
      }
    }
  }
  // Route furniture is anchored to the same course coordinates as collision and timing.
  for(let meter=0;meter<length;meter+=64){
    const row=track(meter), f=meter/length,out=chunkAt(meter);
    for(const side of [-1,1]){
      const x=side*rail(meter);
      const y=heightAt(x,meter);
      box(out,surface(row,x,y),.115,1,.14,paint.white);
      box(out,surface(row,x,y+.72),.128,.22,.15,side>0?paint.red:paint.amber);
      const steelRail=(f>.145&&f<.24)||(f>.305&&f<.422)||(f>.675&&f<.735);
      const n=track(meter+64);
      const nextX=side*rail(meter+64);
      const h=heightAt(nextX,meter+64);
      for(const level of [.43,.73]) {
        const color=steelRail?paint.metal:paint.wood;
        quad(out,surface(row,x,y+level),surface(n,nextX,h+level),
          surface(n,nextX,h+level+.15),surface(row,x,y+level+.15),color);
        quad(out,surface(row,x,y+level+.15),surface(n,nextX,h+level+.15),
          surface(n,nextX+side*.15,h+level+.15),surface(row,x+side*.15,y+level+.15),paint.snow);
      }
      if(Math.abs(row.bend)>.43 && meter%192===0){
        panel(out,row,x+side*.15,y+.87,1.42,.72,-.04,paint.white);
        const dx=Math.sign(row.bend)*.34;
        quad(out,at(row,x-dx,y+1.0,-.052),at(row,x+dx,y+1.23,-.052),
          at(row,x+dx,y+1.42,-.052),at(row,x-dx,y+1.55,-.052),paint.red);
        quad(out,at(row,x-dx*.67,y+1.14,-.057),at(row,x+dx*.4,y+1.28,-.057),
          at(row,x-dx*.67,y+1.42,-.057),at(row,x-dx*1.07,y+1.42,-.057),paint.white);
      }
    }
    if(f<.05 || f>.96) for(const side of [-1,1]){
      const x=side*(rail(meter)+.25);
      panel(out,row,x,heightAt(x,meter)+.25,1.05,.62,.07,Math.floor(meter/64)%2?paint.lime:paint.ink);
      if(meter%128===0){
        const bottom=heightAt(x,meter);
        box(out,surface(row,x,bottom),.07,2.55,.07,paint.metal);
        triangle(out,at(row,x,bottom+2.54,0),at(row,x,bottom+1.91,0),
          at(row,x+side*1.05,bottom+2.26,.13),meter%256===0?paint.lime:paint.white);
      }
    }
    if(f>.322&&f<.398){
      const x=21.5+hash(meter)*1.5;
      const next=track(meter+64);
      const p=surface(row,x,heightAt(x,meter));
      const q=surface(next,x,heightAt(x,meter+64));
      if(!rows.some(center=>(center[0]-p[0])**2+(center[2]-p[2])**2<15**2 ||
        (center[0]-q[0])**2+(center[2]-q[2])**2<15**2)){
        const crest=(r,d,lift)=>surface(r,25.4,heightAt(25.4,d)+lift);
        const h1=6.3+hash(meter+15)*4,h2=6.3+hash(meter+79)*4;
        const mid1=surface(row,x+.84,heightAt(x,meter)+h1*.46);
        const mid2=surface(next,x+.84,heightAt(x,meter+64)+h2*.46);
        quad(out,p,q,mid2,mid1,paint.slate);
        quad(out,mid1,mid2,crest(next,meter+64,h2),crest(row,meter,h1),paint.rock);
        quad(out,crest(row,meter,h1),crest(next,meter+64,h2),surface(next,32,h2*.66),surface(row,32,h1*.66),paint.bank);
      }
    }
  }
  function cabin(out,row,distance,lane,seed){
    const p=surface(row,lane,heightAt(lane,distance)-.12);
    const side=Math.sign(lane),w=5.8+hash(seed)*2;
    const logs=wood([paint.wood,paint.bark,mix(paint.slate,paint.wood,.35)][seed%3]);
    const [x,y,z]=p;
    const wall=(a,b)=>{const c=[b[0],y+2.45,b[2]],d=[a[0],y+2.45,a[2]];face(out,a,b,c,logs);face(out,a,c,d,logs);};
    const near=[x-w/2,y,z-2.85],far=[x+w/2,y,z-2.85],back=[x+w/2,y,z+2.85],rear=[x-w/2,y,z+2.85];
    wall(near,far);wall(far,back);wall(back,rear);wall(rear,near);
    const l=x-w*.59,r=x+w*.59,a=z-3.16,b=z+3.16;
    const top=y+2.40,ridge=y+4.06;
    triangle(out,[l,top,a+.3],[r,top,a+.3],[x,ridge,a+.3],paint.wood);
    triangle(out,[l,top,b-.3],[r,top,b-.3],[x,ridge,b-.3],paint.wood);
    // Rafters carry a deep, rounded snow load that overhangs the eaves.
    for(const s of [-1,1]){
      const eave=s<0?l:r,under=(t,zz)=>[x+(eave-x)*t,ridge+(top-ridge)*t,zz];
      quad(out,under(0,a),under(1,a),under(1,b),under(0,b),paint.wood);
      const steps=7,cross=(t,u)=>{
        const edge=Math.min(t<.92?1:(1.03-t)/.11,Math.min(u,1-u)*9+.12,1),base=under(t*1.03,a-.10+(b-a+.20)*u);
        return [base[0],base[1]+.07+(.40+.09*Math.sin(u*9+seed)+.05*Math.sin(t*7+seed*2))*Math.sqrt(Math.max(0,edge)),base[2]];
      };
      for(let i=0;i<steps;i++)for(let j=0;j<12;j++){
        const q=[cross(i/steps,j/12),cross((i+1)/steps,j/12),cross((i+1)/steps,(j+1)/12),cross(i/steps,(j+1)/12)];
        face(out,q[0],q[1],q[2],SNOW);face(out,q[0],q[2],q[3],SNOW);
      }
      for(let j=0;j<16;j++){
        const zz=a+.2+j*(b-a-.4)/15,len=.16+hash(seed*7+j+s)*.42,e=under(1.01,zz);
        for(let k=0;k<3;k++){const q=k*tau/3,n=(k+1)*tau/3;
          face(out,[e[0]+Math.cos(q)*.035,e[1]+.06,e[2]+Math.sin(q)*.035],[e[0]+Math.cos(n)*.035,e[1]+.06,e[2]+Math.sin(n)*.035],[e[0],e[1]-len,e[2]],ICE);}
      }
    }
    box(out,[x+w*.22,ridge-.54,z-1.49],.54,1.15,.48,paint.slate);
    sources.push({point:[x+w*.22,ridge+.61,z-1.49],seed:seed*43+1,type:'smoke'});
    for(const pane of [-1,1]){
      box(out,[x+pane*w*.28,y+.95,z-2.87],1.05,.88,.06,paint.ink);
      box(out,[x+pane*w*.28,y+1.09,z-2.915],.73,.51,.055,rgb('#ffd483'));
      box(out,[x-side*(w/2+.028),y+1.02,z+pane*1.63],.08,.61,1.02,rgb('#ffd483'));
    }
    register(p,0,'building','building-'+seed,{wide:w/2,long:2.85,yaw:0});
  }
  function creek(out,distance){
    const row=track(distance);
    for(const side of [-1,1]){
      const point=(x,z,lift)=>{
        const d=distance+z*unitsPerMeter;
        return surface(track(d),x*side,heightAt(x*side,d)+lift);
      };
      for(let i=0;i<9;i++){
        const z=-12+i*2.7;
        quad(frozenWater,point(5.5,z,.026),point(25,z-2.4,.026),point(32,z+.34,.026),point(5.5,z+2.7,.026),
          mix(paint.blueSnow,paint.ice,hash(i+distance)*.76));
      }
      for(let i=0;i<11;i++){
        const z=-6+i*1.13, w=course.width(distance);
        quad(out,point(.05,z,.052),point(w,z,.052),point(w,z+.98,.052),point(.05,z+.98,.052),i%4===1?paint.bark:i%4===2?mix(paint.wood,paint.blueSnow,.38):paint.wood);
      }
      for(let i=0;i<6;i++){
        const d=distance+(-6+i*2.4)*unitsPerMeter;
        const x=side*(course.width(d)+.30);
        box(out,surface(track(d),x,heightAt(x,d)),.16,.83,.16,paint.wood);
        register(surface(track(d),x,heightAt(x,d)),.12,'bridge','bridge-'+distance+'-'+i+'-'+side);
      }
      quad(out,point(course.width(distance)+.30,-6,.64),point(course.width(distance)+.30,6,.64),
        point(course.width(distance)+.30,6,.82),point(course.width(distance)+.30,-6,.82),paint.wood);
    }
  }
  function tunnel(){
    const first=.37*length,last=.442*length;
    const crossSection=[[-7.1,.01],[-7.1,3.8],[-5.3,6.25],[-2.8,7.28],[2.8,7.28],[5.3,6.25],[7.1,3.8],[7.1,.01]];
    const count=42;
    for(let i=0;i<count;i++){
      const from=first+(last-first)*i/count,to=first+(last-first)*(i+1)/count;
      const row=track(from),next=track(to),out=chunkAt(from);
      const crossAt=(r,d,[x,y])=>surface(r,x,heightAt(x,d)+y);
      for(let j=0;j<crossSection.length-1;j++){
        const a=crossSection[j],b=crossSection[j+1];
        quad(out,crossAt(row,from,a),crossAt(row,from,b),crossAt(next,to,b),crossAt(next,to,a),i%4?paint.slate:paint.rock);
        if(i===0||i===count-1){
          const edge=i===0?row:next,d=i===0?from:to;
          quad(out,crossAt(edge,d,a),crossAt(edge,d,b),
            crossAt(edge,d,[b[0]*1.28,b[1]+1.8]),crossAt(edge,d,[a[0]*1.28,a[1]+1.8]),paint.bank);
        }
      }
      for(const side of [-1,1])if(i%5===0)
        box(out,surface(row,side*5.0,5.05),.78,.14,.37,rgb('#ffdd99'));
    }
  }
  if(course.kind==='forest'){
    for(const where of [.085,.171,.574,.865])creek(chunkAt(length*where),length*where);
  }
  if(course.kind==='ridge')tunnel();
  if(course.kind==='forest'||course.kind==='village'){
    const count=course.kind==='village'?25:8;
    for(let i=0;i<count;i++){
      const f=course.kind==='village'?(i<13?.015+i*.012:.52+(i-13)*.014):.09+i*.11;
      const d=length*f,row=track(d),side=i%2?-1:1,lane=side*(13+hash(i+763)*5);
      const p=surface(row,lane);
      if(rows.some(r=>Math.hypot(r[0]-p[0],r[2]-p[2])<course.width(d)+5))continue;
      cabin(chunkAt(d),row,d,lane,i);
      if(course.kind==='village'){
        const out=chunkAt(d),x=side*(course.width(d)+2.2),h=heightAt(x,d);
        box(out,surface(row,x,h),.14,4.25,.16,paint.metal);
        register(surface(row,x,h),.12,'marker','lamp-'+i);
        box(out,surface(row,x-side*.52,h+4.04),1.2,.19,.38,paint.slate);
        const lamp=surface(row,x-side*.89,h+3.98);
        box(out,lamp,.41,.13,.40,rgb('#ffe2a1'));
        lamps.push(lamp);
      }
    }
  }
  for(let i=0;i<gates;i++){
    const d=length*i/gates,row=track(d),out=chunkAt(d);
    const wide=i===0;
    for(const side of [-1,1]){
      const x=side*(wide?gateEdge(d):gateEdge(d)+.28);
      const h=heightAt(x,d);
      box(out,surface(row,x,h),wide?.27:.16,wide?6.47:2.03,.24,paint.ink);
      register(surface(row,x,h),wide?.18:.13,'marker','gate-'+i+'-'+side);
      if(!wide){
        panel(out,row,x,h+1.24,1.14,.65,-.10,paint.lime);
        lettering(out,row,'CP '+i,x,h+1.76,-.25,.040,paint.ink);
        if(i%2===0){
          box(out,surface(row,x+side*.42,h),.042,2.85,.045,paint.metal);
          flags.push({row,x:x+side*.42,h:h+2.80,side,color:[paint.amber,paint.lime,paint.red][i%3]});
        }
      }
    }
    if(wide){
      panel(banner,row,0,5.52,gateEdge(d)*2+.30,1.18,-.13,paint.slate);
      panel(banner,row,0,5.58,Math.min(gateEdge(d)*2,10.7),1.06,-.40,paint.ink);
      panel(banner,row,0,5.59,Math.min(gateEdge(d)*2,10.7),.065,-.66,paint.lime);
      lettering(banner,row,'START FINISH',0,6.51,-.68,.104,paint.white);
      for(const side of [-1,1]) for(let j=0;j<3;j++)
        panel(banner,row,side*(3.1+j*.38),5.91,.21,.37,-.066,paint.lime);
      for(let x=0;x<18;x++){
        const step=course.width(d)*1.88/18;
        const a=-9*step+x*step,b=a+step;
        for (let j=0;j<2;j++) if ((x+j)%2===0) {
          const d1=-.42+j*.42,d2=d1+.42;
          quad(out,at(row,a,.031,d1),at(row,b,.031,d1),at(row,b,.031,d2),at(row,a,.031,d2),paint.ink);
        }
      }
    }
  }
  function sign(out,d,x,label,color=paint.lime,solid=true){
    const row=track(d),h=heightAt(x,d),p=surface(row,x,h);
    box(out,p,.10,1.98,.10,paint.metal);
    if(solid)register(p,.095,'marker',label+'-'+d+'-'+x);
    panel(out,row,x,h+1.20,Math.max(1.25,label.length*.37+.32),.79,-.061,color);
    lettering(out,row,label,x,h+1.86,-.19,.056,paint.ink);
  }
  for(const [meters,label] of rallyTesting.boards){
    const color=label==='ACCEL'?paint.lime:paint.amber;
    const d=meters*unitsPerMeter,row=track(d);
    for(const side of [-1,1]){
      sign(testMarkers,d,side*(course.width(d)+1.57),label,color,false);
      const x=side*course.width(d)*.84;
      quad(testMarkers,at(row,x,.055,-.32),at(row,x-side*.72,.055,-.32),
        at(row,x-side*.72,.055,.03),at(row,x,.055,.03),color);
    }
  }
  for(const f of [.018,.282,.557,.806]){
    const d=f*length,row=track(d),side=f<.3?1:-1;
    const edge=rail(d),x=side*(edge+3.8),p=surface(row,x,heightAt(x,d));
    if(rows.some(q=>Math.hypot(q[0]-p[0],q[2]-p[2])<edge+1.5))continue;
    const out=chunkAt(d),timing=surface(row,side*(edge+1.8),heightAt(side*(edge+1.8),d));
    sign(out,d,side*(edge+.8),f<.03?'TIMBERLINE':'RALLY',paint.white);
    box(out,timing,.52,.78,.43,paint.ink);
    register(timing,.32,'marker','timing-'+f);
    for(let i=0;i<5;i++){
      const a=d+(i*1.4-3.1)*unitsPerMeter,xx=side*(rail(a)+3.1+hash(i*12+f)*1.5);
      if(Math.hypot(...[track(a).point[0]-p[0],track(a).point[2]-p[2]])>18)continue;
      watchers.push({point:surface(track(a),xx,heightAt(xx,a)),row:track(a),seed:i+f*24,marshal:i===0});
    }
    if(f<.03){
      const base=surface(row,x+side*4.1,heightAt(x+side*4.1,d));
      for(const j of [-1,1])for(const k of [-1,1])box(out,[base[0]+j*2.3,base[1],base[2]+k*2],.16,2.75,.16,paint.metal);
      box(out,[base[0],base[1]+2.72,base[2]],5.3,.36,4.8,paint.red);
      register(base,0,'building','service-canopy',{wide:2.65,long:2.4,yaw:0});
      const parked=[base[0]+side*5.3,base[1],base[2]+3.3];
      box(out,parked,2.5,.86,5.9,paint.slate);
      box(out,[parked[0],parked[1]+.8,parked[2]+1.65],2.5,1.65,2.55,rgb('#254a86'));
      box(out,[parked[0],parked[1]+1.47,parked[2]+2.95],1.95,.63,.10,paint.ice);
      box(out,[parked[0],parked[1]+2.46,parked[2]+1.6],1.35,.14,.43,paint.amber);
      for(const j of [-1,1])for(const k of [-1,1])box(out,[parked[0]+j*1.10,parked[1],parked[2]+k*1.81],.54,.7,.72,paint.ink);
      register(parked,0,'vehicle','service-rescue',{wide:1.4,long:3,yaw:0});
      sign(out,d+4*unitsPerMeter,side*(edge+2.2),'SERVICE',paint.amber);
    }
  }
  const clearOfRoad=(p,r)=>!rows.some(q=>Math.hypot(q[0]-p[0],q[2]-p[2])<r);
  if(course.kind==='alpine'){
    for(const [f,side] of [[.224,1],[.481,-1],[.79,1]]){
      const d=f*length,row=track(d),x=side*(rail(d)+7),out=chunkAt(d);
      const p=surface(row,x,heightAt(x,d));
      if(!clearOfRoad(p,rail(d)+4))continue;
      box(out,p,8,1.34,6.8,paint.wood);
      box(out,[p[0],p[1]+1.30,p[2]],8.32,.16,7.14,paint.snow);
      for(const z of [-3.23,3.23])box(out,[p[0],p[1]+1.48,p[2]+z],8.15,.84,.11,paint.wood);
      register(p,0,'building','lookout-'+f,{wide:4.2,long:3.6,yaw:0});
      sign(out,d,x-side*4.7,'LOOKOUT',paint.white);
      for(let i=0;i<7;i++){
        const l=x+side*(15+i*4.3),q=surface(track(d+(i-3)*42),l,heightAt(l,d));
        if(clearOfRoad(q,25))boulder(out,q,5.3+hash(i+7)*2.4,4.4+hash(i+51)*8.4,i+302);
      }
      sources.push({point:[p[0],p[1]+1.0,p[2]],seed:d,type:'spindrift'});
    }
  }
  if(course.kind==='ice'){
    for(const [f,side] of [[.168,1],[.378,-1],[.654,1],[.835,-1]]){
      const d=f*length,row=track(d),x=side*24,p=surface(row,x,heightAt(x,d)),out=chunkAt(d);
      if(!clearOfRoad(p,20))continue;
      for(let i=0;i<12;i++){
        const a=i*.48-2.5,q=at(row,x+side*Math.sin(a)*3.5,heightAt(x,d)-.2,(i-5)*2.25);
        const h=5.8+8.4*hash(i*31+d);
        fallColumn(out,q,1.52,h,i*3.1+d);
        for(let k=0;k<2;k++)crystal(out,[q[0]-side*1.2,q[1],q[2]+(k-.5)*1.3],.30,h*.22,-side*.1,0,i*7+k);
        register(q,1.63,'rock','frozen-fall-'+f+'-'+i);
      }
      const poolX=side*33;
      const pool=(a,r)=>at(row,poolX+Math.cos(a)*r,.12,Math.sin(a)*r*.77+17);
      const center=pool(0,0);
      if(clearOfRoad(center,28))for(let i=0;i<22;i++){
        const a=i*tau/22,b=(i+1)*tau/22;
        triangle(frozenWater,center,pool(a,11.2),pool(b,11.2),mix(paint.ice,paint.blueSnow,.30+hash(i+12)*.45));
        quad(out,pool(a,11.2),pool(b,11.2),pool(b,13.5),pool(a,13.5),paint.bank);
      }
    }
    for(const f of [.122,.432,.712])sign(chunkAt(length*f),length*f,course.width(length*f)+1.45,'ICE',paint.amber);
  }
  if(course.kind==='ridge'){
    for(let i=0;i<16;i++){
      const d=length*(.19+i*.036),row=track(d),x=(i%2?1:-1)*(29+hash(i+21)*11);
      const p=surface(row,x,heightAt(x,d));
      if(!clearOfRoad(p,21))continue;
      boulder(chunkAt(d),p,6+hash(i+2)*5.2,6+hash(i+133)*12.3,i+1491);
      sources.push({point:[p[0],p[1]-1.5,p[2]],seed:i*52,type:'cloud'});
    }
  }
  // Spectators are modelled once per coat and arm position, then only placed while driving.
  const POSES=24,figures=new Map();
  function figure(coat,marshal,pose,fine){
    const key=coat.join()+marshal+pose+fine;
    if(figures.has(key))return figures.get(key);
    const solid=[],raise=pose/(POSES-1),spot=(x,y,z)=>[x,y,z];
    // Tapered, rounded limbs replace the old box figures.
    const limb=(a,b,ra,rb,color,flat=1)=>{
      const sides=fine?7:5;
      for(let i=0;i<sides;i++){
        const q=i*tau/sides,n=(i+1)*tau/sides;
        const v=(o,r,g)=>spot(o[0]+Math.cos(g)*r,o[1],o[2]+Math.sin(g)*r*flat);
        quad(solid,v(a,ra,q),v(a,ra,n),v(b,rb,n),v(b,rb,q),color);
        triangle(solid,v(b,rb,q),v(b,rb,n),spot(b[0],b[1]+rb*.35,b[2]),color);
      }
    };
    for(const side of [-1,1]){
      limb([side*.10,.06,0],[side*.09,.78,0],.075,.095,paint.ink);
      limb([side*.10,0,.05],[side*.10,.12,.03],.10,.075,paint.bark,1.35);
    }
    limb([0,.72,0],[0,1.12,0],.185,.215,coat,.72);
    limb([0,1.12,0],[0,1.42,0],.215,.10,coat,.72);
    limb([0,1.42,.01],[0,1.57,.015],.085,.105,rgb('#c99a7d'));
    limb([0,1.55,0],[0,1.70,0],.118,.070,marshal?paint.lime:mix(coat,paint.white,.45));
    for(const side of [-1,1]){
      const lifted=raise*(marshal||side===1?1:.35),elbow=[side*(.31+lifted*.06),1.06+lifted*.30,.07],hand=[side*(.28+lifted*.12),.84+lifted*.90,.14];
      const arm=(a,b,ra,rb)=>{
        for(let i=0;i<4;i++){
          const q=i*tau/4,n=(i+1)*tau/4,v=(o,r,g)=>spot(o[0]+Math.cos(g)*r,o[1]+Math.sin(g)*r*.4,o[2]+Math.sin(g)*r);
          quad(solid,v(a,ra,q),v(a,ra,n),v(b,rb,n),v(b,rb,q),coat);
        }
      };
      arm([side*.21,1.33,0],elbow,.068,.058);arm(elbow,hand,.058,.044);
      limb([hand[0],hand[1]-.03,hand[2]],[hand[0],hand[1]+.06,hand[2]],.045,.035,paint.ink);
      if(marshal&&side===1){
        const [fx,fy,fz]=hand;
        quad(solid,spot(fx,fy,fz),spot(fx+.38,fy+.10,fz),spot(fx+.36,fy+.40,fz+.05),spot(fx,fy+.36,fz),paint.lime);
      }
    }
    const net=mesh(solid);
    figures.set(key,net);
    return net;
  }
  // Grows once, then every frame writes over the last one.
  const writer=size=>({data:new Float32Array(size),length:0,
    push(a,b,c,d,e,f){
      if(this.length+6>this.data.length)return;
      const o=this.length,t=this.data;t[o]=a;t[o+1]=b;t[o+2]=c;t[o+3]=d;t[o+4]=e;t[o+5]=f;this.length+=6;
    }});
  const flagData=writer(flags.length*108+6),airData=writer(380*6),people=[];
  function animate({eye,forward,time,wind,motion,detail,density,snow}){
    const solid=flagData,particles=airData;
    solid.length=particles.length=0;
    const [x,y,z]=eye;
    const near=(p,range)=>(p[0]-x)*(p[0]-x)+(p[2]-z)*(p[2]-z)<range*range&&
      (p[0]-x)*forward[0]+(p[1]-y)*forward[1]+(p[2]-z)*forward[2]>-10;
    for(const {row,x,h,side,color} of flags){
      if(!near(surface(row,x,h),detail?110:78))continue;
      const flag=(u,v)=>at(row,x+u*side*.92,h+v-(u*u)*.12,Math.sin(time*3.8+u*4+h)*u*Math.min(.36,.10+wind*.019));
      for(let i=0;i<3;i++){
        const a=i/3,b=(i+1)/3;
        quad(solid,flag(a,0),flag(b,0),flag(b,-.50),flag(a,-.50),color);
      }
    }
    let shown=0;
    for(const watcher of watchers){
      const {point:p,row,seed,marshal}=watcher;
      if(!near(p,detail?91:63))continue;
      if(!watcher.look){
        const turn=Math.atan2(row.right[0],row.right[2])+(hash(seed)-.5)*.7,c=Math.cos(turn),s=Math.sin(turn);
        watcher.look={coat:marshal?paint.amber:[paint.red,paint.slate,paint.ice,paint.wood,paint.pineBlue][Math.floor(seed*7)%5],right:[c,0,-s],forward:[s,0,c]};
      }
      const pose=motion?Math.round((.5+.5*Math.sin(time*4+seed))*(POSES-1)):2;
      const person=people[shown++]??=({});
      person.net=figure(watcher.look.coat,Boolean(marshal),pose,detail>0);
      person.position=p;person.right=watcher.look.right;person.forward=watcher.look.forward;
    }
    if(motion&&density)for(const {point:p,type,seed} of sources){
      if(!near(p,type==='cloud'?240:105)||(type==='branch'&&wind<.6&&snow<.25))continue;
      const count=type==='branch'?(detail?6:3):(detail?8:4);
      for(let i=0;i<count;i++){
        const life=(time*(type==='cloud'?.13:.55)+hash(seed+i*18))%1;
        if(type==='branch'&&Math.sin(time*.32+seed)<.40)continue;
        const spread=(hash(i+seed)*2-1)*life;
        const dx=life*(.8+wind*.21)*(type==='cloud'?8:1);
        particles.push(p[0]+dx,p[1]+(type==='branch'?-3.8*life:type==='smoke'?4.8*life:spread*.72),
          p[2]+spread*(type==='cloud'?20:type==='spindrift'?7:2),type==='branch'?.74:type==='cloud'?.14:.22,1-life,.19);
      }
    }
    return {solid,particles,people,shown};
  }
  // Woodland beyond the fences. Nothing here can be reached by a car, so it carries no collision.
  const kinds={forest:[3300,.92],village:[2300,.80],alpine:[1700,.66],ridge:[1500,.62],ice:[240,.40]}[course.kind];
  const span=(axis,margin)=>[Math.min(...rows.map(p=>p[axis]))-margin,Math.max(...rows.map(p=>p[axis]))+margin];
  const [x0,x1]=span(0,190),[z0,z1]=span(2,190);
  for(let i=0,made=0;i<kinds[0]*7&&made<kinds[0];i++){
    const x=x0+hash(i*2+901)*(x1-x0),z=z0+hash(i*2+1902)*(z1-z0);
    const grove=.5+.5*Math.sin(x*.043+Math.sin(z*.031)*2.1)*Math.cos(z*.039+Math.sin(x*.021)*1.7);
    if(hash(i+4400)>.16+grove*kinds[1])continue;
    let nearest=Infinity,index=0;
    for(let j=0;j<rows.length;j++){const q=(rows[j][0]-x)**2+(rows[j][2]-z)**2;if(q<nearest){nearest=q;index=j;}}
    const d=Math.sqrt(nearest);
    if(d<fieldFence+4||d>175)continue;
    const seed=i*3.7+15000,h=(3.4+hash(seed+1)*8.4)*(.72+grove*.42);
    const distance=index/rows.length*length,row=track(distance);
    const side=(x-row.point[0])*row.right[0]+(z-row.point[2])*row.right[2];
    const y=d<40*course.width(distance)/5?surface(row,side,heightAt(side,distance))[1]:fieldGround(x,z);
    evergreen([x,y-.10,z],h,seed);made++;
  }
  // Mountain woods climb the slopes to the tree line and are only ever drawn as impostors.
  const slopes={forest:4600,village:3800,alpine:2600,ridge:2200,ice:260}[course.kind];
  const [fx0,fx1]=span(0,430),[fz0,fz1]=span(2,430);
  for(let i=0,made=0;i<slopes*9&&made<slopes;i++){
    const x=fx0+hash(i*2+50901)*(fx1-fx0),z=fz0+hash(i*2+71902)*(fz1-fz0);
    const y=fieldGround(x,z),rise=Math.hypot(fieldGround(x+7,z)-y,fieldGround(x,z+7)-y)/7;
    if(hash(i+99400)>wooded(x,z,y,1/Math.hypot(rise,1))*1.5||rows.some((p,j)=>j%6===0&&(p[0]-x)**2+(p[2]-z)**2<165**2))continue;
    evergreen([x,y-.5,z],6+hash(i+31)*8,i*2.3+90000);made++;
  }
  // Dry scrub and seedlings break up the shoulders.
  const scrub={forest:760,village:620,alpine:560,ridge:520,ice:120}[course.kind];
  for(let i=0;i<scrub;i++){
    const d=hash(i*5+77)*length,side=hash(i*5+78)<.5?-1:1;
    const base=course.id==='whiteout'?6.1:course.width(d)+1.35,lane=side*(base+Math.pow(hash(i*5+79),1.6)*15);
    const p=surface(track(d),lane,heightAt(lane,d));
    if(rows.some(q=>(q[0]-p[0])**2+(q[2]-p[2])**2<(course.width(d)+1.1)**2))continue;
    trees.push([p[0],p[1]-.03,p[2],.36+hash(i*5+80)*.62,i*2.9+600,7]);
  }

  function nearby(x,z,radius=1) {
    const cx=Math.floor(x/cellSize),cz=Math.floor(z/cellSize),result=[];
    for(let dx=-radius;dx<=radius;dx++)for(let dz=-radius;dz<=radius;dz++){
      const cell=obstacles.get((cx+dx)+':'+(cz+dz));
      if(cell)result.push(...cell);
    }
    return result;
  }
  return { frozenWater:mesh(frozenWater,0),figures:()=>figures.values(),trees,watchers,lamps,animate,testMarkers:mesh(testMarkers),banner:mesh(banner), chunks:chunks.filter(chunk=>chunk.length).map(chunk=>boundMesh(chunk)), nearby };
};
