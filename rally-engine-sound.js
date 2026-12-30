// Sound synthesis without an AudioContext: every function returns plain Float32Array samples.
// Engines are rendered as crank-synchronous loops. Each cylinder fires a pressure pulse into its own
// header pipe; the pulses meet in a collector and ring through the exhaust pipe and silencer.
import { rallyLog } from './rally-log.js';

export const rallyEngineSound=(()=>{
  const factory=function(){
  const RATE=32000;
  const RPMS=[900,2000,3500,5000,6500,8000];
  const TAU=Math.PI*2;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function random(seed){
    let a=seed>>>0;
    return ()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  }
  // fire: firing points in one 720° cycle. pipes: header lengths in metres (unequal lengths give a rumble).
  // exhaust: main pipe length. ring: silencer resonances [Hz, Q, level]. Order matches rally-garage.js.
  const engines=[
    {name:'Alpine Works',cylinders:4,fire:[0,.25,.5,.75],pipes:[.62,.66,.64,.68],bank:[1,.95,1,.93],exhaust:2.45,reflect:.60,
      ring:[[118,2.2,.9],[310,2.4,.85],[760,2.0,.62],[1750,1.6,.40]],trim:120,shade:[1550,2300],bright:4300,drive:2.5,rough:.080,air:.34,intake:.32,gain:1,turbo:1,pops:1},
    {name:'Frost RS',cylinders:4,fire:[0,.25,.5,.75],pipes:[.36,.40,.39,.43],bank:[1,.97,.96,.99],exhaust:1.70,reflect:.52,
      ring:[[176,2.0,.62],[470,2.6,.95],[1180,2.2,.85],[2600,1.7,.52]],trim:240,shade:[2050,2950],bright:5600,drive:2.1,rough:.075,air:.30,intake:.46,gain:.92,turbo:.72,pops:.8},
    {name:'Blizzard GT',cylinders:8,fire:[0,.125,.25,.375,.5,.625,.75,.875],pipes:[.74,1.16,.79,.71,1.22,.76,1.12,1.19],bank:[1,.52,.96,1,.50,.95,.54,.48],
      exhaust:3.10,reflect:.66,ring:[[74,1.8,1.25],[186,2.0,1.05],[520,1.8,.66],[1350,1.5,.40]],trim:45,shade:[1350,1950],bright:3700,drive:3.6,rough:.105,air:.42,intake:.26,gain:1.14,turbo:.45,pops:1.35},
    {name:'Timber X',cylinders:4,fire:[0,.25,.5,.75],pipes:[.58,1.34,.63,1.41],bank:[1,.70,.97,.66],exhaust:2.85,reflect:.64,
      ring:[[92,2.0,1.15],[238,2.2,.95],[610,1.8,.60],[1420,1.5,.32]],trim:80,shade:[1100,1700],bright:3000,drive:3.0,rough:.115,air:.40,intake:.30,gain:1.06,turbo:.85,pops:.9}
  ];
  const truck={name:'Recovery truck',cylinders:6,fire:[0,1/6,2/6,.5,4/6,5/6],pipes:[.8,.84,.9,.82,.88,.94],bank:[1,.9,.97,.92,1,.88],exhaust:3.6,reflect:.55,
    ring:[[68,1.6,1.2],[150,1.8,.9],[420,1.5,.6],[1900,1.6,.5]],shade:[900,1300],bright:2100,drive:1.8,rough:.10,air:.30,intake:.15,gain:1,turbo:.4,pops:0};

  function lowpass(cut){const k=1-Math.exp(-TAU*cut/RATE);let y=0;return x=>y+=k*(x-y);}
  function band(freq,q){
    const w=TAU*Math.min(freq,RATE*.45)/RATE,a=Math.sin(w)/(2*q),n=1/(1+a),b=a*n,a1=-2*Math.cos(w)*n,a2=(1-a)*n;
    let x1=0,x2=0,y1=0,y2=0;
    return x=>{const y=b*(x-x2)-a1*y1-a2*y2;x2=x1;x1=x;y2=y1;y1=y;return y;};
  }
  function level(data,rms){
    let sum=0,mean=0;
    for(const v of data)mean+=v;
    mean/=data.length;
    for(let i=0;i<data.length;i++){data[i]-=mean;sum+=data[i]*data[i];}
    const k=rms/Math.max(1e-9,Math.sqrt(sum/data.length));
    for(let i=0;i<data.length;i++){const v=data[i]*k;data[i]=Math.abs(v)<.7?v:Math.sign(v)*(.7+.3*Math.tanh((Math.abs(v)-.7)/.3));}
    return data;
  }

  // When a pipe resonance lands on one engine order it would sing like an organ pipe.
  // Any order that carries more than a fifth of the energy is turned down to that share.
  // Turning one down raises the share of the others, so it repeats until nothing stands out.
  function temper(data,cycles,passes=4){
    const n=data.length;let total=0,changed=false;
    for(const v of data)total+=v*v;
    for(let order=1;order<=24;order++){
      const step=TAU*cycles*order/n,c=Math.cos(step),s=Math.sin(step);
      let x=1,y=0,re=0,im=0;
      for(let i=0;i<n;i++){re+=data[i]*x;im+=data[i]*y;const t=x*c-y*s;y=x*s+y*c;x=t;}
      re*=2/n;im*=2/n;
      const share=(re*re+im*im)*n/2/total;
      if(share<=.21)continue;
      changed=true;
      const cut=1-Math.sqrt(.20*(1-share)/(.80*share));
      x=1;y=0;
      for(let i=0;i<n;i++){data[i]-=(re*x+im*y)*cut;const t=x*c-y*s;y=x*s+y*c;x=t;}
    }
    if(changed&&passes>1)temper(data,cycles,passes-1);
  }

  // Pipe resonances pass through different engine orders as the revs climb, so neighbouring loops could jump in tone.
  // This tilts a loop until its average brightness (in Hz) follows the smooth curve of its engine.
  function tilt(data,target){
    const n=data.length,soft=lowpass(1100),low=new Float32Array(n);
    for(let i=0;i<n;i++)soft(data[i]);
    let ll=0,hh=0,lh=0,sl=0,sh=0,sx=0;
    for(let i=0;i<n;i++)low[i]=soft(data[i]);
    for(let i=0;i<n;i++){
      const j=i?i-1:n-1,l=low[i],h=data[i]-l,dl=l-low[j],dh=h-(data[j]-low[j]);
      ll+=l*l;hh+=h*h;lh+=l*h;sl+=dl*dl;sh+=dh*dh;sx+=dl*dh;
    }
    const goal=(target*TAU/RATE)**2,colour=k=>(sl+2*k*sx+k*k*sh)/(ll+2*k*lh+k*k*hh);
    let a=.2,b=5;
    for(let i=0;i<24;i++){const k=Math.sqrt(a*b);if(colour(k)<goal)a=k;else b=k;}
    const k=Math.sqrt(a*b);
    for(let i=0;i<n;i++)data[i]=low[i]+(data[i]-low[i])*k;
  }

  // A loop holds a whole number of engine cycles, so its ends always meet and every loop shares crank phase.
  function engineLoop(engine,rpm,load,seed=7){
    const noise=random(seed+Math.round(rpm)+(load?9001:0));
    const cycles=Math.max(12,Math.round(rpm*1.7/120));
    const length=Math.round(cycles*120/rpm*RATE),period=length/cycles;
    const rev=clamp((rpm-900)/7100,0,1),idle=rpm<1300;
    const rough=engine.rough*(idle?2.6:load?2.3+rev*.9:3.2);
    // Blowdown gets shorter with speed but never sharper than the port allows.
    const width=clamp(period*.028,RATE*.00035,RATE*.0021),stroke=period*.23;
    const pulse=new Float32Array(length),hiss=new Float32Array(length),intake=new Float32Array(length);
    const add=(data,at,value)=>{const i=((at%length)+length)%length;const a=Math.floor(i),f=i-a;data[a]+=value*(1-f);data[(a+1)%length]+=value*f;};
    for(let c=0;c<cycles;c++)for(let j=0;j<engine.fire.length;j++){
      // Real combustion varies from cycle to cycle. Lifting off makes some cylinders burn weakly.
      let force=engine.bank[j]*(1+(noise()*2-1)*rough*2.3);
      if(!load&&!idle&&noise()<.22)force*=.30+noise()*.4;
      const wobble=(noise()*2-1)*rough*period*(.030+rev*.055);
      const start=(c+engine.fire[j])*period+engine.pipes[j]/515*RATE+wobble;
      const span=Math.ceil(Math.max(width*7,stroke));
      for(let i=0;i<span;i++){
        const t=i/width,blow=t*Math.exp(1-t),push=i<stroke?Math.sin(Math.PI*i/stroke)*.16:0;
        const v=force*(blow+push);
        if(v<.0004&&i>stroke)break;
        add(pulse,start+i,v);
        if(i<width*9)add(hiss,start+i,force*(blow+.18)*(noise()*2-1));
      }
      // The intake stroke of the same cylinder opens half a cycle later.
      const open=(c+engine.fire[j]+.5)*period,breath=period*.24;
      for(let i=0;i<breath;i++)add(intake,open+i,-Math.sin(Math.PI*i/breath)*engine.bank[j]*(1+(noise()*2-1)*(load?.55:.30)));
    }
    let mean=0;for(const v of pulse)mean+=v;mean/=length;
    const out=new Float32Array(length);
    const delay=Math.max(8,Math.round(engine.exhaust*2/515*RATE)),pipe=new Float32Array(delay);
    const second=Math.max(8,Math.round(engine.exhaust*.62*2/515*RATE)),box=new Float32Array(second);
    const wall=lowpass(load?2600:1500),tail=lowpass(engine.bright*(load?.62+rev*.62:.40+rev*.30));
    const tail2=lowpass(engine.bright*(load?1.25+rev*.7:.8)),deep=lowpass(26),deep2=lowpass(26);
    const ring=engine.ring.map(([f,q,g])=>[band(f,q),g]);
    const throat=band(210+rev*190,1.5),gulp=band(620+rev*520,1.3),valve=band(3300,1.1),body=band(1250+rev*700,.8);
    const push=engine.drive*(load?.82+rev*.45:.50);
    const roar=band(980+rev*900,.55),spit=band(3000+rev*900,.6),trim=lowpass(engine.trim??60);
    let p=0,q=0,last=0,swell=0;
    // The filters settle on the end of the loop first, so the kept pass is periodic.
    for(let turn=-Math.min(length,Math.round(RATE*.35));turn<length;turn++){
      const n=turn<0?turn+length:turn;
      const x=pulse[n]-mean,burst=hiss[n];
      const back=wall(pipe[p]);
      const y=x+burst*engine.air*(load?1:.75)-back*engine.reflect;
      pipe[p]=y;p=(p+1)%delay;
      const z=y+box[q]*.30;box[q]=z;q=(q+1)%second;
      let v=z*.62;
      for(const [filter,g] of ring)v+=filter(z)*g;
      // Hard-driven gas and thin steel clip unevenly, which adds the bark.
      v=Math.tanh(v*push+.18)-.177;
      v-=deep(v);
      const crisp=v-last*.72;last=v;
      const breath=throat(intake[n])*.8+gulp(intake[n])*.9;
      // Exhaust gas is turbulent: its roar follows the pressure of each pulse.
      swell+=(Math.abs(y)-swell)*.02;
      const wild=noise()*2-1,gas=(roar(wild)*.95+spit(wild)*(.30+rev*.25))*swell*(load?.50+rev*.45:.34);
      const metal=valve(burst+intake[n]*.2)*(.10+rev*.13)+body(burst)*.22+gas;
      const mixed=tail2((tail(v)-trim(v)*.55)*.62+crisp*(.72+rev*.35))+breath*engine.intake*(load?1:.45)+metal*(load?1:.7);
      const clean=mixed-deep2(mixed);
      if(turn>=0)out[n]=clean;
    }
    const shade=(engine.shade[0]+(engine.shade[1]-engine.shade[0])*rev)*(load?1:.85);
    for(let i=0;i<3;i++){temper(out,cycles);tilt(out,shade);}
    temper(out,cycles);
    return {samples:level(out,(load?.155:.088)*(.82+rev*.42)*engine.gain),rpm:cycles*120*RATE/length,cycles};
  }

  function loop(seconds,fill,rms,seed){
    const data=new Float32Array(Math.round(seconds*RATE));
    fill(data,random(seed));
    return level(data,rms);
  }
  // Short grain of filtered noise added with wrap-around, so textures loop without a seam.
  function grain(data,at,length,freq,q,strength,noise,tone=0,fall=0){
    const n=Math.max(4,Math.round(length*RATE)),filter=band(freq,q),size=data.length;
    const step=TAU*freq/RATE;let phase=noise()*TAU;
    for(let i=0;i<n;i++){
      const t=i/n,shape=Math.min(1,i/(RATE*.0009))*Math.exp(-5.2*t);
      phase+=step*(1-fall*t);
      const v=filter(noise()*2-1)*(1-tone)*1.8+Math.sin(phase)*tone;
      data[(at+i)%size]+=v*shape*strength;
    }
  }
  function bed(data,noise,filters){
    const chain=filters.map(([f,q,g])=>[band(f,q),g]),size=data.length,fade=Math.round(RATE*.12);
    const run=()=>{const x=noise()*2-1;let v=0;for(const [filter,g] of chain)v+=filter(x)*g;return v;};
    for(let i=0;i<RATE*.05;i++)run();
    const lead=Float32Array.from({length:fade},run);
    for(let i=0;i<size;i++)data[i]+=run();
    // Equal-power blend from the end back into the start.
    for(let i=0;i<fade;i++){const t=i/fade,j=size-fade+i;data[j]=data[j]*Math.cos(t*Math.PI/2)+lead[i]*Math.sin(t*Math.PI/2);}
  }
  const scatter=(data,noise,count,play)=>{for(let i=0;i<count;i++)play(Math.floor(noise()*data.length));};
  const loops={
    snow:()=>loop(2.6,(d,r)=>{bed(d,r,[[340,.7,.55],[1500,.6,.30]]);scatter(d,r,620,at=>grain(d,at,.010+r()*.028,900+r()*2600,1.6,.10+r()*r()*.55,r));},.12,11),
    fresh:()=>loop(2.4,(d,r)=>{bed(d,r,[[520,.5,.6],[2600,.4,.75],[5200,.6,.35]]);scatter(d,r,90,at=>grain(d,at,.04+r()*.06,1500+r()*1500,.8,.12,r));},.10,12),
    ice:()=>loop(2.2,(d,r)=>{bed(d,r,[[2300,.7,.30],[6100,.8,.35],[180,.8,.5]]);scatter(d,r,130,at=>grain(d,at,.004+r()*.006,3800+r()*4200,3,.10+r()*.22,r,.25));},.06,13),
    gravel:()=>loop(2.8,(d,r)=>{bed(d,r,[[260,.7,.75],[1100,.6,.35]]);scatter(d,r,900,at=>grain(d,at,.003+r()*.009,1300+r()*3800,2.2,.10+Math.pow(r(),4)*1.5,r,.18));},.13,14),
    mud:()=>loop(2.6,(d,r)=>{bed(d,r,[[170,.8,.9],[560,.7,.42]]);scatter(d,r,210,at=>grain(d,at,.03+r()*.06,260+r()*520,2.4,.18+r()*.5,r,.45,.5));},.12,15),
    wood:()=>loop(2.2,(d,r)=>{bed(d,r,[[120,1.2,1],[330,1,.5]]);scatter(d,r,46,at=>grain(d,at,.05,150+r()*190,3.4,.7,r,.5));},.12,16),
    asphalt:()=>loop(2.2,(d,r)=>bed(d,r,[[210,.7,.9],[880,.7,.5],[2400,.7,.14]]),.10,17),
    // Rubber squeal: several unstable stick-slip pitches with noise, never one steady note.
    squeal:()=>loop(2.4,(d,r)=>{
      const n=d.length;
      for(const [f,g] of [[812,.55],[873,.45],[1236,.3],[1689,.22],[2470,.12]]){
        const whole=Math.round(f*n/RATE);
        const wander=[1,2,3,5].map(k=>[k,(r()*2-1)*7/k,r()*TAU]);
        for(let i=0;i<n;i++){let p=TAU*whole*i/n;for(const [k,a,o] of wander)p+=a*Math.sin(TAU*k*i/n+o);d[i]+=Math.sin(p)*g*(.72+.28*Math.sin(TAU*31*i/n+f));}
      }
      const hiss=new Float32Array(n);bed(hiss,r,[[1500,1.1,1.6],[3300,.8,.5]]);
      for(let i=0;i<n;i++)d[i]=Math.tanh(d[i]*1.4)*.55+hiss[i];
    },.10,18),
    brake:()=>loop(2.0,(d,r)=>{
      const n=d.length;
      for(const [f,g] of [[2310,.4],[2388,.35],[3540,.2]]){const whole=Math.round(f*n/RATE),o=r()*TAU;
        for(let i=0;i<n;i++)d[i]+=Math.sin(TAU*whole*i/n+3*Math.sin(TAU*3*i/n+o))*g*(.55+.45*Math.sin(TAU*17*i/n+o));}
      const hiss=new Float32Array(n);bed(hiss,r,[[2900,.6,1.4]]);for(let i=0;i<n;i++)d[i]+=hiss[i];
    },.07,19),
    wind:()=>loop(4,(d,r)=>{
      bed(d,r,[[170,.6,1],[430,.7,.65],[1050,.8,.26]]);
      const n=d.length;for(let i=0;i<n;i++)d[i]*=.78+.13*Math.sin(TAU*2*i/n)+.09*Math.sin(TAU*5*i/n+1);
    },.12,20),
    spool:()=>loop(2,(d,r)=>{bed(d,r,[[3000,9,2.6],[3090,14,2],[6050,10,.8],[2500,1.2,.4]]);},.10,21),
    // Straight-cut gears: tooth contact with uneven teeth, so it growls and whines rather than sings.
    gears:()=>loop(1.6,(d,r)=>{
      const n=d.length;
      for(const [teeth,g] of [[640,.5],[1280,.28],[1920,.13],[880,.22]]){
        for(let i=0;i<n;i++)d[i]+=Math.sin(TAU*teeth*i/n)*g*(.74+.26*Math.sin(TAU*32*i/n+teeth));
      }
      const grit=new Float32Array(n);bed(grit,r,[[900,.8,1.1],[2200,.8,.6]]);for(let i=0;i<n;i++)d[i]+=grit[i]*.7;
    },.10,22),
    rattle:()=>loop(2.8,(d,r)=>{scatter(d,r,70,at=>{const f=700+r()*2300;for(let k=0;k<1+r()*4;k++)grain(d,at+Math.floor(k*RATE*(.018+r()*.02)),.018,f,5,.25+r()*.5,r,.35);});},.06,23),
    winch:()=>loop(1.8,(d,r)=>{const n=d.length;
      for(const [k,g] of [[205,.5],[410,.4],[615,.3],[1230,.24],[2050,.12]])for(let i=0;i<n;i++)d[i]+=Math.sin(TAU*k*i/n)*g*(.8+.2*Math.sin(TAU*22*i/n+k));
      const grit=new Float32Array(n);bed(grit,r,[[1300,.8,1.2]]);for(let i=0;i<n;i++)d[i]=Math.tanh(d[i])+grit[i];},.09,24)
  };

  function shot(seconds,fill,peak,seed){
    const data=new Float32Array(Math.round(seconds*RATE)),noise=random(seed);
    const wide=new Float32Array(data.length+RATE);
    fill(wide,noise);
    const top=wide.reduce((m,v)=>Math.max(m,Math.abs(v)),1e-9),end=Math.round(RATE*.02);
    for(let i=0;i<data.length;i++)data[i]=wide[i]/top*peak*Math.min(1,(data.length-i)/end);
    return data;
  }
  // Struck object: a set of decaying, inharmonic modes.
  function strike(data,at,modes,strength,noise){
    for(const [f,decay,g] of modes){
      const step=TAU*f/RATE,k=Math.exp(-1/(decay*RATE)),n=Math.min(data.length-at,Math.round(decay*7*RATE));
      let a=g*strength,p=noise()*TAU;
      for(let i=0;i<n;i++){data[at+i]+=Math.sin(p)*a*Math.min(1,i/24);p+=step;a*=k;}
    }
  }
  const sheet=(r,low,high,count,decay)=>Array.from({length:count},()=>{const f=low*Math.pow(high/low,r());return [f,decay*(.4+r())*Math.sqrt(low/f),.25+r()*.5];});
  const thud=(d,at,f,decay,g)=>{let p=0;const n=Math.round(decay*6*RATE);for(let i=0;i<n&&at+i<d.length;i++){p+=TAU*f*(1+1.6*Math.exp(-i/(RATE*.012)))/RATE;d[at+i]+=Math.sin(p)*g*Math.exp(-i/(decay*RATE));}};
  const crunch=(d,r,at,time,count,low,high,g)=>{for(let i=0;i<count;i++){const t=Math.pow(r(),1.7);grain(d,at+Math.floor(t*time*RATE),.012+r()*.05,low*Math.pow(high/low,r()),1.5,g*(1-t*.7)*(.4+r()),r,.1);}};
  const ms=t=>Math.round(t*RATE/1000);
  const shots={
    pop:(k=0)=>shot(.30,(d,r)=>{
      const pipe=[104,131,97,118,142][k%5];
      thud(d,0,pipe,.020+r()*.014,.9);
      grain(d,0,.05+r()*.05,480+r()*500,.8,2.6,r);grain(d,0,.016,2100+r()*1600,.7,2.0,r);
      if(k%2)grain(d,ms(24+r()*34),.05,420+r()*300,.9,1.3,r);
    },.92,100+k),
    shift:(k=0)=>shot(.20,(d,r)=>{thud(d,0,92,.016,.7);strike(d,0,sheet(r,520,2900,7,.022),.35,r);grain(d,ms(26),.02,1500,1.4,.9,r);strike(d,ms(30),sheet(r,700,2400,4,.014),.2,r);},.7,120+k),
    lever:()=>shot(.30,(d,r)=>{for(let i=0;i<6;i++){const at=ms(i*34+r()*7);grain(d,at,.010,2600+i*120,2.4,1,r,.2);strike(d,at,[[1850,.006,.4],[3300,.004,.3]],.6,r);}},.45,130),
    blowoff:(k=0)=>shot(.62,(d,r)=>{
      const a=band(2900,.7),b=band(5200,.9);
      for(let i=0;i<d.length;i++){const t=i/RATE,x=r()*2-1;
        d[i]+=(a(x)*1.2+b(x))*Math.min(1,t/.012)*Math.exp(-t*7.5)*(1-(.30+.12*(k%3))*Math.max(0,Math.sin(TAU*(26-t*18)*t))*Math.min(1,t*9));}
    },.60,140+k),
    stone:(k=0)=>shot(.12,(d,r)=>{grain(d,0,.006,1500+r()*2600,1.6,1.3,r);strike(d,0,sheet(r,380,2600,5,.020),.5,r);},.6,150+k),
    clump:(k=0)=>shot(.18,(d,r)=>{thud(d,0,120+r()*60,.018,.5);grain(d,0,.06,420+r()*500,.8,1.7,r);},.5,170+k),
    thump:(k=0)=>shot(.28,(d,r)=>{thud(d,0,54+r()*16,.045,1);grain(d,0,.035,210+r()*120,1,1.2,r);if(k%2)strike(d,ms(8),sheet(r,300,1300,4,.018),.18,r);},.85,180+k),
    creak:(k=0)=>shot(.34,(d,r)=>{const f=260+r()*260;for(let i=0;i<9;i++)grain(d,ms(i*(17+r()*15)),.012,f*(1+i*.03),5,.4+r()*.5,r,.5);},.4,200+k),
    starter:()=>shot(.95,(d,r)=>{
      for(let i=0;i<9;i++){const at=ms(60+i*86);thud(d,at,72,.030,.55);grain(d,at,.075,520,1.1,1.0,r);}
      const g=band(1350,3),h=band(2500,4);for(let i=0;i<RATE*.84;i++){const x=r()*2-1,t=i/RATE;d[i]+=(g(x)+h(x)*.6)*.6*(.7+.3*Math.sin(TAU*11.6*t))*Math.min(1,t/.03)*Math.min(1,(.84-t)/.05);}
    },.6,210),
    glass:(k=0)=>shot(1.0,(d,r)=>{grain(d,0,.03,3600,.7,2.2,r);for(let i=0;i<38;i++)strike(d,ms(Math.pow(r(),2.2)*640),[[2600+r()*6200,.010+r()*.030,.4],[4200+r()*7000,.008+r()*.02,.3]],.2+r()*.5,r);},.7,220+k),
    debris:(k=0)=>shot(1.15,(d,r)=>{let t=0;for(let i=0;i<9;i++){strike(d,ms(t),sheet(r,420,3400,6,.030),.6*(1-i*.085),r);grain(d,ms(t),.014,1800,1,.9*(1-i*.08),r);t+=60+r()*130;}},.55,240+k),
    scrape:()=>shot(.9,(d,r)=>{const a=band(1700,1.4),b=band(3400,2),c=band(620,2);for(let i=0;i<RATE*.9;i++){const t=i/RATE,x=(r()*2-1)*(r()<.02?3:1);d[i]+=(a(x)+b(x)*.7+c(x))*Math.min(1,t/.05)*Math.exp(-t*2.6)*(.7+.3*Math.sin(TAU*23*t));}},.5,250),
    fence:(k=0)=>shot(.85,(d,r)=>{thud(d,0,84,.040,.9);grain(d,0,.05,900,.7,2,r);strike(d,0,sheet(r,210,2900,14,.075),.42,r);for(let i=0;i<6;i++)strike(d,ms(60+i*52+r()*30),sheet(r,500,2600,3,.03),.2*(1-i*.12),r);},.95,260+k),
    tree:(k=0)=>shot(.75,(d,r)=>{thud(d,0,62,.055,1.1);grain(d,0,.10,330,.8,2.4,r);crunch(d,r,0,.22,16,700,3200,.9);for(let i=0;i<5;i++)grain(d,ms(20+r()*160),.012,1100+r()*900,3,1.2,r,.2);},.98,270+k),
    rock:(k=0)=>shot(.70,(d,r)=>{thud(d,0,70,.045,1.1);grain(d,0,.022,2400,.6,2.8,r);strike(d,0,sheet(r,300,3800,12,.045),.5,r);crunch(d,r,ms(8),.24,18,600,4200,.8);},.98,280+k),
    vehicle:(k=0)=>shot(.70,(d,r)=>{thud(d,0,78,.038,.9);grain(d,0,.04,1300,.6,2.3,r);strike(d,0,sheet(r,240,2300,12,.050),.36,r);crunch(d,r,0,.30,30,500,4600,1);},.95,290+k),
    snowbank:(k=0)=>shot(.60,(d,r)=>{thud(d,0,50,.070,.9);grain(d,0,.30,300,.6,2.2,r);crunch(d,r,0,.34,24,500,2200,.5);},.75,300+k),
    tire:()=>shot(.55,(d,r)=>{thud(d,0,66,.04,1);grain(d,0,.03,1500,.6,2.6,r);for(let i=0;i<8;i++)grain(d,ms(60+i*52),.03,260,1.2,.7,r);},.8,310),
    wiper:()=>shot(.42,(d,r)=>{const f=band(620,1.2),g=band(1900,2);for(let i=0;i<RATE*.42;i++){const t=i/RATE,x=r()*2-1;d[i]+=(f(x)+g(x)*.4)*Math.sin(Math.PI*Math.min(1,t/.42));}},.24,320),
    crowd:()=>shot(1.9,(d,r)=>{for(let v=0;v<26;v++){const f=210+r()*330,at=r()*.5,len=.7+r()*.6,a=band(f*2.6,3),b=band(1100+r()*900,3);let p=0;
      for(let i=0;i<len*RATE;i++){const t=i/RATE,j=Math.floor((at+t)*RATE);p+=TAU*f*(1+.16*Math.sin(Math.PI*t/len)+.012*Math.sin(TAU*(5+v%3)*t))/RATE;const s=((p/TAU)%1)*2-1+(r()-.5)*.6;d[j]+=(a(s)+b(s))*Math.sin(Math.PI*t/len)*.2;}}},.45,330)
  };
  return {RATE,RPMS,engines,truck,engineLoop,loops,shots,random};
  };
  const synth=factory();
  // Rendering runs in a worker so the race never waits for it. Without workers it runs in short slices.
  function renderer(done){
    const make=job=>{
      if(job.kind==='engine')return synth.engineLoop(job.car<0?synth.truck:synth.engines[job.car],job.rpm,job.load);
      return {samples:job.kind==='loop'?synth.loops[job.name]():synth.shots[job.name](job.take)};
    };
    const queue=[];let timer=0,worker=null;
    const slice=()=>{timer=0;const job=queue.shift();if(!job)return;done(job,make(job));if(queue.length)timer=setTimeout(slice,24);};
    const local=job=>{queue.push(job);timer||=setTimeout(slice,24);};
    const waiting=new Map();let id=0;
    try{
      const url=URL.createObjectURL(new Blob(['const synth=('+factory+')();const make='+make+';onmessage=e=>{const out=make(e.data.job);postMessage({id:e.data.id,out},[out.samples.buffer]);};'],{type:'text/javascript'}));
      worker=new Worker(url);
      worker.onmessage=({data})=>{const job=waiting.get(data.id);waiting.delete(data.id);if(job)done(job,data.out);};
      worker.onerror=event=>{event.preventDefault?.();worker=null;for(const job of waiting.values())local(job);waiting.clear();};
    }catch(error){rallyLog?.quiet('sound worker',error);worker=null;}
    return job=>{if(!worker)return local(job);waiting.set(++id,job);worker.postMessage({id,job});};
  }
  return {...synth,renderer};
})();
