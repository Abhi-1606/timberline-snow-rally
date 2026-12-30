// Contact, damage, fences and suspension as the driver feels them, on every track with every car.
const { args, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch({ args });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } }),
      errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/game.js', r =>
      r.fulfill({
        contentType: 'text/javascript',
        body: readFileSync('game.js', 'utf8').replace(
          loose('  resize(); setupSavedRace();'),
          `
    window.drive={
      tracks:trackData.courses.length,
      begin(track,car,damage=2){
        window.requestAnimationFrame=()=>0;
        mode='quick';opponents=5;TOTAL_LAPS=5;weatherMode=0;garageSave.selected=car;options.damage=damage;options.mute=true;selectTrack(track);
        startRace();countdown=0;state='racing';racers.forEach(r=>{r.launchAt=Infinity;r.distance=-1e5;});elapsed=5000;
      },
      place(at){Object.assign(player,physics.makeMotion(),{distance:at,x:0,yaw:0,heading:null,health:100,crashed:false,recoil:0,nextGate:1e6,impactUntil:0,fieldContact:null,sprung:null});player.damage=damageModel.clean();player.damageFactors=null;},
      steer(){
        const d=player.distance,h=course.heading(d+course.ratio*(4+player.speed*.09))-course.heading(d);
        const e=Math.atan2(Math.sin(h),Math.cos(h))-player.yaw*Math.PI/180-player.x*.8-player.yawRate*.13-player.slip*.9;
        keys.right=e>.012;keys.left=e<-.012;
      },
      // Full speed at the fence from many places and angles, in 3D and in the 2D fallback.
      fence(flat){
        let worst=-1,surge=0;const own=sceneActive;sceneActive=flat?false:own;let hits=0;
        for(let i=0;i<40;i++){
          drive.place(course.length*(i+.5)/40);
          const side=i%2?1:-1;player.yaw=side*(15+i*37%75);player.speed=200;player.gear=5;options.damage=0;runDamage=0;
          for(const k in keys)keys[k]=false;keys.gas=true;keys[side>0?'right':'left']=i%3===0;keys.handbrake=i%7===0;
          for(let n=0;n<200;n++){
            const before=Math.abs(player.speed),hold=player.fieldContact;
            drivePlayer(STEP);
            const past=physics.cornersPast(course.fence,player.spec.size,player.distance,player.x*5,player.yaw*Math.PI/180,course.ratio);
            worst=Math.max(worst,past.left,past.right);
            if(player.fieldContact!==hold){hits++;surge=Math.max(surge,Math.abs(player.speed)-before);}
          }
        }
        sceneActive=own;return {worst,surge,hits};
      },
      // A clean lap: how often are wheels off the ground, and how high does the body rise?
      lap(){
        drive.place(0);let air=0,n=0,high=0,health=100;
        for(;n<120*50;n++){
          player.speed=Math.max(player.speed,0);keys.gas=player.speed<Math.min(120,3.6*Math.sqrt(9/Math.max(.004,Math.abs(course.bend(player.distance+course.ratio*player.speed*.35))/18)));
          keys.brake=false;drive.steer();drivePlayer(STEP);
          air+=player.airborne?1:0;high=Math.max(high,player.heave);
        }
        return {air:air/n,high,health:player.health,m:player.distance/course.ratio};
      },
      landing(){options.damage=runDamage=2;drive.place(course.length*.3);player.speed=90;{const g=course.height(player.distance);player.sprung={height:g+1.2,ground:g,velocity:-7,rate:0};}
        for(let i=0;i<120;i++)drivePlayer(STEP);return {health:player.health,suspension:player.damage.suspension};},
      hits(kmh,damage,type='tree'){drive.place(course.length*.3);options.damage=runDamage=damage;let n=0;
        while(!player.crashed&&player.health>0&&n<60){elapsed+=1000;if(!damageCar(player,physics.damageForImpact(kmh),{type,nx:0,nz:-1}))break;n++;}
        return {n,health:player.health};},
      cooldown(){drive.place(course.length*.3);options.damage=runDamage=2;damageCar(player,10,{type:'tree',nx:0,nz:-1});damageCar(player,10,{type:'tree',nx:0,nz:-1});const a=player.health;elapsed+=660;damageCar(player,10,{type:'tree',nx:0,nz:-1});return [a,player.health];},
      // Two cars meet at known speeds; reports the change of speed for both.
      meet(mine,theirs,behind,across=0){
        drive.place(course.length*.02);const r=racers[0];Object.assign(r,physics.makeMotion(),{distance:player.distance+(behind?-1:1)*course.ratio*4.6,lane:across,yaw:0,health:100,crashed:false,contact:false,retired:false,finished:false,speed:theirs,launchAt:Infinity});
        player.speed=mine;const seen={up:0,down:0,rival:0,recoil:0};
        for(let i=0;i<90;i++){
          const was={distance:player.distance,lane:player.x,rivalDistance:r.distance,rivalLane:r.lane};
          player.distance+=player.speed/3.6*course.ratio*STEP;r.distance+=r.speed/3.6*course.ratio*STEP;
          const a=player.speed,b=r.speed;playerRivalContact(r,was,STEP);
          seen.up=Math.max(seen.up,player.speed-a);seen.down=Math.max(seen.down,a-player.speed);seen.rival=Math.max(seen.rival,r.speed-b);seen.recoil=Math.max(seen.recoil,player.recoil??0);
        }
        return seen;
      },
      // The tow truck stands in the way: the car slows over a few tenths, and leaves without a surge.
      truck(){
        drive.place(course.length*.02);player.speed=60;const pose=recoveryPose(player.distance+course.ratio*9,0);
        recovery={truck:{...pose,heading:pose.heading??0},target:racers[0]};for(const k in keys)keys[k]=false;keys.gas=true;
        const log=[];for(let i=0;i<200;i++){const was=player.speed;drivePlayer(STEP);log.push([was,player.speed]);}
        const held=log.findIndex(([a,b])=>b<a*.95);recovery=null;const start=player.speed;
        for(let i=0;i<24;i++)drivePlayer(STEP);const jump=player.speed-start;
        const plain=physics.makeMotion();for(let i=0;i<24;i++)physics.step(plain,{gas:1},'snow',STEP);const pull=plain.speed;
        return {hit:held>=0,drop:Math.max(...log.map(([a,b])=>a-b)),end:log.at(-1)[1],jump,pull};
      },
      notices(){return ui.notice?.textContent??document.body.innerText;}
    };
    resize(); setupSavedRace();`
        )
      })
    );
    await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
    const run = (fn, ...a) => page.evaluate(([fn, a]) => drive[fn](...a), [fn, a]);
    const tracks = await page.evaluate(() => drive.tracks);
    for (let track = 0; track < tracks; track++) {
      const air = [];
      for (let car = 0; car < 4; car++) {
        await run('begin', track, car);
        for (const flat of [false, true]) {
          const f = await run('fence', flat),
            label = 'track ' + track + ' car ' + car + (flat ? ' 2D' : ' 3D');
          assert(f.worst <= 0.02, label + ' went ' + f.worst.toFixed(2) + ' m past the fence');
          assert(f.hits > 8, label + ' met the fence ' + f.hits);
          assert(f.surge <= 0.5, label + ' sped up by ' + f.surge + ' on impact');
        }
        if (car === 0 || car === track % 4) {
          const l = await run('lap');
          air.push(l);
          assert(l.high <= 0.42 && l.air < 0.03, 'track ' + track + ' stays planted: ' + JSON.stringify(l));
        }
      }
      console.log(
        'track',
        track,
        JSON.stringify(
          air.map(l => ({ air: +(l.air * 100).toFixed(2) + '%', high: +l.high.toFixed(2), health: l.health, m: Math.round(l.m) }))
        )
      );
    }
    await run('begin', 0, 0);
    const landing = await run('landing');
    assert.equal(landing.health, 100, 'landings never cost health');
    assert(landing.suspension > 0, 'but they wear the suspension');
    for (const [kmh, count] of [
      [120, 5],
      [200, 5],
      [90, 6],
      [60, 9],
      [30, 20]
    ])
      assert.equal((await run('hits', kmh, 2)).n, count, kmh + ' km/h');
    assert.equal((await run('hits', 9, 2)).n, 0);
    assert.equal((await run('hits', 120, 3)).n, 5);
    assert((await run('hits', 90, 3)).n <= 5, 'Realistic loses 21% more');
    for (const off of [0, 1]) {
      const r = await run('hits', 120, off);
      assert.equal(r.health, 100, 'mode ' + off + ' keeps health');
    }
    assert.deepEqual(await run('cooldown'), [90, 80]);
    const rammed = await run('meet', 60, 120, true),
      side = await run('meet', 90, 80, false, 0.3),
      into = await run('meet', 120, 60, false);
    console.log({ landing, rammed, side, into });
    assert(rammed.up > 0 && rammed.up <= 5.01, 'a square hit from behind adds at most 5 km/h');
    assert(side.up <= 0.01, 'a side touch never adds speed');
    assert(into.up <= 0.01 && into.down > 5 && into.rival <= 5.01 && into.recoil > 0);
    const truck = await run('truck');
    console.log(truck);
    assert(truck.hit && truck.drop < 12 && truck.end < 12, 'slows smoothly at the tow truck');
    assert(truck.jump < truck.pull * 0.7, 'pulls away gently');
    assert.deepEqual(errors, []);
    console.log('PASS fences at 200 km/h, planted suspension, damage curve, contact without surges and gentle recovery stops');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
