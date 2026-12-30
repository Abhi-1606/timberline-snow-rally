import './rally-log.js';
import { rallyAcademy } from './rally-academy.js';
import { createRallyAudio } from './rally-audio.js';
import { rallyCareerUI } from './rally-career-ui.js';
import { rallyCareer } from './rally-career.js';
import { createRallyFleet } from './rally-cars.js';
import { rallyCodriver } from './rally-codriver.js';
import { rallyCompetition } from './rally-competition.js';
import { rallyDaily } from './rally-daily.js';
import { rallyDamage } from './rally-damage.js';
import { rallyFrame } from './rally-frame.js';
import { rallyGarage } from './rally-garage.js';
import { rallyInput } from './rally-input.js';
import { rallyLog } from './rally-log.js';
import { rallyOpponents } from './rally-opponents.js';
import { timberlinePhysics } from './rally-physics.js';
import { rallyReplay } from './rally-replay.js';
import { rallyStorage } from './rally-storage.js';
import { rallyStudio } from './rally-studio.js';
import { rallyTesting } from './rally-testing.js';
import { rallyTracks } from './rally-tracks.js';
import { rallyWeather } from './rally-weather.js';
import { rallyWinch } from './rally-winch.js';
import { createTimberline3D } from './timberline-3d.js';
import { FX_EFFECTS } from './timberline-fx.js';
import { createWinterRendering } from './winter-rendering.js';
(() => {
  'use strict';

  const canvas = document.querySelector('#game');
  const sceneCanvas = document.querySelector('#game-3d');
  const ctx = canvas.getContext('2d');
  const $ = (selector) => document.querySelector(selector);
  const TAU = Math.PI * 2;
  let TOTAL_LAPS = 3;
  const trackData=rallyTracks;
  let course=trackData.courses[0],TRACK_LENGTH=course.length;
  let weatherMode=course.weather,dayMode=course.day;
  const weatherSystem=rallyWeather;
  let roadState=weatherSystem.create(course);
  let roadSeed=weatherSystem.seedFor(course.id);
  const weatherBlend={},raceWeather={};
  let weatherNow=trackData.conditions(weatherMode,0,weatherBlend);
  const physics = timberlinePhysics;
  const replaySystem=rallyReplay,studioUI=rallyStudio;
  const PHYSICS_VERSION=13;
  const testing=rallyTesting;
  let testActive=false,testRun=null;
  let testSurface=null,testSetup=null;
  const damageModel=rallyDamage;
  const { MAX_SPEED, FIELD_LIMIT, FIELD_FENCE, STEP } = physics;
  const GATES_PER_LAP = physics.GATES_PER_LAP;
  let GATE_SPACING = TRACK_LENGTH / GATES_PER_LAP;
  const fallbackTrees = Array.from({length:152},(_,i) => {
    const side=i%2 ? -1 : 1;
    return {id:'canvas-tree-'+i,type:'tree',fraction:(i+.17+.12*Math.sin(i*14))/152,
      lane:side*(2.3+.95*(.5+.5*Math.sin(i*9.13))),radius:.23};
  });
  const courseBoundary=d=>course.fence(d);
  const courseGap = (a,b) => ((a-b+TRACK_LENGTH/2)%TRACK_LENGTH+TRACK_LENGTH)%TRACK_LENGTH-TRACK_LENGTH/2;
  const keys = { left: false, right: false, gas: false, brake: false, handbrake: false };
  const keyboard = new Map(), touchButtons = new Map();
  const inputRules=rallyInput, controller=inputRules.create();
  const academyRules=rallyAcademy;
  let padInput={}, inputDevice='keyboard', wheelInput=null, pendingImport=null, focused=true;
  const ui = {
    start: $('#start-screen'), hud: $('#hud'),
    countdown: $('#countdown'), speed: $('#speed'), speedFill: $('#speed-fill'), gear: $('#gear'),
    lap: $('#lap'), time: $('#time'), best: $('#best'), position: $('#position'), mobile: $('#mobile-controls'),
    mapDot: $('#map-dot'), incident: $('#incident'), health: $('#car-health'), healthValue: $('#health-value'),
    surface: $('#road-surface')
  };

  let W = 0, H = 0, dpr = 1, last = 0, state = 'menu', countdown = 0;
  let player, racers, snow, elapsed, lapStarted, lapTimes, shake = 0, flash = 0;
  let recovery, recoveryQueue, pausedFrom;
  const pacing=rallyFrame.pacer(STEP),motion=rallyFrame.smoother(),scaling=rallyFrame.scaler();
  let penalty = 0, resetUntil = 0, resetNoticeUntil = 0, resetNotice = '';

  const CAR_FRAME_WIDTH = 320;
  const CAR_FRAME_HEIGHT = 200;
  const CAR_FRAME_STEP = 6;
  const CAR_MAX_ANGLE = 24;
  const CAR_FRAME_COUNT = 9;
  const winter = createWinterRendering();
  const audio = createRallyAudio();
  // Saved choices of the removed Close Chase and Passenger views fall back to Chase.
  const viewNames = { chase:'Chase', hood:'Hood', cockpit:'Cockpit' };
  const viewModes = Object.keys(viewNames);
  const canvasViews = ['chase','hood'];
  const cameraStorageKey = 'timberline.camera';
  const camera = { mode:'chase', x:0, y:0, recoveryView:false };
  try {
    const preferred = window.localStorage.getItem(cameraStorageKey);
    if (viewModes.includes(preferred)) camera.mode = preferred;
  } catch (error) { rallyLog.quiet('camera preference',error); }
  let renderedView = 'chase', cameraNoticeUntil = 0, cameraHelpUntil = 0;
  let canvasCamera = {horizon:.46,width:.58,reach:950,carY:.84,scale:1,hood:0};
  const cameraButton = $('#camera-btn');
  const cameraNotice = $('#camera-notice');
  const cameraVeil = $('#camera-veil');
  const muteButton = $('#mute-btn');
  const cameraHelp = $('#camera-help');
  let muted = false;
  let countdownCue = '';
  let touchLook = null;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const mapTrack = $('.minimap path');

  let scene3D = null;
  let sceneActive = false;
  try {
    scene3D = createTimberline3D(sceneCanvas, course);
  } catch (error) {
    console.warn('Timberline is using its Canvas renderer.', error);
  }
  let powder = [], powderCarry = 0;

  const effectKeys=['noise','normals','roughness','ao','hdri','shadows','reflection','sss','particles','volumetric','motionBlur','grade'];
  const effectName=id=>'fx_'+id;
  const effectDefaults=Object.fromEntries(effectKeys.map(id=>[effectName(id),true]));
  const defaults={...effectDefaults,shadowMap:1,blurStrength:65,handling:1,master:85,engine:85,sfx:90,wind:70,rivals:75,interior:85,chaseDistance:1,lookReturn:100,mute:false,shake:true,fps:false,
    steer:100,look:100,hud:100,damage:2,wipers:1,fastTow:false,units:'KM/H',res:100,shadow:2,snow:2,world:2,detail:2,
    padDead:15,padSteer:100,vibration:true,touchMode:0,touchWheel:false,touchSize:100,touchOpacity:85,touchSensitivity:100,
    highContrast:false,colorSafe:false,reduced:false,shakeStrength:100,textSize:100,visualWarnings:true,adaptive:true,
    highBeam:false,ambience:85,notesVoice:false,notesVolume:75,notesTiming:1,notesDetail:1,notesVisual:true,notesModel:true,notesVoiceId:0};
  const labels=['Low','Medium','High'];
  const resolutions=[60,80,100,120];
  const qualityNames=scene3D?[...labels,'Ultra']:labels;
  const presets=qualityNames.map((_,i)=>{
    const detail=Math.min(i,2);
    const enabled=i===0?['hdri','grade']:i===1?effectKeys.filter(k=>!['volumetric','motionBlur'].includes(k)):effectKeys;
    return {...Object.fromEntries(effectKeys.map(id=>[effectName(id),enabled.includes(id)])),shadowMap:i===3?2:i===0?0:1,res:resolutions[i],shadow:detail,snow:detail,world:detail,detail};
  });
  const bindings={gas:'w',brake:'s',left:'a',right:'d',handbrake:' ',recover:'r',camera:'c',pause:'escape',mute:'m',upshift:'e',downshift:'q',wiper:'v'};
  const actions={gas:'Accelerate',brake:'Brake / reverse',left:'Steer left',right:'Steer right',handbrake:'Handbrake',recover:'Reset to last safe point',camera:'Switch camera',pause:'Pause / resume',mute:'Mute / unmute',upshift:'Shift up',downshift:'Shift down',wiper:'Windshield wipers'};
  const arrows={arrowup:'gas',arrowdown:'brake',arrowleft:'left',arrowright:'right'};
  const allowed=k=>typeof k==='string' && /^(?:[a-z0-9 ]|escape)$/.test(k);
  const keyName=k=>k===' '?'Space':k==='escape'?'Esc':k.toUpperCase();
  const storage=rallyStorage.create((()=>{try{return window.localStorage;}catch(error){rallyLog.quiet('storage',error);return null;}})());
  const {read,save}=storage;
  let padBindings=inputRules.validate(read('pad',null));
  let academyProgress=academyRules.progress(read('academy',null)), academyRun=null, academyComplete=false;
  const limits={chaseDistance:[0,2],shadowMap:[0,2],blurStrength:[0,100],handling:[0,2],hud:[75,125],steer:[50,150],look:[50,150],lookReturn:[50,200],padDead:[0,45],padSteer:[50,150],touchMode:[0,2],
    touchSize:[70,145],touchOpacity:[35,100],touchSensitivity:[50,150],textSize:[85,135],damage:[0,3],wipers:[0,2],ambience:[0,100],notesVolume:[0,100],notesTiming:[0,2],notesDetail:[0,1],notesVoiceId:[0,100]};
  const options={...defaults},stored=read('options',{});
  for(const [k,v] of Object.entries(defaults)){
    const n=stored[k];
    const [min,max]=limits[k]??[0,v===2?2:100];
    if(typeof v==='boolean'?typeof n==='boolean':k==='units'?['KM/H','MPH'].includes(n):
      k==='res'?resolutions.includes(n):Number.isInteger(n)&&n>=min&&n<=max) options[k]=n;
  }
  // Computers without a graphics processor start on Low. Saved choices are never overridden.
  if(scene3D?.software&&!Object.keys(stored??{}).length)Object.assign(options,presets[0]);
  const reducedMotion=()=>options.reduced||reduceMotion.matches;
  let binds={...bindings};
  const savedKeys=read('keys',{});
  const actionNames=Object.keys(binds);
  const originalActions=actionNames.slice(0,-3);
  const oldValues=originalActions.map(key=>savedKeys[key]);
  if(oldValues.every(allowed)&&new Set(oldValues).size===oldValues.length){
    for(const key of originalActions)binds[key]=savedKeys[key];
    const used=new Set(oldValues);
    for(const key of ['upshift','downshift','wiper']){
      const value=[savedKeys[key],bindings[key],'u','j','i','k','y'].find(value=>allowed(value)&&!used.has(value));
      binds[key]=value;
      used.add(value);
    }
  }
  const historyData=read('records',[]);
  let records=Array.isArray(historyData)?historyData.filter(r=>r&&Array.isArray(r.times)&&
    r.times.every(t=>Number.isFinite(t)&&t>0)&&Number.isInteger(r.field)&&r.field>=1&&r.field<=6&&
    Number.isInteger(r.place)&&r.place>=1&&r.place<=r.field&&Number.isFinite(r.time)&&r.time>0&&
    ([7,8,9,10,11,12,13].includes(r.physics)?r.times.length<=64:[1,3,5].includes(r.times.length)&&r.field>=2&&
      Math.abs(r.time-r.times.reduce((a,b)=>a+b,0))<1)):[];
  const bestLap=track=>records.reduce((t,r)=>track&&(r.track??'whiteout')!==track?t:Math.min(t,...r.times),Infinity);
  const settingTabs=['Graphics','Audio','Gameplay','Controls','Co-driver','Accessibility','Save Data'];
  let screen='',tab='Graphics',capture='',result='',opponents=5,lastRank=0,changeUntil=0;
  const competition=rallyCompetition;
  const opponentsAI=rallyOpponents,notes=rallyCodriver,voice=notes.speech();
  let recorder=null,latestReplay=null,recordCars=[],replayEventPending=false,replayRoadDrag=false,replayOffRoad=false,replayPhase='';
  let latestWrite=Promise.resolve(),libraryItems=[],libraryMessage='',libraryDelete='',telemetryRecord=null,telemetryOrigin='results';
  let outsideStudio='',studioCourse=null,studioFrame=null,studioShot=null;
  const libraryFilters={track:'',vehicle:'',mode:'',date:''};
  const studio=studioUI.create($('#studio'),{exit:leaveStudio,photo:openPhoto,capture:downloadPhoto});
  let spokenNote=-Infinity,callingUntil=0;
  const splitGrid=[];
  const careerRules=rallyCareer;
  let career=careerRules.validate(read('career',null));
  let careerEvent=0,careerRound=0,careerTab='events',careerPart='engine',careerNotice='';
  let careerAttempt=0,careerDrift=0,careerRecoveries=0,careerRouteFault=false;
  const saveCareer=()=>save('career',career);
  const preference=competition.preferences(read('competition',null));
  const savedModes=read('modePreferences',null);
  const modePreferences={version:1,items:savedModes?.version===1?typeof savedModes.items==='object'&&savedModes.items?savedModes.items:{}:{}};
  let serviceBook=damageModel.service(read('service',null)),serviceFrom='garage',runDamage=options.damage;
  let mode='quick', difficulty=preference.difficulty, assistance=preference.assists, grid=preference.grid;
  let series=competition.championship(read('championship',null));
  let championships=Array.isArray(read('championshipHistory',[]))?
    read('championshipHistory',[]).map(competition.championship).filter(item=>item?.rounds.length===5).slice(-12):[];
  let ghostStore=competition.ghosts(read('ghosts',null));
  const dailyRules=rallyDaily;
  let dailyStore=dailyRules.validate(read('daily',null)),dailyRun=null,dailyResult=null;
  let ghost=null,legacyGhost=false,ghostSamples=[],ghostPeak=0,lapValid=true,routeViolation=false,sectorMarks=[],lapSectors=[],completedSectors=[];
  let sessionDistance=0,peakSpeed=0,eliminationAt=25000;
  let guidance=[],guideAt=0,currentTarget=Infinity,playerPace=[];
  const storedProfile=read('driverProfile',null);
  const driverProfile={version:1,meters:storedProfile?.version===1&&Number.isFinite(storedProfile.meters)?Math.max(0,storedProfile.meters):0,
    speed:storedProfile?.version===1&&Number.isFinite(storedProfile.speed)?competition.clamp(storedProfile.speed,0,300):0};
  let storedDistance=0;
  function flushProfile(){
    const distance=sessionDistance-storedDistance;
    if(distance<=0)return;
    driverProfile.meters+=distance;
    driverProfile.speed=Math.max(driverProfile.speed,peakSpeed);
    storedDistance=sessionDistance;
    save('driverProfile',driverProfile);
  }
  window.addEventListener('pagehide',flushProfile);
  const profileFilters={track:0,vehicle:0,weather:0,tire:0,mode:0,difficulty:0};

  function savePreferences(){
    if(mode==='career'||testActive)return;
    preference.assists=assistance;
    const config={track:trackData.courses.indexOf(course),weather:weatherMode,day:dayMode,laps:TOTAL_LAPS,opponents,grid,difficulty};
    if(mode==='quick')Object.assign(preference,config);
    else if(mode!=='championship'){
      modePreferences.items[mode]=config;
      save('modePreferences',modePreferences);
    }
    save('competition',preference);
  }
  function setupSavedRace(){
    const config=mode==='quick'?preference:competition.preferences({version:1,...modePreferences.items[mode]});
    difficulty=config.difficulty;
    grid=config.grid;
    opponents=config.opponents;
    TOTAL_LAPS=config.laps;
    selectTrack(config.track);
    weatherMode=config.weather??course.weather;
    dayMode=config.day??course.day;
  }
  const modeName=()=>mode==='career'?careerRules.events[careerEvent].name:competition.modes.find(item=>item[0]===mode)[1];
  const raceLaps=()=>mode==='quick'||mode==='career'?TOTAL_LAPS:1;
  const assistKey=()=>competition.signature(assistance);
  const ghostKey=(version=PHYSICS_VERSION)=>[version,runDamage,course.id,player.vehicle.index,player.vehicle.build.tire,weatherMode,dayMode,competition.signature(raceAssists)].join('/');
  const liveCar=car=>!car.crashed&&!car.retired&&car.eliminatedAt==null;
  function ranking(){
    return [...racers,player].sort((a,b)=>competition.compare(a,b,GATE_SPACING));
  }
  // Same order as ranking(): rivals level with the driver count as ahead.
  function playerRank(){
    let rank=1;
    for(let i=0;i<racers.length;i++)if(competition.compare(racers[i],player,GATE_SPACING)<=0)rank++;
    return rank;
  }
  function stageStart(){
    if(!series||series.rounds.length>=5)return;
    if(series.rounds.length&&options.damage>=2&&series.service?.cars[garageSave.selected].health<=0){
      serviceFrom='series-screen';
      return show('service');
    }
    mode='championship';
    difficulty=series.difficulty;
    state='menu';
    selectTrack(series.rounds.length);
    weatherMode=course.weather;dayMode=course.day;syncEnvironment();
    startRace();
  }
  function startGrid(slot,solo=false){
    if(solo)return {distance:0,lane:0};
    const distance=-course.ratio*(8+Math.floor(slot/2)*9.6+(slot%2)*2.65);
    const halfWidth=course.width(distance);
    return {distance,lane:(slot%2===0?1:-1)*Math.min(1.52,halfWidth*.44)/5};
  }
  function newGrid(){
    const solo=mode==='trial'||mode==='practice';
    const count=solo?0:mode==='championship'?5:opponents;
    const slot=solo?0:mode!=='quick'?count:grid===-1?Math.floor(Math.random()*(count+1)):grid===null?count:Math.min(grid,count);
    const start=startGrid(slot,solo);
    Object.assign(player,{x:start.lane,distance:state==='menu'?TRACK_LENGTH*.018:start.distance,rank:slot+1,nextGate:1});
    const spaces=Array.from({length:count+1},(_,index)=>index).filter(index=>index!==slot);
    return spaces.slice(0,count).map((index,i)=>{
      const driver=competition.drivers[i];
      const start=startGrid(index);
      const spec=garage.cars[driver.vehicle],tire=garage.tires[course.tire];
      const rival={...physics.makeMotion(),id:i+1,livery:i+1,driver,spec,tire,distance:start.distance,
        lane:start.lane,gridLane:start.lane,health:100,nextGate:1,finished:false,decideAt:0,launchAt:driver.behavior.reaction+competition.levels[difficulty].react*.39,
        laneRate:0,yaw:0,laps:[],lapStarted:0,splits:[],adjustedTime:0};
      rival.pacePlan=competition.planning(course,rival,1,competition.levels[difficulty]);
      return rival;
    });
  }
  function nextElimination(){
    if(mode!=='elimination')return;
    const active=ranking().filter(liveCar);
    if(elapsed>=eliminationAt&&active.length>1){
      eliminationAt+=15000;
      const last=active.pop();
      last.eliminatedAt=elapsed;
      last.speed=0;
      resetNotice=(last===player?'YOU WERE ELIMINATED':last.driver.name+' eliminated');
      resetNoticeUntil=elapsed+2800;
      if(state==='racing')audio.event('checkpoint');
    }
    if(active.length<=1 && (!player.crashed || player.retired)){
      const victor=active[0];
      if(active.length===1){
        victor.finishTime=elapsed;victor.finished=true;
      }
      player.rank=ranking().indexOf(player)+1;
      finishRace();
    }
  }
  function beginRecording(){
    recordCars=[player,...racers];
    recorder=replaySystem.recorder({
      date:Date.now(),label:course.name+' · '+modeName(),track:course.id,vehicle:player.vehicle.index,
      day:dayMode,weatherIndex:weatherMode,weatherLabel:weatherLabels[weatherMode],mode,starting:player.rank,totalLaps:TOTAL_LAPS,
      testSurface:testActive?testSurface:null,testActive,assists:competition.signature(raceAssists),damageMode:runDamage,
      difficulty:racers.length?difficulty:null,tire:player.vehicle.build.tire,
      cars:recordCars.map((car,i)=>({name:driverName(car.id),vehicle:structuredClone(i===0?player.vehicle:competition.opponentVehicle(i-1)),
        spec:car.spec,tire:i===0?player.vehicle.build.tire:course.tire}))
    });
    replayEventPending=false;replayRoadDrag=false;replayOffRoad=false;replayPhase='';
    captureRace(true);
  }
  function raceEvent(type,label,driver=0){
    if(!recorder)return;
    recorder.mark(elapsed,type,label,driver);
    replayEventPending=true;
  }
  function captureRace(force=false){
    if(!recorder?.due(elapsed,force||replayEventPending))return;
    recorder.sample({t:elapsed,day:dayMode,penalty,checkpoint:player.nextGate,weather:weatherNow,
      road:roadState,recovery,cars:recordCars,highBeam:options.highBeam},force||replayEventPending);
    replayEventPending=false;
  }
  function completeRecording(status,place,personalBest=false){
    if(!recorder)return null;
    captureRace(true);
    const gaps=racers.flatMap(car=>{
      const latest=gapAt(player,car,true);
      return latest?[{...latest,name:driverName(car.id)}]:[];
    });
    const take=recorder.end({status,place,personalBest:Boolean(personalBest),laps:lapTimes.slice(),sectors:completedSectors.map(lap=>lap.slice()),
      health:player.health,damage:{...player.damage},gaps,penalty});
    recorder=null;recordCars=[];
    if(take){
      latestReplay=take;
      // The previous write reported its own failure below; the chain only waits for it.
      latestWrite=latestWrite.catch(()=>{}).then(()=>replaySystem.put(take,false)).catch(error=>{
        libraryMessage=error.message+' The latest replay remains available in memory.';
      });
    }
    return take;
  }
  function recordReplayActions(record){
    if(!record.replayId)return '<small>No replay recorded for this race.</small>';
    const id=record.replayId;
    if(!/^[a-z0-9-]{8,64}$/i.test(id))return '<small>Replay unavailable on this device.</small>';
    if(id!==latestReplay?.id&&!libraryItems.some(entry=>entry.id===id&&entry.version===1)){
      return '<small>Replay unavailable on this device.</small>';
    }
    return '<span>'+button('watch-'+id,'Replay')+button('telemetry-'+id,'Telemetry')+'</span>';
  }
  function comparableLap(record){
    const key=record?.meta;
    if(!key)return null;
    const times=records.filter(row=>row.replayId!==record.id&&row.track===key.track&&row.mode===key.mode&&
      row.vehicle===key.vehicle&&row.weather===key.weatherIndex&&row.day===key.day&&row.tire===key.tire&&
      row.damageMode===key.damageMode&&row.difficulty===key.difficulty&&row.assists===key.assists&&
      row.physics===PHYSICS_VERSION&&(!row.status||row.status==='Finished')).flatMap(row=>row.times);
    return times.length?Math.min(...times):null;
  }
  async function loadReplayCatalogue(){
    await latestWrite;
    try{libraryItems=await replaySystem.list();}
    catch(error){libraryMessage||=error.message;}
  }
  async function openLibrary(message=''){
    if(message)libraryMessage=message;
    const origin=screen;
    await loadReplayCatalogue();
    if(screen===origin)show('library');
  }
  async function saveLatestReplay(){
    try{
      const item=latestReplay??await replaySystem.get('latest');
      if(!item)throw Error('Finish a race or leave a running race to record a replay.');
      await replaySystem.put(item,true,item.meta.label);
      await openLibrary('Replay saved.');
    }catch(error){await openLibrary(error.message);}
  }
  function setupStudio(){
    outsideStudio=screen;
    studioFrame=null;studioShot=null;
    ui.start.classList.remove('active');ui.hud.classList.remove('active');ui.mobile.classList.remove('active');
    updateRecoveryPanel(null);voice.stop();
    audio.silence();
    cameraVeil.style.opacity=0;
    document.documentElement.classList.add('studio-active');
  }
  function openReplay(record){
    studioCourse=trackData.courses.find(item=>item.id===record.meta.track);
    if(!studioCourse){openLibrary('This replay uses an unavailable course.');return;}
    setupStudio();
    if(studioCourse!==course)scene3D?.loadCourse(studioCourse);
    studio.beginReplay(record,Boolean(scene3D),Boolean(scene3D?.photoDepth),{track:studioCourse.name});
  }
  function openPhoto(){
    if(!studio.active){
      if(state!=='paused')return;
      studioCourse=course;
      setupStudio();
    }
    studio.beginPhoto(Boolean(scene3D),Boolean(scene3D?.photoDepth));
  }
  function leaveStudio(){
    if(!studio.close())return;
    if(studioCourse!==course)scene3D?.loadCourse(course);
    studioCourse=null;studioFrame=null;studioShot=null;
    canvas.style.filter='';
    document.documentElement.classList.remove('studio-active');
    overlayReady=false;pacing.reset();last=performance.now();
    show(outsideStudio||'pause');
  }
  function raceMapFrame(data){
    ctx.clearRect(0,0,W,H);
    ctx.fillStyle='#122735';ctx.fillRect(0,0,W,H);
    const zoom=Math.min(W*.90/120,H*.74/84);
    const X=x=>W/2+(x-60)*zoom,Y=y=>H*.42+(y-42)*zoom;
    ctx.lineWidth=Math.max(3,zoom*.75);ctx.strokeStyle='#afd4e7';
    ctx.beginPath();
    studioCourse.rows.forEach((point,i)=>{
      if(i%3)return;
      const [x,y]=studioCourse.mapPoint(point);
      i?ctx.lineTo(X(x),Y(y)):ctx.moveTo(X(x),Y(y));
    });ctx.closePath();ctx.stroke();
    for(const car of data.cars){
      const [x,y]=studioCourse.mapPoint(studioCourse.center(car.distance));
      ctx.save();ctx.translate(X(x),Y(y));ctx.rotate(studioCourse.heading(car.distance)+car.yaw*Math.PI/180);
      ctx.fillStyle=car===studioFrame.player?'#dcff44':car.vehicle.build.paint;
      ctx.fillRect(-4,-6,8,12);ctx.restore();
    }
  }
  function renderedStudioFrame(packet,scale){
    const data=packet.frame,target=data?.cars[packet.target]??player;
    const actors=data?data.cars.filter(car=>car!==target):racers;
    const conditions=data?.weather??weatherNow;
    const recorded=data?studio.replay.meta:null;
    const raceClock=data?.time??elapsed;
    const shifted=studioFrame?.player!==target||Math.abs((studioFrame?.elapsed??0)-raceClock)>340;
    const frameLoss=studioFrame?.studio?.view!==packet.view;
    studioFrame={
      options:data?{...options,highBeam:data.highBeam}:options,now:data?50000+data.time:packet.now,renderScale:1,day:trackData.daylight[data?.day??dayMode],
      conditions,state:'racing',player:target,racers:actors,recovery:data?data.recovery:recovery,
      roadState:data?.road??roadState,testActive:recorded?recorded.testActive:testActive,
      testSurface:recorded?.testSurface??testSurface,width:W,height:H,elapsed:raceClock,
      dt:packet.rolling?Math.min(.08,Math.max(0,(raceClock-(studioFrame?.elapsed??raceClock))/1000)):.0167,
      motion:packet.rolling&&!reducedMotion(),camera:{mode:'chase',x:0,y:0,recoveryView:true},studio:packet,
      steering:target.steer,shake:0,cameraCut:shifted||frameLoss&&!packet.rolling,captureScale:scale
    };
    const active=scene3D?.render(studioFrame)??false;
    sceneCanvas.hidden=!active;
    ctx.clearRect(0,0,W,H);
    if(!active){
      if(data)raceMapFrame(data);
      else render(0,'chase');
      const rig=packet.rig;
      canvas.style.filter=packet.mode==='photo'?
        'brightness('+2**rig.exposure+') contrast('+rig.contrast+') '+(['','sepia(.16) hue-rotate(164deg)','sepia(.38)','grayscale(1)'][rig.tone]):'';
    }else canvas.style.filter='';
    if(packet.mode==='photo'&&packet.rig.hud)photoHUD(ctx,W,H,target,raceClock+(data?.penalty??penalty));
    return active;
  }
  function photoHUD(context,width,height,target,time){
    const size=Math.max(13,height*.028);
    context.fillStyle='#081724dd';context.fillRect(width*.036,height*.82,width*.31,size*2.85);
    context.fillStyle='#eff8ff';context.font='800 '+size+'px system-ui';
    context.fillText(Math.round(Math.abs(target.speed))+' KM/H · '+studioUI.clock(time),width*.05,height*.82+size*1.16);
    context.font='600 '+size*.59+'px system-ui';
    context.fillText(studioCourse.name.toUpperCase()+' · LAP '+(target.lap||1),width*.05,height*.82+size*2.17);
  }
  function renderStudio(now,dt){
    const packet=studio.tick(now,dt,elapsed,studioCourse);
    if(packet){studioShot=packet;renderedStudioFrame(packet);}
  }
  function downloadPhoto(){
    if(!studio.photo)return;
    const latest=studio.tick(performance.now(),0,elapsed,studioCourse)??studioShot;
    const filename='timberline-'+studioCourse.id+'-'+Math.round(latest?.frame?.time??elapsed)+'.png';
    if(!latest){studio.status('Wait for the photo view to render.');return;}
    const scale=Math.min(2.4,Math.max(1,1920/W),3840/W,2160/H);
    const active=renderedStudioFrame(latest,scale);
    const output=document.createElement('canvas');
    output.width=Math.round(W*scale);output.height=Math.round(H*scale);
    const brush=output.getContext('2d');
    if(!active)brush.filter=canvas.style.filter||'none';
    brush.drawImage(active?sceneCanvas:canvas,0,0,output.width,output.height);
    brush.filter='none';
    if(active&&latest.rig.hud)photoHUD(brush,output.width,output.height,studioFrame.player,studioFrame.elapsed+(latest.frame?.penalty??penalty));
    output.toBlob(blob=>{
      if(!blob){studio.status('The browser could not encode this PNG.');return;}
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download=filename;
      link.click();setTimeout(()=>URL.revokeObjectURL(url),8000);
      studio.status(output.width+' × '+output.height+' PNG downloaded.');
    },'image/png');
    studio.setDirty();
  }
  // Continue, Restart and Watch replay up front; the rest under "More".
  function resultsPage(){
    const more=[];
    let next,restart='';
    if(mode==='career'){
      const nextRound=careerEvent===5&&career.rounds.length>careerRound&&career.rounds.length<5;
      next=nextRound?button('career-race-5','Next round','primary'):button('career','Continue','primary');
      if(nextRound)more.push(button('career','Back to Career'));
      more.push(button('career-service','Rally Service'),button('home','Main Menu'));
    }else if(mode==='championship'){
      next=series?.rounds.length<5?button('series-next','Next Race','primary'):button('series-screen','Championship standings','primary');
      if(series?.rounds.length<5)more.push(button('service','Rally Service'));
      more.push(button('home','Main Menu'));
    }else{
      next=button('home','Continue','primary');
      restart=button('race','Restart');
      if(!dailyRun)more.push(button('setup','Change Setup'));
    }
    if(latestReplay)more.unshift(button('telemetry-latest','Race Telemetry'),button('save-replay','Save Replay'));
    const daily=dailyResult?'<p class="daily-note">Daily challenge · '+(dailyResult.best?(dailyResult.previous?'New best, '+formatTime(dailyRun&&dailyStore.days[dailyRun.id]?.best)+' (was '+formatTime(dailyResult.previous)+')':'First time today · '+formatTime(dailyStore.days[dailyRun?.id]?.best)):'Today\'s best stays '+formatTime(dailyResult.previous))+'</p>':'';
    return result+daily+(more.length?'<div class="result-more" id="result-more" role="group" aria-label="More actions" hidden>'+more.join('')+'</div>':'')+
      '<div class="result-actions">'+next+restart+(latestReplay?button('watch-latest','Watch Replay'):'')+
      (more.length?'<button type="button" data-go="result-more" aria-expanded="false" aria-controls="result-more">More</button>':'')+'</div>';
  }
  function saveTrial(time){
    if(!lapValid||ghostSamples.length<3)return;
    const key=ghostKey();
    if(!ghost||legacyGhost||time<ghost.time){
      const sample=[time,TRACK_LENGTH,player.x,player.yaw];
      if(ghostSamples.at(-1)[0]<time)ghostSamples.push(sample);
      const item={key,time,samples:ghostSamples};
      const previous=ghostStore.laps.filter(lap=>lap.key!==key);
      ghostStore.laps=[item,...previous.filter(lap=>lap.key.startsWith(PHYSICS_VERSION+'/')).slice(0,11),
        ...previous.filter(lap=>!lap.key.startsWith(PHYSICS_VERSION+'/'))];
      save('ghosts',ghostStore);
    }
  }
  function sampleTrial(){
    if(mode!=='trial'||!lapValid||player.crashed)return;
    const time=elapsed-lapStarted;
    if(ghostSamples.length>=2998)ghostSamples=ghostSamples.filter((_,index)=>index%2===0);
    // The ghost timeline is kept monotonic in both time and progress.
    if(time-(ghostSamples.at(-1)?.[0]??-100)>=100&&player.distance>=ghostPeak){
      ghostPeak=player.distance;
      ghostSamples.push([time,player.distance,player.x,player.yaw]);
    }
  }
  function assistTarget(distance,speed){
    const step=TRACK_LENGTH/240;
    const index=competition.wrap(Math.floor(distance/step),240);
    const next=competition.wrap(index+Math.ceil(speed/3.6*.32*course.ratio/step),240);
    const here=Math.min(playerPace[index]??Infinity,playerPace[next]??Infinity)*Math.sqrt(weatherNow.grip);
    return here;
  }
  function updateGuidance(){
    if(!raceAssists.line){guidance=[];return;}
    if(elapsed<guideAt)return;
    guideAt=elapsed+105;
    guidance=[];
    for(let meters=5;meters<=108;meters+=4){
      const d=player.distance+meters*course.ratio;
      const target=assistTarget(d,Math.abs(player.speed));
      const pace=Math.sqrt((target/3.6)**2+2*3.4*meters)*3.6;
      const speed=Math.abs(player.speed);
      guidance.push({d,lane:competition.line(course,d),color:speed>pace+7?'#f65251':speed>pace-14?'#ffe16a':'#70ed80'});
    }
  }
  let raceAssists={...assistance};
  let hudAt=0,warning='',warningEnd=0;
  let renderScale=1, lastMenuFrame=-Infinity;
  const icons={
    setup:'M4 22V3m0 1c6-4 10 4 16 0v11c-6 4-10-4-16 0M9 3v11m6-9v11M4 9c6-4 10 4 16 0',
    settings:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10M8 4h4v4H8zM14 10h4v4h-4zM7 16h4v4H7z',
    help:'M2 5q5-2 10 1 5-3 10-1v15q-5-2-10 0-5-2-10 0zM12 6v14',
    records:'M7 3h10v6a5 5 0 0 1-10 0zM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 2v6m-5 1h10',
    credits:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm3 6.5a3.5 3.5 0 1 0 0 5'
  };
  const button=(id,label,kind='')=>`<button data-go="${id}" class="${kind}">${icons[id]?`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"/></svg>`:''}${label}</button>`;
  const back=()=>button('back',state==='paused'?'Back to pause':'Return to main menu','back');
  const row=(name,field)=>`<label class="row"><span>${name}</span>${field}</label>`;
  function select(name,id,choices,value){
    return row(name,`<select data-option="${id}">${choices.map((x,i)=>`<option value="${i}" ${i===value?'selected':''}>${x}</option>`).join('')}</select>`);
  }
  const range=(name,k,min=0,max=100)=>row(name,`<span><input data-range="${k}" type="range" min="${min}" max="${max}" step="5" value="${options[k]}"><output>${options[k]}%</output></span>`);
  const toggle=(name,k)=>row(name,`<input type="checkbox" data-toggle="${k}" ${options[k]?'checked':''}>`);
  function controls(edit){
    return Object.entries(actions).map(([k,name],i)=>row(name,`<span>${['↑','↓','←','→'][i]||''} ${edit?button('key-'+k,capture===k?'Press key':keyName(binds[k])):`<kbd>${keyName(binds[k])}</kbd>`}</span>`)).join('');
  }
  const supportedViews=()=>scene3D?viewModes:canvasViews;
  const fullscreenButton=()=>document.fullscreenEnabled?button('fullscreen',document.fullscreenElement?'Exit fullscreen':'Fullscreen','small'):'';
  function settings(){
    const preset=presets.findIndex(p=>Object.keys(p).every(k=>p[k]===options[k]));
    const fields={
      'Co-driver':()=>toggle('Spoken calls','notesVoice')+range('Voice volume','notesVolume')+
        select('Call timing','notesTiming',['Early','Normal','Late'],options.notesTiming)+
        select('Call detail','notesDetail',['Simple','Detailed'],options.notesDetail)+
        toggle('Visual pace notes','notesVisual')+toggle('Cockpit co-driver','notesModel')+
        select('Voice','notesVoiceId',['System default',...voice.voices().map(item=>item.name.replace(/[<>&]/g,''))],options.notesVoiceId),
      Graphics:()=>select('Overall quality','quality',qualityNames,preset)+select('Render resolution','res',resolutions.slice(0,qualityNames.length).map(n=>n+'%'),resolutions.indexOf(options.res))+
        (scene3D?select('Vehicle shadows','shadow',['Off','Soft','Layered'],options.shadow)+select('Environment detail','world',labels,options.world)+select('Opponent detail','detail',labels,options.detail):'')+
        select('Snow particles','snow',labels,options.snow)+toggle('Adaptive render resolution','adaptive')+
        (scene3D?.ready?select('Shadow map resolution','shadowMap',['512 px','1024 px','2048 px'],options.shadowMap)+
          range('Motion blur strength','blurStrength')+FX_EFFECTS.map(item=>toggle(item.name,effectName(item.id))).join(''):
          '<p>Simplified Canvas renderer active. WebGL graphics controls require an available WebGL context.</p>')+
        toggle('Camera shake','shake')+toggle('Performance overlay','fps')+fullscreenButton(),
      Audio:()=>range('Master volume','master')+range('Engine','engine')+range('Rival engines','rivals')+range('Interior sound','interior')+range('Sound effects','sfx')+range('Wind','wind')+range('Trackside ambience','ambience')+toggle('Mute','mute'),
      Gameplay:()=>select('Damage','damage',damageModel.modes,options.damage)+
        select('Windshield wipers','wipers',['Off','Automatic','Manual'],options.wipers)+toggle('Condensed tow camera','fastTow')+
        button('assists-screen','Driving assists','small')+select('Handling preset','handling',['Arcade','Balanced','Simulation'],options.handling)+range('Steering sensitivity','steer',50,150)+select('Camera preference','view',supportedViews().map(k=>viewNames[k]),Math.max(0,supportedViews().indexOf(camera.mode)))+
        (scene3D?select('Chase camera distance','chaseDistance',['Near','Normal','Far'],options.chaseDistance)+range('Look sensitivity','look',50,150)+range('Return to centre speed','lookReturn',50,200):'')+range('HUD scale','hud',75,125)+select('Speed unit','units',['KM/H','MPH'],Number(options.units==='MPH')),
      Controls:()=>'<h3>Keyboard</h3>'+controls(true)+button('reset','Reset keyboard','small')+
        '<h3>Controller</h3><p>Press a button on a compatible controller to wake it. Bindings swap when an assigned button is chosen.</p>'+
        range('Left-stick dead zone','padDead',0,45)+range('Controller steering','padSteer',50,150)+toggle('Vibration','vibration')+
        Object.entries(padBindings).map(([key,index])=>select(actions[key],'pad-map-'+key,inputRules.labels,index)).join('')+
        button('pad-defaults','Reset controller','small')+
        '<h3>Touch controls</h3>'+select('Show touch controls','touchMode',['Automatic','Always','Off'],options.touchMode)+
        toggle('Virtual steering wheel','touchWheel')+range('Button size','touchSize',70,145)+range('Button opacity','touchOpacity',35,100)+
        range('Touch steering sensitivity','touchSensitivity',50,150),
      Accessibility:()=>range('HUD scale','hud',75,125)+toggle('High-contrast HUD','highContrast')+
        toggle('Colorblind-friendly indicators','colorSafe')+toggle('Reduced motion','reduced')+
        toggle('Camera shake','shake')+range('Camera shake strength','shakeStrength')+
        range('Menu text size','textSize',85,135)+select('Speed unit','units',['KM/H','MPH'],Number(options.units==='MPH')),
      'Save Data':()=>'<p>Download your local career, settings, garage, ghost laps and records. Importing a backup replaces only the categories included in that file.</p>'+
        (storage.status()?'<p>'+storage.status()+'</p>':'')+button('export-save','Download backup','primary')+
        (state==='menu'?'<label class="save-file">Choose a backup to import <input id="save-import" type="file" accept=".json,application/json"></label>':'<p>Return to the main menu to import a backup.</p>')
    };
    return '<nav role="tablist" aria-label="Settings sections">'+settingTabs.map(name=>
      '<button type="button" role="tab" data-go="tab-'+name+'" aria-selected="'+(name===tab)+
      '" class="'+(name===tab?'selected':'')+'">'+name+'</button>').join('')+'</nav>'+
      '<div class="settings-fields" role="tabpanel" aria-label="'+tab+'">'+fields[tab]()+'</div>'+
      '<div role="status" id="message"></div><footer>'+button('back','Back','primary')+button('defaults','Restore defaults')+'</footer>';

  }
  const garage = rallyGarage;
  let garageSave = garage.validate(read('garage',null));
  let garageTab = 'fleet', garageFrom = 'home';
  const orbit = {yaw:.67, zoom:7.3};
  const build = () => garageSave.builds[garageSave.selected];
  const upgrade = () => garageSave.upgrades[garageSave.selected];
  const chosen = () => garage.effectiveSpec(garageSave.selected, upgrade());
  // Text that comes from saves, backups or replays is escaped before it becomes part of a page.
  const text=rallyReplay.escape;
  function vehicleLabel(index,number){
    const model = garage.cars[index] || garage.cars[0];
    return model.name+' #'+(garage.number(number)?number:model.number);
  }
  function installVehicle(){
    if(mode==='career'){
      const index=career.selected, spec=careerRules.spec(career);
      player.vehicle={index,build:{...career.builds[index],tire:spec.tire,number:String(career.profile.number).padStart(2,'0')},rimColor:spec.rimColor};
      player.spec=spec;
      player.tire=garage.tires[spec.tire];
      return;
    }
    const spec = chosen();
    player.vehicle = {index:garageSave.selected,build:{...build()},rimColor:spec.rimColor};
    player.spec = spec;
    player.tire = garage.tires[build().tire];
  }
  function saveGarage(){
    save('garage',garageSave);
    installVehicle();
  }
  function garagePage(){
    const spec=chosen(),config=build(),up=upgrade();
    const tabs='<nav aria-label="Garage sections">'+button('garage-fleet','Vehicles',garageTab==='fleet'?'selected':'')+
      button('garage-upgrades','Upgrades',garageTab==='upgrades'?'selected':'')+
      button('garage-custom','Customize',garageTab==='custom'?'selected':'')+'</nav>';
    const selectField=(name,key,choices)=>select(name,'garage-'+key,choices,config[key]);
    const upgradeField=(name,key,choices)=>select(name,'upgrade-'+key,choices,up[key]);
    const paintNames=['Arctic White','Midnight Black','Glacier Blue','Racing Red','Forest Green','Electric Lime','Custom color'];
    const picker=(name,key)=>row(name,`<input type="color" data-garage-color="${key}" value="${config[key]}">`);
    const upgrades=()=>upgradeField('Engine','engine',garage.upgradeFields.engine)+
      selectField('Tires','tire',garage.fields.tire)+
      upgradeField('Brakes','brakes',garage.upgradeFields.brakes)+
      upgradeField('Suspension','suspension',garage.upgradeFields.suspension)+
      upgradeField('Exhaust','exhaust',garage.upgradeFields.exhaust)+
      '<p class="garage-test">Live measured performance with current upgrades and tires:</p><dl class="garage-stats">'+
      garage.stats(garageSave.selected,config.tire,up).map(([label,value,ratio])=>`<div><dt>${label}</dt><dd>${value}</dd><meter aria-hidden="true" max="1" value="${Math.min(1,ratio)}"></meter></div>`).join('')+'</dl>';
    const customization=()=>select('Paint preset','garage-paint',paintNames,garage.paint.indexOf(config.paint)<0?6:garage.paint.indexOf(config.paint))+
      picker('Body color','paint')+picker('Accent color','accent')+
      selectField('Livery','livery',garage.fields.livery)+selectField('Wheel style','wheels',garage.fields.wheels)+
      upgradeField('Rim finish','rimFinish',garage.upgradeFields.rimFinish)+
      row('Racing number','<input id="race-number" inputmode="numeric" pattern="[0-9]{1,2}" maxlength="2" value="'+config.number+'">')+
      selectField('Spoiler','spoiler',garage.fields.spoiler)+selectField('Roof','roof',garage.fields.roof)+
      button('garage-confirm','Reset this vehicle','small');
    const fleet=()=>`<div class="vehicle-cards" aria-label="Vehicles">${garage.cars.map((item,index)=>
      `<button class="${garageSave.selected===index?'selected':''}" data-go="vehicle-${index}" aria-pressed="${garageSave.selected===index}" style="--paint:${garageSave.builds[index].paint}"><i></i><span>${item.name}<small>#${garageSave.builds[index].number}</small></span></button>`).join('')}</div>`+
      `<p class="car-description">${spec.description}</p>`+
      selectField('Tires','tire',garage.fields.tire)+`<p class="tire-note">${garage.tires[config.tire].note}</p>`+
      '<p class="garage-test">Compacted snow unless marked off-road. Flat course, selected tires, assists off.</p><dl class="garage-stats">'+garage.stats(garageSave.selected,config.tire,up).map(([label,value,ratio])=>`<div><dt>${label}</dt><dd>${value}</dd><meter aria-hidden="true" max="1" value="${Math.min(1,ratio)}"></meter></div>`).join('')+'</dl>';
    return tabs+(garageTab==='fleet'?fleet():garageTab==='upgrades'?upgrades():customization())+button('vehicle-test','Vehicle Test','small')+
      button('test-settings','Test Conditions','small')+button('service','Rally Service','small')+button('garage-exit',garageFrom==='setup'?'Back to Quick Race':'Main Menu','primary')+
      '<div class="orbit-zone" aria-hidden="true"></div><div class="orbit-controls">'+
      button('orbit-left','Rotate left','small')+button('orbit-right','Rotate right','small')+
      button('orbit-in','Zoom in','small')+button('orbit-out','Zoom out','small')+'</div>'+
      (sceneActive?'<p class="orbit-help">Drag to rotate · Scroll to zoom</p>':'<p class="orbit-help">Canvas preview · WebGL workshop unavailable</p>');
  }
  function zoomGarage(amount){
    orbit.zoom = Math.max(4.35,Math.min(8.45,orbit.zoom+amount));
  }
  let orbitDrag = null;
  ui.start.addEventListener('pointerdown',event=>{
    if(screen==='title'){event.preventDefault();leaveTitle();return;}
    if(screen!=='garage'||!event.target.matches('.orbit-zone'))return;
    orbitDrag={id:event.pointerId,x:event.clientX};
    ui.start.setPointerCapture(event.pointerId);
  });
  ui.start.addEventListener('pointermove',event=>{
    if(screen!=='garage'||orbitDrag?.id!==event.pointerId)return;
    orbit.yaw+=(event.clientX-orbitDrag.x)*.012;
    orbitDrag.x=event.clientX;
  });
  ui.start.addEventListener('lostpointercapture',()=>{orbitDrag=null;});
  ui.start.addEventListener('wheel',event=>{
    if(screen!=='garage'||!event.target.matches('.orbit-zone'))return;
    event.preventDefault();
    zoomGarage(Math.sign(event.deltaY)*.42);
  },{passive:false});

  const timeLabels=trackData.daylight.map(item=>item.name);
  const weatherLabels=trackData.weather.map(item=>item.name);
  function courseCard(item,index){
    return `<button class="course-card ${item===course?'selected':''}" style="--course-preview:url(${new URL('assets/track-'+item.id+'.jpg',document.baseURI).href})" data-go="track-${index}" aria-pressed="${item===course}">
      <svg aria-hidden="true" viewBox="0 0 120 84"><path d="${item.mapPath}"/></svg>
      <span>${item.name}<small>${(item.meters/1000).toFixed(2)} km · ${item.difficulty}</small></span>
    </button>`;
  }
  function raceSetup(){
    const laps=records.filter(r=>r.physics===PHYSICS_VERSION&&r.damageMode===options.damage&&r.track===course.id&&r.mode===mode&&
      r.vehicle===garageSave.selected&&r.tire===build().tire&&r.weather===weatherMode&&r.day===dayMode&&
      r.assists===assistKey()&&(mode==='trial'||r.difficulty===difficulty)).flatMap(r=>r.times);
    const profile=course.rows.map(point=>point[1]),low=Math.min(...profile),high=Math.max(...profile);
    const elevation=profile.filter((_,i)=>i%5===0).map((height,i)=>
      (i/(Math.ceil(profile.length/5)-1)*160).toFixed(1)+','+(38-(height-low)/Math.max(1,high-low)*31).toFixed(1)).join(' ');
    const counts={};
    for(let i=0;i<300;i++){const type=course.surface(i*course.length/300,0);counts[type]=(counts[type]??0)+1;}
    const split=Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([type,n])=>trackData.surfaces[type]+' '+Math.round(n/3)+'%').join(' · ');
    const corners=Object.entries(course.turns.reduce((out,turn)=>(out[turn.severity]=(out[turn.severity]??0)+1,out),{}))
      .map(([name,n])=>n+' '+name.toLowerCase()).join(' · ');
    const description=`<div class="course-description"><h3>${course.name}</h3><p>${course.terrain}</p>
      <dl><div><dt>Route</dt><dd>${(course.meters/1000).toFixed(2)} km · ${course.difficulty}</dd></div>
      <div><dt>Road, sampled at the centre</dt><dd>${split}</dd></div>
      <div><dt>Major corners</dt><dd>${corners}</dd></div>
      <div><dt>Expected conditions</dt><dd>${weatherLabels[weatherMode]} · ${timeLabels[dayMode]}</dd></div>
      <div><dt>Recommended</dt><dd>${garage.tires[course.tire].name}</dd></div>
      ${laps.length?`<div><dt>Matching best</dt><dd>${formatTime(Math.min(...laps))}</dd></div>`:''}</dl>
      <figure class="elevation-profile"><svg viewBox="0 0 160 42" role="img" aria-label="Track elevation profile">
        <polyline points="${elevation}" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>
        <figcaption>Elevation · ${Math.round(low)}–${Math.round(high)} m</figcaption></figure></div>`;
    const solo=mode==='trial'||mode==='practice';
    const gridLabels=['Random',...Array.from({length:opponents+1},(_,i)=>'P'+(i+1))];
    return `<div class="courses" aria-label="Courses">${trackData.courses.map(courseCard).join('')}</div>${description}
      <div class="race-options">
      ${mode==='quick'?select('Laps','laps',[1,3,5],[1,3,5].indexOf(TOTAL_LAPS)):''}
      ${solo?'':select('Opponents','opponents',[1,2,3,4,5],opponents-1)}
      ${solo?'':select('Difficulty','difficulty',competition.levels.map(level=>level.name),difficulty)}
      ${mode==='quick'?select('Starting grid','grid',gridLabels,grid===-1?0:grid===null?opponents+1:Math.min(opponents,grid)+1):''}
      ${select('Weather','weather',weatherLabels,weatherMode)}
      ${select('Time of day','day',timeLabels,dayMode)}</div>
      <p>${vehicleLabel(garageSave.selected,build().number)} · ${garage.tires[build().tire].name}</p>
      <footer>${button('race',mode==='practice'?'Start Practice':'Start Race','primary')+(mode==='practice'?button('vehicle-test','Vehicle Test')+button('test-settings','Test Conditions'):'')+
        button('garage','Change vehicle')+button('assists-screen','Driving assists')+button('modes','Modes')}</footer>`;
  }
  function selectTrack(index){
    const next=trackData.courses[index];
    if(!next||next===course)return;
    course=next;
    roadSeed=weatherSystem.seedFor(course.id);
    TRACK_LENGTH=course.length;
    GATE_SPACING=TRACK_LENGTH/GATES_PER_LAP;
    weatherMode=course.weather;
    dayMode=course.day;
    scene3D?.loadCourse(course);
    syncEnvironment();
    resetRace();
  }
  function syncEnvironment(){
    const day=trackData.daylight[dayMode];
    sceneCanvas.style.background=`linear-gradient(175deg,${day.sky[0]},${day.sky[1]} 56%,${day.sky[2]})`;
    mapTrack.setAttribute('d',course.mapPath);
    $('#track-name').textContent=course.name;
    overlayReady=false;
  }
  function changeWeather(){
    const time=elapsed||0;
    const base=trackData.conditions(weatherMode,time,weatherBlend,roadSeed);
    Object.assign(raceWeather,base);
    roadState.advance(base,time);
    raceWeather.cover=Math.min(.94,base.cover*.82+roadState.cover*.32);
    return raceWeather;
  }
  function modeScreen(){
    const today=dailyToday(),best=dailyStore.days[today.id]?.best;
    const extra=[['academy','Driving Academy','Seven short lessons, from the first corner to a damaged car.'],
      ['daily','Daily challenge',dailyLabel(today)+(best?' · Today\'s best '+formatTime(best):'')]];
    return '<div class="mode-list">'+[...competition.modes.map(([id,title,description])=>['mode-'+id,title,description]),...extra].map(([id,title,description])=>
      `<button data-go="${id}"><strong>${title}</strong><span>${description}</span></button>`).join('')+'</div>'+back();
  }
  // The same track, car and conditions for everyone today.
  const dailyToday=()=>dailyRules.forDate(new Date(),{tracks:trackData.courses.length,cars:garage.cars.length,weathers:5,times:trackData.daylight.length});
  const dailyLabel=today=>trackData.courses[today.track].name+' · '+garage.cars[today.car].name+' · '+weatherLabels[today.weather]+' · '+timeLabels[today.day];
  function startDaily(){
    const today=dailyToday();
    dailyRun={...today,car:today.car,previousCar:garageSave.selected};dailyResult=null;
    mode='trial';garageSave.selected=today.car;selectTrack(today.track);
    weatherMode=today.weather;dayMode=today.day;syncEnvironment();
    startRace();
  }
  function endDaily(){
    if(!dailyRun)return;
    garageSave.selected=dailyRun.previousCar;dailyRun=null;
    setupSavedRace();
  }
  // What "Continue" picks up: a career, a championship, or the kind of race driven last.
  function continueTarget(){
    if(storage.writable()&&career.attempt>0){
      const next=careerRules.events.find((event,i)=>!career.scores[i].completed);
      return {go:'career',title:'Career',detail:(career.profile.name)+' · '+(next?next.name:'Every event complete')};
    }
    if(series&&series.rounds.length<5)return {go:'mode-championship',title:'Championship',detail:'Round '+(series.rounds.length+1)+' of 5 · '+trackData.courses[series.rounds.length].name};
    return {go:'setup',title:records.length?'Quick Race':'First race',detail:course.name+' · '+TOTAL_LAPS+(TOTAL_LAPS===1?' lap':' laps')};
  }
  function homePage(){
    const next=continueTarget(),today=dailyToday(),best=dailyStore.days[today.id]?.best;
    const conditions=weatherLabels[weatherMode]+' · '+timeLabels[dayMode];
    const car=garage.cars[garageSave.selected];
    return `<div class="brand"><h1>TIMBER<span>LINE</span></h1><div class="series"><i></i>Snow Rally</div></div>
      <div class="home-main">
        <button data-go="setup" class="race">Race<span>${text(course.name)} · ${TOTAL_LAPS} ${TOTAL_LAPS===1?'lap':'laps'}</span></button>
        <div class="home-row">${button('career','Career')+button('modes','Modes')+button('garage','Garage')}</div>
        <div class="home-cards">
          <button data-go="continue" class="card" data-card="continue"><small>Continue</small><strong>${text(next.title)}</strong><span>${text(next.detail)}</span></button>
          <button data-go="daily" class="card" data-card="daily"><small>Daily challenge</small><strong>${trackData.courses[today.track].name}</strong>
            <span>${garage.cars[today.car].name} · ${weatherLabels[today.weather]}${best?' · Best '+formatTime(best):''}</span></button>
        </div>
      </div>
      <section class="home-car" aria-label="Selected car">
        <button data-go="car-prev" class="arrow" aria-label="Previous car">‹</button>
        <div><small>#${text(build().number)} · ${car.description}</small><strong>${car.name}</strong><span>${course.name} · ${conditions}</span></div>
        <button data-go="car-next" class="arrow" aria-label="Next car">›</button>
      </section>
      <nav class="corner" aria-label="More">${[['settings','Settings'],['help','How to Play'],['records','Records'],['credits','Credits']].map(([id,label])=>
        `<button data-go="${id}" class="icon" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[id]}"/></svg></button>`).join('')}</nav>
      <div class="edition">Early access &nbsp;/&nbsp; Build 20</div>
      ${scene3D?.ready?'':'<p class="renderer-note">Simplified Canvas renderer active · WebGL unavailable</p>'}`;
  }
  function creditsPage(){
    return `<div class="credits">
      <p>Timberline is made with its own engine, physics, cars, tracks and sounds.</p>
      <h3>Sound</h3><p>One engine loop is "21_6500_4062.wav" by Chippy569 (Freesound 162522), CC0 1.0. Every other sound is made by the game's code.</p>
      <h3>Fonts</h3><p>Barlow Condensed and Inter, both under the SIL Open Font License.</p>
      <h3>Cars, tracks and pictures</h3><p>Designed in the game's own code. No real car, brand or logo is used.</p>
      <p>The full list, with licences, is in assets/CREDITS.md.</p></div>`+back();
  }
  function championshipScreen(){
    const round=series?.rounds.length??0;
    const complete=round===5;
    const table=series?competition.table(series):[];
    const winner=table[0];
    const labels=table.map((r,i)=>`<div class="standing"><span>${i+1} · ${driverName(r.id)}</span><b>${r.score} pts</b></div>`).join('');
    const next=complete?'<p>Champion · <strong>'+driverName(winner.id)+'</strong></p>':
      '<p>Round '+(round+1)+' / 5 · '+trackData.courses[round].name+'</p>';
    const action=series&&!complete?button('series-next',round?'Continue Championship':'Start Championship','primary'):
      select('Difficulty','series-difficulty',competition.levels.map(level=>level.name),difficulty)+button('series-new',series?'Start New Championship':'Start Championship','primary');
    return next+labels+action+(series&&!complete?button('service','Rally Service'):'')+back();
  }
  function driverName(id){
    return id===0?'You':competition.drivers[id-1]?.name??'Driver';
  }
  function assistsPage(){
    const preset=competition.presets.findIndex(value=>competition.signature(value)===assistKey());
    return select('Preset','assist-preset',['Beginner','Balanced','Simulation','Custom'],preset<0?3:preset)+
      Object.entries(competition.assistNames).map(([key,label])=>row(label,`<input type="checkbox" data-assist="${key}" ${assistance[key]?'checked':''}>`)).join('')+
      `<p>Shift up with ${keyName(binds.upshift)} and down with ${keyName(binds.downshift)}. Assists apply when a new session starts.</p>`+button('back',assistFrom==='setup'?'Back to Race Setup':'Back to Settings');
  }
  function recordsPage(){
    const filters=[
      ['track','Track',trackData.courses.map(item=>item.name),r=>trackData.courses.findIndex(item=>item.id===(r.track??'whiteout'))],
      ['vehicle','Vehicle',garage.cars.map(item=>item.name),r=>r.vehicle??0],
      ['weather','Weather',weatherLabels,r=>r.weather??-1],
      ['tire','Tires',garage.fields.tire,r=>r.tire??-1],
      ['mode','Mode',[...competition.modes.map(item=>item[1]),'Career'],r=>r.mode==='career'?competition.modes.length:competition.modes.findIndex(item=>item[0]===(r.mode??'quick'))],
      ['difficulty','Difficulty',competition.levels.map(item=>item.name),r=>r.difficulty??-1]
    ];
    const matching=records.filter(r=>filters.every(([key,,,get])=>!profileFilters[key]||get(r)===profileFilters[key]-1));
    const races=records.filter(r=>r.mode!=='trial'&&!['Eliminated','DNF','Abandoned','Invalid'].includes(r.status));
    const counts=garage.cars.map((_,index)=>races.filter(r=>(r.vehicle??0)===index).length);
    const favorite=counts.some(Boolean)?garage.cars[counts.indexOf(Math.max(...counts))].name:'—';
    const driven=driverProfile.meters;
    const fastest=driverProfile.speed;
    const stats=`<div class="profile-stats">
      <span>Completed races <b>${races.length}</b></span><span>Wins <b>${races.filter(r=>r.place===1).length}</b></span>
      <span>Podiums <b>${races.filter(r=>r.place<=3).length}</b></span><span>Favorite <b>${favorite}</b></span>
      <span>Logged distance <b>${driven?(driven/1000).toFixed(2)+' km':'—'}</b></span><span>Top speed <b>${fastest?Math.round(fastest)+' km/h':'—'}</b></span>
      </div>`;
    const entries=trackData.courses.map(item=>{
      const group=matching.filter(r=>(r.track??'whiteout')===item.id);
      if(!group.length)return '';
      const laps=group.flatMap(r=>r.times);
      return '<h3>'+item.name+'</h3>'+(laps.length?`<p>Best lap · ${formatTime(Math.min(...laps))}</p>`:'')+
        group.map(r=>`<div class="record"><strong>${formatTime(r.time)} · ${r.mode==='trial'?'Time Trial':'P'+r.place+'/'+r.field} · ${text(r.status??'Finished')} · ${r.times.length} recorded laps</strong>
          <span>${vehicleLabel(r.vehicle,r.number)} · ${r.physics===PHYSICS_VERSION?'Build 13 race rules':
            'Legacy · '+(r.physics?'Build '+String(r.physics).padStart(2,'0'):r.track?'Build 06':'Build 04–05')} · ${damageModel.modes[r.damageMode]??'Damage unrecorded'}</span>
          <small>${gearLabel(r)} · ${weatherLabels[r.weather]??'Weather unrecorded'} · ${competition.levels[r.difficulty]?.name??'Difficulty unrecorded'} · ${competition.assistLabel(r.assists)}</small>
          ${recordReplayActions(r)}
          </div>`).join('');
    }).join('');
    return button('library','Replay Library','primary')+stats+'<div class="profile-filters">'+filters.map(([key,label,choices])=>select(label,'filter-'+key,['All',...choices],profileFilters[key])).join('')+
      '</div>'+(entries||'<p>No records match these filters.</p>')+
      (championships.length?'<h3>Championship history</h3>'+championships.map(item=>{
        const table=competition.table(item);
        return `<div class="record"><strong>${driverName(table[0].id)} won · ${table[0].score} pts</strong><span>You · P${table.findIndex(row=>row.id===0)+1} · ${competition.levels[item.difficulty].name}</span></div>`;
      }).join(''):'')+back();
  }
  const gearLabel=r=>garage.fields.tire[r.tire]??'Tire unrecorded';

  let assistFrom='settings';
  function activeServiceBook(){
    return mode==='championship'&&serviceFrom!=='garage'&&series?.service?series.service:serviceBook;
  }
  function servicePage(){
    const current=activeServiceBook().cars[garageSave.selected];
    return `<div class="service-scroll"><p>${vehicleLabel(garageSave.selected,build().number)} · ${Math.round(current.health)}% structure</p>
      <p>Repairs outside Career are free and apply immediately.</p>`+
      Object.entries(careerRules.repairGroups).map(([group,keys])=>'<section><h3>'+
        ({mechanical:'Mechanical',tires:'Tires',body:'Body and glass'})[group]+'</h3>'+
        keys.map(key=>{
          const health=Math.round((1-current.condition[key])*100);
          return '<div class="career-repair-row"><span>'+damageModel.labels[key]+'</span><strong class="condition" data-condition="'+
            (health<40?'critical':health<75?'warning':'good')+'">'+Math.ceil(health)+'%</strong>'+
            (current.condition[key]>0?button('repair-'+key+'-component','Repair'):'')+'</div>';
        }).join('')+'</section>').join('')+
      '</div><footer class="service-footer">'+button('repair-mechanical','Mechanical')+button('repair-tires','Tires')+
      button('repair-body','Bodywork')+button('repair-all','Full service','primary')+
      button('back',serviceFrom==='garage'?'Back to Garage':'Back to Championship')+'</footer>';
  }
  function repairVehicle(group){
    const book=activeServiceBook();
    const current=book.cars[garageSave.selected];
    const groups={mechanical:['engine','transmission','suspension','steering','brakes'],
      tires:['tires'],body:['front','rear','right','left','glass','lampLeft','lampRight'],all:Object.keys(damageModel.labels)};
    const component=group.endsWith('-component')?group.slice(0,-10):'';
    const keys=Object.hasOwn(groups,group)?groups[group]:Object.hasOwn(damageModel.labels,component)?[component]:[];
    if(!keys.length)return;
    for(const key of keys)current.condition[key]=0;
    if(group==='body'||group==='all')current.health=100;
    if(book===serviceBook)save('service',serviceBook);
    else save('championship',series);
    show('service','repair-'+group);
  }
  function saveAbandonment(){
    const abandoned=completeRecording('Abandoned',player.rank);
    if(mode==='career'){storeCareerCondition();return;}
    if(mode==='practice')return;
    if(elapsed<1000||sessionDistance<1||player.finished)return;
    records.push({time:elapsed+penalty,times:[],place:Math.max(1,player.rank),field:racers.length+1,
      vehicle:player.vehicle.index,number:player.vehicle.build.number,track:course.id,tire:player.vehicle.build.tire,
      weather:weatherMode,day:dayMode,mode,physics:PHYSICS_VERSION,damageMode:runDamage,status:'Abandoned',replayId:abandoned?.id,
      assists:competition.signature(raceAssists),difficulty:racers.length?difficulty:null});
    save('records',records);
  }
  function storeCareerCondition(){
    career.service.cars[player.vehicle.index]={condition:damageModel.validate(player.damage),health:player.health};
    saveCareer();
  }
  function startCareer(index){
    if(!storage.writable()||!careerRules.open(career,index)||career.service.cars[career.selected].health<=0)return;
    const event=careerRules.events[index];
    if(index===5&&career.rounds.length===5)return;
    mode='career';careerEvent=index;careerRound=index===5?career.rounds.length:0;
    TOTAL_LAPS=event.laps;opponents=event.opponents;grid=null;difficulty=event.difficulty;
    selectTrack(event.tracks[careerRound]);
    weatherMode=event.weather[careerRound];dayMode=course.day;syncEnvironment();
    startRace();
  }
  function academyPage(){
    return '<p>Choose a lesson. Training progress is separate from race records and Career.</p><div class="academy-grid">'+
      academyRules.lessons.map((lesson,i)=>`<article class="career-card"><h3>${lesson.title}</h3><p>${lesson.instructions}</p>
        <p><strong>${lesson.goal}</strong></p>${button('lesson-'+i,academyProgress.done[i]?'Replay lesson':'Start lesson',i===0?'primary':'')}</article>`).join('')+
      '</div>'+button('home','Main Menu');
  }
  function academyResult(){
    const lesson=academyRules.lessons[academyRun.index];
    const next=academyRun.index+1;
    return '<h3>'+lesson.title+'</h3><p>'+lesson.goal+'</p>'+
      row('Lesson time',formatTime(academyRun.time*1000))+
      (next<academyRules.lessons.length?button('lesson-'+next,'Next lesson','primary'):'')+
      button('lesson-'+academyRun.index,'Replay lesson')+button('academy-exit','Lesson list');
  }
  function startAcademy(index){
    if(!academyRules.lessons[index])return;
    const lesson=academyRules.lessons[index];
    mode='practice';state='menu';grid=null;opponents=0;TOTAL_LAPS=1;
    selectTrack(lesson.track);
    weatherMode=0;dayMode=0;syncEnvironment();
    state='racing';resetRace();
    academyRun=academyRules.configure(index,course,GATE_SPACING);
    academyComplete=false;
    raceAssists={...competition.presets[1],stability:false,autoBrake:false,manual:index===5};
    runDamage=2;
    player.distance=academyRun.start;
    player.heading=course.heading(player.distance);
    player.x=academyRun.lane;player.health=academyRun.health;
    if(index===6){
      player.damage.engine=.38;player.damage.front=.58;
      player.damageFactors=damageModel.factors(player.damage,runDamage);
    }
    player.nextGate=academyRun.firstGate;
    ui.hud.dataset.mode='academy';ui.countdown.textContent='';
    countdown=0;last=performance.now();
    enterTrack();syncCameraControls();updateHUD();
    coach(lesson.goal);
  }
  function coach(text){
    const box=$('#academy-coach');
    box.hidden=!academyRun||Boolean(screen)||academyComplete||Boolean(recovery?.target===player)||player.crashed;
    if(box.hidden)return;
    setText(box.firstElementChild,academyRules.lessons[academyRun.index].title);
    setText(box.lastElementChild,text+' · '+deviceHint());
  }
  function exitAcademy(){
    academyRun=null;academyComplete=false;state='menu';mode='quick';
    setupSavedRace();resetRace();show('academy');
  }
  function startVehicleTest(){
    const fromGarage=screen==='garage';
    mode='practice';testActive=true;
    testSurface=null;
    if(fromGarage){
      selectTrack(2);
      weatherMode=0;dayMode=1;syncEnvironment();
    }
    startRace();
  }
  function showTestSetup(){
    const garageOrigin=screen==='garage';
    testSetup={origin:screen,track:garageOrigin?2:trackData.courses.indexOf(course),weather:garageOrigin?0:weatherMode,day:garageOrigin?1:dayMode,material:0};
    show('test-settings');
  }
  function testSetupPage(){
    return '<p>Start at the acceleration marker. Build to 100 km/h and use the successive braking boards to choose a safe stopping point. Glacier Run has the longest launch straight. A selected test surface covers the road for the session. The track’s slopes still apply.</p>'+
      select('Track','test-track',trackData.courses.map(item=>item.name),testSetup.track)+
      select('Road surface','test-material',['Natural track',...weatherSystem.materials.map(key=>trackData.surfaces[key])],testSetup.material)+
      select('Weather','test-weather',weatherLabels,testSetup.weather)+select('Time of day','test-day',timeLabels,testSetup.day)+
      button('test-start','Start controlled test','primary')+button('back','Back');
  }
  function startControlledTest(){
    if(!testSetup)return;
    testActive=true;mode='practice';testSurface=weatherSystem.materials[testSetup.material-1]??null;
    selectTrack(testSetup.track);
    weatherMode=testSetup.weather;dayMode=testSetup.day;
    syncEnvironment();startRace();
  }
  function downloadSave(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(storage.backup(),null,2)],{type:'application/json'}));
    const download=document.createElement('a');
    download.href=url;download.download='timberline-save.json';download.click();
    setTimeout(()=>URL.revokeObjectURL(url),1200);
    setText($('#message'),'Backup downloaded.');
  }
  async function prepareImport(file){
    if(!file||state!=='menu')return;
    try{
      if(file.size>15*1024*1024)throw new Error('The selected backup is too large.');
      pendingImport=JSON.parse(await file.text());
      if(screen==='settings'&&tab==='Save Data')show('import-confirm');
    }catch(error){setText($('#message'),error.message);}
  }
  function importSave(){
    if(!pendingImport||state!=='menu')return;
    const data=pendingImport;pendingImport=null;
    try{
      storage.restore(data,{career:careerRules.validate,garage:garage.validate,service:damageModel.service,
        competition:competition.preferences,ghosts:competition.ghosts,championship:competition.championship,
        academy:academyRules.progress,pad:inputRules.validate,
        records:items=>items.filter(r=>r&&Object.getPrototypeOf(r)===Object.prototype).map(r=>({...r,
          status:['Finished','DNF','Abandoned','Eliminated'].includes(r.status)?r.status:undefined}))});
      window.location.reload();
    }catch(error){
      show('settings','tab-Save Data');setText($('#message'),error.message);
    }
  }
  function careerClick(id){
    const [action,arg]=id.slice(7).split(':');
    const scroll=action==='repair'?$('.service-scroll')?.scrollTop:null;
    careerNotice='';
    if(action.startsWith('race-'))return startCareer(Number(action.slice(5)));
    if(action==='tab')careerTab=arg;
    else if(action==='service')careerTab='service';
    else if(action==='profile'){
      const fields=Object.fromEntries(new FormData($('#career-profile')));
      career.profile=careerRules.validate({version:1,profile:{...fields,number:fields.number===''?NaN:Number(fields.number)}}).profile;
      careerNotice='Driver profile saved.';
    }else if(action==='car'){
      const index=Number(arg);
      if(career.owned[index])career.selected=index;
      else if(!careerRules.buyCar(career,index))careerNotice='Vehicle is locked or exceeds your balance.';
    }else if(action==='compare')careerPart=arg;
    else if(action==='install'){
      if(!careerRules.install(career,careerPart))careerNotice='This part exceeds your balance.';
      else careerNotice='Vehicle build updated.';
    }else if(action==='tune'){
      const fields=Object.fromEntries(new FormData($('#career-tuning')));
      career.tunes[career.selected]=careerRules.tune(Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,Number(value)])));
      careerNotice='Tuning saved.';
    }else if(action==='preset'){
      career.tunes[career.selected]=careerRules.tune(careerRules.presets[arg]);careerNotice='Tuning preset applied.';
    }else if(action==='paint'){
      const paint=garage.paint[Number(arg)], index=career.selected;
      if(paint){
        if(career.cosmetics[index].includes(paint)||garage.cars[index].paint===paint||
          careerRules.transact(career,'Livery paint · '+garage.cars[index].name,-200)){
          if(!career.cosmetics[index].includes(paint))career.cosmetics[index].push(paint);
          career.builds[index].paint=paint;
        }else careerNotice='This paint exceeds your balance.';
      }
    }else if(action==='repair'){
      const quote=careerRules.repairQuote(career,arg);
      careerNotice=careerRules.repair(career,arg)?'Service completed · Charged '+quote.cost+' TC'+
        (quote.discount?' · Saved '+quote.discount+' TC':''):'A repair is unavailable at this balance.';
    }else if(action==='series-reset'&&career.rounds.length===5){
      career.rounds=[];career.seriesClean=true;careerNotice='Championship rounds cleared. Previously paid rewards stay claimed.';
    }else if(action==='reset-confirm'&&careerTab==='reset'){
      career=careerRules.validate(null);careerTab='events';careerPart='engine';careerNotice='A new career has started.';
    }
    saveCareer();
    show('career',id);
    if(scroll!==null&&$('.service-scroll'))$('.service-scroll').scrollTop=scroll;
  }
  function show(name,focus){
    voice.stop();
    if(name==='settings'&&focus?.startsWith('tab-')&&settingTabs.includes(focus.slice(4)))tab=focus.slice(4);
    screen=name;updateRecoveryPanel(null);orbitDrag=null;capture=focus?.startsWith('key-')?focus.slice(4):'';
    $('#academy-coach').hidden=true;
    $('#vehicle-test').hidden=true;
    ui.start.classList.add('active');
    ui.hud.classList.remove('active');ui.mobile.classList.remove('active');
    const home=name==='home';
    ui.start.className='screen active '+name+(name==='career'&&careerTab==='service'&&storage.writable()?' career-service-screen':'');
    const titles={career:'Career',academy:'Driving Academy','academy-result':'Lesson complete','test-settings':'Test Conditions','import-confirm':'Import backup?',garage:'Garage','garage-confirm':'Reset customization?',modes:'Race modes',setup:modeName(),retirement:'Retirement',service:'Rally service',standings:'Live standings',library:'Replay library',telemetry:'Race telemetry','delete-replay':'Delete replay?','assists-screen':'Driving assists','series-screen':'Championship',settings:'Settings',help:'How to play',records:'Personal records',pause:'Race paused',confirm:'Leave race?',results:player.retired?'Retirement':'Race results'};
    const pages={
      home:homePage,
      title:()=>`<div class="brand"><h1>TIMBER<span>LINE</span></h1><div class="series"><i></i>Snow Rally</div></div>
        <p class="title-prompt">${matchMedia('(pointer: coarse)').matches?'Tap to start':'Press any key'}</p>`,
      credits:creditsPage,
      setup:raceSetup,
      career:()=>storage.writable()?rallyCareerUI.page(career,careerTab,careerPart,careerNotice||storage.status()):
        '<p role="status">'+storage.status()+'</p>'+button('save-data','Open Save Data','primary')+button('home','Main Menu'),
      academy:academyPage,
      'test-settings':testSetupPage,
      'academy-result':()=>academyResult(),
      'import-confirm':()=>'<p>Apply the selected backup? The categories present in the file will replace the local copies.</p>'+
        button('apply-import','Apply backup','primary')+button('save-data','Cancel'),
      garage:garagePage,
      'garage-confirm':()=>'<p>Restore factory paint, parts and tires for '+chosen().name+'?</p>'+
        button('garage-cancel','Keep customization','primary')+button('garage-reset','Restore factory setup'),
      settings,
      help:()=> (academyRun?'<p>'+academyRules.lessons[academyRun.index].instructions+'</p>':'')+controls(false)+
        '<p>Pass each checkpoint in order. Hold brake at rest to reverse. Tap the handbrake while turning, then countersteer. Pace note 1 is the tightest corner and 6 is the fastest. Linked calls describe successive features. Recovery adds four seconds. Zero health ends your run.</p>'+(scene3D?'<p>Move the mouse, drag, or use the right stick to look around from the hood or the cockpit. The view returns to the road by itself.</p>':'')+back(),
      records:recordsPage,
      library:()=>studioUI.library(libraryItems,{tracks:trackData.courses,cars:garage.cars,
        modes:[...competition.modes.map(item=>item.slice(0,2)),['career','Career']],filters:libraryFilters,message:libraryMessage,latest:latestReplay}),
      telemetry:()=>studioUI.telemetry(telemetryRecord,comparableLap(telemetryRecord)),
      'delete-replay':()=>'<p>Delete this saved replay from this browser?</p>'+button('delete-replay-confirm','Delete Replay')+button('library','Cancel','primary'),
      modes:modeScreen,
      'series-screen':championshipScreen,
      standings:()=>liveStandings()+button('pause','Back to pause','primary'),
      service:servicePage,
      'assists-screen':assistsPage,
      pause:()=>button('resume',academyRun?'Resume lesson':'Resume Race','primary')+button('race',academyRun?'Restart lesson':'Restart Race')+
        (academyRun?button('academy-skip','Skip lesson')+button('academy-exit','Lesson list'):'')+
        button('standings','Live standings')+button('photo-mode','Photo Mode')+button('settings','Settings')+button('help','How to Play')+button('confirm','Return to Main Menu'),
      confirm:()=>'<p>Your current race progress will be lost.</p>'+button('pause','Keep racing','primary')+button('home','Leave race'),
      retirement:()=>'<h3>DNF</h3><p role="status">Car recovered. Finalizing the standings.</p>',
      results:resultsPage
    };
    ui.start.innerHTML=`<div class="panel">${home||name==='title'?'':`<small>Timberline &nbsp; / &nbsp; Snow Rally</small><h2>${titles[name]}</h2>`}${pages[name]()}</div>`;
    if(name==='settings'&&tab==='Graphics'){
      const q=$('[data-option=quality]');
      if(!presets.some(p=>Object.keys(p).every(k=>p[k]===options[k]))){
        q.add(new Option('Custom','',true,true)); q.lastChild.disabled=true;
      }
    }
    if(name==='telemetry')studioUI.drawChart(ui.start,telemetryRecord,comparableLap(telemetryRecord));
    focus??=name==='home'?'setup':undefined;
    const initial=focus&&ui.start.querySelector(`[data-go="${focus}"],[data-option="${focus}"]`);
    (initial&&!initial.disabled?initial:ui.start.querySelector('button:not(:disabled),select'))?.focus({preventScroll:!initial});
  }
  function apply(){
    for(const item of FX_EFFECTS??[])item.set(options[effectName(item.id)]);
    if(fxPanel&&!fxPanel.hidden)buildFxPanel();
    muted=options.mute;audio.configure(options);
    muteButton.textContent=muted?'SOUND OFF':'SOUND ON';
    muteButton.setAttribute('aria-pressed',String(muted));
    $('#beam-btn').setAttribute('aria-pressed',String(options.highBeam));
    $('#beam-btn').textContent=options.highBeam?'HIGH':'BEAM';
    $('#fps').hidden=!options.fps;
    $('.speed span').textContent=options.units;
    document.documentElement.style.setProperty('--hud',options.hud/100);
    document.documentElement.style.setProperty('--menu-text',options.textSize/100);
    document.documentElement.style.setProperty('--touch-size',options.touchSize/100);
    document.documentElement.style.setProperty('--touch-alpha',options.touchOpacity/100);
    document.documentElement.dataset.contrast=options.highContrast?'high':'normal';
    document.documentElement.dataset.palette=options.colorSafe?'accessible':'default';
    document.documentElement.dataset.motion=reducedMotion()?'off':'on';
    ui.mobile.classList.toggle('wheel-mode',options.touchWheel);
    save('options',options);save('keys',binds);
    try{localStorage.setItem(cameraStorageKey,camera.mode);}catch(error){rallyLog.quiet('camera preference',error);}
    syncCameraControls();
  }
  function backScreen(){
    if(screen==='retirement')return;
    if(screen==='test-settings')return show(testSetup.origin);
    if(screen==='standings')return show('pause');
    if(screen==='telemetry')return show(telemetryOrigin);
    if(screen==='library')return show('records');
    if(screen==='delete-replay')return show('library');
    if(screen==='import-confirm'){pendingImport=null;return show('settings','tab-Save Data');}
    if(screen==='academy-result')return exitAcademy();
    if(screen==='career'){
      if(state==='finished')return show('results');
      return show('home');
    }
    if(screen==='service')show(serviceFrom);
    else if(screen==='assists-screen')show(assistFrom);
    else if(screen==='series-screen')show('modes');
    else if(screen==='garage')show(garageFrom);
    else if(screen==='garage-confirm')show('garage');
    else if(screen==='pause')setPaused(false);
    else if(screen==='confirm')show('pause');
    else if(screen!=='results'&&screen!=='home')show(state==='paused'?'pause':'home');
  }
  ui.start.onclick=async e=>{
    let id=e.target.closest('button')?.dataset.go;
    if(!id)return;
    if(id==='continue')id=continueTarget().go;
    audio.unlock(player?.vehicle?.index??0);audio.beep(false,true);
    if(id==='save-data'){pendingImport=null;tab='Save Data';return show('settings','tab-Save Data');}
    if(id==='export-save')return downloadSave();
    if(id==='apply-import')return importSave();
    if(id==='pad-defaults'){
      padBindings=inputRules.validate(null);save('pad',padBindings);controller.clear();
      return show('settings','pad-defaults');
    }
    if(id==='academy'){return academyRun?exitAcademy():show('academy');}
    if(id==='daily')return startDaily();
    if(id==='credits')return show('credits');
    if(id==='car-prev'||id==='car-next'){
      const count=garage.cars.length;
      garageSave.selected=(garageSave.selected+(id==='car-next'?1:count-1))%count;
      saveGarage();resetRace();return show('home',id);
    }
    if(id==='vehicle-test')return startVehicleTest();
    if(id==='test-settings')return showTestSetup();
    if(id==='test-start')return startControlledTest();
    if(id.startsWith('lesson-'))return startAcademy(Number(id.slice(7)));
    if(id==='academy-exit')return exitAcademy();
    if(id==='academy-skip'){
      const next=academyRun.index+1;
      return next<academyRules.lessons.length?startAcademy(next):exitAcademy();
    }
    if(id==='career'){careerTab='events';careerNotice='';return show('career');}
    if(id.startsWith('career-'))return careerClick(id);
    if(id==='setup'&&screen==='home'){mode='quick';setupSavedRace();}
    if(id.startsWith('mode-')){
      mode=id.slice(5);
      if(mode==='championship')return show('series-screen');
      setupSavedRace();
      return show('setup');
    }
    if(id==='service'){serviceFrom=screen;return show('service');}
    if(id.startsWith('repair-')){return repairVehicle(id.slice(7));}
    if(id==='series-new'){
      series={version:1,difficulty,rounds:[],service:damageModel.service(null)};
      save('championship',series);
      return stageStart();
    }
    if(id==='series-next')return stageStart();
    if(id==='assists-screen')assistFrom=screen;
    if(id.startsWith('vehicle-')){
      garageSave.selected=Number(id.slice(8));
      saveGarage();
      return show('garage',id);
    }
    if(id.startsWith('track-')){
      selectTrack(Number(id.slice(6)));savePreferences();
      return show('setup',id);
    }
    if(id==='garage'){
      garageFrom=screen;garageTab='fleet';
      orbit.yaw=.67;orbit.zoom=7.3;
    }
    if(id==='garage-fleet'||id==='garage-upgrades'||id==='garage-custom'){
      garageTab=id.slice(7);
      return show('garage',id);
    }
    if(id==='garage-exit')return show(garageFrom);
    if(id==='garage-cancel')return show('garage');
    if(id==='garage-reset'){
      garageSave.builds[garageSave.selected]=garage.defaults(garageSave.selected);
      garageSave.upgrades[garageSave.selected]=garage.upgradeDefaults();
      saveGarage();
      return show('garage');
    }
    if(id.startsWith('orbit-')){
      if(id==='orbit-left'||id==='orbit-right')orbit.yaw+=id==='orbit-left'?-.39:.39;
      else zoomGarage(id==='orbit-in'?-.6:.6);
      return;
    }
    if(id==='standings')return show('standings');
    if(id==='photo-mode')return openPhoto();
    if(id==='library')return openLibrary();
    if(id==='records'){await loadReplayCatalogue();return show('records');}
    if(id==='telemetry-back')return show(telemetryOrigin);
    if(id==='save-replay')return saveLatestReplay();
    if(id==='result-more'){
      const box=$('#result-more'),toggle=e.target.closest('button');
      box.hidden=!box.hidden;toggle.setAttribute('aria-expanded',String(!box.hidden));
      if(!box.hidden){box.scrollIntoView({block:'nearest'});box.querySelector('button')?.focus({preventScroll:true});}
      return;
    }
    if(id==='delete-replay-confirm'){
      try{await replaySystem.remove(libraryDelete);libraryMessage='Replay deleted.';}catch(error){libraryMessage=error.message;}
      return openLibrary(libraryMessage);
    }
    if(id.startsWith('watch-')||id.startsWith('telemetry-')){
      const key=id.slice(id.indexOf('-')+1),origin=screen;
      try{
        const item=latestReplay&&(key==='latest'||key===latestReplay.id)?latestReplay:
          libraryItems.find(row=>row.key==='latest'&&row.id===key)?await replaySystem.get('latest'):await replaySystem.get(key);
        if(screen!==origin)return;
        if(!replaySystem.valid(item))throw Error('No compatible replay is available for this entry.');
        if(id.startsWith('watch-'))return openReplay(item);
        telemetryOrigin=origin;telemetryRecord=item;return show('telemetry');
      }catch(error){return openLibrary(error.message);}
    }
    if(id.startsWith('remove-')){
      libraryDelete=id.slice(7);return show('delete-replay');
    }
    if(id.startsWith('rename-')){
      const key=id.slice(7),field=Array.from(ui.start.querySelectorAll('[data-rename]')).find(el=>el.dataset.rename===key);
      try{await replaySystem.rename(key,field.value);return openLibrary('Replay title updated.');}
      catch(error){return openLibrary(error.message);}
    }
    if(id==='race')return academyRun?startAcademy(academyRun.index):startRace();
    if(id==='resume')return setPaused(false);
    if(id==='back')return backScreen();
    if(id==='home'){
      if(screen==='confirm')saveAbandonment();
      endDaily();
      state='menu';
      if(mode==='career'||academyRun||testActive){academyRun=null;testActive=false;testSurface=null;mode='quick';setupSavedRace();}
      resetRace();
    }
    if(id==='fullscreen'){
      try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
      catch(error){rallyLog.quiet('fullscreen',error);if($('#message'))$('#message').textContent='Fullscreen unavailable in this browser view.';}
      return;
    }
    if(id.startsWith('tab-')&&settingTabs.includes(id.slice(4)))return show('settings',id);
    if(id.startsWith('key-'))return show('settings',id);
    if(id==='defaults'||id==='reset'){
      binds={...bindings};
      if(id==='defaults'){Object.assign(options,defaults);camera.mode='chase';camera.x=camera.y=0;resize();}
      apply();return show('settings','tab-'+tab);
    }
    show(id);
  };
  document.addEventListener('fullscreenchange',()=>{
    resize();
    const b=$('[data-go=fullscreen]');
    if(b)b.textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen';
  });
  ui.start.oninput=({target:t})=>{
    if(t.hasAttribute('data-telemetry-cursor')){
      studioUI.drawChart(ui.start,telemetryRecord,comparableLap(telemetryRecord));return;
    }
    if(t.dataset.assist){
      assistance[t.dataset.assist]=t.checked;
      savePreferences();
      const selected=competition.presets.findIndex(preset=>competition.signature(preset)===assistKey());
      $('[data-option=assist-preset]').value=String(selected<0?3:selected);
      return;
    }
    if (t.dataset.garageColor && garage.color(t.value)){
      build()[t.dataset.garageColor]=t.value;
      const preset=$('[data-option=garage-paint]');
      if(t.dataset.garageColor==='paint'&&preset)preset.value=String(garage.paint.includes(build().paint)?garage.paint.indexOf(build().paint):6);
      saveGarage();
      return;
    }
    if(t.id==='race-number'&&garage.number(t.value)){
      build().number=t.value.padStart(2,'0');
      saveGarage();
      return;
    }
    const {range,toggle}=t.dataset;
    if(range){options[range]=Number(t.value);t.nextElementSibling.textContent=t.value+'%';}
    else if(toggle){
      options[toggle]=t.checked;
      if(toggle.startsWith('fx_')){apply();show('settings');ui.start.querySelector('[data-toggle="'+toggle+'"]')?.focus();return;}
    }
    else return;
    apply();
  };
  ui.start.onchange=({target:t})=>{
    if(t.dataset.libraryFilter){libraryFilters[t.dataset.libraryFilter]=t.value;show('library');return;}
    if(t.hasAttribute('data-chart')){studioUI.drawChart(ui.start,telemetryRecord,comparableLap(telemetryRecord));return;}
    if(t.id==='save-import')return prepareImport(t.files?.[0]);
    const k=t.dataset.option,i=Number(t.value);
    if(t.id==='race-number')t.value=build().number;
    if(!k)return;
    if(['notesTiming','notesDetail','notesVoiceId'].includes(k)){options[k]=i;apply();return;}
    if(k.startsWith('test-')&&testSetup){
      testSetup[k.slice(5)]=i;
      return;
    }
    if(k.startsWith('pad-map-')){
      padBindings=inputRules.remap(padBindings,k.slice(8),i);save('pad',padBindings);clearInputs();
      return show('settings',k);
    }
    if(k.startsWith('upgrade-')){
      upgrade()[k.slice(8)]=i;
      saveGarage();
      return show('garage',k);
    }
    if(k.startsWith('garage-')){
      const field=k.slice(7);
      if(field==='car')garageSave.selected=i;
      else if(field==='paint'){
        if(i===6){$('[data-garage-color=paint]').focus();return;}
        build().paint=garage.paint[i];
      }else build()[field]=i;
      saveGarage();
      return show('garage',k);
    }
    if(k.startsWith('filter-')){
      profileFilters[k.slice(7)]=i;
      return show('records',k);
    }
    if(k==='assist-preset'){
      if(competition.presets[i])assistance={...competition.presets[i]};
      savePreferences();
      return show('assists-screen',k);
    }
    if(k==='series-difficulty'){difficulty=i;return show('series-screen',k);}
    if(k==='difficulty'||k==='grid'){
      if(k==='difficulty')difficulty=i;else grid=i-1;
      savePreferences();
      return show('setup',k);
    }
    if(k==='weather'||k==='day'){
      if(k==='weather')weatherMode=i;
      else dayMode=i;
      weatherNow=changeWeather();
      syncEnvironment();savePreferences();
      return show('setup',k);
    }
    if(k==='laps'||k==='opponents'){
      if(k==='laps')TOTAL_LAPS=[1,3,5][i];else opponents=i+1;
      savePreferences();
      return show('setup',k);
    }
    if(k==='view'){camera.mode=supportedViews()[i];resetLook();}
    else if(k==='quality')Object.assign(options,presets[i]);
    else options[k]=k==='units'?['KM/H','MPH'][i]:k==='res'?resolutions[i]:i;
    apply();resize();show('settings',k);
  };
  function menuKey(e,key){
    if(capture){
      e.preventDefault();
      if(key==='escape'&&capture!=='pause'){show('settings','tab-Controls');return;}
      if(!allowed(key)||Object.keys(binds).some(k=>k!==capture&&binds[k]===key)){
        $('#message').textContent='Choose an unused letter, digit or Space.';return;
      }
      binds[capture]=key;apply();show('settings','tab-Controls');return;
    }
    if(key==='escape'||(screen==='pause'&&key===binds.pause)){e.preventDefault();backScreen();return;}
    if(['arrowup','arrowdown'].includes(key)&&e.target.tagName!=='SELECT'){
      e.preventDefault();
      menuMove(key==='arrowdown'?1:-1);
      audio.beep(false,true);
    }
  }
  function enterTrack(){
    screen='';ui.start.classList.remove('active');ui.start.innerHTML='';
    ui.hud.classList.add('active');
    const useTouch=options.touchMode===1||(options.touchMode===0&&matchMedia('(pointer: coarse)').matches);
    ui.mobile.classList.toggle('active',useTouch);
    ui.hud.classList.toggle('touch-active',useTouch);
    $('#vehicle-test').hidden=!testActive;
    deviceHints();
  }
  const markers=$('#markers');
  const turnBox=$('#turn'),rev=$('#rev'),change=$('#change');
  const mapPoint=d=>course.mapPoint(course.center(d));
  function navigation(){
    const point=mapPoint(player.distance),ahead=mapPoint(player.distance+10);
    const angle=Math.atan2(ahead[1]-point[1],ahead[0]-point[0])*180/Math.PI+90;
    ui.mapDot.setAttribute('transform',`translate(${point}) rotate(${angle+player.yaw})`);
    const start=mapPoint(0);
    markers.firstChild.setAttribute('transform',`translate(${start})`);
    racers.forEach((r,i)=>{
      const marker=markers.children[i+1];
      marker.style.display=r.retired||r.eliminatedAt!=null?'none':'';
      marker.setAttribute('transform',`translate(${mapPoint(r.finished?0:r.distance)})`);
    });
    const finish=['practice','elimination'].includes(mode)?Infinity:raceLaps()*TRACK_LENGTH;
    const usable=state==='racing'&&!player.crashed&&!player.finished&&!screen&&!academyRun&&!testActive&&
      elapsed>=resetNoticeUntil&&!player.recoveryRequested;
    const [first,next]=usable?notes.upcoming(course,player.distance,finish):[];
    const visible=first&&first.gap<=150&&options.notesVisual;
    const noteLabel=first?.hairpin?first.title:first?.type==='turn'?first.side+' '+first.number:first?.title;
    const chain=visible&&next&&next.gap-first.gap<37?(' → '+(next.type==='turn'&&!next.hairpin?next.side+' '+next.number:next.title)):'';
    setText(turnBox,visible?first.mark+' '+noteLabel+chain+' · '+Math.max(0,first.gap)+' m':'');
    const moving=usable&&player.speed>6&&Math.abs(player.yaw)<90;
    if(!moving||muted||!options.notesVoice)voice.stop();
    if(moving&&first&&options.notesVoice&&!muted&&first.absolute>spokenNote+1&&first.gap>=2&&!voice.busy()){
      const grade=(course.height(player.distance+course.ratio*5)-course.height(player.distance))/5;
      if(first.gap<=notes.lead(first,player.speed,player.grip,grade,weatherNow.fog,options.notesTiming)){
        if(voice.say(notes.call(first,next,options.notesDetail===1),options.notesVolume*options.master/10000,options.notesVoiceId)){
          spokenNote=options.notesDetail&&next&&next.gap-first.gap<=37?next.absolute:first.absolute;
          callingUntil=elapsed+1800;
        }
      }
    }
    if(player.rank!==lastRank){
      const delta=lastRank-player.rank;
      change.textContent=delta>0?'▲ '+delta:'▼ '+(-delta);
      lastRank=player.rank;changeUntil=elapsed+1800;
    }
    if(elapsed>=changeUntil&&change.textContent)change.textContent='';
  }
  function insideCar() {
    return sceneActive && !player?.crashed && renderedView === 'cockpit';
  }

  function syncCameraControls() {
    const mode = sceneActive || canvasViews.includes(camera.mode) ? camera.mode : 'chase';
    const display=player?.crashed&&!camera.recoveryView?'Recovery':viewNames[mode];
    cameraButton.textContent=display.toUpperCase();
    cameraButton.dataset.view=display;
    deviceHints();
    muteButton.title='Toggle sound ('+keyName(binds.mute)+')';
    cameraHelp.hidden = !insideCar() || performance.now() > cameraHelpUntil;
  }

  function cycleCamera() {
    if (state !== 'racing' && state !== 'countdown') return;
    const supported = sceneActive ? viewModes : canvasViews;
    const current = supported.includes(camera.mode) ? camera.mode : 'chase';
    camera.mode = supported[(supported.indexOf(current) + 1) % supported.length];
    camera.recoveryView = player.crashed;
    resetLook();
    try { window.localStorage.setItem(cameraStorageKey,camera.mode); } catch (error) { rallyLog.quiet('camera preference',error); }
    cameraNotice.textContent = viewNames[camera.mode];
    cameraNoticeUntil = performance.now()+1750;
    cameraNotice.hidden = false;
    syncCameraControls();
  }

  function toggleMute() {
    options.mute=!options.mute;apply();
    if (!muted) audio.unlock(player?.vehicle?.index??0);
  }

  function resetRace() {
    recorder=null;recordCars=[];
    flushProfile();
    clearInputs();
    player = { ...physics.makeMotion(), x:0, yaw:0, distance:state==="menu"?TRACK_LENGTH*.018:0, lap:1, livery:0, finished:false,
      rank:opponents+1, health:100, surface:'snow', loadLift:0, loadPitch:0 };
    installVehicle();
    player.id=0;
    runDamage=mode==='career'?2:options.damage;
    const carried=mode==='career'?career.service.cars[player.vehicle.index]:
      mode==='championship'&&state!=='menu'&&series?.rounds.length&&runDamage>0?series.service?.cars[player.vehicle.index]:null;
    player.damage=damageModel.validate(carried?.condition);
    player.health=carried&&runDamage>=2?carried.health:100;
    player.damageFactors=damageModel.factors(player.damage,runDamage);
    player.wiperMode=options.wipers;player.wiperCycle=0;player.wiperPending=0;player.frost=0;
    player.recoveryRequested=false;
    raceAssists={...assistance};
    racers=newGrid();
    testRun=testActive?testing.create():null;
    ghost=mode==='trial'?ghostStore.laps.find(item=>item.key===ghostKey())??
      ghostStore.laps.find(item=>[12,11,8].some(version=>item.key===ghostKey(version)))??null:null;
    legacyGhost=Boolean(ghost&&ghost.key!==ghostKey());
    ghostSamples=[];ghostPeak=0;lapValid=true;routeViolation=false;sectorMarks=[];lapSectors=[];completedSectors=[];
    sessionDistance=0;peakSpeed=0;storedDistance=0;eliminationAt=25000;
    guidance=[];guideAt=0;currentTarget=Infinity;
    playerPace=competition.planning(course,player,1,competition.levels[3]);
    lastRank=player.rank;changeUntil=0;warning='';warningEnd=0;
    $('#field').textContent=racers.length+1;
    $('#laps').textContent=mode==='elimination'?'∞':raceLaps();
    markers.innerHTML='<g><rect x="-3" y="-1" width="6" height="2" fill="white"/><rect x="-3" y="-7" width="6" height="5" fill="#111"/><path style="stroke:white;stroke-width:2;stroke-dasharray:2" d="M-3 -6h6M-1 -4h4"/></g>'+'<circle r="2.6"/>'.repeat(racers.length);
    recovery = null;
    updateRecoveryPanel(null);
    recoveryQueue = [];

    ui.incident.textContent = '';
    snow = Array.from({ length: 150 }, () => makeFlake(true));
    powder = [];
    powderCarry = 0;
    roadState=weatherSystem.create(course);
    splitGrid.length=0;spokenNote=-Infinity;callingUntil=0;voice.stop();
    elapsed = 0; weatherNow=changeWeather(); lapStarted = 0; lapTimes = []; shake = 0; flash = 0;
    pacing.reset();
    penalty = resetUntil = resetNoticeUntil = 0;
    player.nextGate = 1;
    resetNotice = '';
    countdownCue = '';
    ui.countdown.classList.remove('go');
    cameraNoticeUntil = 0;
    cameraNotice.hidden = true;
    camera.x = camera.y = 0;
    camera.recoveryView = false;
    canvasCamera = {horizon:.46,width:.58,reach:950,carY:.84,scale:1,hood:0};
    updateHUD();
  }

  function makeFlake(randomY = false) {
    return { x: Math.random() * W, y: randomY ? Math.random() * H : -10, s: .7 + Math.random() * 2.5, drift: -25 + Math.random() * 50, depth: .3 + Math.random() * .7 };
  }

  let overlayReady=false;
  function resize() {
    overlayReady=false;
    dpr = Math.min(window.devicePixelRatio || 1, 2)*options.res/100*renderScale;
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!snow) snow = Array.from({ length: 150 }, () => makeFlake(true));
  }

  function trackCurve(distance) {
    if (sceneActive) return scene3D.bend(distance);
    return Math.max(-1,Math.min(1,course.bend(distance)*3.7));
  }

  function trackHill(distance) {
    return (course.center(distance+32)[1]-course.center(distance-32)[1])*.16;
  }

  function startRace() {
    if(recorder&&elapsed>1000&&!player.finished)saveAbandonment();
    audio.unlock(player?.vehicle?.index??0);
    if(mode==='career'){
      if(state==='paused'){storeCareerCondition();if(player.health<=0)return show('pause');}
      careerAttempt=++career.attempt;careerDrift=0;careerRecoveries=0;careerRouteFault=false;saveCareer();
    }
    if(mode!=='championship')savePreferences();
    state=mode==='practice'?'racing':'countdown';
    resetRace();countdown=3.2;last=performance.now();ui.countdown.textContent=mode==='practice'?'':'3';
    ui.hud.dataset.mode=testActive?'test':mode;
    syncCameraControls();
    enterTrack();
    beginRecording();
    if(state==='countdown')audio.event('start');
  }

  function setPaused(paused) {
    if (paused && (state === 'racing' || state === 'countdown')) {
      clearInputs();resetLook();audio.silence();
      pacing.reset();
      flushProfile();
      pausedFrom = state;
      state = 'paused';
      show('pause');
    } else if (!paused && state === 'paused') {
      clearInputs();
      pacing.reset();
      state = pausedFrom;
      enterTrack();
      updateRecoveryPanel(recovery);
      last = performance.now();
    }
  }

  function finishRace() {
    if(state==='finished')return;
    captureRace(true);
    flushProfile();
    clearInputs();
    state='finished';player.finished=true;player.speed=0;
    if(mode==='career')storeCareerCondition();
    else if(runDamage>0&&mode!=='practice'){
      serviceBook.cars[player.vehicle.index]={condition:damageModel.validate(player.damage),health:player.health};
      save('service',serviceBook);
      if(mode==='championship'&&series){
        series.service??=damageModel.service(null);
        series.service.cars[player.vehicle.index]={condition:damageModel.validate(player.damage),health:player.health};
      }
    }
    const rawTime=player.finishedAt??elapsed;
    const total=rawTime+penalty;
    const best=lapTimes.length?Math.min(...lapTimes):Infinity;
    const raceDistance=GATES_PER_LAP*raceLaps()*GATE_SPACING;
    if(['quick','championship','career'].includes(mode)){
      for(const car of racers){
        if(car.retired||car.crashed||car.eliminatedAt!=null||car.finishTime!=null)continue;
        const progress=Math.max(0,competition.progress(car,GATE_SPACING));
        const remaining=Math.max(0,raceDistance-progress);
        const elapsedSec=Math.max(1,rawTime/1000);
        const avgKmh=progress/course.ratio/elapsedSec*3.6;
        const planAvg=car.pacePlan?.length?car.pacePlan.reduce((a,b)=>a+b,0)/car.pacePlan.length:Math.max(60,Math.abs(car.speed));
        const targetKmh=planAvg*Math.sqrt(weatherNow.grip)*car.driver.pace;
        const estKmh=Math.max(38,avgKmh*.62+targetKmh*.38);
        const estDelta=(remaining/course.ratio)/(estKmh/3.6)*1000;
        car.finishTime=rawTime+Math.max(120,estDelta);
        car.estimatedFinish=true;
      }
    }
    const onOrder=ranking();
    const position=onOrder.indexOf(player)+1;
    player.rank=position;
    const competitive=!player.retired&&!player.crashed&&player.eliminatedAt==null&&mode!=='practice';
    const scored=competitive&&(mode==='elimination'||lapTimes.length===raceLaps())&&(mode!=='trial'||lapValid);
    const careerReward=mode==='career'?careerRules.settle(career,careerEvent,{
      attempt:careerAttempt,finished:scored,valid:player.nextGate===GATES_PER_LAP*raceLaps()+1&&!routeViolation&&!careerRouteFault,
      eligibleBest:lapValid&&!careerRecoveries,best,place:position,round:careerRound,health:player.health,physics:PHYSICS_VERSION,
      recoveries:careerRecoveries,drift:careerDrift,
      standings:onOrder.map((car,index)=>({id:car.id,points:car.retired||car.crashed?0:competition.points[index]}))
    }):null;
    if(careerReward)saveCareer();
    const runtimeAssists=competition.signature(raceAssists);
    const compatible=r=>(!r.status||r.status==='Finished')&&r.physics===PHYSICS_VERSION&&r.damageMode===runDamage&&r.track===course.id&&r.mode===mode&&r.assists===runtimeAssists&&r.difficulty===(racers.length?difficulty:null)&&
      r.vehicle===player.vehicle.index&&r.tire===player.vehicle.build.tire&&r.weather===weatherMode&&r.day===dayMode;
    const previous=records.filter(compatible).flatMap(r=>r.times);
    const pb=mode==='career'?careerReward?.improved:mode!=='elimination'&&scored&&Number.isFinite(best)&&(!previous.length||best<Math.min(...previous));
    if(scored&&mode==='trial')saveTrial(total);
    if(scored&&dailyRun&&course===trackData.courses[dailyRun.track]&&player.vehicle.index===dailyRun.car&&weatherMode===dailyRun.weather&&dayMode===dailyRun.day){dailyResult=dailyRules.record(dailyStore,dailyRun.id,total);save('daily',dailyStore);}
    const endStatus=player.crashed||player.retired?'DNF':player.eliminatedAt!=null?'Eliminated':scored?'Finished':'Invalid';
    if(endStatus!=='Finished'&&mode!=='practice')raceEvent('result',endStatus);
    const finalReplay=completeRecording(mode==='practice'?'Practice':endStatus,position,pb);
    if(scored||mode==='elimination'||finalReplay&&mode!=='practice'){
      records.push({time:total,times:mode==='elimination'?[]:lapTimes.slice(),sectors:mode==='elimination'?[]:completedSectors.slice(),place:position,field:racers.length+1,
        vehicle:player.vehicle.index,number:player.vehicle.build.number,track:course.id,tire:player.vehicle.build.tire,
        weather:weatherMode,day:dayMode,mode,physics:PHYSICS_VERSION,damageMode:runDamage,status:endStatus,assists:runtimeAssists,replayId:finalReplay?.id,
        difficulty:racers.length?difficulty:null,penalty,meters:sessionDistance,top:peakSpeed});
      records.sort((a,b)=>a.time-b.time);save('records',records);
    }
    const status=car=>car.retired||car.crashed?'DNF':car.eliminatedAt!=null?'Eliminated':car.estimatedFinish?'Est.':car.finishTime!=null?'Finished':'Running';
    const savedStatus=car=>car.retired||car.crashed?'DNF':car.finishTime!=null&&!car.estimatedFinish?'Finished':'Running';
    let points=null;
    if(mode==='championship'&&series&&series.rounds.length<5){
      points=onOrder.map((car,index)=>({id:car.id,status:savedStatus(car),time:car===player?total:car.finishTime??null,
        points:savedStatus(car)==='DNF'?0:competition.points[index]}));
      series.rounds.push(points);save('championship',series);
      if(series.rounds.length===5){
        championships.push(competition.championship(series));
        championships=championships.slice(-12);
        save('championshipHistory',championships);
      }
    }
    const winner=onOrder.find(car=>car.finishTime!=null);
    const podium=scored&&racers.length&&position<=3;
    const runningNote=points&&series.rounds.length===5?' · Champion '+driverName(competition.table(series)[0].id):'';
    // Results read top to bottom: where you finished and your time, then the details, then the field.
    const big=mode==='trial'?(competitive&&lapValid?'Valid':'Invalid'):player.retired?'DNF':'P'+position;
    const of=mode==='trial'||player.retired?'':'/ '+onOrder.length;
    const outcome=mode==='trial'?'Time Trial lap':player.eliminatedAt!=null?'Eliminated':player.retired?'Did not finish':podium?'Podium finish':'Finished';
    const stat=(label,value,note)=>`<div><small>${label}</small><strong>${value}</strong>${note?'<span>'+note+'</span>':''}</div>`;
    const lead=winner===player?total:winner?.finishTime;
    const order=racers.length?'<table class="result-order"><caption>Finishing order</caption><thead><tr><th scope="col">Pos</th><th scope="col">Driver</th>'+
      '<th scope="col">Time</th><th scope="col">Gap</th>'+(points?'<th scope="col">Pts</th>':'')+'</tr></thead><tbody>'+onOrder.map((car,i)=>{
        const time=car===player&&car.finishTime!=null?total:car.finishTime;
        const gap=Number.isFinite(time)&&Number.isFinite(lead)&&car!==winner?'+'+(Math.max(0,time-lead)/1000).toFixed(2)+' s':'';
        const vehicle=car===player?vehicleLabel(player.vehicle.index,player.vehicle.build.number):garage.cars[car.driver.vehicle].name+' #'+car.driver.number;
        const shown=status(car)==='Finished'||status(car)==='Est.'?(car.estimatedFinish?'~':'')+formatTime(time):status(car)+(time!=null?' · '+formatTime(time):'');
        return `<tr${car===player?' class="you"':''}><td>${i+1}</td><td>${driverName(car.id)}<small>${vehicle}</small></td><td>${shown}</td><td>${gap||(car===winner?'Winner':'')}</td>${points?'<td>'+points[i].points+'</td>':''}</tr>`;
      }).join('')+'</tbody></table>':'';
    const laps=lapTimes.length>1||completedSectors[0]?.length?'<table class="result-laps"><caption>Laps</caption><tbody>'+lapTimes.map((time,i)=>
      `<tr${time===best?' class="best"':''}><th scope="row">Lap ${i+1}</th><td>${formatTime(time)}</td><td>${completedSectors[i]?.length?completedSectors[i].map((ms,j)=>'S'+(j+1)+' '+(ms/1000).toFixed(2)).join(' · '):''}</td></tr>`).join('')+'</tbody></table>':'';
    result=`<div class="result-head ${player.retired?'recovery-result':podium?'podium':''}">
        <div class="result-place"><strong>${big}</strong>${of?'<span>'+of+'</span>':''}<em>${outcome}${runningNote}</em></div>
        <div class="result-total"><small>${mode==='trial'?'Lap time':'Total time'}</small><strong>${formatTime(total)}</strong></div>
      </div>
      <p class="result-meta">${course.name} · ${modeName()} · ${vehicleLabel(player.vehicle.index,player.vehicle.build.number)}</p>`+
      (pb?'<p class="result-badge">New best under these conditions</p>':'')+
      `<div class="result-stats">${stat('Best lap',best===Infinity?'—':formatTime(best))+stat('Penalties',penalty?'+'+(penalty/1000).toFixed(1)+' s':'None')+stat('Car health',player.health+'%')}</div>`+
      (player.recoveryBlocked?'<p>Physical recovery was blocked by an obstruction. The marshals retired the car.</p>':'')+
      (mode==='career'?careerResults(careerReward):'')+order+laps;
    audio.event(podium?'podium':'finish');
    show('results');
  }
  function careerResults(reward){
    const event=careerRules.events[careerEvent];
    const objective=careerEvent===5?(reward?.place?reward.met?'Championship won':'Championship finished outside first place':'Championship still in progress'):
      reward?.met?'Main objective met':'Main objective missed · Top '+event.place+' required';
    return '<section class="event-result"><h3>Career result</h3>'+
      row('Classification',reward?'Valid finish':player.retired?'Did not finish':'Invalid finish')+
      (reward?row('Main objective',objective):'')+
      '<h3>Reward breakdown</h3>'+
      (reward?.breakdown.length?reward.breakdown.map(entry=>{
        const sponsor=careerRules.sponsors.some(item=>item.name===entry.label);
        const achievement=careerRules.achievements.some(item=>item[0]===entry.label);
        return row((sponsor?'Sponsor · ':achievement?'Achievement · ':'')+entry.label,'+'+entry.xp+' XP · +'+entry.tc+' TC');
      }).join(''):'<p>'+(reward?'No new rewards for this result.':'Only valid finishes earn rewards.')+'</p>')+
      row('Total credited','+'+(reward?.xp??0)+' XP · +'+(reward?.tc??0)+' TC')+
      row('Driver level',careerRules.level(career)+' · '+career.xp+' XP')+'</section>';
  }

  function laneOf(car) {
    return car === player ? car.x : car.lane;
  }

  // Hard landings wear the suspension and tires. They never cost health.
  function strainSuspension(car,energy){
    if(runDamage===0||elapsed<(car.strainUntil??0))return;
    car.strainUntil=elapsed+650;
    damageModel.impact(car.damage??=damageModel.clean(),energy,{type:'landing'});
    car.damageFactors=damageModel.factors(car.damage,runDamage);
  }
  function damageCar(car, amount, contact) {
    if(amount>0&&recorder&&!car.crashed&&!car.finished&&elapsed>=(car.recordedContactUntil??0)){
      car.recordedContactUntil=elapsed+650;
      if(car===player)recorder.metrics.collisions++;
      raceEvent('collision',driverName(car.id)+' · '+(contact?.type??'impact'),car.id);
    }
    if (runDamage===0 || amount <= 0 || car.crashed || car.finished || elapsed < (car.impactUntil ?? 0)) return false;
    car.impactUntil = elapsed + 650;
    car.damage??=damageModel.clean();
    const beforeGlass=car.damage.glass,beforeTire=car.damage.tires;
    const zone=damageModel.impact(car.damage,(Math.min(50,amount)/100)*(runDamage===3?1.32:1),contact);
    car.damageFactors=damageModel.factors(car.damage,runDamage);
    if(runDamage>=2)car.health=Math.max(0,car.health-Math.min(50,amount*(runDamage===3?1.21:1)));
    if(car===player){
      if(car.damage.glass>beforeGlass&&car.damage.glass>.12)audio.mechanical('glass');
      if(beforeTire<.47&&car.damage.tires>=.47)audio.mechanical('tire');
    }
    car.impactZone=zone;
    if(runDamage===3&&amount>=18&&car.health<23&&Math.abs(contact?.nx??0)>.88){
      car.rollover=Math.sign(contact.nx);
      car.health=0;
    }
    if (car === player || Math.abs(car.distance - player.distance) < 250) audio.impact(Math.min(1, amount / 21),contact?.type);
    if (car === player) {
      shake = 6 + amount * .8;
      flash = .09 + amount * .009;
      car.impactVisual = Math.min(1.5, amount / 13);
      if(inputDevice==='controller'&&options.vibration)controller.vibrate(amount/21);
      if(mode==='career')storeCareerCondition();
    }
    if (car.health > 0) return true;
    if(car===player&&mode==='practice'){resetOnTrack(true);return true;}
    if(car===player&&mode==='trial')lapValid=false;
    car.crashed = true;
    raceEvent('crash',driverName(car.id)+' crashed',car.id);
    car.crashLane = laneOf(car);
    car.crashDistance = car.distance;
    car.crashHeading=car.heading??course.heading(car.distance)+(car.yaw??0)*Math.PI/180;
    car.gear=0;
    car.throttle=0;
    if (car === player) {
      clearInputs();
      if (Math.abs(car.speed) > 2) {
        // Let the wrecked car coast slowly to a halt while billowing heavy smoke.
        car.coasting = true;
        car.handbrake = 0;
      } else {
        car.speed = 0;
        car.coasting = false;
        car.handbrake = 1;
        recoveryQueue.unshift(car);
      }
      camera.recoveryView = false;
      syncCameraControls();
    } else {
      car.speed = 0;
      car.handbrake = 1;
      recoveryQueue.push(car);
    }
    return true;
  }

  function canRequestTow(){
    const stranded=player.surface==='offroad'||routeViolation||player.distance>=player.nextGate*GATE_SPACING||
      Math.abs(player.yaw)>110&&Math.abs(player.x)*5>course.width(player.distance)*.68;
    return state==='racing'&&!screen&&!player.finished&&!player.crashed&&Math.abs(player.speed)<22&&
      (stranded||player.health<48&&(player.towRecoveredHealth==null||player.health<player.towRecoveredHealth-4));
  }

  function syncTowOffer(){
    const offered=canRequestTow()&&!recovery;
    const button=$('#tow-request');
    if(!offered){button.hidden=true;return;}
    button.hidden=false;
  }

  function requestTow(){
    if(!canRequestTow())return;
    player.towStart=player.distance;
    player.recoveryRequested=true;
    player.crashed=true;
    player.crashDistance=player.distance;
    player.crashLane=player.x;
    player.crashHeading=player.heading??course.heading(player.distance)+player.yaw*Math.PI/180;
    player.speed=0;player.gear=0;player.handbrake=1;
    lapValid=false;
    camera.recoveryView=false;
    clearInputs();
    recoveryQueue.unshift(player);
    syncCameraControls();
  }

  const winch=rallyWinch;
  const recoveryPanel=$('#recovery-panel');
  const recoveryMessage=$('#recovery-message');
  const recoveryAlternative=$('#recovery-alternative');
  const recoveryProgress=$('#recovery-progress');
  const towStages={survey:[0,'Checking the approach'],dispatch:[6,'Dispatching the truck'],approach:[12,'Truck approaching'],
    park:[32,'Positioning the flatbed'],exit:[36,'Crew leaving the cab'],walk:[42,'Crew finding the recovery point'],
    attach:[55,'Attaching the cable'],return:[60,'Crew clearing the cable'],righting:[66,'Righting the car'],
    winch:[70,'Winching the car'],secure:[86,'Securing the car'],board:[91,'Crew boarding'],depart:[94,'Flatbed leaving the track']};

  function recoveryProjection(point,estimate){
    if(sceneActive)return scene3D.recoveryProjection(point,estimate);
    let distance=estimate;
    for(let i=0;i<5;i++){
      const center=course.center(distance),yaw=course.heading(distance);
      distance+=((point.x-center[0])*Math.sin(yaw)+(point.z-center[2])*Math.cos(yaw))*course.ratio;
    }
    const center=course.center(distance),yaw=course.heading(distance);
    return {distance,lane:((point.x-center[0])*Math.cos(yaw)-(point.z-center[2])*Math.sin(yaw))/5,height:center[1]};
  }

  function recoveryPose(distance,lane,yaw){
    if(sceneActive)return scene3D.recoveryPose(distance,lane,yaw);
    const center=course.center(distance),heading=course.heading(distance);
    const pose=winch.offset({x:center[0],z:center[2],yaw:heading},lane*5,0);
    return {...pose,yaw:yaw??heading};
  }

  const footprints=new WeakMap(),plainSize=[1,1,1];
  function recoveryFootprint(car){
    const size=car.spec?.size??plainSize;
    let shape=footprints.get(size);
    // Keep the contact envelope consistent with the race collision footprint.
    if(!shape)footprints.set(size,shape=Object.freeze({wide:.94*size[0],long:2.01*size[2]}));
    return shape;
  }

  function recoveryVehicles(target,distance){
    return [player,...racers].filter(car=>car!==target&&!car.retired&&!car.finished&&car.eliminatedAt==null&&
      Math.abs(courseGap(car.distance,distance))<52*course.ratio)
      .map(car=>({...recoveryPose(car.distance,laneOf(car),car.heading??course.heading(car.distance)+(car.yaw??0)*Math.PI/180),
        ...recoveryFootprint(car)}));
  }

  function recoveryWorld(target){
    const origin=target.crashDistance,ratio=course.ratio;
    const wreck=recoveryPose(origin,target.crashLane,target.crashHeading);
    const environment=sceneActive?scene3D.recoveryObstacles(wreck):
      fallbackTrees.filter(tree=>Math.abs(courseGap(tree.fraction*TRACK_LENGTH,origin))<54*ratio)
        .map(tree=>({...tree,...recoveryPose(tree.fraction*TRACK_LENGTH,tree.lane)}));
    const cache=new Map();
    function road(point,cached=false){
      if(!cached)return recoveryProjection(point,origin);
      const qx=Math.round(point.x*5),qz=Math.round(point.z*5);
      const key=qx+':'+qz;
      if(!cache.has(key)){
        if(cache.size>=18000)cache.clear();
        cache.set(key,recoveryProjection({x:qx/5,z:qz/5},origin));
      }
      return cache.get(key);
    }
    function inside(point){
      const {distance,lane}=road(point,true);
      if(Math.abs(distance-origin)>49*ratio)return false;
      const fraction=competition.wrap(distance,TRACK_LENGTH)/TRACK_LENGTH;
      let limit=courseBoundary(distance)-.23;
      if(course.kind==='ridge'&&fraction>=.369&&fraction<=.443)limit=Math.min(limit,6.93);
      if(course.kind==='forest'&&[.085,.171,.574,.865].some(bridge=>Math.abs(fraction-bridge)*course.meters<6.4))
        limit=Math.min(limit,course.width(distance)+.14);
      return Math.abs(lane)*5<limit;
    }
    const starts=()=>[27,-27,34,-34,21,-21].flatMap(meters=>[-.30,.30,0].map(lane=>{
      const distance=origin+meters*ratio;
      return recoveryPose(distance,lane,course.heading(distance)+(meters>0?0:Math.PI));
    }));
    return {wreck,environment,world:{inside,starts,mass:1200*(target.spec?.mass??1),
      height:point=>road(point).height,overturned:Boolean(target.rollover),
      friction:point=>{
        const {distance,lane}=road(point);
        return physics.rawGrip(course.surface(distance,lane),target.tire,target.spec,weatherNow.grip);
      },
      safeStop:point=>inside(point)&&Math.abs(road(point).lane)<courseBoundary(road(point).distance)/5}};
  }

  function updateRecoveryPanel(job){
    const own=job?.target===player&&!screen;
    const blocked=own&&job.phase==='blocked';
    recoveryPanel.classList.toggle('active',Boolean(own));
    recoveryPanel.classList.toggle('tow-progress',Boolean(own&&!blocked));
    recoveryPanel.classList.toggle('condensed-tow',Boolean(own&&job.condensed&&!blocked));
    ui.hud.classList.toggle('recovering',Boolean(job?.target===player&&!screen));
    recoveryPanel.inert=!blocked;
    recoveryPanel.setAttribute('aria-hidden',String(!own));
    recoveryAlternative.hidden=!blocked;
    if(blocked)setText(recoveryAlternative,'Reset now');
    recoveryProgress.hidden=!own||blocked;
    if(!own)return;
    if(blocked){
      setText(recoveryMessage,'Tow blocked. The marshals are looking for a clear reset position.');
      return;
    }
    const [base,label]=job.phase==='board'&&!job.loadedOnTruck?[65,'Crew clearing the pull zone']:towStages[job.phase]??[0,'Recovery in progress'];
    const fraction=job.phase==='winch'?16*(job.travel??0)/Math.max(.1,job.plan.pull.length):
      job.phase==='approach'||job.phase==='depart'?
        (job.phase==='approach'?16:5)*(job.index??0)/Math.max(1,(job.route??job.plan?.route)?.length??1):0;
    const fractionDone=Math.round(competition.clamp(Math.max(job.progress??0,base+fraction),0,99));
    job.progress=fractionDone;
    if(recoveryProgress.value!==fractionDone)recoveryProgress.value=fractionDone;
    setText(recoveryMessage,label);
  }

  function completePlayerRecovery(){
    player.finishedAt=elapsed;
    if(mode==='championship'||mode==='elimination'){
      player.finished=true;
      state='classifying';
      show('retirement');
    }else finishRace();
  }

  function endRecovery(job){
    if(job.target===player&&player.recoveryRequested){
      const savedDistance=player.distance;
      player.distance=Math.min(savedDistance,player.towStart);
      player.crashed=false;
      if(!resetOnTrack(true)){
        player.crashed=true;
        player.distance=savedDistance;
        job.phase='blocked';
        updateRecoveryPanel(job);
        return;
      }
      player.recoveryRequested=false;
      player.towRecoveredHealth=player.health;
      recovery=null;
      updateRecoveryPanel(null);
      syncCameraControls();
      return;
    }
    job.target.retired=true;
    job.target.handbrake=1;
    job.target.loadLift=0;
    job.target.loadPitch=0;
    recovery=null;
    ui.incident.textContent='';
    updateRecoveryPanel(null);
    if(job.target===player&&screen!=='results'&&screen!=='retirement')completePlayerRecovery();
  }

  function updateRecovery(dt){
    if(!recovery&&recoveryQueue.length){
      const target=recoveryQueue.shift();
      recovery={target,distance:target.crashDistance,lane:target.crashLane,phase:'survey',clock:0,shownAt:elapsed};
    }
    if(!recovery)return;
    const job=recovery,{target}=job;
    job.condensed=options.fastTow&&target===player&&elapsed-job.shownAt>=850;
    if(job.phase==='survey'){
      job.clock+=dt;
      if(job.clock>.23){
        const {world,wreck,environment}=recoveryWorld(target);
        Object.assign(job,winch.create(wreck,recoveryFootprint(target),world,[...environment,...recoveryVehicles(target,target.crashDistance)]),
          {environment,initialDistance:target.crashDistance});
      }
    }else if(job.phase!=='blocked'){
      const obstacles=[...job.environment,...recoveryVehicles(target,target.crashDistance)];
      winch.step(job,dt,obstacles);
      job.showCarriedCable=winch.carriedCableClear(job,obstacles);
      if(job.truck){
        const pose=recoveryProjection(job.truck,target.crashDistance);
        job.distance=pose.distance;job.lane=pose.lane;
      }
      const renderWreck = job.deckCar ?? job.wreck;
      if(renderWreck&&(job.travel>0||job.loadedOnTruck||job.carLoaded>0)){
        const wreck=recoveryProjection(renderWreck,target.crashDistance);
        target.distance=wreck.distance;target.x=wreck.lane;
        if(target!==player)target.lane=wreck.lane;
        target.heading=renderWreck.yaw;
        target.yaw=Math.atan2(Math.sin(target.heading-course.heading(wreck.distance)),Math.cos(target.heading-course.heading(wreck.distance)))*180/Math.PI;
        target.loadLift=job.loadedOnTruck?.86:(job.carLift??0);
        target.loadPitch=job.loadedOnTruck?0:(job.rampPitch??0);
      }
      // Wait until the truck drives well clear of the scene (leaving the frame) before sliding DNF in!
      const departDist=job.initial&&job.truck?Math.hypot(job.truck.x-job.initial.x,job.truck.z-job.initial.z):0;
      if(target===player&&!player.recoveryRequested&&job.phase==='depart'&&!screen&&!job.dnfShown&&(departDist>20||job.clock>3.6)){
        job.dnfShown=true;
        player.finishedAt=elapsed;
        if(mode==='championship'||mode==='elimination'){
          player.retired=true;
          player.finished=true;
          state='classifying';
          show('retirement');
        }else{
          const keepOnDeck=player.retired;
          player.retired=true;
          finishRace();
          player.retired=keepOnDeck;
          ui.start.classList.add('depart-overlay','dnf-centered');
        }
      }
      if(job.phase==='winch'&&job.clock<dt*2)audio.mechanical('winch');
      if(target.rollover&&job.righting!=null)target.rollTilt=target.rollover*(1-job.righting)*1.38;
      if(['righting','winch','secure','depart'].includes(job.phase)){
        target.gear=0;target.engineRev=900;target.throttle=0;
        target.speed=job.phase==='winch'?job.plan.end*job.speed*3.6:0;
        target.handbrake=['righting','winch'].includes(job.phase)?0:1;
      }
    }
    if(job.phase==='blocked'&&target===player&&!player.recoveryRequested){
      target.recoveryBlocked=true;
      endRecovery(job);
      return;
    }
    if(job.phase==='blocked'&&target===player&&player.recoveryRequested){
      job.retryAt??=elapsed+1150;
      if(elapsed>=job.retryAt){
        job.retryAt=elapsed+1150;
        endRecovery(job);
        return;
      }
    }
    if(job.phase==='complete'||(job.phase==='blocked'&&target!==player)){endRecovery(job);return;}
    updateRecoveryPanel(job);
    if(target!==player&&Math.abs(courseGap(job.distance,player.distance))<course.ratio*100)setText(ui.incident,'CAUTION · VEHICLE RECOVERY');
  }

  function recoverySpace(car){
    if(!recovery?.truck||recovery.target===car)return true;
    const pose=recoveryPose(car.distance,laneOf(car),car.heading??course.heading(car.distance)+(car.yaw??0)*Math.PI/180);
    const actors=[recovery.worker,recovery.worker2,recovery.driverActor];
    if(Math.hypot(pose.x-recovery.truck.x,pose.z-recovery.truck.z)>12&&
      !actors.some(actor=>actor&&Math.hypot(pose.x-actor.x,pose.z-actor.z)<4))return true;
    const footprint=recoveryFootprint(car);
    const cable=winch.cableObstacle(recovery);
    return !winch.overlaps(pose,footprint,{...recovery.truck,...winch.truckSize})&&
      !actors.some(actor=>actor&&winch.overlaps(pose,footprint,{...actor,radius:.37}))&&
      !(cable&&winch.overlaps(pose,footprint,cable));
  }

  // A car that reaches the tow truck or its crew slows within about .3 s and is nudged back out of their way.
  function easeClear(car,dt){
    car.speed*=Math.exp(-dt/.09);
    if(Math.abs(car.speed)<.4)car.speed=0;
    car.recoil=physics.RECOIL;
    const heading=course.heading(car.distance),pose=recoveryPose(car.distance,laneOf(car));
    let nearest=recovery.truck,gap=Math.hypot(pose.x-nearest.x,pose.z-nearest.z)-3;
    for(const actor of [recovery.worker,recovery.worker2,recovery.driverActor]){
      if(!actor)continue;
      const d=Math.hypot(pose.x-actor.x,pose.z-actor.z);
      if(d<gap){gap=d;nearest=actor;}
    }
    const dx=pose.x-nearest.x,dz=pose.z-nearest.z,m=Math.hypot(dx,dz)||1,push=1.4*dt/m;
    const across=(dx*Math.cos(heading)-dz*Math.sin(heading))*push,along=(dx*Math.sin(heading)+dz*Math.cos(heading))*push;
    const limit=(courseBoundary(car.distance)-2.2)/5,lane=competition.clamp(laneOf(car)+across/5,-limit,limit);
    car.distance+=along*course.ratio;
    if(car===player)car.x=lane;else car.lane=lane;
  }

  function resetOnTrack(force=false) {
    if(state!=='racing'||player.finished||player.eliminatedAt!=null||(!force&&player.recoveryRequested))return false;
    if(mode==='practice'){
      if(recovery?.target===player)recovery=null;
      recoveryQueue=recoveryQueue.filter(car=>car!==player);
      Object.assign(player,physics.makeMotion(),{distance:Math.min(player.distance,player.nextGate*GATE_SPACING-4),x:0,yaw:0,heading:null,
        crashed:false,retired:false,health:Math.max(1,player.health),towRecoveredHealth:player.health,recoveryStamp:(player.recoveryStamp??0)+1});
      clearInputs();return true;
    }
    if (player.crashed || (!force&&elapsed < resetUntil)) return false;
    const origin = Math.min(player.distance,player.nextGate*GATE_SPACING-22,routeViolation?(player.nextGate-1)*GATE_SPACING+1:Infinity);
    const traffic = racers.filter(car => !car.retired && !car.finished && car.eliminatedAt==null);
    const [width,,length]=player.spec.size;
    const activeTruck = recovery?.truck&&recovery.phase!=='complete' ? recovery : null;
    const gap = (a,b) => ((a-b+TRACK_LENGTH/2)%TRACK_LENGTH+TRACK_LENGTH)%TRACK_LENGTH-TRACK_LENGTH/2;
    let spot = null;
    const footprint=recoveryFootprint(player);
    for (let back=0;back<=300 && spot===null;back+=24) {
      const distance = origin-back;
      if (activeTruck && (Math.abs(gap(activeTruck.distance,distance))<128 ||
        Math.abs(gap(activeTruck.target.crashDistance,distance))<100)) continue;
      for(const lane of [0,-.26,.26]){
        const pose=recoveryPose(distance,lane);
        const safe=traffic.every(car=>{
          const offset=gap(car.distance,distance);
          if(Math.abs(offset)>130*course.ratio)return true;
          const carPose=recoveryPose(car.distance,car.lane,car.heading??course.heading(car.distance)+(car.yaw??0)*Math.PI/180);
          if(winch.overlaps(pose,footprint,{...carPose,...recoveryFootprint(car)}))return false;
          return Math.abs(car.lane-lane)>.27*(1+width)||offset>65*length||offset<-(56*length+Math.max(0,car.speed)*.44);
        });
        if(!safe||sceneActive&&scene3D.recoveryObstacles(pose).some(obstacle=>winch.overlaps(pose,footprint,obstacle)))continue;
        spot={distance,lane};break;
      }
    }
    if (spot === null) {
      resetNotice = 'WAIT FOR A CLEAR RESET SPOT';
      resetNoticeUntil = elapsed + 1600;
      return false;
    }
    Object.assign(player,physics.makeMotion(),{ distance:spot.distance, x:spot.lane, yaw:0, recoveryStamp:(player.recoveryStamp??0)+1,
      heading:null, fieldContact:null, impactVisual:0, surface:course.surface(spot.distance,spot.lane),towRecoveredHealth:player.health,
      impactUntil:Math.max(player.impactUntil ?? 0,elapsed+450) });
    clearInputs();
    lapValid=false;routeViolation=false;player.routeViolation=false;
    penalty += physics.RESET_PENALTY;
    if(recorder)recorder.metrics.recoveries++;
    raceEvent('recovery','Player reset · +4.0 s');
    if(mode==='career'){careerRecoveries++;careerRouteFault=false;}
    resetUntil = elapsed + 1700;
    resetNotice = 'VEHICLE RECOVERED · +4.0 SEC';
    resetNoticeUntil = elapsed + 2200;
    return true;
  }

  function checkGate(previousDistance) {
    const gateDistance=player.nextGate*GATE_SPACING;
    if(player.crashed||player.finished||routeViolation||player.speed<=0||Math.abs(player.yaw)>94||Math.abs(player.x)*5>=course.width(gateDistance)*.94||
      previousDistance>=gateDistance||player.distance<gateDistance)return;
    splitAt(player,player.nextGate,elapsed+penalty);
    raceEvent('checkpoint','Checkpoint '+((player.nextGate-1)%GATES_PER_LAP+1));
    if(player.nextGate%GATES_PER_LAP===0)raceEvent('lap','Lap '+Math.ceil(player.nextGate/GATES_PER_LAP)+' completed');
    const gate=(player.nextGate-1)%GATES_PER_LAP+1;
    if([3,6,8].includes(gate)){
      const stamp=elapsed-lapStarted;
      const previous=sectorMarks.at(-1)??0;
      sectorMarks.push(stamp);
      lapSectors.push(stamp-previous);
      if(mode!=='practice')audio.event('checkpoint');
    }
    player.nextGate++;
    if(gate!==GATES_PER_LAP)return;
    if(mode!=='practice'){
      lapTimes.push(elapsed+penalty-lapStarted-(player.lapPenalty??0));
      completedSectors.push(lapSectors.slice());
    }
    lapStarted=elapsed;
    player.lapPenalty=penalty;
    lapSectors=[];sectorMarks=[];
    const limit=raceLaps();
    if(['quick','championship','trial','career'].includes(mode)&&player.lap===limit){
      player.finishedAt=elapsed;player.finishTime=elapsed+penalty;
      raceEvent('finish','Player crossed the finish line');
      captureRace(true);
      player.finished=true;player.speed=0;
      clearInputs();
      finishRace();
      return;
    }
    player.lap++;
  }

  let rivalTraffic=[];
  function moveCanvasCar(car,rotation,travel){return physics.sweepSteps(car,rotation,travel,course,sweepCanvasCar);}
  function sweepCanvasCar(car,rotation,travel){
    const d=car.distance;
    // The Canvas fallback keeps a heading relative to its projected road.
    const heading = car.yaw*Math.PI/180+rotation;
    const dx=Math.sin(heading+car.slip)*travel/course.ratio;
    const dz=Math.cos(heading+car.slip)*travel/course.ratio;
    const start=(car.x??car.lane)*5,end=start+dx;
    let hit=null;
    const [sx,,sz]=car.spec.size;
    const limit=courseBoundary(d)-Math.abs(Math.cos(heading))*.94*sx-Math.abs(Math.sin(heading))*1.87*sz;
    if(Math.abs(end)>limit && Math.sign(end)*dx>0) {
      const side=Math.sign(end);
      hit={id:'fence-'+side,type:'fence',nx:-side,nz:0,
        t:Math.max(0,Math.min(1,(side*limit-start)/dx))};
    }
    if(Math.abs(start)>7.8 || Math.abs(end)>7.8){
      const trees=fallbackTrees.flatMap(tree=>{
        const gap=courseGap(tree.fraction*TRACK_LENGTH,d);
        return Math.abs(gap)<38?[{...tree,x:tree.lane*5,z:gap/course.ratio}]:[];
      });
      for(const bumper of [-1.04*sz,1.04*sz]){
        const x=Math.sin(heading)*bumper,z=Math.cos(heading)*bumper;
        const contact=physics.sweepObstacle([start+x,z],[end+x,z+dz],trees,.93*sx,hit?.t??1);
        if(contact)hit=contact;
      }
    }
    const fraction=hit?.t??1;
    const clearance=Math.min(.22,.025+(hit?.penetration??0));
    const x=Math.max(-FIELD_LIMIT,Math.min(FIELD_LIMIT,(start+dx*fraction+(hit?.nx??0)*clearance)/5));
    const distance=d+(dz*fraction+(hit?.nz??0)*clearance)*course.ratio;
    const roadTurn=course.heading(distance)-course.heading(d);
    const yaw=Math.atan2(Math.sin(heading-roadTurn),Math.cos(heading-roadTurn))*180/Math.PI;
    const impact=hit?{...hit,nx:hit.nx*Math.cos(heading)-hit.nz*Math.sin(heading),
      nz:hit.nx*Math.sin(heading)+hit.nz*Math.cos(heading)}:null;
    return {x,distance,yaw,impact,heading:null};
  }

  function compactWheelPaths(car,metres){
    const yaw=car.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
    const halfAxle=car.spec.wheelbase*.5,halfWidth=car.spec.size[0]*.865;
    const lane=laneOf(car)*5;
    for(let i=0;i<4;i++){
      const contact=car.wheels?.[i]?.contact??1;
      if(contact<=0)continue;
      const x=i%2?halfWidth:-halfWidth,z=i<2?halfAxle:-halfAxle;
      roadState.stamp(car.distance+(z*c-x*s)*course.ratio,lane+x*c+z*s,
        metres*.5*contact,Math.abs(car.slip)+car.brake*.3);
    }
  }

  function driveRival(r,dt){
    if(elapsed<r.launchAt)return;
    const level=competition.levels[difficulty],ratio=course.ratio,distance=r.distance;
    const surface=course.surface(distance,r.lane);
    if(elapsed>=r.decideAt||r.target==null){
      const traffic=rivalTraffic.filter(other=>other!==r&&Math.abs(courseGap(other.distance,distance))<ratio*125)
        .map(other=>other===player||other===recovery?{...other,lane:other===player?player.x:other.lane??0,speed:other.speed??0}:other);
      opponentsAI.decide(r,course,roadState,weatherNow,level,traffic,elapsed);
    }
    const target=r.target,error=target-r.speed;
    const yaw=r.yaw*Math.PI/180;
    const speed=Math.max(0,r.speed)/3.6;
    const look=5+speed*.53;
    const turn=course.bend(distance+ratio*look*.45)/18;
    const crossTrack=(r.targetLane-r.lane)*5;
    const desiredAngle=Math.atan2(crossTrack,look);
    const rate=turn*speed+(desiredAngle-yaw-r.slip)*2.7;
    const demand=competition.clamp(rate/(1.97-.96*r.speed/r.spec.cap),-1,1);
    const input={gas:competition.clamp((error+2.2)/9,0,1)*Math.min(1,level.pace),
      brake:competition.clamp((-error-1.3)/10,0,1),steer:demand};
    const {samples,grade}=physics.sampleRoad(r,course,roadState);
    const {rotation,travel}=physics.step(r,input,surface,dt,1,{ratio,grip:weatherNow.grip,grade,samples});
    const progress=travel/ratio;
    const lastLane=r.lane;
    if(travel){
      const motion=sceneActive?scene3D.movePlayer(r,rotation,travel):moveCanvasCar(r,rotation,travel);
      r.lane=motion.x;r.distance=motion.distance;r.yaw=motion.yaw;
      const hit=motion.impact;
      if(hit){
        const response=physics.impactResponse(r.speed,r.slip,hit.nx,hit.nz,hit.type,r.spec.mass);
        if(response){
          if(r.fieldContact?.id!==hit.id||elapsed>=r.fieldContact.until){
            if(hit.type!=='snowbank')damageCar(r,physics.damageForImpact(response.approach),hit);
            if(response.approach>10)r.recoil=physics.RECOIL;
            r.fieldContact={id:hit.id,until:elapsed+1000};
          }
          if(!r.crashed){r.speed=response.speed;r.slip=response.slip;}
        }
      }
    }
    r.laneRate=(r.lane-lastLane)/dt;
    compactWheelPaths(r,Math.abs(progress));
    const outside=Math.abs(r.lane)*5>course.width(r.distance);
    const missed=r.distance>=r.nextGate*GATE_SPACING&&(Math.abs(r.lane)*5>=course.width(r.nextGate*GATE_SPACING)*.94||r.speed<1);
    r.stranded=(missed||outside&&r.speed<12)?(r.stranded??0)+dt:Math.max(0,(r.stranded??0)-dt*2);
    if(missed)r.distance=Math.min(r.distance,r.nextGate*GATE_SPACING-.01);
    if(r.stranded>2.5&&!r.crashed)resetRival(r);
  }

  function resetRival(car){
    const distance=Math.min(car.distance,(car.nextGate-.12)*GATE_SPACING)-course.ratio*4;
    for(const lane of [0,-.32,.32]){
      if(Math.abs(lane)*5>course.width(distance)-1.1)continue;
      const pose=recoveryPose(distance,lane),shape=recoveryFootprint(car);
      if(recoveryVehicles(car,distance).some(other=>winch.overlaps(pose,shape,other))||
        sceneActive&&scene3D.recoveryObstacles(pose).some(other=>winch.overlaps(pose,shape,other)))continue;
      Object.assign(car,physics.makeMotion(),{distance,lane,yaw:0,laneRate:0,stranded:0,decideAt:0,
        adjustedTime:(car.adjustedTime??0)+physics.RESET_PENALTY,launchAt:elapsed+700});
      return true;
    }
    return false;
  }

  function rivalContact(a,b){
    if(a.crashed&&b.crashed||a.finished||b.finished||a.retired||b.retired||a.eliminatedAt!=null||b.eliminatedAt!=null)return;
    const width=(recoveryFootprint(a).wide+recoveryFootprint(b).wide)*.97;
    const long=(recoveryFootprint(a).long+recoveryFootprint(b).long)*.93;
    const dx=(a.lane-b.lane)*5,dz=courseGap(a.distance,b.distance)/course.ratio;
    if(Math.abs(dx)>=width||Math.abs(dz)>=long)return;
    const px=(a.beforeLane-b.beforeLane)*5,pz=courseGap(a.beforeDistance,b.beforeDistance)/course.ratio;
    const side=Math.abs(px)>=width||Math.abs(pz)<long&&Math.abs(dx)/width>Math.abs(dz)/long;
    const sign=Math.sign(side?dx:dz)||1;
    const closing=Math.max(0,side?-sign*(a.laneRate-b.laneRate)*18:-sign*(a.speed-b.speed));
    if(side){
      const correction=(width-Math.abs(dx)+.04)*sign/5;
      if(!a.crashed){a.lane+=correction*(b.crashed?1:.5);a.laneRate=0;}
      if(!b.crashed){b.lane-=correction*(a.crashed?1:.5);b.laneRate=0;}
    }else{
      const rear=sign<0?a:b,front=sign<0?b:a;
      if(rear.crashed){
        if(front.beforeDistance>=rear.distance+(long+.04)*course.ratio)front.distance=front.beforeDistance;
        front.speed=Math.max(0,front.speed);
      }else{
        rear.distance=Math.min(rear.distance,front.distance-(long+.04)*course.ratio);
        rear.speed=Math.min(rear.speed,Math.max(0,front.speed*.90));
      }
    }
    if(closing<5)return;
    const amount=physics.damageForImpact(closing)*physics.CAR_DAMAGE*2/(a.spec.mass+b.spec.mass);
    if(closing>10)a.recoil=b.recoil=physics.RECOIL;
    damageCar(a,amount*b.spec.mass,{type:'vehicle',nx:side?sign:0,nz:side?0:sign});
    damageCar(b,amount*a.spec.mass,{type:'vehicle',nx:side?-sign:0,nz:side?0:-sign});
  }
  function updateWindshield(dt){
    if(!player||state!=='racing')return;
    const speed=Math.abs(player.speed);
    player.frost=Math.min(1,player.frost+weatherNow.snow*(.013+speed*.000085+weatherNow.wind*.0013)*dt);
    const mode=options.wipers;
    if(!player.wiperCycle&&(player.wiperPending>0||(mode===1&&player.frost>.18))){
      player.wiperPending=Math.max(0,player.wiperPending-1);
      player.wiperCycle=.0001;
      if(insideCar())audio.mechanical('wiper');
    }
    if(player.wiperCycle){
      const previous=player.wiperCycle;
      player.wiperCycle+=dt*(weatherNow.snow>.65?1.25:.94);
      if(previous<.48&&player.wiperCycle>=.48)player.frost*=.19;
      if(player.wiperCycle>=1)player.wiperCycle=0;
    }
    player.wiperAngle=player.wiperCycle?Math.sin(Math.PI*player.wiperCycle):0;
  }
  const frostPoints=Array.from({length:105},(_,i)=>({
    x:.15+Math.abs(Math.sin(i*12.713))*.9,
    y:Math.abs(Math.sin(i*3.373+.53)),
    r:Math.abs(Math.sin(i))
  }));
  function drawWindshield(){
    const frost=player.frost??0;
    const damage=player.damage?.glass??0;
    if(frost<.018&&damage===0&&weatherNow.snow<.05)return;
    // The glass slides away on screen as the driver turns their head.
    const {yaw=0,pitch=0}=scene3D.viewState();
    if(Math.abs(yaw)>.95)return;
    const bottom=H*.52,top=H*.10;
    ctx.save();
    ctx.translate(-Math.tan(yaw)*H*.688,Math.tan(pitch)*H*.688);
    ctx.beginPath();
    ctx.moveTo(W*.28,top);ctx.lineTo(W*.97,top);
    ctx.lineTo(W*1.02,bottom);ctx.lineTo(W*.18,bottom);ctx.closePath();ctx.clip();
    if(frost>=.018){
      const fog=ctx.createLinearGradient(0,top,0,bottom);
      fog.addColorStop(0,`rgba(204,225,237,${frost*.12})`);
      fog.addColorStop(.55,`rgba(198,218,229,${frost*.035})`);
      fog.addColorStop(1,`rgba(218,237,243,${frost*.17})`);
      ctx.fillStyle=fog;ctx.fillRect(0,top,W,bottom-top);
      const count=Math.round(frost*[20,45,84][options.snow]);
      const wipe=player.wiperAngle??0;
      ctx.fillStyle='rgba(240,249,255,.62)';
      for(let i=0;i<count;i++){
        const p=frostPoints[i],x=p.x*W,y=top+p.y*(bottom-top);
        if(wipe>.02){
          const dx=x-W*.32,dy=bottom-y;
          if(dx*dx+dy*dy<H*H*.2209){
            const angle=Math.atan2(dy,dx);
            if(angle>0&&angle<wipe*1.7)continue;
          }
        }
        ctx.beginPath();ctx.arc(x,y,1+p.r*(1+frost*2),0,TAU);ctx.fill();
      }
    }
    if(!reducedMotion()&&weatherNow.snow>.15){
      ctx.fillStyle='rgba(231,248,255,.42)';
      const splashes=Math.round(weatherNow.snow*12*(options.snow+1)/3);
      for(let i=0;i<splashes;i++){
        const age=((elapsed+761*i)%1920)/1920;
        if(age>.14)continue;
        ctx.beginPath();ctx.arc(W*(.22+.76*Math.abs(Math.sin(i*6.37))),top+(bottom-top)*Math.abs(Math.cos(i*2.5)),
          2.3*(1-age*4),0,TAU);ctx.fill();
      }
    }
    if(damage>.08){
      const x=W*.58,y=top+(bottom-top)*.68;
      ctx.strokeStyle=`rgba(214,235,248,${Math.min(.83,damage*2)})`;ctx.lineWidth=1.2;
      for(let i=0;i<Math.round(4+damage*6);i++){
        const a=i*1.94,reach=H*(.03+damage*.12)*(1+(i%3)*.28);
        ctx.beginPath();ctx.moveTo(x,y);
        ctx.lineTo(x+Math.cos(a)*reach*.47,y+Math.sin(a)*reach*.47);
        ctx.lineTo(x+Math.cos(a+.18)*reach,y+Math.sin(a+.18)*reach);ctx.stroke();
      }
    }
    ctx.restore();
  }

  function playerRivalContact(rival,before,dt){
    if(!liveCar(player)||player.finished||rival.retired)return;
    const gap=courseGap(rival.distance,player.distance);
    if(Math.abs(gap)>course.ratio*5.4||Math.abs(rival.lane-player.x)>.47){
      rival.contact=false;return;
    }
    const currentHeading=player.heading??course.heading(player.distance)+player.yaw*Math.PI/180;
    const start=recoveryPose(before.distance,before.lane,currentHeading);
    const end=recoveryPose(player.distance,player.x,currentHeading);
    const rivalHeading=course.heading(rival.distance)+rival.yaw*Math.PI/180;
    const other=recoveryPose(rival.distance,rival.lane,rivalHeading);
    const otherBefore=recoveryPose(before.rivalDistance,before.rivalLane??rival.lane,rivalHeading);
    const shape={...other,...recoveryFootprint(rival),id:'rival-'+rival.id,type:'vehicle'};
    const footprint=recoveryFootprint(player);
    let hit=null;
    for(const z of [-footprint.long+footprint.wide,0,footprint.long-footprint.wide]){
      const a=winch.offset(start,0,z),b=winch.offset(end,0,z);
      const contact=physics.sweepObstacle([a.x+other.x-otherBefore.x,a.z+other.z-otherBefore.z],[b.x,b.z],[shape],footprint.wide,hit?.t??1);
      if(contact)hit=contact;
    }
    if(!hit){
      if(!winch.overlaps(end,footprint,shape))return;
      const dx=end.x-other.x,dz=end.z-other.z,norm=Math.hypot(dx,dz)||1;
      hit={t:0,nx:dx/norm,nz:dz/norm};
    }
    const fraction=Math.max(0,hit.t-.04);
    const lastDistance=player.distance,lastLane=player.x;
    player.distance=before.distance+(lastDistance-before.distance)*fraction;
    player.x=before.lane+(lastLane-before.lane)*fraction;
    if(rival.contact)return;
    rival.contact=true;
    const vx=(end.x-start.x-(other.x-otherBefore.x))/dt;
    const vz=(end.z-start.z-(other.z-otherBefore.z))/dt;
    const approach=Math.max(0,-(vx*hit.nx+vz*hit.nz)*3.6);
    if(approach<3)return;
    const relative=hit.nx*Math.sin(currentHeading)+hit.nz*Math.cos(currentHeading);
    const sideways=hit.nx*Math.cos(currentHeading)-hit.nz*Math.sin(currentHeading);
    const otherNormal=hit.nx*Math.sin(rivalHeading)+hit.nz*Math.cos(rivalHeading);
    const massShare=rival.spec.mass/(player.spec.mass+rival.spec.mass);
    player.speed=physics.contactSpeed(player.speed,relative,approach*massShare*1.12);
    player.slip+=sideways*approach*.006;
    if(!rival.crashed)rival.speed=Math.max(0,physics.contactSpeed(rival.speed,-otherNormal,approach*(1-massShare)*1.12));
    if(approach>10)player.recoil=rival.recoil=physics.RECOIL;
    damageCar(player,physics.damageForImpact(approach)*physics.CAR_DAMAGE*massShare*2,{nx:sideways,nz:relative,type:'vehicle'});
    damageCar(rival,physics.damageForImpact(approach)*physics.CAR_DAMAGE*(1-massShare)*2,
      {nx:-(hit.nx*Math.cos(rivalHeading)-hit.nz*Math.sin(rivalHeading)),nz:-otherNormal,type:'vehicle'});
  }

  function update(dt) {
    if(!sceneActive)snow.forEach((f, i) => {
      f.y += (65 + Math.abs(player.speed) * .55) * f.depth * dt;
      f.x += (weatherNow.wind*5+f.drift - (keys.left ? 35 : 0) + (keys.right ? 35 : 0)) * dt;
      if (f.y > H + 8 || f.x < -20 || f.x > W + 20) snow[i] = makeFlake(false);
    });
    if(state==='countdown'){
      countdown-=dt;
      if(countdown<=0){
        state='racing';lapStarted=0;
        ui.countdown.textContent='GO!';
        ui.countdown.classList.add('go');
        delete ui.countdown.dataset.lights;
        audio.beep(true);
      }else{
        const n=Math.min(3,Math.ceil(countdown));
        ui.countdown.dataset.lights=String(4-n);
        if(n!==countdownCue){
          countdownCue=n;
          ui.countdown.textContent=n;
          audio.beep(false);
        }
      }
      return;
    }
    if (state !== 'racing' && state !== 'classifying') return;

    elapsed += dt * 1000;
    if(elapsed>=520&&ui.countdown.textContent==='GO!')ui.countdown.textContent='';
    weatherNow=changeWeather();
    updateWindshield(dt);
    const previousDistance = player.distance;
    const previousLane = player.x;
    const previousRecoveryStamp=player.recoveryStamp;
    if(liveCar(player)&&!player.finished){
      if(raceAssists.autoBrake)currentTarget=assistTarget(player.distance,player.speed);
      drivePlayer(dt);
      if(!testSurface&&!player.crashed){
        const progress=Math.abs(player.distance-previousDistance)/course.ratio;
        compactWheelPaths(player,progress);
      }
      if(mode==='career'&&player.speed>38&&Math.abs(player.slip)>.14&&Math.abs(player.slip)<.60&&
        Math.abs(player.x)*5<course.width(player.distance)&&Math.abs(player.yaw)<42)careerDrift+=dt;
      if(testRun){
        const meters=Math.hypot((player.distance-previousDistance)/course.ratio,(player.x-previousLane)*5);
        testing.measure(testRun,player,drivingInput,meters,elapsed,dt,
          {surface:trackData.surfaces[player.surface],weather:weatherNow.name,grip:player.grip,day:timeLabels[dayMode],tire:player.tire.name});
      }
      if(!academyRun&&!testActive){
        sessionDistance+=Math.abs(player.distance-previousDistance)/course.ratio;
        peakSpeed=Math.max(peakSpeed,Math.abs(player.speed));
      }
      const outside=Math.abs(player.x)*5>course.width(player.distance);
      if(mode==='trial'&&(outside||player.distance<previousDistance-1.25))lapValid=false;
      if(Math.abs(player.x)*5>course.width(player.distance)+3.8&&mode!=='practice'){
        routeViolation=true;player.routeViolation=true;
      }
      if(player.distance>=player.nextGate*GATE_SPACING+3){lapValid=false;if(mode==='career')careerRouteFault=true;}
      sampleTrial();updateGuidance();
    } else if (player.crashed && player.coasting && !player.retired) {
      // Smoothly roll a wrecked 0-health car to a stop while pouring out smoke.
      const spd = Math.abs(player.speed);
      const decel = 18 + spd * 0.42;
      const nextSpd = Math.max(0, spd - decel * dt);
      const travel = player.speed * course.ratio / 3.6 * dt;
      player.speed = Math.sign(player.speed) * nextSpd;
      player.slip *= Math.exp(-3 * dt);
      if (travel && sceneActive) {
        const {impact: contact, ...move} = scene3D.movePlayer(player, player.slip * 0.12 * dt, travel);
        Object.assign(player, move);
        if (contact && nextSpd > 8) { player.speed *= 0.65; shake = Math.max(shake, 4); player.impactVisual = Math.max(player.impactVisual ?? 0, 0.45); }
      } else if (travel) {
        player.distance += travel;
      }
      player.crashDistance = player.distance;
      player.crashLane = player.x;
      player.crashHeading = player.heading ?? course.heading(player.distance) + player.yaw * Math.PI / 180;
      if (nextSpd < 0.8) {
        player.speed = 0;
        player.coasting = false;
        player.handbrake = 1;
        if (!recovery && !recoveryQueue.includes(player)) recoveryQueue.unshift(player);
      }
    }
    if (!sceneActive) updatePowder(dt);

    rivalTraffic=[...racers,player];
    if(recovery&&recovery.phase!=='dispatch')rivalTraffic.push(recovery);
    for(const rival of racers){rival.beforeDistance=rival.distance;rival.beforeLane=rival.lane;}
    racers.forEach(r => {
      if (r.retired || r.finished || r.eliminatedAt!=null) return;
      const previousRivalDistance=r.distance,previousRivalLane=r.lane;
      if(!r.crashed){
        driveRival(r,dt);
        if(!recoverySpace(r)){r.distance=previousRivalDistance;r.lane=previousRivalLane;easeClear(r,dt);r.decideAt=0;}
      }
      playerRivalContact(r,{distance:previousDistance,lane:previousLane,rivalDistance:previousRivalDistance,rivalLane:previousRivalLane},dt);
    });
    for(let i=0;i<racers.length;i++)for(let j=i+1;j<racers.length;j++)rivalContact(racers[i],racers[j]);
    racers.forEach(r=>{
      if(r.retired||r.finished||r.eliminatedAt!=null)return;
      const gate=r.nextGate*GATE_SPACING;
      if(!r.crashed&&r.distance>=gate&&Math.abs(r.lane)*5<course.width(gate)*.94){
        const gateInLap=(r.nextGate-1)%GATES_PER_LAP+1;
        if(gateInLap===GATES_PER_LAP)raceEvent('lap',driverName(r.id)+' completed lap '+Math.ceil(r.nextGate/GATES_PER_LAP),r.id);
        if([3,6,8].includes(gateInLap))r.splits.push(elapsed-r.lapStarted);
        if(gateInLap===GATES_PER_LAP){r.laps.push(elapsed-r.lapStarted);r.lapStarted=elapsed;r.splits=[];}
        splitAt(r,r.nextGate,elapsed+r.adjustedTime);
        if(mode!=='elimination'&&r.nextGate===GATES_PER_LAP*raceLaps()){
          raceEvent('finish',driverName(r.id)+' crossed the finish line',r.id);
          r.finished=true;r.finishTime=elapsed+(r.adjustedTime??0);
        }
        r.nextGate++;
      }
    });
    updateRecovery(dt);

    player.rank=playerRank();
    if(recorder){
      recorder.integrate(recordCars,dt,player.crashed||player.recoveryStamp!==previousRecoveryStamp?0:
        Math.hypot((player.distance-previousDistance)/course.ratio,(player.x-previousLane)*5),player.surface);
      if(elapsed>1250&&!player.crashed&&player.speed>12){
        for(const r of racers)if(r.ahead&&liveCar(r)&&competition.compare(player,r,GATE_SPACING)<0)
          raceEvent('overtake','Passed '+driverName(r.id));
      }
      const offRoad=player.surface==='offroad',drifting=player.speed>24&&Math.abs(player.slip)>.14;
      if(offRoad&&!replayOffRoad)raceEvent('offroad','Off road');
      if(drifting&&!replayRoadDrag)raceEvent('drift','Drift');
      replayOffRoad=offRoad;replayRoadDrag=drifting;
      if(recovery&&recovery.phase!==replayPhase){
        if(['survey','winch','depart','blocked'].includes(recovery.phase))raceEvent('recovery',driverName(recovery.target.id)+' · '+recovery.phase,recovery.target.id);
        replayPhase=recovery.phase;
      }
      if(!recovery)replayPhase='';
    }
    for(const r of racers)r.ahead=competition.compare(r,player,GATE_SPACING)<0;
    if(state==='racing'){
      checkGate(previousDistance);
      if(state==='racing')player.rank=playerRank();
    }
    if(state==='racing'&&academyRun&&!academyComplete){
      const result=academyRules.observe(academyRun,player,drivingInput,player.nextGate,course,dt,previousDistance);
      if(result.complete){
        academyComplete=true;
        academyProgress.done[academyRun.index]=true;save('academy',academyProgress);
        audio.event('finish');clearInputs();state='finished';show('academy-result');
      }else coach(result.text);
    }
    const activeRace=state==='racing'||state==='classifying';
    if(activeRace&&state==='classifying'&&['quick','championship'].includes(mode)&&player.finished&&
      (racers.every(r=>r.finished||r.retired)||elapsed-(player.finishedAt??elapsed)>45000))finishRace();
    if(state==='racing'||state==='classifying')nextElimination();
    if (!player.crashed && state === 'racing') {
      const status=player.speed*Math.cos(player.yaw*Math.PI/180)<-6?'WRONG WAY':player.surface==='offroad'?'OFF TRACK':player.health<=25?'CRITICAL VEHICLE DAMAGE':'';
      if(warning!==status){warning=status;warningEnd=elapsed+2300;}
      const resetKey=inputDevice==='touch'?'TAP RESET':'PRESS '+actionHint('recover')+' TO RESET';
      const note = recovery?.target!==player&&recovery&&Math.abs(courseGap(recovery.distance,player.distance))<course.ratio*100?'CAUTION · VEHICLE RECOVERY':elapsed < resetNoticeUntil ? resetNotice
        : player.eliminatedAt!=null?'ELIMINATED · SPECTATING': routeViolation||player.distance >= player.nextGate*GATE_SPACING ? 'MISSED CHECKPOINT · '+resetKey : elapsed<warningEnd?warning:'';
      if (ui.incident.textContent !== note) ui.incident.textContent = note;
    }
    captureRace();
    shake *= Math.pow(.03, dt); flash = Math.max(0, flash - dt);
    if (player.impactVisual) player.impactVisual *= Math.exp(-9*dt);
  }

  const drivingInput={};
  const surfaceNow=(distance,lane)=>{
    const natural=course.surface(distance,lane);
    return testActive&&testSurface&&natural!=='offroad'?testSurface:natural;
  };
  function drivePlayer(dt) {
    player.surface=surfaceNow(player.distance,player.x);
    const d=player.distance;
    const {samples,grade}=physics.sampleRoad(player,course,roadState,testActive?testSurface:null);
    const digital=Number(keys.right)-Number(keys.left);
    const steered=keys.left||keys.right?digital*(inputDevice==='touch'?options.touchSensitivity/100:1):
      wheelInput?wheelInput.steer:padInput.steer??0;
    drivingInput.steer=competition.clamp(steered,-1,1);
    drivingInput.gas=keys.gas?1:padInput.gas??0;
    drivingInput.brake=keys.brake?1:padInput.brake??0;
    drivingInput.handbrake=keys.handbrake||padInput.handbrake;
    const {rotation,travel}=physics.step(player,drivingInput,player.surface,dt,options.steer/100,
      {ratio:course.ratio,grip:weatherNow.grip,grade,samples,handling:options.handling,assists:raceAssists,targetSpeed:currentTarget});
    if(player.landing>1.3)audio.mechanical('landing');
    if(player.landing>2.1){
      player.yawRate*=.78;
      shake=Math.max(shake,player.landing*.8);
      if(player.landing>3.8)strainSuspension(player,(player.landing-3.6)*.02);
    }
    const pedalLag=1-Math.exp(-22*dt);
    player.gasPedal=(player.gasPedal??0)+(drivingInput.gas-(player.gasPedal??0))*pedalLag;
    player.brakePedal=(player.brakePedal??0)+(Math.max(drivingInput.brake,player.brake)-(player.brakePedal??0))*pedalLag;
    let impact;
    const previous={distance:d,x:player.x,yaw:player.yaw,heading:player.heading};
    if (travel && sceneActive) {
      const {impact:contact,...move}=scene3D.movePlayer(player,rotation,travel);
      Object.assign(player,move);
      impact=contact;
    } else if (travel) {
      const {impact:contact,...move}=moveCanvasCar(player,rotation,travel);
      Object.assign(player,move);
      impact=contact;
    }
    if(!recoverySpace(player)){
      Object.assign(player,previous);
      easeClear(player,dt);
    }
    if (impact) {
      const response=physics.impactResponse(player.speed,player.slip,impact.nx,impact.nz,impact.type,player.spec.mass);
      if(!response)return;
      const fresh=player.fieldContact?.id!==impact.id || elapsed>=player.fieldContact.until;
      if(fresh && response.impact>10){
        shake=Math.max(shake,2.5+response.impact*.16);
        player.impactVisual=Math.max(player.impactVisual??0,Math.min(1.2,response.impact/36));
      }
      if(fresh && response.approach>10){
        player.fieldContact={id:impact.id,until:elapsed+1000};
        player.recoil=physics.RECOIL;
        // A snowbank is soft: it slows the car and costs no health.
        if(impact.type!=='snowbank')damageCar(player,physics.damageForImpact(response.approach),impact);
      }
      if(!player.crashed){
        player.speed=response.speed;
        player.slip=response.slip;
        player.yawRate+=impact.nx*competition.clamp(response.impact/135,0,.46)*(impact.offset??0);
      }
    }
  }

  function updatePowder(dt) {
    if (insideCar()) {
      powder.length = 0;
      return;
    }
    for (const particle of powder) {
      particle.age += dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 125 * dt;
    }
    powder = powder.filter(particle => particle.age < particle.life);
    if (player.speed < 25 || reducedMotion()) return;
    powderCarry += dt * player.speed * ((player.surface === 'offroad' ? .30 : .13)+Math.abs(player.slip)*.68);
    while (powderCarry >= 1) {
      powderCarry -= 1;
      const side = Math.random() < .5 ? -1 : 1;
      const screen = sceneActive ? scene3D.playerScreen() : null;
      powder.push({
        x: screen ? screen.x + side * screen.spread : W / 2 + side * (26 + Math.random() * 17),
        y: (screen?.y ?? H * .84) - 5,
        vx: side * (10 + Math.random() * 40) - Math.max(-24,Math.min(24,player.yaw)) * 1.5,
        vy: -8 - Math.random() * 32, age: 0, life: .36 + Math.random() * .44,
        size: 1.4 + Math.random() * 3.8
      });
    }
  }

  function setText(node,value){
    if(node.textContent!==String(value))node.textContent=value;
  }
  function splitAt(car,gate,time){
    const entry=splitGrid[gate]??=new Map();
    entry.set(car.id,time);
  }
  function gapAt(a,b,source=false){
    if(a.finishTime!=null&&b.finishTime!=null&&!a.estimatedFinish&&!b.estimatedFinish)return source?{label:'Finish line',time:a.finishTime-b.finishTime}:a.finishTime-b.finishTime;
    for(let gate=Math.min(a.nextGate,b.nextGate)-1;gate>0;gate--){
      const times=splitGrid[gate];
      if(times?.has(a.id)&&times.has(b.id)){
        const label='Lap '+Math.ceil(gate/GATES_PER_LAP)+' · CP '+((gate-1)%GATES_PER_LAP+1);
        return source?{label,time:times.get(a.id)-times.get(b.id)}:times.get(a.id)-times.get(b.id);
      }
    }
    return null;
  }
  const gapText=gap=>gap===null?'—':(gap<0?'−':'+')+(Math.abs(gap)/1000).toFixed(1)+' s';
  function liveStandings(){
    const order=ranking(),leader=order[0];
    const rows=order.map((car,i)=>{
      const lap=Math.floor((car.nextGate-1)/GATES_PER_LAP);
      const leaderLap=Math.floor((leader.nextGate-1)/GATES_PER_LAP);
      const best=car===player?Math.min(...lapTimes):Math.min(...car.laps);
      const pace=car===player?lapSectors:car.splits.map((t,j)=>t-(car.splits[j-1]??0));
      const reference=gapAt(car,leader,true);
      const status=car.eliminatedAt!=null?'Eliminated':car.retired?'Retired':car.crashed?'Recovery':car.finished?'Finished':'Racing';
      return '<div class="race-standing"><strong>'+String(i+1)+'. '+driverName(car.id)+'</strong><b>'+
        (car===leader?'Leader':leaderLap>lap?'−'+(leaderLap-lap)+' lap'+(leaderLap-lap===1?'':'s'):reference?gapText(reference.time)+' · '+reference.label:'—')+
        '</b><span>'+status+(car.adjustedTime>0?' · '+gapText(car.adjustedTime)+' penalty':'')+'</span><span>Best '+
        (Number.isFinite(best)?formatTime(best):'—')+' · Sectors '+(pace.map(formatTime).join(' / ')||'—')+'</span></div>';
    });
    return '<p>Reference driver · '+driverName(leader.id)+'. Each gap shows the latest shared checkpoint or finish line.</p>'+rows.join('');
  }
  function comparisonPanels(){
    const lap=player.finished?(lapTimes.at(-1)||0):elapsed-lapStarted;
    const sector=sectorMarks.length+1;
    const delta=ghost&&lapValid&&!legacyGhost?competition.sampleAt(ghost.samples,player.distance,1):null;
    const liveDelta=delta?lap-delta[0]:null;
    const signed=ms=>(ms<0?'−':'+')+(Math.abs(ms)/1000).toFixed(2)+' s';
    const cells=[];
    const panel=(label,value)=>cells.push([label,value]);

    if(mode==='practice'){
      panel('Steering',(player.steer*100).toFixed(0)+'%');
      panel('Slip angle',(player.slip*180/Math.PI).toFixed(1)+'°');
      panel('Grip',player.grip.toFixed(2));
      panel('Distance',(sessionDistance/1000).toFixed(2)+' km');
    }else{
      panel('Lap time',formatTime(lap))+panel('Sector '+Math.min(3,sector),
        ((lap-(sectorMarks.at(-1)??0))/1000).toFixed(2)+' s');
      if(mode==='trial')panel(lapValid?'Best lap Δ':'Lap invalid',
        !lapValid?'Restart to retry':legacyGhost?'Legacy ghost · reference only':liveDelta==null?'No ghost':signed(liveDelta));
      if(mode==='elimination'){
        panel('Next cut',Math.ceil(Math.max(0,eliminationAt-elapsed)/1000)+' s');
        panel('Active',racers.filter(liveCar).length+Number(liveCar(player)));
      }
      if(mode==='championship')panel('Championship','Round '+(series.rounds.length+1)+' / 5');
      if(mode==='career'&&careerEvent===5)panel('Career championship','Round '+(careerRound+1)+' / 5');
      if(['quick','championship','career'].includes(mode)){
        const order=ranking(),index=order.indexOf(player);
        const gap=other=>other?driverName(other.id)+' · '+gapText(gapAt(other,player)):'—';
        panel('Ahead',gap(order[index-1]));
        panel('Behind',gap(order[index+1]));
      }
      if(penalty)panel('Penalty','+'+(penalty/1000).toFixed(1)+' s');
      if(raceAssists.manual)panel('Transmission','Manual');
    }
    const target=$('#race-detail');
    const layout=cells.map(([label])=>label).join('|');
    if(target.dataset.layout!==layout){
      target.dataset.layout=layout;
      target.innerHTML=cells.map(([label])=>`<div><small>${label}</small><strong></strong></div>`).join('');
    }
    cells.forEach(([,value],i)=>setText(target.children[i].lastElementChild,value));
  }
  function ghostPose(){
    if(!ghost||mode!=='trial'||state!=='racing')return null;
    const sample=competition.sampleAt(ghost.samples,elapsed-lapStarted);
    return sample&&elapsed-lapStarted<=ghost.time?{distance:sample[1],lane:sample[2],yaw:sample[3]}:null;
  }
  let shownRevs=-1;
  function updateHUD() {
    const speed = Math.abs(player.speed);
    player.surface=surfaceNow(player.distance,player.x);
    setText(ui.speed,String(Math.round(speed*(options.units==="MPH"?.621371:1))).padStart(3,'0'));
    const rpm=physics.rpm(player);setText(rev,rpm+' RPM');if(shownRevs!==rpm){shownRevs=rpm;ui.speedFill.style.width=rpm/80+'%';}
    setText(ui.gear,player.gear < 0 ? 'R' : player.gear || 'N');
    setText(ui.surface,trackData.surfaces[player.surface].toUpperCase());
    const concerns=Object.entries(player.damage??{}).filter(([key,value])=>['engine','brakes','steering','tires','suspension','transmission'].includes(key)&&value>.38);
    setText($('#damage-status'),concerns.length?concerns.map(([key])=>damageModel.labels[key]).join(' · '):'');
    syncTowOffer();
    setText($('#weather-status'),weatherNow.name);
    setText(ui.lap,mode==='quick'||mode==='career'?Math.min(TOTAL_LAPS,player.lap):player.lap);
    setText(ui.position,player.rank); setText(ui.time,formatTime((player.finishedAt??elapsed)+penalty));
    if (ui.health.value !== player.health || !ui.healthValue.textContent) {
      ui.health.value = player.health;
      ui.health.dataset.level = player.health <= 25 ? 'critical' : player.health <= 55 ? 'low' : 'good';
      setText(ui.healthValue,Math.ceil(player.health) + '%');
    }
    setText(ui.best,lapTimes?.length ? formatTime(Math.min(...lapTimes)) : '--:--.---');
    navigation();
    comparisonPanels();
    if(testRun)updateTestHUD();
  }
  function updateTestHUD(){
    const strip=$('#vehicle-test'),run=testRun;
    if(strip.hidden)return;
    if(!strip.dataset.ready){
      $('#test-summary').innerHTML=['0–100','100–0','Peak','Yaw','Grip','Drift'].map(label=>
        '<div><dt>'+label+'</dt><dd>—</dd></div>').join('');
      $('#test-wheels').innerHTML=['FL','FR','RL','RR'].map(label=>'<div><b>'+label+'</b><span>—</span></div>').join('');
      strip.dataset.ready='1';
    }
    const mode=raceAssists.manual?'Manual':'Automatic';
    setText($('#test-condition'),course.name+' · '+(testSurface?trackData.surfaces[testSurface]:'Natural track')+' · '+weatherNow.name+' · '+mode+' · '+player.tire.name);
    const readings=[run.acceleration===null?'Start from rest':(run.acceleration/1000).toFixed(2)+' s',
      run.stop===null?'Brake from ≥100':run.stop.toFixed(1)+' m',Math.round(run.peak)+' km/h',
      Math.round(player.yawRate*180/Math.PI)+'°/s',player.grip.toFixed(2),(player.slip*180/Math.PI).toFixed(1)+'°'];
    $('#test-summary').querySelectorAll('dd').forEach((cell,i)=>setText(cell,readings[i]));
    const snapshots=[run.accelerationConditions&&'Launch · '+run.accelerationConditions,run.stopConditions&&'Stop · '+run.stopConditions].filter(Boolean);
    setText($('#test-result-conditions'),snapshots.join(' | '));
    $('#test-wheels').querySelectorAll('span').forEach((cell,i)=>{
      const wheel=player.wheels?.[i];
      setText(cell,wheel?Math.round(wheel.slip*100)+'% · '+Math.round(wheel.compression*1000)+' mm'+
        (wheel.contact<.35?' · Unloaded':''):'—');
    });
  }

  function formatTime(ms) {
    const m = Math.floor(ms / 60000); const s = Math.floor(ms / 1000) % 60; const x = Math.floor(ms % 1000);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(x).padStart(3, '0')}`;
  }

  function drawMountainLayer(baseY, color, scale, offset) {
    const points=[];
    const shift=offset*170;
    for (let x=-24;x<=W+24;x+=9) {
      const sample=(x+shift)*.007;
      const ridge=Math.abs(Math.sin(sample)+.30*Math.sin(sample*2.83+1.4));
      const crags=Math.sin(sample*14.1)*7+Math.sin(sample*22.4+.7)*4;
      points.push([x,baseY-(22+ridge*84+crags)*scale]);
    }
    ctx.fillStyle=color;
    ctx.beginPath();ctx.moveTo(-24,H);
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.lineTo(W+24,H);ctx.closePath();ctx.fill();
    ctx.fillStyle='rgba(232,244,251,.36)';
    ctx.beginPath();
    for(const [i,[x,y]] of points.entries()) if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    for(let i=points.length-1;i>=0;i--){
      const [x,y]=points[i];
      ctx.lineTo(x,y+(baseY-y)*(.18+Math.sin(x*.041+shift*.16)*.10));
    }
    ctx.closePath();ctx.fill();
  }

  function drawTree(x, y, size, shade = '#18383b') {
    ctx.fillStyle = '#442f25'; ctx.fillRect(x - size * .05, y - size * .18, size * .1, size * .25);
    ctx.fillStyle = shade;
    for (let j = 0; j < 3; j++) {
      const yy = y - size * (.28 + j * .25), ww = size * (.42 - j * .07);
      ctx.beginPath(); ctx.moveTo(x, yy - size * .38); ctx.lineTo(x - ww, yy + size * .25); ctx.lineTo(x + ww, yy + size * .25); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(240,250,250,.48)'; ctx.lineWidth = Math.max(1, size * .025); ctx.beginPath(); ctx.moveTo(x, yy - size * .34); ctx.lineTo(x + ww * .62, yy + size * .17); ctx.stroke();
    }
  }

  let previewAtlas, previewKey;
  // Without 3D, rivals use sprites drawn from the same garage cars they race.
  const rivalAtlases=[];
  function drawCar(x, y, scale, livery, yaw, ice = true, selected=null) {
    const key=selected&&JSON.stringify(selected);
    if(key&&key!==previewKey){
      previewAtlas=createRallyFleet(false,selected)[0];
      previewKey=key;
    }
    const atlas = key ? previewAtlas : rivalAtlases[livery]??=createRallyFleet(false,competition.opponentVehicle(livery-1))[0];
    const angle = Math.max(-CAR_MAX_ANGLE, Math.min(CAR_MAX_ANGLE, yaw));
    const frame = Math.round((angle + CAR_MAX_ANGLE) / CAR_FRAME_STEP);
    const pixelScale = scale * .62;
    const width = CAR_FRAME_WIDTH * pixelScale;
    const height = CAR_FRAME_HEIGHT * pixelScale;
    const groundRow = 183;
    const shadowWidth = 50 * scale;
    if (ice) winter.reflection(ctx, atlas, frame, x, y, width, height, player.distance, groundRow);
    winter.contact(ctx, x - 25 * scale, y + 4 * scale, 69 * scale, 15 * scale, .25);
    winter.contact(ctx, x, y - 2 * scale, shadowWidth, 10 * scale, .60);
    ctx.drawImage(atlas, frame * CAR_FRAME_WIDTH, 0, CAR_FRAME_WIDTH, CAR_FRAME_HEIGHT,
      x - width / 2, y - groundRow * pixelScale, width, height);
  }

  function drawFlatbed({x,y,scale}, job) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    winter.contact(ctx,0,0,55,13,.45);
    ctx.transform(1,0,-Math.sin(job.truck.yaw-course.heading(job.distance))*.46,1,0,0);
    ctx.fillStyle = '#17212a';
    ctx.fillRect(-51,-16,14,26);
    ctx.fillRect(37,-16,14,26);
    ctx.fillStyle = '#1a4292';
    ctx.fillRect(-29,-80,58,46);
    ctx.fillStyle = '#5f8593';
    ctx.fillRect(-22,-73,44,18);
    ctx.fillStyle = '#929ea9';
    ctx.beginPath();
    ctx.moveTo(-30,-38); ctx.lineTo(30,-38);
    ctx.lineTo(49,-16); ctx.lineTo(-49,-16);
    ctx.fill();
    ctx.fillStyle = '#d7f740';
    ctx.fillRect(-50,-15,100,10);
    ctx.fillStyle = '#e93631';
    ctx.fillRect(-45,-14,12,6); ctx.fillRect(33,-14,12,6);
    if (job.reversing) {
      ctx.fillStyle = '#eefaff';
      ctx.fillRect(-31,-14,8,5); ctx.fillRect(23,-14,8,5);
    }
    if (reducedMotion() || Math.floor(elapsed / 155) % 2 === 0) {
      ctx.fillStyle = '#ffbe3b';
      ctx.fillRect(-15,-85,30,6);
    }
    ctx.restore();
  }

  function render(dt, mode) {
    ctx.save();
    const motion = !reducedMotion() && options.shake;
    const speedFraction = Math.abs(player.speed)/MAX_SPEED;
    const sx = motion ? (Math.random() - .5) * shake*.58*options.shakeStrength/100 : 0;
    const sy = motion ? (Math.random() - .5) * shake*.58*options.shakeStrength/100 : 0;
    ctx.translate(sx, sy);
    winter.sky(ctx, W, H, player.distance);
    const sky=trackData.daylight[dayMode].sky;
    const gradient=ctx.createLinearGradient(0,0,0,H*.62);
    sky.forEach((color,index)=>gradient.addColorStop(index/2,color));
    ctx.globalAlpha=.72;
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,W,H*.64);
    ctx.globalAlpha=1;
    const progress = (player?.distance || 0) / 900;
    const framing = mode === 'hood' ? [.41,.88,780,.98,0,1] : mode === 'closer' ?
      [.43,.74,865,.86,1.38,0] : [.46,.58,950,.84,1,0];
    const ease = motion ? 1-Math.exp(-10*dt) : 1;
    for (const [i,key] of ['horizon','width','reach','carY','scale','hood'].entries()) {
      canvasCamera[key] += (framing[i]-canvasCamera[key])*ease;
    }
    const horizon = H * (canvasCamera.horizon + trackHill(player.distance)*.035);
    drawMountainLayer(horizon-H*.065, '#a6bbc9', 1.2, progress * .08);
    drawMountainLayer(horizon+H*.028, '#62859b', .82, progress * .13);
    const roadBottom = W * (canvasCamera.width + (motion ? speedFraction*.045 : 0));
    const roadTop = W * .035;
    const curveNow = trackCurve(player?.distance || 0);
    const roadCenterBottom = W / 2 - (player?.x || 0) * roadBottom * .42;

    const snowLight = ctx.createLinearGradient(0, horizon, W * .8, H);
    snowLight.addColorStop(0, '#a9c1d5');
    snowLight.addColorStop(.48, '#e6eff7');
    snowLight.addColorStop(1, '#f0edeb');
    ctx.fillStyle = snowLight;
    ctx.fillRect(-16, horizon, W + 32, H - horizon + 16);
    const bands = 48;
    const rows = Array.from({length: bands + 1}, (_, i) => {
      const depth = Math.pow(i / bands, 1.78);
      const x = roadCenterBottom + curveNow * Math.pow(1 - depth, 3) * W * .22;
      return { x, y: horizon + depth * (H - horizon + 10), width: roadTop + depth * (roadBottom - roadTop), depth };
    });
    winter.road(ctx, rows, player.distance);
    for(let i=1;i<rows.length;i++){
      const a=rows[i-1],b=rows[i];
      const d=player.distance+(1-b.depth)*canvasCamera.reach;
      const material=surfaceNow(d,0);
      const tint={ice:'#367996',loose:'#f0f6fa',offroad:'#e9eff5',gravel:'#8a745f',wood:'#997252',asphalt:'#344754'}[material];
      if(!tint&&!roadState.cover)continue;
      ctx.fillStyle=tint??'#eff6fc';
      ctx.globalAlpha=tint?.38:roadState.cover*.50;
      ctx.beginPath();
      ctx.moveTo(a.x-a.width*.47,a.y);ctx.lineTo(a.x+a.width*.47,a.y);
      ctx.lineTo(b.x+b.width*.47,b.y);ctx.lineTo(b.x-b.width*.47,b.y);
      ctx.fill();
    }
    ctx.globalAlpha=1;
    for (const sign of [-1, 1]) {
      ctx.fillStyle = 'rgba(246,251,255,.66)';
      ctx.beginPath();
      rows.forEach((row,i) => {
        const edge = row.x + sign * row.width * (.49 + Math.sin(i * .72 + progress) * .005);
        if (i === 0) ctx.moveTo(edge,row.y);
        else ctx.lineTo(edge,row.y);
      });
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i];
        ctx.lineTo(row.x + sign * row.width * .54,row.y);
      }
      ctx.fill();
    }

    const projectRoadside=(gap,lane)=>{
      const p=1-gap/canvasCamera.reach;
      const depth=Math.pow(p,1.65);
      const rw=roadTop+depth*(roadBottom-roadTop);
      const cx=roadCenterBottom+curveNow*(1-p)*(1-p)*W*.2;
      return {x:cx+lane*rw*.42,y:horizon+depth*(H*canvasCamera.carY-horizon),p};
    };
    if(testActive)for(const [distance,label] of testing.boards){
      const gap=courseGap(distance*course.ratio,player.distance);
      if(gap<0||gap>canvasCamera.reach)continue;
      const p=projectRoadside(gap,course.width(distance*course.ratio)/5+.24),size=7+p.p*7;
      ctx.font='700 '+size+'px system-ui';
      const w=ctx.measureText(label).width+8;
      ctx.fillStyle=label==='ACCEL'?'#c8ed54':'#ffbd65';
      ctx.fillRect(p.x,p.y-size*2,w,size+6);
      ctx.fillStyle='#12222d';ctx.fillText(label,p.x+4,p.y-size+3);
    }
    for(let i=1;i<guidance.length;i++){
      const a=guidance[i-1],b=guidance[i];
      const p=projectRoadside(courseGap(a.d,player.distance),a.lane),q=projectRoadside(courseGap(b.d,player.distance),b.lane);
      if(p.p<=0||p.p>=1||q.p<=0||q.p>=1)continue;
      ctx.strokeStyle=a.color;
      ctx.lineWidth=1+p.p*5;
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
    }
    for(const side of [-1,1]) {
      const points=Array.from({length:18},(_,i)=>projectRoadside(canvasCamera.reach*(.99-i*.058),side*courseBoundary(player.distance)/5));
      for(const [i,p] of points.entries()){
        const h=2+p.p*19;
        ctx.strokeStyle='#6f5844';
        ctx.lineWidth=1+p.p*2.7;
        ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x,p.y-h);ctx.stroke();
        if(i){
          const q=points[i-1],qh=2+q.p*19;
          for(const rail of [.42,.79]){
            ctx.beginPath();ctx.moveTo(q.x,q.y-qh*rail);ctx.lineTo(p.x,p.y-h*rail);ctx.stroke();
          }
        }
      }
    }
    const nearbyTrees=fallbackTrees.map(tree=>({...tree,gap:courseGap(tree.fraction*TRACK_LENGTH,player.distance)}))
      .filter(tree=>tree.gap>0 && tree.gap<canvasCamera.reach).sort((a,b)=>b.gap-a.gap);
    for (const [i,tree] of nearbyTrees.entries()) {
      const {x,y,p}=projectRoadside(tree.gap,tree.lane);
      const side=Math.sign(tree.lane);
      const size = 11 + p * 92;
      winter.contact(ctx, x - size * .26, y, size * .72, size * .14, .31);
      if (!reducedMotion() && p > .62 && player.speed > 100) {
        const smear = (player.speed - 100) / 135 * p * 12;
        ctx.globalAlpha = .16;
        drawTree(x - side * smear, y - smear * .66, size * .97, '#456778');
        ctx.globalAlpha = .30;
        drawTree(x - side * smear * .48, y - smear * .28, size * .99, '#315362');
        ctx.globalAlpha = 1;
      }
      drawTree(x, y, size, i % 3 ? '#193b44' : '#2b515c');
    }
    winter.atmosphere(ctx, W, H, horizon);

    function projectCar(car) {
      const p = Math.max(0, 1 - courseGap(car.distance,player.distance) / canvasCamera.reach);
      const py = horizon + Math.pow(p, 1.65) * (H * canvasCamera.carY - horizon);
      const rw = roadTop + Math.pow(p, 1.65) * (roadBottom - roadTop);
      const cx = roadCenterBottom + curveNow * (1-p) * (1-p) * W * .2;
      return { x: cx + laneOf(car) * rw * .42, y: py, scale: .16 + p * .66 };
    }
    const roadCars = racers.filter(r => !r.retired && !r.finished && r.eliminatedAt==null);
    if (recovery?.truck && recovery.phase!=='dispatch') roadCars.push(recovery);
    const visibleCars = roadCars.filter(car => {
      const gap = courseGap(car.distance,player.distance);
      return gap > (car === recovery ? -145 : car.crashed ? -85 : 10) && gap < canvasCamera.reach;
    }).sort((a,b) => b.distance-a.distance);

    const replay=ghostPose();
    if(replay&&courseGap(replay.distance,player.distance)>5&&courseGap(replay.distance,player.distance)<canvasCamera.reach){
      const position=projectCar(replay);
      ctx.globalAlpha=.37;
      drawCar(position.x,position.y,position.scale,0,replay.yaw,false,player.vehicle);
      ctx.globalAlpha=1;
    }
    visibleCars.forEach(car => {
      const { x, y, scale } = projectCar(car);
      if (car === recovery) {
        drawFlatbed({x,y,scale},car);
        const projectPoint=point=>projectCar(recoveryProjection(point,car.distance));
        if(car.cable){
          const from=projectPoint(winch.offset(car.truck,0,-winch.truckSize.long));
          const to=projectPoint(winch.offset(car.wreck,0,car.plan.end*car.size.long));
          ctx.strokeStyle='#dfd9c4';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(from.x,from.y-20*from.scale);
          ctx.lineTo(to.x,to.y-12*to.scale);ctx.stroke();
        }
        if(car.worker){
          const worker=projectPoint(car.worker);
          const scale=worker.scale, stride=Math.sin(car.walked*5.7)*4;
          ctx.save();ctx.translate(worker.x,worker.y);ctx.scale(scale,scale);
          ctx.fillStyle='#182d47';ctx.fillRect(-6,-21,5,21+stride);ctx.fillRect(1,-21,5,21-stride);
          ctx.fillStyle='#ffa544';ctx.fillRect(-8,-42,16,23);
          ctx.fillStyle='#dfff70';ctx.fillRect(-6,-52,12,10);ctx.restore();
        }
        return;
      }
      const yaw = car.crashed ? (car.crashLane < 0 ? -23 : 23)
        : car.yaw??0;
      drawCar(x, y, scale, car.livery, yaw, Math.abs(car.lane) < .87);
    });

    if (!player.retired && canvasCamera.scale>.12) {
      const yaw = state === 'menu' ? 18 : player.yaw;
      const offset = player.crashed ? 0 : keys.left ? -3 : keys.right ? 3 : 0;
      drawCar(W / 2 + offset, H * canvasCamera.carY, canvasCamera.scale*Math.max(.82, Math.min(1.18, W / 1050)),
        player.livery, yaw, Math.abs(player.x) < .87,player.vehicle);
    }
    if (canvasCamera.hood > .01) {
      const top = H*(1-.137*canvasCamera.hood);
      const middle = W*.5+player.steer*W*.025;
      const hood = ctx.createLinearGradient(0,top,0,H);
      hood.addColorStop(0,player.vehicle.build.paint);
      hood.addColorStop(1,'#385664');
      ctx.fillStyle = hood;
      ctx.beginPath();
      ctx.moveTo(middle-W*.23,top+H*.025);
      ctx.lineTo(middle-W*.11,top);
      ctx.lineTo(middle+W*.11,top);
      ctx.lineTo(middle+W*.23,top+H*.025);
      ctx.lineTo(middle+W*.43,H);
      ctx.lineTo(middle-W*.43,H);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = player.vehicle.build.accent;
      ctx.fillRect(middle-W*.026,top+H*.02,W*.052,H*.12*canvasCamera.hood);
    }

    drawWeather();
    if(dayMode===3){
      ctx.fillStyle='rgba(4,10,29,.73)';
      ctx.fillRect(-12,0,W+24,H);
      ctx.globalCompositeOperation='screen';
      const beam=ctx.createRadialGradient(W/2,H*.68,4,W/2,H*.68,H*.48);
      beam.addColorStop(0,'rgba(255,236,198,.33)');
      beam.addColorStop(1,'rgba(175,201,232,0)');
      ctx.fillStyle=beam;
      ctx.fillRect(W*.13,H*.45,W*.74,H*.55);
      ctx.globalCompositeOperation='source-over';
    }
    ctx.restore();
  }

  function drawWeather(interior = false) {
    if (!interior) {
      for (const particle of powder) {
        const life = particle.age / particle.life;
        ctx.fillStyle = `rgba(231,246,255,${.43 * (1 - life)})`;
        ctx.beginPath();
        ctx.ellipse(particle.x, particle.y, particle.size * (1 + life * 1.9), particle.size * (1 + life), 0, 0, TAU);
        ctx.fill();
      }
      for (const flake of snow.slice(0,Math.round([36,85,150][options.snow]*weatherNow.snow))) {
        const stretch = reducedMotion() ? 1 : 1 + (Math.abs(player.speed) * flake.depth / 67);
        ctx.fillStyle = `rgba(248,252,255,${.33 + flake.depth * .49})`;
        ctx.beginPath();
        ctx.ellipse(flake.x, flake.y, flake.s * .62, flake.s * stretch, -.18 - player.yaw * .009, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    winter.grade(ctx, W, H);
    if (flash > 0&&!reducedMotion()) { ctx.fillStyle = `rgba(255,255,255,${flash})`; ctx.fillRect(0,0,W,H); }
  }

  function tuneResolution(now,period){
    if(!options.adaptive){
      if(renderScale!==1){renderScale=1;resize();}
      return;
    }
    if(state!=='racing'&&state!=='countdown')return;
    const next=scaling.next(now,period,renderScale,Math.max(.56,36/options.res));
    if(next===renderScale)return;
    renderScale=next;resize();
  }

  // On the grid the engine answers the pedal. Left alone, the driver blips it and holds the revs for the start.
  let stagedRev=0;
  function gridPedal(dt){
    const held=keys.gas?1:padInput.gas??0;
    const blip=countdown<.85?.62:[2.15,1.55].some(t=>countdown<t&&countdown>t-.24)?.8:0;
    const target=Math.max(held,blip);
    stagedRev+=(target-stagedRev)*(1-Math.exp(-dt*(target>stagedRev?9:6)));
    return stagedRev;
  }
  // Where each rival is relative to the driver, and how fast the gap closes, for panning and Doppler.
  function rivalSounds(dt){
    if(state!=='racing')return [];
    const own=player.yaw*Math.PI/180,c=Math.cos(own),s=Math.sin(own);
    return racers.flatMap(car=>{
      const z=courseGap(car.distance,player.distance)/course.ratio,x=(car.lane-player.x)*5;
      const distance=Math.hypot(x,z),before=car.soundGap??distance;
      car.soundGap=distance;
      if(distance>160||!liveCar(car)||car.finished){car.closing=0;return [];}
      const closing=Math.abs(distance-before)>8||dt<=0?0:(before-distance)/dt;
      car.closing=(car.closing??0)+(closing-(car.closing??0))*Math.min(1,dt*9);
      const revs=Math.max(physics.rpm(car),car.speed<42&&car.throttle>.3?3600:900);
      return [{id:car.id,vehicle:car.driver.vehicle,distance,x:x*c-z*s,ahead:x*s+z*c>0,closing:car.closing,rpm:revs,throttle:car.throttle}];
    });
  }
  // Looking around works the same in every view: the mouse, a finger or the right stick turns the head, and it eases
  // back to the road shortly after they stop. The 3D engine turns -1…1 into each view's own angles.
  const LOOK_PIXEL={chase:.004,hood:.004,cockpit:.0016}, LOOK_WAIT=300, LOOK_SLACK=4;
  let lookMovedAt=-Infinity,lookSlack=0;
  function resetLook(){camera.x=camera.y=0;touchLook=null;lookMovedAt=-Infinity;lookSlack=0;}
  function lookBy(dx,dy,gain=1){
    const now=performance.now();
    // A bumped mouse does nothing: a turn starts only after a few pixels of travel.
    if(now-lookMovedAt>LOOK_WAIT&&(lookSlack+=Math.abs(dx)+Math.abs(dy))<LOOK_SLACK)return;
    lookSlack=0;lookMovedAt=now;
    const step=(LOOK_PIXEL[camera.mode]??.004)*options.look/100*gain;
    camera.x=clampLook(camera.x+Math.max(-90,Math.min(90,dx))*step);
    camera.y=clampLook(camera.y-Math.max(-90,Math.min(90,dy))*step*(camera.mode==='cockpit'?1.6:1));
  }
  function settleLook(dt){
    const stick=inputDevice==='controller'?padInput.look:null;
    if(stick&&(stick.x||stick.y)){
      const ease=1-Math.exp(-9*dt);
      camera.x+=(stick.x-camera.x)*ease;camera.y+=(-stick.y-camera.y)*ease;
      lookMovedAt=performance.now();return;
    }
    if(performance.now()-lookMovedAt<LOOK_WAIT)return;
    const keep=Math.exp(-dt/(.16*100/options.lookReturn));
    camera.x=Math.abs(camera.x)<.004?0:camera.x*keep;
    camera.y=Math.abs(camera.y)<.004?0:camera.y*keep;
  }

  let overlay=null,slowNotice=false;
  function stepRace(lastStep){
    if(lastStep&&state==='racing'){
      motion.remember(player);
      for(let i=0;i<racers.length;i++)motion.remember(racers[i]);
    }
    update(STEP);
  }
  function showBetween(alpha){
    motion.ratio=course.ratio;
    motion.show(player,alpha);
    for(let i=0;i<racers.length;i++)if(!racers[i].finished&&!racers[i].retired)motion.show(racers[i],alpha);
    elapsed-=(1-alpha)*STEP*1000;
  }
  function suggestPreset(){
    slowNotice=true;
    cameraNotice.textContent='This device is struggling. A lower preset in Settings → Graphics will run better.';
    cameraNoticeUntil=performance.now()+6000;
    cameraNotice.hidden=false;
  }
  function loop(now) {
    const period=last?now-last:0;
    const dt = Math.max(0,Math.min(.10,period/1000)),began=performance.now();
    last = now;
    if(studio.active){renderStudio(now,Math.min(.25,Math.max(0,period/1000)));requestAnimationFrame(loop);return;}
    pollController();
    if (state === 'racing'||state==='countdown'||(!sceneActive&&state==='menu')) {
      pacing.advance(period/1000,stepRace);
      if(pacing.behind>2.5&&!slowNotice&&state==='racing')suggestPreset();
      // Run the same race, traffic and tow steps in less wall time while the driver has no control.
      if(state==='racing'&&recovery?.condensed&&recovery.target===player&&player.crashed&&recovery.phase!=='blocked'){
        const deadline=performance.now()+6;
        const budget=Math.min(22,Math.round(dt*3/STEP));
        for(let i=0;i<budget&&state==='racing'&&player.crashed&&recovery?.condensed&&performance.now()<deadline;i++)update(STEP);
      }
    }
    if(state==='classifying'){
      // Run remaining rivals at the usual physics step, with a small CPU budget per frame.
      const deadline=performance.now()+7;
      do{update(STEP);}while(state==='classifying'&&performance.now()<deadline);
    }
    tuneResolution(now,period);
    const menuPreview=Boolean(screen)&&!screen.startsWith('garage')&&screen!=='service'&&screen!=='title'&&!recovery;
    if(menuPreview&&now-lastMenuFrame<(reducedMotion()?220:82)){requestAnimationFrame(loop);return;}
    lastMenuFrame=now;
    const steering = player.steer;
    const stagedPedal=state==='countdown'?gridPedal(dt):null;
    settleLook(dt);
    audio.update({
      dt,vehicle:player.vehicle.index,staged:state==='countdown',wheels:player.wheels,rivals:rivalSounds(dt),
      speed:Math.abs(player.speed),rpm:stagedPedal===null?physics.rpm(player):900+6100*stagedPedal,throttle:stagedPedal??player.throttle,brake:player.brake,steering,
      gear:player.gear, slip:player.slip, handbrake:player.handbrake,
      damage:player.damage?.engine??0,recovery:state==='racing'?recovery?.phase:undefined,coDriver:voice.busy(),truckSpeed:recovery?.speed??0,truckReversing:Boolean(recovery?.reversing)&&(recovery?.speed??0)>.1,surface:player.surface,offRoad:player.surface==='offroad'||player.surface==='loose', windSpeed:weatherNow.wind, snowfall:weatherNow.snow, roadMeters:player.distance/course.ratio,
      crowd:state==='racing'&&scene3D?.crowdNear(player), interior:insideCar(),
      active: (state === 'racing' || state === 'countdown'&&countdown<2.5) && liveCar(player)
    });
    player.displaySpeed=Math.abs(player.speed)*(options.units==='MPH'?.621371:1);
    const intro=state==='countdown'&&countdown>1.85?Math.min(1,(countdown-1.85)/1.35):0;
    const showcase=state==='finished'&&!player.retired&&!player.crashed&&!recovery;
    // Between two physics steps, draw the cars and the clock in between as well.
    const smooth=state==='racing',exactElapsed=elapsed;
    if(smooth)showBetween(pacing.alpha);
    const active = scene3D?.render({
      options,now,renderScale,day:trackData.daylight[dayMode],flyby:screen==='title'&&!reducedMotion()?(now-titleSince)/1000:null,conditions:weatherNow,intro,showcase,shake,ghost:ghostPose(),guidance,garage:screen.startsWith("garage")||screen==='service'?orbit:null,serviceCondition:screen==='service'?activeServiceBook().cars[garageSave.selected].condition:null,
      player,racers,recovery,roadState,testActive,testSurface,flame:audio.flame,state:showcase?'menu':state,motion:!reducedMotion(),width:W,height:H,
      calling:elapsed<callingUntil,dt:state === 'paused' ? 0 : dt, elapsed, camera, steering
    }) ?? false;
    if(smooth){motion.restore();elapsed=exactElapsed;}
    const fallbackMode = state !== 'menu' && (!player.crashed || camera.recoveryView) && canvasViews.includes(camera.mode)
      ? camera.mode : 'chase';
    const view = active ? scene3D.viewState() : {mode:fallbackMode,veil:0};
    if (renderedView !== view.mode) {
      renderedView = view.mode;
      if (insideCar() && active) cameraHelpUntil = now + 3500;
      cameraHelp.hidden = !insideCar() || !active || now > cameraHelpUntil;
    } else if (!cameraHelp.hidden && now > cameraHelpUntil) {
      cameraHelp.hidden = true;
    }
    if(Number(cameraVeil.style.opacity)!==view.veil || !cameraVeil.style.opacity)cameraVeil.style.opacity=view.veil;
    if (!cameraNotice.hidden && now >= cameraNoticeUntil) cameraNotice.hidden = true;
    if (active !== sceneActive) {
      sceneActive = active;
      sceneCanvas.hidden = !active;
      syncCameraControls();
      mapTrack.setAttribute('d',course.mapPath);
      updateHUD();
    }
    if ((state === 'racing' || state === 'countdown')&&now-hudAt>=32){updateHUD();hudAt=now;}
    if (sceneActive) {
      const glassDirty=insideCar()&&((player.frost??0)>=.018||(player.damage?.glass??0)>0||(!reducedMotion()&&weatherNow.snow>.15));
      if(!overlayReady||flash>0||glassDirty){
        ctx.clearRect(0,0,W,H);
        drawWeather(true);
        if(glassDirty)drawWindshield();
        overlayReady=flash<=0&&!glassDirty;
      }
    } else {
      overlayReady=false;
      if(screen.startsWith('garage')){
        ctx.fillStyle='#223541';
        ctx.fillRect(0,0,W,H);
        const angle=Math.sin(orbit.yaw)*24;
        const scale=Math.min(W,H)/235*7.3/orbit.zoom;
        drawCar(W*(W>800?.68:.50),H*(W>800?.68:.38),scale,0,angle,false,player.vehicle);
      }else{
        if(smooth)showBetween(pacing.alpha);
        render(dt,fallbackMode);
        if(smooth){motion.restore();elapsed=exactElapsed;}
      }
    }
    if(options.fps)(overlay??=rallyFrame.monitor($('#fps')))(now,period,performance.now()-began,scene3D?.draws?.());
    requestAnimationFrame(loop);
  }

  function syncInputs() {
    const held = new Set([...keyboard.values(),...touchButtons.values()]);
    for (const key of Object.keys(keys)) keys[key] = held.has(key);
  }

  function clearInputs() {
    keyboard.clear();
    touchButtons.clear();
    touchLook = null;
    wheelInput=null;
    $('#touch-wheel').style.setProperty('--wheel-turn','0deg');
    padInput={};controller.clear();
    syncInputs();
    if (player) {
      player.throttle = 0;
      player.brake = 0;
      player.gasPedal=0;
      player.brakePedal=0;
      if(!player.crashed)player.handbrake=0;
      player.steer = 0;
      player.reverseWait = 0;
    }
  }
  const menuTargets=()=>[...ui.start.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled)')].filter(el=>el.getClientRects().length);
  function menuMove(by){
    const list=menuTargets();
    if(!list.length)return;
    const index=list.indexOf(document.activeElement);
    list[index<0?0:(index+list.length+by)%list.length].focus();
  }
  function deviceHint(){
    if(inputDevice==='controller'){
      const name=key=>inputRules.labels[padBindings[key]];
      if(academyRun?.index===5)return name('downshift')+' / '+name('upshift')+' · Shift';
      if(academyRun?.index===6)return name('recover')+' · Reset';
      return 'Left stick · Steer · '+name('brake')+' / '+name('gas')+' · Brake / Gas';
    }
    if(inputDevice==='touch')return academyRun?.index===5?'Use Gear − / Gear +':academyRun?.index===6?'Tap Reset':
      options.touchWheel?'Slide the wheel to steer':'Use the steering and pedal buttons';
    if(academyRun?.index===5)return keyName(binds.downshift)+' / '+keyName(binds.upshift)+' · Shift';
    if(academyRun?.index===6)return keyName(binds.recover)+' · Reset';
    return keyName(binds.handbrake)+' · Handbrake · '+keyName(binds.recover)+' · Reset';
  }
  function deviceHints(){
    setText($('#drive-hint'),deviceHint());
    cameraButton.title='Cycle camera · '+actionHint('camera');
    cameraButton.setAttribute('aria-label','Camera: '+(cameraButton.dataset.view??'Chase')+'. '+cameraButton.title);
  }
  const actionHint=action=>inputDevice==='controller'?inputRules.labels[padBindings[action]]:
    inputDevice==='touch'?action==='camera'?'Tap Camera':'Tap Reset':keyName(binds[action]);
  function useInput(device){
    if(device===inputDevice)return;
    inputDevice=device;deviceHints();
  }
  function driveAction(action){
    if(action==='pause'){
      if(screen==='pause')setPaused(false);
      else if(!screen)setPaused(true);
      return;
    }
    if(screen||state!=='racing'&&state!=='countdown')return;
    if(action==='camera')cycleCamera();
    else if(action==='mute')toggleMute();
    else if(action==='recover')resetOnTrack();
    else if(action==='wiper'){
      if(options.wipers===2)player.wiperPending=Math.min(3,player.wiperPending+1);
      else {options.wipers=options.wipers===1?0:1;apply();}
    }else if((action==='upshift'||action==='downshift')&&raceAssists.manual){
      player.manualGear=competition.clamp((player.manualGear??1)+(action==='upshift'?1:-1),0,6);
    }
  }
  function pollController(){
    if(!focused||document.hidden||!navigator.getGamepads)return;
    let pads;
    try{pads=navigator.getGamepads();}catch(error){rallyLog.quiet('controllers',error);return;}
    const frame=controller.poll(pads,{bindings:padBindings,dead:options.padDead/100,sensitivity:options.padSteer/100});
    if(frame.disconnected){
      clearInputs();if(inputDevice==='controller')useInput('keyboard');
      return;
    }
    if(frame.active&&!keyboard.size&&!touchButtons.size&&!wheelInput)useInput('controller');
    if(screen){
      padInput={};
      if(screen==='title'){if(frame.menu&&Object.values(frame.menu).some(Boolean))leaveTitle();return;}
      if(frame.menu?.pause&&screen==='pause')return driveAction('pause');
      if(frame.menu?.back)return backScreen();
      if(frame.menu?.next||frame.menu?.prev)return menuMove(frame.menu.next?1:-1);
      if(frame.menu?.confirm){
        const focus=document.activeElement;
        if(focus?.matches('input[type=checkbox],button')&&ui.start.contains(focus))focus.click();
      }
    }else{
      padInput=inputDevice==='controller'?frame:{};
      const actions=frame.actions??[];
      if(actions.includes('pause'))driveAction('pause');
      else if(actions.includes('recover'))driveAction('recover');
      else for(const action of actions)driveAction(action);
    }
  }

  window.addEventListener('keydown', e => {
    if(studio.active){if(studio.key(e,true))e.preventDefault();return;}
    const key = e.key.toLowerCase();
    if(e.metaKey||e.altKey||e.ctrlKey)return;
    if(!capture&&!(screen&&key==='escape')&&e.target.closest?.('input,select,textarea,[contenteditable]'))return;
    useInput('keyboard');
    if(screen==='title'){e.preventDefault();if(!e.repeat)leaveTitle();return;}
    if(screen){
      if(!e.repeat)menuKey(e,key);
      else if(key===' '||key==='enter')e.preventDefault();
      return;
    }
    if(state!=='racing'&&state!=='countdown')return;
    const action=arrows[key]||Object.keys(binds).find(k=>binds[k]===key);
    if(!action)return;
    e.preventDefault();
    if(e.repeat)return;
    if(action in keys){keyboard.set(e.code||key,action);syncInputs();}
    else driveAction(action);
  });
  window.addEventListener('keyup', e => {
    if(studio.active){studio.key(e,false);return;}
    if (keyboard.delete(e.code || e.key.toLowerCase())) syncInputs();
  });
  function leaveFocus() {
    focused=false;
    studio.release();studio.pause();resetLook();
    if(!studio.active)clearInputs();voice.stop();
    if(state==='racing'||state==='countdown')setPaused(true);
  }
  window.addEventListener('blur',leaveFocus);
  window.addEventListener('focus',()=>{focused=true;controller.clear();});
  window.addEventListener('gamepaddisconnected',()=>{clearInputs();if(inputDevice==='controller')useInput('keyboard');});
  window.addEventListener('pagehide',leaveFocus);
  document.addEventListener('focusin',e=>{
    if(e.target.closest?.('#start-screen,#fx-panel,#fx-btn'))clearInputs();
  });
  document.addEventListener('visibilitychange',() => { if (document.hidden) leaveFocus();else focused=document.hasFocus(); });
  const clampLook = value => Math.max(-1, Math.min(1, value));
  window.addEventListener('pointermove', e => {
    if (e.target.closest?.('button,#fx-panel') || (state !== 'racing' && state !== 'countdown')) return;
    if (e.pointerType === 'mouse') lookBy(e.movementX||0,e.movementY||0);
    else if (touchLook?.id === e.pointerId) {
      lookBy(e.clientX-touchLook.x,e.clientY-touchLook.y,1.75);
      touchLook.x=e.clientX;touchLook.y=e.clientY;
    }
  });
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || (state !== 'racing' && state !== 'countdown') || touchLook) return;
    touchLook = { id:e.pointerId, x:e.clientX, y:e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  for (const type of ['pointerup','pointercancel']) window.addEventListener(type, e => {
    if (touchLook?.id === e.pointerId) touchLook = null;
  });
  document.querySelectorAll('#mobile-controls [data-key]').forEach(btn => {
    const name = btn.dataset.key;
    btn.addEventListener('pointerdown',e => {
      if (state !== 'racing' && state !== 'countdown') return;
      e.preventDefault();
      useInput('touch');
      if(btn.hasPointerCapture(e.pointerId)===false)try{btn.setPointerCapture(e.pointerId);}catch(error){rallyLog.quiet('touch button',error);}
      touchButtons.set(e.pointerId,name);
      syncInputs();
    });
    for (const event of ['pointerup','pointercancel','lostpointercapture']) {
      btn.addEventListener(event,e => { if (touchButtons.delete(e.pointerId)) syncInputs(); });
    }
  });
  document.querySelectorAll('#mobile-controls [data-action]').forEach(btn=>btn.addEventListener('click',()=>{
    useInput('touch');driveAction(btn.dataset.action);
  }));
  const wheel=$('#touch-wheel');
  wheel.addEventListener('pointerdown',e=>{
    if(screen||wheelInput)return;
    e.preventDefault();useInput('touch');
    wheelInput={id:e.pointerId,start:e.clientX,steer:0};
    try{wheel.setPointerCapture(e.pointerId);}catch(error){rallyLog.quiet('touch wheel',error);}
  });
  wheel.addEventListener('pointermove',e=>{
    if(wheelInput?.id!==e.pointerId)return;
    wheelInput.steer=competition.clamp((e.clientX-wheelInput.start)*options.touchSensitivity/5700,-1,1);
    wheel.style.setProperty('--wheel-turn',wheelInput.steer*92+'deg');
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])wheel.addEventListener(type,e=>{
    if(wheelInput?.id!==e.pointerId)return;
    wheelInput=null;wheel.style.setProperty('--wheel-turn','0deg');
  });
  $('#instant-btn').addEventListener('click',()=>{
    if(academyRun)return startAcademy(academyRun.index);
    if((mode==='trial'||mode==='practice')&&(state==='racing'||state==='countdown')){
      state='racing';resetRace();countdown=0;ui.countdown.textContent='';delete ui.countdown.dataset.lights;
    }
  });
  $('#tow-request').addEventListener('click',requestTow);
  recoveryAlternative.addEventListener('click',()=>{
    if(recovery?.target===player&&recovery.phase==='blocked')endRecovery(recovery);
  });
  $('#pause-btn').addEventListener('click', () => setPaused(true));
  cameraButton.addEventListener('click', cycleCamera);
  $('#beam-btn').addEventListener('click',()=>{options.highBeam=!options.highBeam;apply();});
  muteButton.addEventListener('click', toggleMute);
  const fxBtn = $('#fx-btn');
  const fxPanel = $('#fx-panel');
  function buildFxPanel() {
    if (!fxPanel || !FX_EFFECTS) return;
    fxPanel.innerHTML = FX_EFFECTS.map((item, i) =>
      `<label><span>${item.name}</span><input type="checkbox" data-fx-index="${i}" ${item.on ? 'checked' : ''}></label>`
    ).join('');
  }
  if (fxBtn && fxPanel) {
    fxBtn.addEventListener('click', () => {
      const opening = fxPanel.hidden;
      if(opening)buildFxPanel();
      fxPanel.hidden = !opening;
      fxBtn.setAttribute('aria-expanded', String(opening));
    });
    fxPanel.addEventListener('change', ({ target }) => {
      const idx = target.dataset.fxIndex;
      if (idx === undefined) return;
      const item = FX_EFFECTS?.[Number(idx)];
      if(item){options[effectName(item.id)]=target.checked;apply();}
    });
  }
  window.addEventListener('resize',()=>{resize();studio.setDirty();});
  const refreshContext=()=>{
    sceneActive=Boolean(scene3D?.ready);
    apply();
    sceneCanvas.hidden=!sceneActive;
    if(!sceneActive&&!studio.active&&(state==='racing'||state==='countdown'))setPaused(true);
    overlayReady=false;
    studio.setDirty();
    syncCameraControls();
  };
  sceneCanvas.addEventListener('webglcontextlost',refreshContext);
  sceneCanvas.addEventListener('webglcontextrestored',refreshContext);
  reduceMotion.addEventListener?.('change',()=>{document.documentElement.dataset.motion=reducedMotion()?'off':'on';overlayReady=false;});
  // The title screen opens a session once; after that the game goes straight to the menu.
  let titleSince=0;
  const titleKey='timberline.title';
  function titleWanted(){try{return sessionStorage.getItem(titleKey)!=='seen';}catch(error){rallyLog.quiet('title',error);return false;}}
  function leaveTitle(){
    try{sessionStorage.setItem(titleKey,'seen');}catch(error){rallyLog.quiet('title',error);}
    audio.unlock(player?.vehicle?.index??0);audio.beep(false,true);
    show('home','setup');
  }
  // The world and the first engine are built in stages behind the loading screen.
  async function startUp(){
    const box=$('#loading'),bar=box.querySelector('progress'),note=box.querySelector('[role=status]');
    const rows=Object.fromEntries([...box.querySelectorAll('[data-stage]')].map(row=>[row.dataset.stage,row]));
    const order=Object.keys(rows),said={terrain:'Shaping the terrain',forest:'Planting the forest',models:'Building the cars',sounds:'Tuning the engines'};
    const parts={terrain:0,forest:0,models:0,sounds:0};
    const report=(stage,share)=>{
      parts[stage]=Math.max(parts[stage],competition.clamp(share,0,1));
      const at=order.indexOf(stage);
      order.forEach((name,i)=>{
        if(i<at)parts[name]=1;
        rows[name].dataset.state=i<at||parts[name]>=1?'done':i===at?'active':'';
        rows[name].style.setProperty('--done',parts[name]);
      });
      bar.value=Math.round(order.reduce((sum,name)=>sum+parts[name],0)/order.length*100);
      setText(note,said[stage]);
    };
    // A frame lets the page draw. Hidden tabs draw no frames, so a short timer stands in.
    const breathe=()=>new Promise(done=>{const timer=setTimeout(done,60);requestAnimationFrame(()=>{clearTimeout(timer);done();});});
    audio.preload(player?.vehicle?.index??0);
    report('terrain',0);await breathe();
    // The terrain comes in two steps (road, then ground); the forest in one.
    const steps={terrain:2,forest:1},count={terrain:0,forest:0};
    for(const {stage,share} of scene3D?.prepare()??[]){
      if(stage==='models')report('models',(share-.7)/.3);
      else report(stage,++count[stage]/(steps[stage]+1));
      await breathe();
    }
    report('models',1);
    // The chosen car's engine is worth waiting for; the remaining sounds keep coming during the menu.
    const since=performance.now();
    for(let sound=audio.progress;!sound.engine&&performance.now()-since<8000;sound=audio.progress){
      report('sounds',sound.done/Math.max(1,sound.total));await breathe();
    }
    report('sounds',1);
    syncEnvironment(); resetRace(); apply();
    show(titleWanted()?'title':'home');titleSince=performance.now();
    box.hidden=true;
    // Marks the first drawn frame, so tests and tools know the menu is ready to use.
    requestAnimationFrame(now=>{loop(now);document.documentElement.dataset.ready='yes';});
  }
  resize(); setupSavedRace(); startUp();
})();
