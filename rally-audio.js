window.createRallyAudio = function () {
  let towMotor,towLevel,lastHandbrake=false;
  let ambience,stormLevel,breeze,bridgeBoard=null,crowdWasNear=false;
  let context, master, engine, harmonic, engineTone, engineLevel, tyres, tyreTone, tyreLevel, noise;
  let levels={master:100,engine:100,sfx:100,wind:100}, effects, wind;
  function configure(options){
    levels=options;
    setMuted(options.mute);
    if(effects)effects.gain.setTargetAtTime(options.sfx/100,context.currentTime,.012);
  }
  const shots=new Set();
  function schedule(source,start,end){
    shots.add(source);
    source.onended=()=>shots.delete(source);
    source.start(start);source.stop(end);
  }
  function silence(){
    if(!context)return;
    const now=context.currentTime;
    for(const gain of [engineLevel,tyreLevel,towLevel,wind,stormLevel])gain?.gain.setTargetAtTime(0,now,.025);
    for(const source of shots){try{source.stop(now);}catch{}}
    shots.clear();
    previousGear=0;lastHandbrake=false;bridgeBoard=null;crowdWasNear=false;
  }
  let muted = false;
  let previousGear = 0;
  let shiftUntil = 0;

  function unlock() {
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try{context=new Audio();}catch{return;}
      master = context.createGain();
      master.gain.value = muted ? 0 : .0054*levels.master;
      const limiter = context.createDynamicsCompressor();
      master.connect(limiter);
      limiter.connect(context.destination);

      effects=context.createGain();
      effects.gain.value=levels.sfx/100;
      effects.connect(master);
      wind=context.createGain();
      wind.gain.value=0;
      wind.connect(master);
      engine = context.createOscillator();
      engine.type = 'sawtooth';
      harmonic = context.createOscillator();
      harmonic.type = 'triangle';
      engineTone = context.createBiquadFilter();
      engineTone.type = 'lowpass';
      engineLevel = context.createGain();
      engineLevel.gain.value = 0;
      engine.connect(engineTone);
      harmonic.connect(engineTone);
      engineTone.connect(engineLevel);
      engineLevel.connect(master);
      engine.start();
      harmonic.start();

      noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      tyres = context.createBufferSource();
      tyres.buffer = noise;
      tyres.loop = true;
      tyreTone = context.createBiquadFilter();
      tyreTone.type = 'bandpass';
      tyreTone.Q.value = .72;
      tyreLevel = context.createGain();
      tyreLevel.gain.value = 0;
      tyres.connect(tyreTone);
      tyreTone.connect(tyreLevel);
      tyreLevel.connect(effects);
      breeze=context.createBiquadFilter();
      breeze.type='lowpass';
      breeze.frequency.value=410;
      tyres.connect(breeze);
      breeze.connect(wind);
      tyres.start();
      towMotor=context.createOscillator();
      towMotor.type='triangle';
      towLevel=context.createGain();
      towLevel.gain.value=0;
      towMotor.connect(towLevel);
      towLevel.connect(effects);
      towMotor.start();
      ambience=context.createGain();ambience.gain.value=(levels.ambience??85)/100;ambience.connect(master);
      stormLevel=context.createGain();stormLevel.gain.value=0;stormLevel.connect(ambience);
      const storm=context.createBiquadFilter();
      storm.type='bandpass';storm.frequency.value=260;storm.Q.value=.9;
      tyres.connect(storm);storm.connect(stormLevel);
    }
    if(context.state!=='running'&&context.state!=='closed')context.resume().catch(()=>{});
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.setTargetAtTime(muted ? 0 : .0054*levels.master, context.currentTime, .025);
  }

  function update({ speed, rpm=900, surface, throttle, brake, steering, gear: selectedGear, slip: slipAngle, handbrake, offRoad, active, interior, windSpeed=0, snowfall=0, roadMeters=0,crowd=false,damage=0,recovery,truckSpeed=0,coDriver=false }) {
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    const gear = Math.max(1,selectedGear);
    const cabinMix=coDriver?.70:1;
    if(active&&selectedGear!==previousGear)mechanical('shift');
    const lever=handbrake>.35;
    if(active&&lever&&!lastHandbrake)mechanical('lever');
    lastHandbrake=lever;
    if (active && selectedGear > previousGear && previousGear > 0 && throttle > .12) shiftUntil = now + .115;
    previousGear = active ? selectedGear : 0;
    const pulling = throttle > .12 && brake < .28;
    const frequency = (19 + rpm*.0125 + 8 * (gear-1) + (pulling ? 8 : 0)) * (now < shiftUntil ? .79 : 1);
    engine.frequency.setTargetAtTime(frequency*(1+Math.sin(now*86)*damage*.042), now, .057);
    harmonic.frequency.setTargetAtTime(frequency * 2.01, now, .053);
    engineTone.frequency.setTargetAtTime((interior ? 560 : 885) + speed * (pulling ? 5 : 2), now, .08);
    engineLevel.gain.setTargetAtTime(active ? levels.engine/100*(pulling ? .22 : .105) * (interior ? .86 : 1)*cabinMix : 0, now, .06);
    const movingTow=recovery==='approach'||recovery==='depart';
    towMotor.frequency.setTargetAtTime(recovery==='winch'?109:38+truckSpeed*8,now,.08);
    towLevel.gain.setTargetAtTime((movingTow?.059:recovery==='winch'?.046:0)*cabinMix,now,.09);
    const rolling = speed / 235;
    wind.gain.setTargetAtTime(active?levels.wind/100*(.030+.19*rolling+Math.min(15,windSpeed)*.019)*(interior?.52:1)*cabinMix:0,now,.12);
    breeze.frequency.setTargetAtTime((interior?235:395)+rolling*420,now,.12);
    ambience.gain.setTargetAtTime((levels.ambience??85)/100,now,.12);
    stormLevel.gain.setTargetAtTime(active?Math.max(0,snowfall-.45)*Math.min(1.5,windSpeed*.1)*(.10+.035*Math.sin(now*.87))*(interior?.47:1)*cabinMix:0,now,.25);
    const board=active&&surface==='wood'&&speed>13?Math.floor(roadMeters/.85):null;
    if(board!==null&&board!==bridgeBoard)mechanical('bridge');
    bridgeBoard=board;
    if(active&&crowd&&!crowdWasNear&&speed>10)mechanical('crowd');
    crowdWasNear=active&&crowd;
    const slip = Math.min(1, Math.abs(slipAngle)*2 + Math.abs(steering)*.12 + brake*.48 +
      handbrake*.43 + (offRoad ? .37 : 0)) * rolling;
    const material={snow:825,loose:653,offroad:495,ice:1530,gravel:1240,wood:282,asphalt:955}[surface]??825;
    tyreTone.frequency.setTargetAtTime(material+slip*1030,now,.10);
    const rumble=surface==='gravel'?.048:surface==='ice'?.017:.028;
    tyreLevel.gain.setTargetAtTime(active?(rumble*rolling+.27*slip)*(interior?.57:1)*cabinMix:0,now,.075);
  }

  function beep(go,menu=false) {
    if (!context || context.state !== 'running' || muted) return;
    const now = context.currentTime;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = 'sine';
    tone.frequency.value = menu ? 620 : go ? 720 : 430;
    volume.gain.setValueAtTime(.001, now);
    volume.gain.exponentialRampToValueAtTime(menu?.06:.22, now + .009);
    volume.gain.exponentialRampToValueAtTime(.001, now + (menu?.055:go ? .37 : .17));
    tone.connect(volume);
    volume.connect(effects);
    schedule(tone,now,now+(go?.39:.19));
  }

  function event(kind){
    if(!context||context.state!=='running'||muted)return;
    const notes=kind==='checkpoint'?[524]:kind==='podium'?[392,524,659,784]:[440,554,660];
    for(const [index,pitch] of notes.entries()){
      const time=context.currentTime+index*.105;
      const voice=context.createOscillator(),level=context.createGain();
      voice.type='triangle';voice.frequency.value=pitch;
      level.gain.setValueAtTime(.001,time);
      level.gain.exponentialRampToValueAtTime(kind==='checkpoint'?.043:.095,time+.012);
      level.gain.exponentialRampToValueAtTime(.001,time+.19);
      voice.connect(level);level.connect(effects);schedule(voice,time,time+.2);
    }
  }

  function mechanical(kind){
    if(!context||context.state!=='running'||muted)return;
    const sounds={shift:[1100,.10,.085],lever:[1700,.17,.12],glass:[3850,.19,.18],
      tire:[700,.28,.17],wiper:[460,.31,.05],winch:[890,.37,.08],landing:[145,.23,.25],bridge:[270,.068,.078],crowd:[1040,.72,.20]};
    const selected=sounds[kind];
    if(!selected)return;
    const [frequency,length,strength]=selected,now=context.currentTime;
    const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
    source.buffer=noise;filter.type=kind==='glass'?'highpass':'bandpass';filter.frequency.value=frequency;
    filter.Q.value=kind==='crowd'?.72:kind==='wiper'?1.1:2.2;
    filter.frequency.exponentialRampToValueAtTime(frequency*(kind==='wiper'?.74:.36),now+length);
    gain.gain.setValueAtTime(.001,now);gain.gain.exponentialRampToValueAtTime(strength,now+.012);
    gain.gain.exponentialRampToValueAtTime(.001,now+length);
    source.connect(filter);filter.connect(gain);gain.connect(kind==='crowd'?ambience:effects);
    schedule(source,now,now+length+.01);
  }

  function impact(severity,type) {
    if (!context || context.state !== 'running' || muted) return;
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noise;
    const low = context.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime((type==='fence'||type==='vehicle'?1800:type==='snowbank'?420:1140) + severity * 2120, now);
    low.frequency.exponentialRampToValueAtTime(145, now + .31);
    const volume = context.createGain();
    volume.gain.setValueAtTime(.35 + .52 * severity, now);
    volume.gain.exponentialRampToValueAtTime(.001, now + .36);
    source.connect(low);
    low.connect(volume);
    const thump = context.createOscillator();
    thump.frequency.setValueAtTime(91, now);
    thump.frequency.exponentialRampToValueAtTime(31, now + .22);
    thump.connect(volume);
    volume.connect(effects);
    schedule(thump,now,now+.37);
    schedule(source,now,now+.37);
  }

  return {configure,unlock,setMuted,update,beep,impact,event,mechanical,silence};
};
