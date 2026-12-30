export const createRecoveryMeshes = function ({mesh, quad, rgb}) {
  const truck = [], wheelNet = [], brakeLights = [], crew = [], crew2 = [], driverSuit = [], driverHelmet = [], lamp = [], beam = [], reverseLights = [], ramp = [], hook = [];
  const navy = rgb('#174092'), lime = rgb('#d7f740'), metal = rgb('#778893');
  const dark = rgb('#242d37'), rubber = rgb('#141a20'), highVis = rgb('#f79325'), highVisAlt = rgb('#d9ef3d');
  const suitBlue = rgb('#254966'), ivory = rgb('#dce6e8'), tape = rgb('#e3f0ef');

  function box(out, [x,y,z], [w,h,d], color) {
    const points = [
      [x-w/2,y-h/2,z-d/2],[x+w/2,y-h/2,z-d/2],[x+w/2,y+h/2,z-d/2],[x-w/2,y+h/2,z-d/2],
      [x-w/2,y-h/2,z+d/2],[x+w/2,y-h/2,z+d/2],[x+w/2,y+h/2,z+d/2],[x-w/2,y+h/2,z+d/2]
    ];
    for (const face of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]]) {
      quad(out,...face.map(i=>points[i]),color);
    }
  }

  // One wheel around its own axle, so it can steer, spin and ride the ground.
  const p = (i, radius, side) => [side * .17,Math.sin(i * Math.PI / 8)*radius,Math.cos(i * Math.PI / 8)*radius];
  for(let i=0;i<16;i++) {
    quad(wheelNet,p(i,.43,-1),p(i+1,.43,-1),p(i+1,.43,1),p(i,.43,1),i%2?rubber:rgb('#1d242b'));
    for (const side of [-1,1]) {
      quad(wheelNet,p(i,.43,side),p(i+1,.43,side),p(i+1,.235,side),p(i,.235,side),dark);
      quad(wheelNet,p(i,.235,side),p(i+1,.235,side),p(i+1,0,side),p(i,0,side),i%4<2?metal:rgb('#5b6a75'));
    }
  }

  box(truck,[0,.54,-.35],[1.72,.33,6.35],dark);
  box(truck,[0,.765,-.91],[2.24,.19,4.89],metal);
  for (const side of [-1,1]) {
    box(truck,[side*1.11,.71,-.92],[.115,.23,4.93],navy);
    box(truck,[side*1.025,.868,-.92],[.075,.035,4.82],lime);
    box(truck,[side*.86,.67,-3.38],[.31,.13,.03],rgb('#f44336'));
  }
  box(truck,[0,1.365,2.44],[2.17,1.57,1.79],navy);
  box(truck,[0,1.824,3.341],[1.84,.49,.021],rgb('#456473'));
  box(truck,[0,1.824,1.536],[1.73,.43,.020],rgb('#385361'));
  for (const side of [-1,1]) {
    box(truck,[side*1.093,1.826,2.55],[.023,.49,.99],rgb('#4c6776'));
    box(truck,[side*1.100,1.136,2.43],[.023,.17,1.76],lime);
    box(truck,[side*.81,.942,3.35],[.29,.17,.026],rgb('#f3f6db'));
    box(truck,[side*1.24,1.77,3.10],[.19,.25,.13],dark);
  }
  box(truck,[0,.895,3.353],[1.15,.36,.05],dark);
  box(truck,[0,.745,-3.379],[2.17,.19,.06],navy);
  for (let i=0;i<7;i++) {
    box(truck,[-.90+i*.30,.75,-3.417],[.155,.139,.017],i%2 ? navy : lime);
  }
  for (const side of [-1,1]) box(reverseLights,[side*.74,.747,-3.44],[.18,.092,.018],rgb('#ecf9ff'));
  box(truck,[0,2.20,2.24],[1.13,.09,.24],dark);
  for (const side of [-1,1]) box(brakeLights,[side*.86,.67,-3.40],[.33,.15,.03],rgb('#ff3b2f'));
  box(truck,[0,2.258,2.24],[1.02,.082,.206],rgb('#8a5a16'));
  // The beacon is one bright face that turns inside its housing.
  box(lamp,[0,0,.09],[.30,.13,.05],rgb('#ffc23a'));
  box(beam,[0,0,.05],[.12,.10,.10],rgb('#ffe7a0'));

  // Winch drum housing mounted at the front edge of the flatbed deck right behind the cab.
  box(truck,[0,.92,1.30],[.58,.30,.42],dark);
  box(truck,[0,.92,1.30],[.38,.22,.46],metal);
  // Visible tow hook mesh carried on the end of the winch wire.
  box(hook,[0,0,0],[.11,.08,.18],lime);
  box(hook,[0,-.07,.06],[.07,.10,.07],metal);
  box(hook,[0,-.11,.01],[.07,.04,.13],metal);

  // Articulated loading ramps (pivot at rear deck edge [0,0,0], extend along -Z).
  for (const side of [-1,1]) {
    box(ramp,[side*.76,0,-1.35],[.58,.06,2.7],metal);
    for (let i=0;i<6;i++) {
      box(ramp,[side*.76,.035,-.28-i*.42],[.52,.018,.05],dark);
    }
    box(ramp,[side*.76,.032,-2.66],[.58,.025,.08],lime);
    box(ramp,[side*1.03,.05,-1.35],[.045,.07,2.7],lime);
  }

  function makePerson(out, vestCol, helmetCol, pantsCol) {
    box(out,[0,1.20,0],[.425,.58,.244],vestCol);
    box(out,[0,.91,0],[.396,.16,.23],pantsCol);
    for(const side of [-1,1]) {
      box(out,[side*.126,1.205,.126],[.053,.52,.014],tape);
      box(out,[side*.126,1.205,-.126],[.053,.52,.014],tape);
    }
    box(out,[0,1.76,0],[.28,.163,.252],helmetCol);
    box(out,[0,1.638,0],[.308,.08,.29],dark);
    box(out,[0,1.638,.151],[.215,.054,.018],rgb('#769aaa'));
    box(out,[0,1.508,0],[.126,.16,.135],pantsCol);
  }

  makePerson(crew, highVis, lime, navy);
  makePerson(crew2, highVisAlt, highVis, navy);
  makePerson(driverSuit, suitBlue, ivory, rgb('#183044'));
  box(driverHelmet,[0,1.72,0],[.26,.22,.27],ivory);

  // Limbs hang down from their joint: thigh and shin, upper arm and forearm with glove.
  function limbs(trousers, sleeve, bands) {
    const thigh=[],shin=[],upper=[],fore=[];
    box(thigh,[0,-.205,0],[.155,.43,.172],trousers);
    box(shin,[0,-.175,0],[.140,.37,.152],trousers);
    box(shin,[0,-.366,.041],[.158,.109,.247],rubber);
    box(upper,[0,-.125,0],[.108,.28,.120],sleeve);
    box(fore,[0,-.105,0],[.098,.24,.108],sleeve);
    box(fore,[0,-.250,0],[.097,.11,.12],dark);
    if(bands){box(shin,[0,-.10,0],[.146,.062,.162],tape);box(fore,[0,-.06,0],[.104,.05,.114],tape);}
    return Object.fromEntries(Object.entries({thigh,shin,upper,fore}).map(([name,out])=>[name,mesh(out)]));
  }

  return {
    truck:mesh(truck), wheel:mesh(wheelNet), brakeLights:mesh(brakeLights),
    crew:{body:mesh(crew),...limbs(navy,highVis,true)}, crew2:{body:mesh(crew2),...limbs(navy,highVisAlt,true)},
    driver:{body:mesh([...driverSuit,...driverHelmet]),...limbs(rgb('#183044'),suitBlue,false)},
    lamp:mesh(lamp), beam:mesh(beam), reverseLights:mesh(reverseLights), ramp:mesh(ramp), hook:mesh(hook)
  };
};
