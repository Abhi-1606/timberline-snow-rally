// Survey points are [east, elevation, north] in metres. Routes close at the first point.
export const rallyTracks = (() => {
  const courses = [
    {id:'whiteout',name:'Whiteout Pass',difficulty:'Medium',width:5,variation:0,bank:.105,tire:0,weather:2,day:1,kind:'alpine',
      terrain:'Open alpine slopes and sweeping bends', surfaces:'Compacted snow · ice',
      zones:[[.175,.240,'ice'],[.433,.498,'ice'],[.735,.805,'ice']],
      points:[[0,2,0],[0,5,112],[19,17,212],[100,32,288],[216,36,244],[249,20,167],[202,5,113],[170,1,81],[215,8,39],[245,22,-46],[172,29,-117],[71,19,-112],[10,7,-60]]},
    {id:'frostpine',name:'Frostpine Forest',difficulty:'Medium–Hard',width:3.7,variation:.46,bank:.09,tire:2,weather:1,day:0,kind:'forest',
      terrain:'Pine woods, timber bridges and frozen creeks',surfaces:'Compacted snow · loose snow · frozen asphalt',
      zones:[[.11,.20,'asphalt'],[.28,.45,'loose'],[.66,.79,'loose'],[.84,.94,'asphalt']],
      points:[[0,9,0],[5,10,87],[54,19,144],[110,30,121],[160,38,156],[216,35,127],[251,28,55],[212,22,4],[166,12,34],[128,6,-32],[151,3,-99],[109,8,-158],[39,17,-128],[-18,13,-65]]},
    {id:'glacier',name:'Glacier Run',difficulty:'Hard',width:5.1,variation:.50,bank:.07,tire:1,weather:0,day:1,kind:'ice',
      terrain:'Frozen basin with long straights and ice spires',surfaces:'Smooth ice · packed snow',
      zones:[[.12,.33,'ice'],[.43,.61,'ice'],[.71,.91,'ice']],
      points:[[0,4,0],[4,8,177],[13,11,351],[92,18,439],[210,13,426],[268,8,335],[272,6,169],[247,10,3],[203,15,-94],[118,14,-145],[37,8,-112],[-3,4,-59]]},
    {id:'summit',name:'Summit Ridge',difficulty:'Expert',width:3.85,variation:.42,bank:.16,tire:2,weather:4,day:2,kind:'ridge',
      terrain:'High switchbacks, a rock tunnel and exposed ridges',surfaces:'Compacted snow · gravel · ice',
      zones:[[.09,.23,'gravel'],[.36,.50,'ice'],[.57,.65,'gravel'],[.79,.93,'gravel']],
      points:[[0,26,0],[8,37,81],[53,58,156],[114,72,208],[171,87,247],[235,94,252],[260,91,222],[241,83,199],[172,68,195],[143,62,154],[112,49,102],[167,34,73],[239,25,58],[276,21,9],[247,19,-70],[156,26,-126],[68,36,-114],[12,28,-66]]},
    {id:'midnight',name:'Midnight Valley',difficulty:'Hard',width:4.55,variation:.68,bank:.10,tire:0,weather:1,day:3,kind:'village',
      terrain:'Lamp-lit villages and wooded valley roads',surfaces:'Frozen asphalt · snow · ice',
      zones:[[0,.18,'asphalt'],[.26,.43,'ice'],[.52,.70,'asphalt'],[.83,.95,'loose']],
      points:[[0,5,0],[0,7,101],[60,15,155],[132,18,178],[206,22,230],[272,14,217],[308,10,156],[281,6,81],[219,6,39],[169,10,-1],[133,15,-87],[76,13,-131],[13,7,-109],[-20,4,-54]]}
  ];
  const weather = [
    {name:'Clear winter',snow:0,wind:.22,fog:.0031,grip:1,cover:.05},
    {name:'Light snowfall',snow:.30,wind:1.1,fog:.0045,grip:.96,cover:.22},
    {name:'Heavy snowfall',snow:.77,wind:6.1,fog:.0118,grip:.88,cover:.45},
    {name:'Blizzard',snow:1,wind:15.5,fog:.0248,grip:.75,cover:.76},
    {name:'Mountain fog',snow:.07,wind:.65,fog:.026,grip:.91,cover:.13},
    {name:'Dynamic weather'}
  ];
  const daylight = [
    {name:'Morning',sky:['#5a7699','#f5b994','#bdcddb'],fog:[.71,.72,.79],light:[.96,.88,.83],sun:[-.83,.40,.33]},
    {name:'Midday',sky:['#416d97','#c0d0dd','#d5e4ed'],fog:[.67,.77,.85],light:[1,1,1],sun:[-.38,.83,-.39]},
    {name:'Sunset',sky:['#515780','#ec976e','#a4a0bc'],fog:[.67,.54,.61],light:[1,.76,.66],sun:[.81,.26,-.42]},
    {name:'Night',sky:['#070e22','#172540','#343d58'],fog:[.073,.105,.17],light:[.19,.23,.34],sun:[.22,.45,-.67]},
    {name:'Blue twilight',sky:['#253659','#526f99','#c09eae'],fog:[.30,.39,.57],light:[.51,.57,.72],sun:[.66,.20,-.57]}
  ];
  const wrap=(n,m)=>((n%m)+m)%m;
  const mix=(a,b,t)=>a+(b-a)*t;
  const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
  const limit=(x,min,max)=>Math.max(min,Math.min(max,x));
  const shoulders=[0,3.5,4.85,5.15,6.1,8.4,20,42];
  const shoulderHeights=[0,0,.03,.17,.27,.51,-.86,-2.4];
  function survey(course){
    const keys=course.points;
    const raw=[{point:keys[0],length:0}];
    for(let i=0;i<keys.length;i++){
      const [a,b,c,d]=[-1,0,1,2].map(offset=>keys[wrap(i+offset,keys.length)]);
      for(let j=1;j<=60;j++){
        const t=j/60;
        const point=b.map((v,k)=>.5*(2*v+(c[k]-a[k])*t+
          (2*a[k]-5*v+4*c[k]-d[k])*t*t+(-a[k]+3*v-3*c[k]+d[k])*t*t*t));
        const last=raw.at(-1);
        raw.push({point,length:last.length+Math.hypot(...point.map((v,k)=>v-last.point[k]))});
      }
    }
    const meters=raw.at(-1).length;
    const length=course.id==='whiteout'?9200:Math.round(meters*8);
    const ratio=length/meters;
    let index=1;
    const rows=Array.from({length:420},(_,i)=>{
      const distance=meters*i/420;
      while(raw[index].length<distance)index++;
      const a=raw[index-1],b=raw[index];
      return a.point.map((v,j)=>mix(v,b.point[j],(distance-a.length)/(b.length-a.length)));
    });
    // Road lookups run thousands of times a frame, so they write into a given vector instead of making one.
    const centerInto=(d,out)=>{
      const sample=wrap(d,length)/length*rows.length;
      const i=Math.floor(sample),t=sample-i,a=rows[i],b=rows[(i+1)%rows.length];
      out[0]=mix(a[0],b[0],t);out[1]=mix(a[1],b[1],t);out[2]=mix(a[2],b[2],t);
      return out;
    };
    const center=d=>centerInto(d,[0,0,0]);
    const headA=[0,0,0],headB=[0,0,0];
    const height=d=>{
      const sample=wrap(d,length)/length*rows.length;
      const i=Math.floor(sample);
      return mix(rows[i][1],rows[(i+1)%rows.length][1],sample-i);
    };
    const heading=d=>{
      const a=centerInto(d-2.2*ratio,headA),b=centerInto(d+2.2*ratio,headB);
      return Math.atan2(b[0]-a[0],b[2]-a[2]);
    };
    const bend=d=>angle(heading(d-9*ratio),heading(d+9*ratio));
    const [minX,minZ,maxX,maxZ]=[Math.min(...rows.map(p=>p[0])),Math.min(...rows.map(p=>p[2])),Math.max(...rows.map(p=>p[0])),Math.max(...rows.map(p=>p[2]))];
    const scale=Math.min(106/(maxX-minX),70/(maxZ-minZ));
    const mapPoint=p=>[60+(p[0]-(minX+maxX)/2)*scale,42-(p[2]-(minZ+maxZ)/2)*scale];
    const mapPath='M'+rows.filter((_,i)=>i%4===0).map(p=>mapPoint(p).map(v=>v.toFixed(2)).join(' ')).join('L')+'Z';
    const turns=[];
    const sweep=(d,r)=>angle(heading(d-r*ratio),heading(d+r*ratio));
    const candidates=[];
    for(let d=0;d<length;d+=3*ratio){
      const mag=Math.abs(sweep(d,14));
      if(mag<.24||mag<Math.abs(sweep(d-3*ratio,14))||mag<=Math.abs(sweep(d+3*ratio,14)))continue;
      const shape=sweep(d,40);
      const severity=Math.abs(shape)>1.78||mag>1.5?'HAIRPIN':mag>.66?'SHARP':mag>.39?'MEDIUM':'EASY';
      candidates.push({d,side:bend(d)>0?'RIGHT':'LEFT',severity,mag});
    }
    for(const item of candidates.sort((a,b)=>b.mag-a.mag)){
      if(!turns.some(other=>Math.min(wrap(other.d-item.d,length),wrap(item.d-other.d,length))<21*ratio))
        turns.push(item);
    }
    turns.sort((a,b)=>a.d-b.d);
    const width=d=>course.width+course.variation*Math.sin(wrap(d,length)/length*Math.PI*6+.8);
    // Metres from the middle of the road to the fence, wall or bridge rail.
    const fence=d=>{
      const f=wrap(d,length)/length;
      for(let i=0;i<bridges.length;i++)if(Math.abs(f-bridges[i])*meters<6.12)return width(d)+.30;
      if(course.kind==='ridge'&&f>=.370&&f<=.442)return 7.1;
      return course.id==='whiteout'?21:width(d)+7.2;
    };
    const bridges=course.kind==='forest'?[.085,.171,.574,.865]:[],zones=course.zones;
    const bridgeAt=d=>{
      const f=wrap(d,length)/length;
      for(let i=0;i<bridges.length;i++)if(Math.abs(f-bridges[i])*meters<6)return true;
      return false;
    };
    const surface=(d,lane)=>{
      if(Math.abs(lane)*5>width(d)*.94)return 'offroad';
      if(bridgeAt(d))return 'wood';
      const f=wrap(d,length)/length;
      for(let i=0;i<zones.length;i++)if(f>=zones[i][0]&&f<zones[i][1])return zones[i][2];
      return 'snow';
    };
    // Periodic value noise follows lap distance without a seam at the start line.
    const seed=Array.from(course.id).reduce((n,c)=>n*31+c.charCodeAt(0),0)>>>0;
    const fieldNoise=(count,salt)=>{
      const values=Array.from({length:count},(_,i)=>{
        let n=Math.imul(i+salt,0x45d9f3b)^seed;
        n=Math.imul(n^(n>>>16),0x45d9f3b);
        return ((n^(n>>>16))>>>0)/2147483648-1;
      });
      return phase=>{
        const x=phase*count,i=Math.floor(x),t=x-i;
        return mix(values[i%count],values[(i+1)%count],t*t*(3-2*t));
      };
    };
    const drifts=[0,1].map(side=>[8,29,87].map((n,i)=>fieldNoise(n,side*917+i*103)));
    function shoulderHeight(lateral,d){
      const lane=lateral*5/width(d), absolute=Math.abs(lane);
      if(absolute<=3.5)return 0;
      if(absolute>=42)return shoulderHeights.at(-1);
      const i=shoulders.findIndex(edge=>edge>absolute);
      const u=limit((absolute-4.9)/3.3,0,1)*limit((17-absolute)/7,0,1);
      const phase=wrap(d,length)/length;
      const [broad,middle,fine]=drifts[Number(lane>0)];
      const bank=.50+.34*middle(phase)+.19*fine(phase);
      const field=limit((absolute-6)/9,0,1)*limit((42-absolute)/12,0,1);
      return mix(shoulderHeights[i-1],shoulderHeights[i],(absolute-shoulders[i-1])/(shoulders[i]-shoulders[i-1]))+
        u*bank+field*(broad(phase)*1.65+middle(phase)*.65);
    }
    return {...course,length,meters,ratio,rows,center,centerInto,height,heading,bend,mapPath,mapPoint,surface,width,turns,bridgeAt,fence,shoulderHeight};
  }

  function conditions(mode,elapsed,out={},seed=0){
    if(mode!==5)return weather[mode];
    const sequence=[1,2,3,1,4,0];
    const segment=Math.max(0,elapsed)/(seed?28000:22000);
    const index=Math.floor(segment);
    const choose=i=>{
      if(!seed)return sequence[i%sequence.length];
      const offset=(Math.abs(seed)%sequence.length+Math.floor(i/sequence.length))%sequence.length;
      return sequence[(i+offset)%sequence.length];
    };
    let t=segment-index;
    t=t*t*(3-2*t);
    const a=weather[choose(index)],b=weather[choose(index+1)];
    for(const key of ['snow','wind','fog','grip','cover'])out[key]=mix(a[key],b[key],t);
    out.name='Dynamic · '+(t<.5?a.name:b.name);
    return out;
  }
  return {courses:courses.map(survey),weather,daylight,conditions,surfaces:{snow:'Compacted snow',loose:'Fresh snow',offroad:'Deep snow',ice:'Black ice',gravel:'Frozen gravel',wood:'Wooden bridge',asphalt:'Exposed asphalt'}};
})();
