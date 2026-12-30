// Cabin and driver share the car's local axes: +X right, +Y up, +Z forward.
export const createRallyCockpit = function ({ mesh, triangle, quad, rgb },variant=0) {
  const cabin = [], body = [], helmet = [], wheel = [], arm = [], glove = [], shifter=[], brakeLever=[], mirrors=[], pedal=[], wiper=[],rpmLamp=[],warning=[];
  const charcoal = rgb('#202730'), carbon = rgb(['#353e49','#233e52','#4b303b','#344836'][variant]), steel = rgb('#8694a0');
  const suit = rgb('#254966'), fabric = rgb('#17354d'), harness = rgb(['#d74131','#47c8ea','#ff6946','#dbbf46'][variant]);
  const rubber = rgb('#2c3540'), seam = rgb('#8cb0c2'), ivory = rgb('#d2e0df');
  const led = ['#58b8ed','#37d3ac','#ffdb4c','#ef6f46'].map(rgb);

  function box(out, [x,y,z], [w,h,d], paint) {
    const p = [
      [x-w/2,y-h/2,z-d/2],[x+w/2,y-h/2,z-d/2],[x+w/2,y+h/2,z-d/2],[x-w/2,y+h/2,z-d/2],
      [x-w/2,y-h/2,z+d/2],[x+w/2,y-h/2,z+d/2],[x+w/2,y+h/2,z+d/2],[x-w/2,y+h/2,z+d/2]
    ];
    for (const face of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]]) {
      quad(out, ...face.map(i => p[i]), paint);
    }
  }

  function oval(out, [x,y,z], [rx,ry,rz], paint, bands = 8, sides = 12, visor = false) {
    const p = (j,i) => {
      const a = Math.PI * j / bands;
      const b = 2 * Math.PI * i / sides;
      return [x + rx * Math.sin(a) * Math.sin(b), y + ry * Math.cos(a), z + rz * Math.sin(a) * Math.cos(b)];
    };
    for (let j=0;j<bands;j++) for (let i=0;i<sides;i++) {
      const tint = visor && j >= 3 && j <= 4 && (i < 3 || i >= sides-3)
        ? (j === 3 ? rgb('#497489') : rgb('#172c3d')) : paint;
      quad(out,p(j,i),p(j+1,i),p(j+1,i+1),p(j,i+1),tint);
    }
  }

  function tube(out, a, b, radius, paint) {
    const d = b.map((v,i) => v-a[i]);
    const magnitude = Math.hypot(...d);
    const direction = d.map(v=>v/magnitude);
    const axis = Math.abs(direction[1]) < .80 ? [0,1,0] : [1,0,0];
    const cross = (u,v) => [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    let right = cross(direction,axis);
    const norm = Math.hypot(...right);
    right = right.map(v=>v/norm);
    const up = cross(direction,right);
    const point = (v,i) => {
      const angle = i * Math.PI / 4;
      return v.map((n,j)=>n + radius*(right[j]*Math.cos(angle)+up[j]*Math.sin(angle)));
    };
    for(let i=0;i<8;i++) quad(out,point(a,i),point(a,i+1),point(b,i+1),point(b,i),paint);
  }

  // Solid lower floor, closed footwell firewall, and center transmission tunnel.
  box(cabin,[0,.43,-.24],[1.82,.07,2.36],charcoal);
  box(cabin,[0,.74,.99],[1.78,.72,.10],rgb('#151c23'));
  box(cabin,[0,.64,.30],[.26,.28,1.44],carbon);
  box(cabin,[0,.82,.77],[1.74,.48,.48],charcoal);
  // Sculpted upper dash deck with recessed anti-glare cowl and vent ribs.
  quad(cabin,[-.87,1.09,.52],[.87,1.09,.52],[.88,1.142,1.02],[-.88,1.142,1.02],carbon);
  box(cabin,[0,1.093,.518],[1.74,.018,.024],charcoal);
  for(const x of [-.66,-.58,-.05,.03,.42,.50,.58]){
    box(cabin,[x,1.124,.81],[.052,.008,.09],charcoal);
  }
  quad(cabin,[-.87,.91,1.02],[.87,.91,1.02],[.72,.78,2.02],[-.72,.78,2.02],rgb('#7c9daa'));
  // Hooded digital instrument binnacle aligned cleanly over the steering wheel.
  box(cabin,[-.39,1.142,.585],[.385,.138,.125],charcoal);
  box(cabin,[-.39,1.217,.555],[.41,.022,.19],carbon);
  box(cabin,[-.585,1.152,.55],[.02,.118,.15],carbon);
  box(cabin,[-.195,1.152,.55],[.02,.118,.15],carbon);
  box(cabin,[-.39,1.141,.518],[.34,.106,.009],rgb('#122230'));
  for(let i=0;i<10;i++) box(cabin,[-.51+i*.026,1.181,.511],[.017,.011,.006],led[Math.floor(i/3)]);
  // Steering column shroud linking the wheel hub smoothly into the dashboard.
  box(cabin,[-.39,.995,.39],[.165,.12,.33],charcoal);
  tube(cabin,[-.39,.965,.235],[-.39,1.015,.51],.046,carbon);
  tube(cabin,[-.465,.995,.31],[-.585,1.02,.30],.010,rubber);
  tube(cabin,[-.315,.995,.31],[-.195,1.02,.30],.010,rubber);
  // Angled center rally console with compact recessed switch bank & intercom strip.
  box(cabin,[.135,1.045,.535],[.295,.21,.135],carbon);
  box(cabin,[.135,1.154,.552],[.315,.018,.16],charcoal);
  box(cabin,[.135,1.116,.464],[.248,.056,.01],rgb('#0f2c3d'));
  box(cabin,[.135,1.116,.460],[.196,.008,.006],seam);
  box(cabin,[.135,1.032,.463],[.248,.092,.01],charcoal);
  for(let i=0;i<4;i++) for(let j=0;j<2;j++) {
    box(cabin,[.054+i*.054,1.052-j*.032,.455],[.024,.014,.012],led[(i+j)%4]);
  }
  for(let i=0;i<3;i++) box(cabin,[.08+i*.055,1.001,.455],[.013,.020,.014],steel);
  for (const side of [-1,1]) {
    const x = side*.85;
    box(cabin,[x,.76,.02],[.094,.62,1.98],carbon);
    box(cabin,[x*.962,.86,-.24],[.052,.117,.78],charcoal);
    tube(cabin,[x*.917,.914,-.39],[x*.917,.918,-.18],.014,steel);
    for(let i=0;i<6;i++)box(cabin,[x*.945,.874,-.50+i*.09],[.008,.009,.042],seam);
    tube(cabin,[x,.94,.55],[x*.78,1.62,.22],.041,steel);
    tube(cabin,[x*.78,1.62,.22],[x*.82,1.61,-1.07],.036,steel);
    tube(cabin,[x*.82,1.61,-1.07],[x,.51,-1.19],.041,steel);
    tube(cabin,[x,.61,-1.07],[x,.83,.50],.037,steel);
    tube(cabin,[x,.88,-.91],[x,.58,.42],.027,carbon);
    // Triangular door sail panel joining the A-pillar base to the side mirror.
    quad(cabin,[side*.83,1.02,.52],[side*.88,1.02,.76],[side*.81,1.22,.62],[side*.84,1.21,.50],charcoal);
    const seat = side*.40;
    box(cabin,[seat,.54,-.69],[.49,.11,.52],rubber);
    box(cabin,[seat,.88,-.93],[.42,.65,.12],charcoal);
    box(cabin,[seat,1.19,-.88],[.48,.18,.16],rubber);
    box(cabin,[seat-.23,.67,-.68],[.074,.19,.43],rubber);
    box(cabin,[seat+.23,.67,-.68],[.074,.19,.43],rubber);
  }
  tube(cabin,[-.67,1.62,.22],[.67,1.62,.22],.037,steel);
  tube(cabin,[-.70,1.60,-1.07],[.70,1.60,-1.07],.039,steel);
  // Subtle roof headliner and tinted top windshield sunstrip flush between the A-pillars.
  box(cabin,[0,1.665,-.47],[1.49,.043,1.42],charcoal);
  quad(cabin,[-.82,1.615,.25],[.82,1.615,.25],[.85,1.56,.30],[-.85,1.56,.30],rgb('#171e26'));
  box(cabin,[0,1.628,.225],[1.56,.058,.08],carbon);
  box(pedal,[0,.018,0],[.074,.135,.031],steel);
  for(let i=0;i<4;i++)box(pedal,[0,-.023+i*.028,-.018],[.052,.010,.008],rubber);
  tube(pedal,[0,-.074,0],[0,-.108,.17],.012,charcoal);
  tube(wiper,[0,0,0],[.31,.014,.005],.009,charcoal);
  tube(wiper,[.058,.012,-.006],[.57,.036,-.006],.010,rubber);
  box(rpmLamp,[0,0,0],[.014,.007,.004],rgb('#d8ff56'));
  box(warning,[0,0,0],[.020,.013,.005],rgb('#ff6541'));
  function mirror(x,y,z,w,h,left,right,depth=.030){
    box(cabin,[x,y,z+depth*.12],[w+.022,h+.020,depth],charcoal);
    box(cabin,[x,y,z-depth*.32],[w+.010,h+.008,.006],rubber);
    const faceZ=z-depth*.46;
    const data=[
      [x-w/2,y-h/2,faceZ,right,0],[x+w/2,y-h/2,faceZ,left,0],
      [x+w/2,y+h/2,faceZ,left,1],[x-w/2,y+h/2,faceZ,right,1]];
    for(const i of [0,1,2,0,2,3])mirrors.push(...data[i],0);
  }
  // Rearview mirror stem mounts cleanly behind the housing into the roof header.
  tube(cabin,[-.01,1.625,.485],[-.01,1.462,.485],.010,steel);
  box(cabin,[-.01,1.460,.485],[.052,.030,.024],charcoal);
  mirror(-.01,1.448,.468,.268,.076,.16,.84,.030);
  // Outboard door-mounted rally wing mirrors anchored into the A-pillar sail panels.
  for(const [side,left,right] of [[-1,.01,.38],[1,.62,.99]]){
    tube(cabin,[side*.83,1.115,.60],[side*.905,1.148,.63],.018,charcoal);
    mirror(side*.925,1.158,.635,.156,.086,left,right,.038);
  }

  const offset=[0,-.015,.025,.035][variant];
  const selector=[-.038+offset,.835,.116];
  const brakePivot=[.134+offset,.846,.129];
  box(cabin,[selector[0],.762,.13],[.26,.125,.30],carbon);
  box(cabin,[selector[0],.826,.13],[.23,.015,.275],steel);
  box(cabin,[selector[0],.837,.13],[.193,.012,.183],charcoal);
  // A gated plate and stitched boot around the lever's pivot.
  for(const x of [-.053,0,.053]){
    box(cabin,[selector[0]+x,.844,.13],[.009,.006,.142],rubber);
    box(cabin,[selector[0]+x,.847,.13],[.004,.005,.123],steel);
  }
  box(cabin,[selector[0],.847,.121],[.123,.006,.009],steel);
  oval(cabin,[selector[0],.841,.115],[.056,.032,.046],rubber,4,10);
  for(const x of [-1,1])for(let j=0;j<6;j++)
    box(cabin,[selector[0]+x*.113,.842,.021+j*.038],[.005,.004,.021],seam);
  tube(shifter,[0,0,0],[0,.20,0],.013,steel);
  oval(shifter,[0,.207,0],[.040,.038,.039],charcoal,7,13);
  box(shifter,[0,.202,-.037],[.038,.013,.004],seam);
  box(cabin,[brakePivot[0],.802,brakePivot[2]],[.122,.082,.21],carbon);
  oval(cabin,brakePivot,[.064,.045,.071],steel,5,10);
  tube(brakeLever,[0,0,0],[0,0,.253],.017,steel);
  box(brakeLever,[0,.003,.248],[.064,.053,.141],rubber);
  for(let i=0;i<6;i++)box(brakeLever,[0,.028,.188+i*.022],[.058,.004,.003],seam);
  box(brakeLever,[0,-.003,.325],[.024,.027,.024],rgb('#f6bb55'));

  if(variant===1){
    tube(cabin,[-.66,1.61,-1.02],[.57,.63,-1.16],.038,steel);
    box(cabin,[.45,1.033,.55],[.36,.19,.25],carbon);
  }
  if(variant===2){
    oval(cabin,[.43,1.082,.55],[.25,.12,.155],charcoal,5,12);
    box(cabin,[.44,1.095,.39],[.31,.078,.03],carbon);
    tube(cabin,[.15,.72,-.52],[.15,1.038,-.37],.029,steel);
  }
  if(variant===3){
    tube(cabin,[.73,1.04,.32],[.73,1.39,.37],.037,steel);
    box(cabin,[.51,1.13,.59],[.34,.19,.20],charcoal);
    box(cabin,[.51,1.15,.48],[.24,.076,.023],rgb('#758b60'));
  }

  // Driver's padded suit, lap, boots, shoulder belts and separate full-face helmet.
  oval(body,[-.40,.89,-.72],[.228,.278,.142],suit);
  oval(body,[-.40,.66,-.64],[.204,.115,.189],fabric);
  for (const side of [-1,1]) {
    const x = -.40 + side*.123;
    oval(body,[x,.63,-.38],[.097,.107,.26],suit);
    oval(body,[x,.54,-.045],[.080,.091,.20],fabric);
    oval(body,[x,.483,.134],[.074,.061,.125],rubber);
    tube(body,[x,1.098,-.69],[x,.91,-.581],.026,harness);
    tube(body,[x,.91,-.581],[-.40+side*.058,.71,-.531],.024,harness);
  }
  box(body,[-.40,.718,-.461],[.105,.056,.032],steel);
  oval(body,[-.40,1.142,-.62],[.107,.092,.087],rubber,6,10);
  oval(helmet,[0,0,0],[.130,.153,.142],ivory,10,20,true);
  oval(helmet,[0,-.081,.070],[.107,.061,.093],charcoal,6,12);
  box(helmet,[0,-.079,.15],[.087,.029,.012],rgb('#629daf'));
  for(const side of [-1,1]) {
    oval(helmet,[side*.122,-.002,.016],[.019,.057,.055],carbon,5,10);
    box(helmet,[side*.118,.043,.053],[.025,.026,.073],harness);
  }

  const wheelPoint = (i,j) => {
    const a = i * Math.PI / 12;
    const b = j * Math.PI / 4;
    return [( .212 + .025*Math.cos(b))*Math.cos(a),
      (.212 + .025*Math.cos(b))*Math.sin(a), .025*Math.sin(b)];
  };
  for(let i=0;i<24;i++) for(let j=0;j<8;j++) {
    quad(wheel,wheelPoint(i,j),wheelPoint(i+1,j),wheelPoint(i+1,j+1),wheelPoint(i,j+1),
      i===5 || i===6 ? led[2] : rubber);
  }
  for(const end of [[-.19,.026,0],[.19,.026,0],[0,-.20,0]]) tube(wheel,[0,0,0],end,.023,carbon);
  oval(wheel,[0,0,-.012],[.093,.081,.046],charcoal,6,12);
  box(wheel,[0,.001,-.056],[.046,.013,.004],seam);
  for(const side of [-1,1]) box(wheel,[side*.061,.023,-.052],[.019,.022,.015],led[side+1]);

  // Unit sleeve points along +Z. The renderer scales each section to reach its grip.
  oval(arm,[0,0,.5],[.067,.063,.60],suit,6,10);
  box(arm,[0,.048,.51],[.022,.022,.50],seam);
  oval(glove,[0,0,0],[.059,.075,.045],rubber,7,10);
  oval(glove,[-.042,.018,.009],[.025,.043,.023],rubber,5,8);
  for(let i=0;i<4;i++) {
    oval(glove,[-.028+i*.019,.044,.022],[.012,.032,.022],rubber,5,8);
  }
  box(glove,[0,.006,-.043],[.061,.025,.009],seam);

  const reader=[], tablet=[];
  oval(reader,[0,.88,0],[.212,.25,.137],rgb('#374d65'));
  oval(reader,[0,.68,.11],[.191,.107,.18],fabric);
  oval(reader,[0,1.119,.166],[.094,.103,.084],rubber,6,9);
  for(const side of [-1,1]){
    const x=side*.107;
    oval(reader,[x,.58,.31],[.097,.095,.22],suit,6,10);
    oval(reader,[x,.46,.48],[.075,.066,.14],rubber,6,8);
    tube(reader,[x,1.08,.036],[x,.90,.135],.024,harness);
    tube(reader,[x,.90,.135],[side*.058,.72,.177],.023,harness);
  }
  box(reader,[0,.726,.18],[.10,.064,.028],steel);
  box(tablet,[0,0,0],[.266,.032,.19],charcoal);
  box(tablet,[0,.019,0],[.230,.006,.153],ivory);
  for(let i=0;i<5;i++)box(tablet,[-.02+i%2*.018,.023,.055-i*.026],[.144-i*.008,.003,.005],carbon);

  const segments = [
    [0,.020,.025,.0046],[.012,.010,.0045,.018],[.012,-.010,.0045,.018],
    [0,-.020,.025,.0046],[-.012,-.010,.0045,.018],[-.012,.010,.0045,.018],[0,0,.025,.0046]
  ];
  const glyphs = {};
  for (const [glyph,active] of Object.entries({
    0:[0,1,2,3,4,5],1:[1,2],2:[0,1,6,4,3],3:[0,1,2,3,6],4:[5,6,1,2],
    5:[0,5,6,2,3],6:[0,5,6,4,2,3],7:[0,1,2],8:[0,1,2,3,4,5,6],9:[0,1,2,3,5,6],
    N:[1,2,4,5], R:[0,5,6,4,1]
  })) {
    const data = [];
    for (const i of active) {
      const [x,y,w,h] = segments[i];
      box(data,[x,y,0],[w,h,.003],rgb('#ecffb1'));
    }
    if (glyph === 'N') tube(data,[-.010,.017,0],[.010,-.017,0],.0022,rgb('#ecffb1'));
    if (glyph === 'R') tube(data,[0,0,0],[.013,-.020,0],.0022,rgb('#ecffb1'));
    glyphs[glyph] = mesh(data);
  }
  return { reader:mesh(reader),tablet:mesh(tablet),cabin:mesh(cabin), body:mesh(body), helmet:mesh(helmet), wheel:mesh(wheel),
    arm:mesh(arm), glove:mesh(glove), glyphs,shifter:mesh(shifter), brakeLever:mesh(brakeLever),selector,brakePivot,mirrors:mesh(mirrors),pedal:mesh(pedal),wiper:mesh(wiper),rpmLamp:mesh(rpmLamp),warning:mesh(warning) };
};
