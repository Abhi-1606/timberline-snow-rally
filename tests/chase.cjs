// Chase camera: distance, height, framing, smoothness and obstacles on every track with every car.
const { args, software, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch({ args });
  try {
    const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
    const errors = [];
    const source = readFileSync('game.js', 'utf8').replace(
      loose('  resize(); setupSavedRace();'),
      `
    window.cam={
      open(track,car,extra={}){
        loop=()=>{};mode='practice';opponents=0;garageSave.selected=car;selectTrack(track);weatherMode=0;dayMode=0;options.damage=0;
        Object.assign(options,{chaseDistance:1,shake:true},extra);camera.mode='chase';state='racing';resetRace();
      },
      draw(cut=false,w=640,h=360){
        scene3D.render({player,racers,recovery:null,state:'racing',options:{...options,world:0,res:60,snow:0,shadow:0,detail:0},width:w,height:h,dt:1/60,
          elapsed,now:elapsed,day:trackData.daylight[0],conditions:weatherNow,roadState,cameraCut:cut,motion:true,shake:0,camera,steering:0,renderScale:.6});
        const e=scene3D.eyeState(),row=course.center(player.distance),yaw=course.heading(player.distance)+player.yaw*Math.PI/180;
        const right=[Math.cos(course.heading(player.distance)),-Math.sin(course.heading(player.distance))];
        const p=[row[0]+right[0]*player.x*5,row[1],row[2]+right[1]*player.x*5];
        const dx=e.eye[0]-p[0],dz=e.eye[2]-p[2];
        const back=-(dx*Math.sin(yaw)+dz*Math.cos(yaw)),flat=Math.hypot(dx,dz);
        // Half width of the body at its rear end, against half the screen.
        const rear=back-2.0*player.spec.size[2],share=.97*player.spec.size[0]/(rear*Math.tan(e.fov*Math.PI/360)*w/h);
        const swing=Math.atan2(e.aim[0],e.aim[2])-yaw;
        return {back,flat,high:e.eye[1]-p[1],clear:e.eye[1]-e.ground,share,fov:e.fov,swing:Math.atan2(Math.sin(swing),Math.cos(swing)),reach:e.reach,eye:e.eye,car:p};
      },
      pose(speed,extra={}){Object.assign(player,{distance:course.length*.06,x:0,yaw:0,heading:null,speed,slip:0,heave:0,pitch:0,roll:0},extra);let r=this.draw(true);for(let i=0;i<90;i++)r=this.draw();return r;},
      portrait(){Object.assign(player,{distance:course.length*.06,x:0,yaw:0,speed:0});return this.draw(true,390,844);},
      // Drive most of a lap and watch every frame.
      lap(seconds,shake){
        options.shake=shake;
        Object.assign(player,{distance:course.length*.02,x:0,speed:60});elapsed=5000;
        let last=this.draw(true),first=true;const worst={flat:0,near:9,clear:9,jerk:0,swing:0,inside:0,frames:0};let step=null;
        for(let i=0;i<seconds*60;i++){
          for(let k=0;k<2;k++){
            const d=player.distance,h=course.heading(d+course.ratio*(4+player.speed*.09))-course.heading(d);
            const error=Math.atan2(Math.sin(h),Math.cos(h))-player.yaw*Math.PI/180-player.x*.8-player.yawRate*.13-player.slip*.9;
            const goal=Math.min(150,3.6*Math.sqrt(9/Math.max(.004,Math.abs(course.bend(d+course.ratio*player.speed*.35))/18)));
            keys.right=error>.012;keys.left=error<-.012;keys.gas=player.speed<goal;keys.brake=player.speed>goal+8;
            if(player.distance>=player.nextGate*GATE_SPACING+8||Math.abs(player.x)>1.5)Object.assign(player,{x:0,yaw:0,heading:null,speed:40,slip:0,nextGate:Math.floor(player.distance/GATE_SPACING)+1,recoveryStamp:(player.recoveryStamp??0)+1});
            update(STEP);
          }
          const stamp=player.recoveryStamp,r=this.draw();
          if(stamp!==this.stamp){this.stamp=stamp;step=null;last=r;continue;}
          worst.frames++;
          worst.flat=Math.max(worst.flat,r.flat);worst.near=Math.min(worst.near,r.flat);worst.clear=Math.min(worst.clear,r.clear);worst.swing=Math.max(worst.swing,Math.abs(r.swing));
          for(const o of scene3D.solidNear(r.eye))if(o.radius!=null&&Math.hypot(o.x-r.eye[0],o.z-r.eye[2])<o.radius+.05)worst.inside++;
          // Movement of the camera relative to the car, frame by frame.
          const rel=[r.back,r.high];if(step)worst.jerk=Math.max(worst.jerk,Math.hypot(rel[0]-step[0],rel[1]-step[1]));step=rel;last=r;
        }
        return worst;
      },
      // Back the car against the scenery and fence all the way round, facing every way.
      corners(step=.021){
        let bad=0,count=0,low=9,overlap=0;const seen=[];
        for(let f=.01;f<1;f+=step)for(const side of [-1,1])for(const yaw of [0,80,-80,170]){
          const d=course.length*f,limit=Math.min(courseBoundary(d)-2.2,FIELD_LIMIT*5)/5;
          Object.assign(player,{distance:d,x:side*limit,yaw,heading:null,speed:0,slip:0});
          const r=this.draw(true);count++;low=Math.min(low,r.clear);
          for(const o of scene3D.solidNear(r.eye))if(o.radius!=null&&Math.hypot(o.x-r.eye[0],o.z-r.eye[2])<o.radius){
            // A pose that puts the car itself inside the object cannot happen in a race.
            const a=course.heading(d)+yaw*Math.PI/180,ox=o.x-r.car[0],oz=o.z-r.car[2],size=player.spec.size;
            const wide=Math.abs(ox*Math.cos(a)-oz*Math.sin(a)),long=Math.abs(ox*Math.sin(a)+oz*Math.cos(a));
            if(wide<.93*size[0]+o.radius&&long<2*size[2]+o.radius)overlap++;else {bad++;seen.push([o.type,o.radius,+wide.toFixed(2),+long.toFixed(2),+r.reach.toFixed(2),yaw]);}
          }
        }
        return {bad,count,overlap,low,seen:JSON.stringify(seen.slice(0,8))};
      },
      drift(sign){this.pose(80);let r;Object.assign(player,{slip:-sign*.4,yaw:sign*24});for(let i=0;i<70;i++)r=this.draw();return r;},
      look(){
        this.open(0,0);this.pose(0);
        const move=(x,y)=>canvas.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',movementX:x,movementY:y,bubbles:true}));
        const base=this.draw().swing;for(let i=0;i<300;i++)move(40,0);let r;for(let i=0;i<60;i++)r=this.draw();
        const turned=r.swing-base,moving=camera.x;settleLook(1/60);const held=camera.x;
        const wait=performance.now;performance.now=()=>wait.call(performance)+400;
        for(let i=0;i<60;i++){settleLook(1/60);r=this.draw();}
        performance.now=wait;return {turned:turned*180/Math.PI,moving,held,after:(r.swing-base)*180/Math.PI,x:camera.x};
      }
    };
    resize(); setupSavedRace();`
    );
    const make = async () => {
      const page = await context.newPage();
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => {
        if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) errors.push(m.text());
      });
      await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
      await page.goto(pathToFileURL(process.cwd() + '/index.html').href);
      return page;
    };
    await Promise.all(
      [[0, 3], [1, 4], [2]].map(async (tracks, lane) => {
        const page = await make(),
          on = (fn, arg) => page.evaluate(fn, arg);
        for (const track of tracks) {
          // Without a graphics card (as on CI) each track checks one car, which still covers all four across the tracks.
          for (const car of software ? [track % 4] : [0, 1, 2, 3]) {
            await on(([t, c]) => cam.open(t, c), [track, car]);
            const still = await on(() => cam.pose(0)),
              fast = await on(() => cam.pose(230));
            const label =
              'track ' +
              track +
              ' car ' +
              car +
              ' ' +
              JSON.stringify([still.back, still.high, still.share, fast.back, fast.fov].map(n => +n.toFixed(2)));
            if (track === 0) console.log(label);
            assert(still.back > 4.9 && still.back < 5.8, label);
            assert(fast.back < 6.7 && fast.back - still.back < 1.2, label);
            assert(still.high > 1.85 && still.high < 2.45, label);
            assert(still.share > 0.27 && still.share < 0.42, label);
            assert(still.fov > 55 && fast.fov - still.fov <= 6, label);
            const tall = await on(() => cam.portrait());
            assert(tall.share > 0.35 && tall.share < 0.62, 'portrait ' + tall.share);
          }
          // Impact shake is meant to move the camera, so smoothness is measured without it.
          // Without a graphics card, a shorter lap and every third corner position keep the suite inside CI's time limit.
          const seconds = software ? 11 : 22;
          const lap = await on(s => cam.lap(s, false), seconds);
          console.log('track', track, lap);
          assert(lap.frames > seconds * 41 && lap.flat < 6.9, 'never pulls away');
          assert(lap.clear > 0.44, 'above the snow');
          assert.equal(lap.inside, 0, 'never inside a tree or rock');
          assert(lap.jerk < 0.2, 'smooth');
          assert(lap.swing < 0.62, 'keeps the road in view');
          const back = await on(step => cam.corners(step), software ? 0.063 : 0.021);
          console.log('track', track, back);
          assert.equal(back.bad, 0);
          assert(back.low > 0.44);
        }
        if (lane) return;
        const near = await on(() => {
            cam.open(0, 0, { chaseDistance: 0 });
            return cam.pose(0);
          }),
          far = await on(() => {
            cam.open(0, 0, { chaseDistance: 2 });
            return cam.pose(0);
          }),
          normal = await on(() => {
            cam.open(0, 0);
            return cam.pose(0);
          });
        assert(Math.abs(normal.back - near.back - 1) < 0.1 && Math.abs(far.back - normal.back - 2) < 0.1 && far.high > normal.high + 0.2);
        const [left, right] = [await on(() => cam.drift(-1)), await on(() => cam.drift(1))];
        assert(
          left.swing > 0.08 && right.swing < -0.08 && Math.abs(left.swing) < 0.6,
          'a slide shows the side of the car ' + left.swing + ' ' + right.swing
        );
        const look = await on(() => cam.look());
        console.log(look);
        assert(look.moving === 1 && look.held === 1 && look.turned > 7 && look.turned <= 10.5, 'the look is limited to ten degrees');
        assert(Math.abs(look.after) < 0.6 && look.x === 0, 'and returns by itself');
        await page.reload();
        await page.locator('[data-go=settings]').click();
        await page.locator('[data-go=tab-Gameplay]').click();
        await page.locator('[data-option=chaseDistance]').selectOption('2');
        await page.reload();
        assert.equal(await on(() => JSON.parse(localStorage.getItem('timberline.options')).chaseDistance), 2);
      })
    );
    assert.deepEqual(errors, []);
    console.log('PASS chase camera on five tracks with four cars');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
