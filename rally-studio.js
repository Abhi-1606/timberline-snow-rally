window.rallyStudio=(()=>{
  const replay=window.rallyReplay, escape=replay.escape;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const clock=ms=>{
    if(!Number.isFinite(ms))return '—';
    const seconds=Math.max(0,Math.floor(ms/1000));
    return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+'.'+String(Math.floor(ms%1000)).padStart(3,'0');
  };
  const views=[['chase','Chase'],['close','Close chase'],['cockpit','Cockpit'],['hood','Hood'],
    ['trackside','Trackside'],['low','Low angle'],['free','Free camera'],['director','Auto director']];
  const range=(key,name,min,max,step,value)=>'<label>'+name+' <input aria-label="'+name+'" data-rig="'+key+
    '" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"></label>';
  const localDate=value=>{const d=new Date(value);return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');};
  const btn=(action,label)=>'<button type="button" data-studio="'+action+'">'+label+'</button>';
  const viewSelect=(key,items,label)=>'<label>'+label+' <select data-studio-select="'+key+'">'+items.map(([id,name])=>
    '<option value="'+escape(id)+'">'+escape(name)+'</option>').join('')+'</select></label>';
  const preset=()=>({yaw:.45,pitch:.25,distance:8.8,shift:0,height:0,advance:0,roll:0,fov:52,
    exposure:0,contrast:1,focus:9,blur:0,tone:0,hud:false,grid:false});
  function create(element,actions){
    const keys=new Set();
    let record=null, reader=null, mode='', playback=false, time=0,speed=1,target=0,view='chase',dirty=true;
    let rig=preset(),drag=null,shotAnchor=0,shotKey='',lastTime=0,keepReplay=false,replayBeforePhoto=false,webgl=true,hasDepth=false;
    const setDirty=()=>{dirty=true;};
    function panel(){
      const photo=mode==='photo';
      const title=photo?'Photo Mode':'Race replay';
      const camera=webgl?viewSelect('camera',views,title==='Photo Mode'?'View':'Camera'):'<span>Map playback · WebGL unavailable</span>';
      const clips=record?.events.filter(event=>event.type!=='offroad').slice(0,250)??[];
      element.innerHTML='<div class="studio-toolbar"><header><strong>'+title+'</strong><span data-studio-progress></span>'+
        btn('exit',photo&&keepReplay?'Back to replay':'Exit')+'</header>'+
        (photo?'<div class="studio-actions">'+btn('capture','Download PNG')+btn('reset','Reset camera')+
          '<label><input type="checkbox" data-rig="hud"> HUD</label><label><input type="checkbox" data-rig="grid"> Thirds grid</label></div>'+
          '<div class="photo-settings">'+(webgl?
            range('yaw','Orbit',-3.14,3.14,.01,rig.yaw)+range('pitch','Tilt',-.35,1.35,.01,rig.pitch)+
            range('distance','Zoom',2.8,44,.1,rig.distance)+range('roll','Roll',-.7,.7,.01,rig.roll)+
            range('fov','Field of view',24,100,1,rig.fov):'')+
          range('exposure','Exposure',-2,2,.05,rig.exposure)+range('contrast','Contrast',.55,1.65,.05,rig.contrast)+
          (hasDepth?range('focus','Focus distance',2,50,.5,rig.focus)+range('blur','Depth of field',0,1,.05,rig.blur):'')+
          viewSelect('tone',[[0,'Natural'],[1,'Cold alpine'],[2,'Warm film'],[3,'Monochrome']],'Color')+'</div>'+
          '<small>'+(webgl?'Drag to orbit · Wheel to zoom · WASD to pan · Q / E to lower or raise':'PNG includes the available rendered view')+'</small>':
          '<div class="replay-track"><input type="range" aria-label="Replay timeline" min="0" max="'+Math.ceil(record.meta.duration)+
          '" step="1" value="'+Math.round(time)+'" data-replay-seek><div class="replay-markers">'+
          clips.map((event,i)=>'<button type="button" aria-label="'+escape(event.label)+'" title="'+escape(event.label)+'" data-studio="event-'+i+
          '" data-kind="'+escape(event.type)+'" style="--at:'+clamp(event.t/record.meta.duration*100,0,100).toFixed(2)+'%"></button>').join('')+'</div></div>'+
          '<div class="studio-actions">'+btn('play',playback?'Pause':'Play')+btn('restart','Restart')+btn('frame-back','‹ Frame')+btn('frame-next','Frame ›')+
          viewSelect('speed',[[.25,'0.25×'],[.5,'0.5×'],[1,'1×'],[2,'2×']],'Speed')+
          viewSelect('target',record.meta.cars.map((car,i)=>[i,car.name]),'Driver')+camera+
          viewSelect('event',[['','Choose event'],...clips.map((event,i)=>[i,clock(event.t)+' · '+event.label])],'Jump')+
          btn('photo','Photo Mode')+btn('save','Save replay')+'</div>')+
        '<output data-studio-status role="status"></output></div><div class="studio-grid" hidden></div>';
      const set=(query,value)=>{const input=element.querySelector(query);if(input)input.value=String(value);};
      set('[data-studio-select=speed]',speed);set('[data-studio-select=target]',target);set('[data-studio-select=camera]',view);set('[data-studio-select=tone]',rig.tone);
      element.dataset.mode=mode;
      if(record?.meta.truncated&&!photo)status('Replay ends at the recording limit. Telemetry covers the complete race.');
      setDirty();
      element.querySelector('[data-studio=exit]').focus({preventScroll:true});
    }
    function sync(frame,source){
      const el=element.querySelector('[data-studio-progress]');
      const status=(record?clock(time)+' / '+clock(record.meta.duration):'Race frozen · '+clock(source))+(
        frame?' · '+Math.round(Math.abs(frame.cars[target].speed))+' km/h':'');
      if(el.textContent!==status)el.textContent=status;
      const seek=element.querySelector('[data-replay-seek]');
      if(seek&&Math.abs(Number(seek.value)-time)>=1)seek.value=Math.round(time);
      const play=element.querySelector('[data-studio=play]');
      if(play)play.textContent=playback?'Pause':'Play';
    }
    function beginReplay(value,gl,depth){
      record=value;reader=replay.player(value);mode='replay';time=0;lastTime=0;playback=false;target=0;view='chase';speed=1;
      rig=preset();shotKey='';webgl=gl;hasDepth=depth;element.hidden=false;panel();
    }
    function beginPhoto(gl,depth){
      keepReplay=Boolean(record);replayBeforePhoto=playback;playback=false;mode='photo';rig=preset();
      webgl=gl;hasDepth=depth;element.hidden=false;panel();
    }
    function close(){
      if(mode==='photo'&&keepReplay){
        mode='replay';playback=replayBeforePhoto;rig=preset();keys.clear();panel();return false;
      }
      mode='';record=null;reader=null;drag=null;keys.clear();element.hidden=true;
      return true;
    }
    function status(message){const output=element.querySelector('[data-studio-status]');if(output)output.textContent=message;}
    const go=t=>{time=clamp(t,0,record.meta.duration);playback=false;shotKey='';setDirty();};
    element.addEventListener('click',async event=>{
      const action=event.target.closest('[data-studio]')?.dataset.studio;
      if(!action)return;
      if(action==='exit'){actions.exit();return;}
      if(action==='photo'){actions.photo();return;}
      if(action==='play'){if(time>=record.meta.duration)go(0);playback=!playback;}
      if(action==='restart'){go(0);playback=true;}
      if(action==='frame-back'||action==='frame-next')go(reader.step(time,action==='frame-back'?-1:1));
      if(action.startsWith('event-'))go(record.events.filter(e=>e.type!=='offroad').slice(0,250)[Number(action.slice(6))].t);
      if(action==='reset'){rig=preset();panel();}
      if(action==='capture')actions.capture();
      if(action==='save'){
        try{await replay.put(record,true,record.meta.label);status('Replay saved in this browser.');}
        catch(error){status(error.message);}
      }
      setDirty();
    });
    element.addEventListener('input',event=>{
      const node=event.target, key=node.dataset.rig;
      if(node.hasAttribute('data-replay-seek'))go(Number(node.value));
      if(key&&key in rig){
        rig[key]=node.type==='checkbox'?node.checked:Number(node.value);
        if(key==='grid')element.querySelector('.studio-grid').hidden=!rig.grid;
        setDirty();
      }
    });
    element.addEventListener('change',event=>{
      const key=event.target.dataset.studioSelect,value=event.target.value;
      if(key==='target'){target=Number(value);shotKey='';}
      if(key==='camera'){view=value;shotKey='';if(view==='free')rig=preset();}
      if(key==='speed')speed=Number(value);
      if(key==='tone')rig.tone=Number(value);
      if(key==='event'&&value!=='')go(record.events.filter(e=>e.type!=='offroad').slice(0,250)[Number(value)].t);
      setDirty();
    });
    element.addEventListener('pointerdown',event=>{
      if(event.target!==element||!webgl||mode!=='photo'&&view!=='free')return;
      drag=[event.clientX,event.clientY];element.setPointerCapture(event.pointerId);
    });
    element.addEventListener('pointermove',event=>{
      if(!drag)return;
      rig.yaw=((rig.yaw-(event.clientX-drag[0])*.009+Math.PI*3)%(Math.PI*2))-Math.PI;
      rig.pitch=clamp(rig.pitch+(event.clientY-drag[1])*.008,-.35,1.35);
      drag=[event.clientX,event.clientY];setDirty();
    });
    element.addEventListener('lostpointercapture',()=>drag=null);
    element.addEventListener('wheel',event=>{
      if(event.target!==element||!webgl||mode!=='photo'&&view!=='free')return;
      event.preventDefault();rig.distance=clamp(rig.distance*Math.exp(event.deltaY*.001),2.8,44);setDirty();
    },{passive:false});
    function key(event,held){
      if(!mode||event.target.closest?.('input,select,textarea'))return false;
      const k=event.key.toLowerCase();
      if(k==='escape'&&held){actions.exit();return true;}
      if(!['w','a','s','d','q','e'].includes(k)||mode!=='photo'&&view!=='free')return false;
      if(held)keys.add(k);else keys.delete(k);
      return true;
    }
    function tick(now,dt,liveTime,course){
      if(playback){
        time=Math.min(record.meta.duration,time+dt*1000*speed);
        if(time>=record.meta.duration)playback=false;
        setDirty();
      }
      if(keys.size){
        const axis=(positive,negative)=>Number(keys.has(positive))-Number(keys.has(negative));
        rig.shift=clamp(rig.shift+axis('d','a')*dt*7,-55,55);
        rig.advance=clamp(rig.advance+axis('w','s')*dt*7,-70,70);
        rig.height=clamp(rig.height+axis('e','q')*dt*5,-1,55);
        setDirty();
      }
      if(!dirty)return null;
      dirty=false;
      const frame=reader?.seek(time);
      const current=frame?.cars[target];
      let camera=mode==='photo'?'free':view;
      let anchor=0;
      if(current&&(camera==='director'||camera==='trackside')){
        const events=record.events;
        const event=events.find(item=>Math.abs(item.t-time)<1900&&item.driver===current.id&&['finish','overtake','crash','recovery'].includes(item.type));
        const corner=course?.turns.find(turn=>turn.severity==='HAIRPIN'&&Math.abs(turn.d-current.distance%course.length)<course.ratio*14);
        const tag=event?event.type+event.t:corner?'corner'+corner.d:Math.floor(time/5200);
        if(camera==='director')camera=event?.type==='crash'||event?.type==='recovery'?'trackside':event?.type==='finish'?'low':
          event?.type==='overtake'?'close':corner?'trackside':Math.abs(current.slip)>.22?'low':['chase','hood','trackside'][Math.floor(time/5200)%3];
        const key=tag+':'+camera;
        if(key!==shotKey||Math.abs(time-lastTime)>400){shotKey=key;shotAnchor=current.distance+(course?.ratio??1)*15;}
        anchor=shotAnchor;
        if(camera==='trackside'&&Math.abs(current.distance-anchor)>(course?.ratio??1)*60)shotAnchor=anchor=current.distance;
      }
      lastTime=time;
      sync(frame,liveTime);
      return {frame,mode,view:camera,anchor,rig,target,rolling:playback,now};
    }
    return {beginReplay,beginPhoto,close,tick,key,status,setDirty,release:()=>keys.clear(),pause(){if(mode==='photo')replayBeforePhoto=false;playback=false;setDirty();},get active(){return Boolean(mode);},
      get replay(){return record;},get photo(){return mode==='photo';},get rig(){return rig;}};
  }

  function library(entries,{tracks,cars,modes,filters,message,latest}){
    const visible=entries.filter(item=>(!filters.track||item.track===filters.track)&&
      (!filters.vehicle||String(item.vehicle)===filters.vehicle)&&(!filters.mode||item.mode===filters.mode)&&
      (!filters.date||localDate(item.date)===filters.date))
      .sort((a,b)=>Number(b.key==='latest')-Number(a.key==='latest')||b.date-a.date);
    const field=(key,label,choices)=>'<label>'+label+' <select data-library-filter="'+key+'"><option value="">All</option>'+
      choices.map(([id,name])=>'<option value="'+escape(id)+'" '+(String(id)===filters[key]?'selected':'')+'>'+escape(name)+'</option>').join('')+'</select></label>';
    return '<p role="status">'+escape(message||'Latest race and replays saved on this device.')+'</p><div class="library-filters">'+
      field('track','Track',tracks.map(t=>[t.id,t.name]))+field('vehicle','Car',cars.map((c,i)=>[i,c.name]))+
      field('mode','Mode',modes)+
      '<label>Date <input type="date" data-library-filter="date" value="'+escape(filters.date)+'"></label></div>'+
      (visible.length?visible.map(item=>'<article class="replay-entry"><h3>'+escape(item.title||item.label)+'</h3><p>'+
        escape((item.key==='latest'?'Latest · ':'')+item.status+' · '+clock(item.duration)+' · '+item.weatherLabel+' · '+new Date(item.date).toLocaleDateString())+
        ' · '+escape(cars[item.vehicle]?.name)+' · '+escape(modes.find(mode=>mode[0]===item.mode)?.[1]??item.mode)+'</p>'+
        (item.version===1?
          '<button data-go="watch-'+escape(item.key)+'">Play replay</button> <button data-go="telemetry-'+escape(item.key)+'">Telemetry</button> '+
          (item.key==='latest'?'<button data-go="save-replay">Save replay</button>':
            '<label>Title <input maxlength="72" value="'+escape(item.title||item.label)+'" data-rename="'+escape(item.key)+'"></label> '+
            '<button data-go="rename-'+escape(item.key)+'">Rename</button> <button data-go="remove-'+escape(item.key)+'">Delete</button>'):
          '<p>This replay was created in an incompatible version.</p>')+'</article>').join(''):
        '<p>No matching replays. Earlier records may have lap times without recorded telemetry.</p>')+
      (latest&&!entries.some(e=>e.key==='latest')?'<button data-go="watch-latest">Watch latest in memory</button>':'')+
      '<button data-go="records">Back to records</button>';
  }
  function telemetry(record,previous){
    const meta=record.meta,m=meta.metrics,laps=meta.laps??[];
    const stat=(name,value)=>'<div><span>'+name+'</span><b>'+value+'</b></div>';
    const gap=(meta.gaps??[]).map(entry=>'<p>'+escape(entry.name)+' · '+escape(entry.label)+' · '+
      (entry.time<0?'−':'+')+clock(Math.abs(entry.time))+'</p>').join('');
    return '<p>'+escape(meta.status)+' · '+escape(meta.weatherLabel)+'</p><div class="telemetry-stats">'+
      stat('Fastest lap',clock(laps.length?Math.min(...laps):NaN))+stat('Average lap',clock(laps.length?laps.reduce((a,b)=>a+b,0)/laps.length:NaN))+
      stat('Top speed',Math.round(m.top)+' km/h')+stat('Average speed',Math.round(m.average)+' km/h')+
      stat('Distance',(m.meters/1000).toFixed(2)+' km')+stat('Drifting',Math.round(m.drift)+' m')+stat('Off road',Math.round(m.offroad)+' m')+
      stat('Collisions',m.collisions)+stat('Recoveries',m.recoveries)+stat('Final health',Math.round(meta.health)+'%')+
      stat('Grid → Result',meta.starting+' → '+meta.place)+stat('Positions gained',meta.starting-meta.place)+'</div>'+
      '<div class="telemetry-chart"><label>Graph <select data-chart><option value="speed">Speed</option><option value="throttle">Throttle</option>'+
      '<option value="brake">Brake</option><option value="gear">Gear</option><option value="laps">Lap comparison</option></select></label>'+
      '<canvas data-telemetry-canvas width="620" height="210" aria-label="Telemetry graph"></canvas>'+
      '<input type="range" min="0" max="'+Math.round(meta.duration)+'" value="0" aria-label="Inspect telemetry" data-telemetry-cursor>'+
      '<output data-telemetry-value></output></div>'+
      '<h3>Lap and sector times</h3>'+laps.map((ms,i)=>'<p>Lap '+(i+1)+' · '+clock(ms)+
        (ms===Math.min(...laps)?' · Fastest':'')+(meta.sectors?.[i]?.length?' · '+meta.sectors[i].map((t,k)=>'S'+(k+1)+' '+clock(t)).join(' / '):'')+'</p>').join('')+
      (previous?'<p>Best comparable lap '+clock(previous)+'</p>':'')+
      (meta.personalBest?'<p>Personal best under matching conditions.</p>':'')+
      '<h3>Checkpoint gaps</h3>'+(gap||'<p>No shared checkpoint available.</p>')+
      '<h3>Component damage</h3><p>'+Object.entries(meta.damage??{}).filter(([,value])=>value>.001).map(([key,value])=>
        escape(window.rallyDamage.labels[key]??key)+' '+Math.round(value*100)+'%').join(' · ').replace(/^$/,'No recorded component damage')+'</p>'+
      '<button data-go="library">Replay library</button> <button data-go="telemetry-back">Back</button>';
  }
  function drawChart(root,record,comparison){
    const canvas=root.querySelector('[data-telemetry-canvas]'),ctx=canvas?.getContext('2d');
    if(!ctx)return;
    const chart=root.querySelector('[data-chart]').value,out=root.querySelector('[data-telemetry-value]');
    const cursor=root.querySelector('[data-telemetry-cursor]');
    const compareRecord=record.meta.status==='Finished'?comparison:null;
    const samples=chart==='laps'?record.meta.laps.map((lap,i)=>[i,lap/1000]):replay.series(record);
    const index={speed:1,throttle:2,brake:3,gear:4,laps:1}[chart];
    const duration=chart==='laps'?Math.max(1,samples.length-1):record.meta.duration;
    const h=canvas.height,w=canvas.width;
    const metric={speed:'Speed (km/h)',throttle:'Throttle (%)',brake:'Brake (%)',gear:'Gear',laps:'Lap time (s)'}[chart];
    const maximum=Math.max(1,...samples.map(s=>s[index]),chart==='laps'&&compareRecord?compareRecord/1000:0);
    const floor=chart==='gear'?-1:0;
    const x=t=>56+t/duration*(w-77),y=v=>h-42-(v-floor)/(maximum-floor)*(h-68);
    ctx.fillStyle='#0b1b27';ctx.fillRect(0,0,w,h);ctx.lineWidth=1;
    ctx.strokeStyle='#496171';ctx.fillStyle='#bfd2da';ctx.font='12px system-ui';
    ctx.fillText(metric,12,15);
    ctx.textAlign='center';
    if(chart==='laps'){
      const period=Math.max(1,Math.ceil(samples.length/8));
      samples.forEach((point,index)=>{if(index%period===0)ctx.fillText('Lap '+(index+1),x(point[0]),h-19);});
    }else{
      for(let i=0;i<=4;i++)ctx.fillText(clock(i*duration/4).split('.')[0],x(i*duration/4),h-24);
      ctx.fillText('Race time (min:sec)',w/2,h-7);
    }
    ctx.textAlign='left';
    for(let i=0;i<=4;i++){
      const level=floor+(maximum-floor)*i/4,py=y(level);
      ctx.fillText((chart==='throttle'||chart==='brake'?level*100:level).toFixed(0),6,py+4);
      ctx.beginPath();ctx.moveTo(52,py);ctx.lineTo(w-17,py);ctx.stroke();
    }
    if(!samples.length){out.textContent='No valid lap was recorded.';return;}
    if(chart==='laps'&&compareRecord){
      ctx.strokeStyle='#9ac1d3';ctx.setLineDash([4,5]);ctx.beginPath();ctx.moveTo(x(0),y(compareRecord/1000));ctx.lineTo(x(duration),y(compareRecord/1000));ctx.stroke();ctx.setLineDash([]);
    }
    ctx.strokeStyle='#d2f64c';ctx.lineWidth=2;ctx.beginPath();
    for(const [i,point] of samples.entries())i?ctx.lineTo(x(point[0]),y(point[index])):ctx.moveTo(x(point[0]),y(point[index]));
    ctx.stroke();
    const desired=Number(cursor.value)/Math.max(1,Number(cursor.max))*duration;
    const nearest=samples.reduce((a,b)=>Math.abs(a[0]-desired)<Math.abs(b[0]-desired)?a:b);
    ctx.fillStyle='#e7ff68';ctx.beginPath();ctx.arc(x(nearest[0]),y(nearest[index]),4,0,Math.PI*2);ctx.fill();
    out.textContent=(chart==='laps'?'Lap '+(nearest[0]+1):clock(nearest[0]))+' · '+
      (chart==='laps'?clock(nearest[index]*1000):chart==='speed'?Math.round(nearest[index])+' km/h':chart==='gear'?(nearest[index]<0?'R':nearest[index]||'N'):
      Math.round(nearest[index]*100)+'%');
  }
  return {create,library,telemetry,drawChart,clock};
})();
