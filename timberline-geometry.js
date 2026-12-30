// Build 19 geometry and light helpers shared by the scenery, forest and vehicles.
export const timberlineGeometry=(()=>{
  // Smooth vertex normals for an unindexed [x,y,z,r,g,b] triangle list. Faces that meet
  // at more than `crease` degrees keep a hard edge. The flat brightness baked into each
  // face by triangle() is removed so the renderer can light the surface itself.
  function smooth(source,crease=50,{unbake=true,upward=false}={}){
    const data=source instanceof Float32Array?source:new Float32Array(source);
    const count=data.length/6,faces=count/3;
    const face=new Float32Array(faces*3),area=new Float32Array(faces),normals=new Float32Array(count*3);
    for(let f=0;f<faces;f++){
      const i=f*18;
      const ax=data[i+6]-data[i],ay=data[i+7]-data[i+1],az=data[i+8]-data[i+2];
      const bx=data[i+12]-data[i],by=data[i+13]-data[i+1],bz=data[i+14]-data[i+2];
      let x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;
      const size=Math.hypot(x,y,z);
      area[f]=size;
      if(size>1e-12){x/=size;y/=size;z/=size;}
      // Material classes sit above the red channel's color range and are never baked.
      if(unbake&&data[i+3]<2){
        const k=1/(.79+Math.max(0,x*-.38+y*.83+z*-.39)*.21);
        for(let v=0;v<3;v++)for(let c=3;c<6;c++)
          data[i+v*6+c]=Math.min(1.9,data[i+v*6+c]*k);
      }
      if(upward&&y<0){x=-x;y=-y;z=-z;}
      face[f*3]=x;face[f*3+1]=y;face[f*3+2]=z;
    }
    // Weld coincident corners through an open hash table instead of string keys.
    let bits=1;while(bits<count*2)bits<<=1;
    const table=new Int32Array(bits).fill(-1),next=new Int32Array(count).fill(-1),head=new Int32Array(count);
    const quant=v=>Math.round(v*400);
    for(let v=0;v<count;v++){
      const x=quant(data[v*6]),y=quant(data[v*6+1]),z=quant(data[v*6+2]);
      let slot=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791))&(bits-1);
      for(;;){
        const other=table[slot];
        if(other<0){table[slot]=v;head[v]=v;break;}
        if(quant(data[other*6])===x&&quant(data[other*6+1])===y&&quant(data[other*6+2])===z){
          head[v]=other;next[v]=next[other];next[other]=v;break;
        }
        slot=(slot+1)&(bits-1);
      }
    }
    const limit=Math.cos(crease*Math.PI/180);
    for(let v=0;v<count;v++){
      const f=(v/3|0)*3,nx=face[f],ny=face[f+1],nz=face[f+2];
      let sx=0,sy=0,sz=0;
      for(let w=head[v];w>=0;w=next[w]){
        const g=w/3|0,x=face[g*3],y=face[g*3+1],z=face[g*3+2];
        const d=nx*x+ny*y+nz*z;
        if(Math.abs(d)<limit)continue;
        const k=(d<0?-1:1)*area[g];
        sx+=x*k;sy+=y*k;sz+=z*k;
      }
      const size=Math.hypot(sx,sy,sz)||1;
      normals[v*3]=sx/size;normals[v*3+1]=sy/size;normals[v*3+2]=sz/size;
    }
    return {data,normals};
  }

  // Linear light and display-space sky colors for each time of day.
  const looks={
    'Morning':{sun:[3.15,2.25,1.52],ambient:[.40,.52,.80],bounce:[.40,.37,.38],top:[.21,.39,.66],mid:[.58,.69,.84],low:[.98,.83,.69],fog:[.80,.79,.82],exposure:.58},
    'Midday':{sun:[2.95,2.76,2.44],ambient:[.36,.49,.74],bounce:[.40,.43,.47],top:[.12,.32,.63],mid:[.40,.62,.87],low:[.77,.86,.94],fog:[.74,.84,.92],exposure:.50},
    'Sunset':{sun:[3.55,1.72,.80],ambient:[.36,.41,.70],bounce:[.36,.29,.32],top:[.17,.27,.47],mid:[.62,.52,.56],low:[1,.70,.44],fog:[.85,.68,.58],exposure:.60},
    'Night':{sun:[.15,.205,.33],ambient:[.050,.078,.155],bounce:[.03,.04,.065],top:[.010,.020,.052],mid:[.028,.052,.115],low:[.070,.105,.185],fog:[.055,.080,.140],exposure:1},
    'Blue twilight':{sun:[.74,.46,.50],ambient:[.20,.28,.54],bounce:[.17,.18,.25],top:[.065,.115,.27],mid:[.24,.32,.55],low:[.79,.56,.57],fog:[.41,.45,.61],exposure:.86}
  };
  const mix=(a,b,t)=>a+(b-a)*t;
  const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const luma=c=>c[0]*.3+c[1]*.55+c[2]*.15;
  // Weather changes the balance of direct and sky light as well as the visibility.
  function atmosphere(day,weather,tunnel=0){
    const look=looks[day.name]??looks.Midday;
    const thick=clamp(((weather?.fog??.003)-.0031)/.0215),storm=clamp((weather?.wind??0)/14);
    const overcast=clamp(Math.sqrt(thick)*.86+(weather?.snow??0)*.30);
    const grey=v=>{const y=luma(v);return [y*.97,y*1.0,y*1.05];};
    const dim=1-.10*storm;
    const fog=blend(look.fog,grey(look.fog).map(v=>v*(1.05-storm*.05)),overcast*.80).map(v=>v*dim);
    const indoors=1-tunnel*.82;
    return {
      overcast,storm,exposure:look.exposure,fog,
      sun:look.sun.map(v=>v*(1-.94*overcast)*(1-tunnel)),
      ambient:blend(look.ambient,grey(look.ambient).map(v=>v*2.75),overcast*.86).map(v=>v*dim*indoors),
      bounce:blend(look.bounce,grey(look.bounce).map(v=>v*2.1),overcast*.8).map(v=>v*dim*indoors),
      top:blend(look.top,fog.map(v=>v*.86),overcast*.93),
      mid:blend(look.mid,fog.map(v=>v*.95),overcast*.95),
      low:blend(look.low,fog,overcast),
      // Clear air shows the ridges. Snow and fog close in quickly.
      density:(weather?.fog??.003)*mix(.44,1,clamp(thick*2.4))*(1+Math.max(0,(weather?.snow??0)-.66)*storm*1.5)
    };
  }
  return {smooth,atmosphere,looks};
})();
