// Race position, gaps, laps, overtake events and Elimination must follow the true order on the road.
const { args, launch } = require('./support/browser.cjs');
const { loose } = require('./support/loose.cjs');
const { readFileSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch({ args });
  try {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const source = readFileSync('game.js', 'utf8').replace(
      loose('  resize(); setupSavedRace();'),
      `
    window.pos={
      start(m,track){
        mode=m;opponents=5;grid=null;difficulty=0;TOTAL_LAPS=3;options.damage=0;selectTrack(track);weatherMode=0;startRace();
        state='racing';countdown=0;loop=()=>{};
      },
      // Rivals crawl along the centre; the player is carried past them one at a time.
      overtake(){
        const seen=[];
        const events=[];const mark=raceEvent;raceEvent=(type,label,id)=>{events.push([type,label]);mark(type,label,id);};
        racers.forEach((r,i)=>Object.assign(r,{distance:GATE_SPACING*(.5+i*.75),nextGate:1+Math.floor(.5+i*.75),lane:.45,speed:0,launchAt:Infinity}));
        elapsed=2000;player.x=-.3;player.distance=10;
        for(let step=0;step<40000&&player.nextGate<=10&&state==='racing';step++){
          Object.assign(player,{distance:Math.max(player.distance,Math.min(player.distance+course.ratio*.45,player.nextGate*GATE_SPACING-.1)),x:-.3,yaw:0,heading:null,speed:60,slip:0});
          const gate=player.nextGate;
          update(STEP);
          const truth=1+racers.filter(r=>r.distance>player.distance).length;
          seen.push([player.rank,truth]);
          if(player.nextGate!==gate){updateHUD();seen.at(-1).push(Number(ui.position.textContent));}
        }
        comparisonPanels();
        const detail=[...document.querySelectorAll('#race-detail div')].map(n=>n.textContent);
        return {wrong:seen.filter(([a,b,c])=>a!==b||c!=null&&c!==b).length,steps:seen.length,rank:player.rank,lap:player.lap,
          passed:events.filter(e=>e[0]==='overtake').map(e=>e[1]),standings:liveStandings(),detail,gate:player.nextGate};
      },
      gap(){
        // A rival that crossed the same checkpoint later must show a real time gap.
        const r=racers[0];Object.assign(r,{distance:(player.nextGate-1)*GATE_SPACING-1,nextGate:player.nextGate-1});
        splitAt(r,player.nextGate-1,elapsed+1500);r.nextGate=player.nextGate;r.distance=(r.nextGate-1)*GATE_SPACING+1;
        player.rank=ranking().indexOf(player)+1;comparisonPanels();
        return [...document.querySelectorAll('#race-detail div')].map(n=>n.textContent);
      },
      elimination(){
        const out=[];
        for(let i=0;i<120*120&&state==='racing';i++){
          // Hold the player just ahead of the slowest car.
          const active=racers.filter(r=>liveCar(r)).sort((a,b)=>a.distance-b.distance);
          if(active.length){
            const target=active[0].distance+course.ratio*9;
            // Stop short of a checkpoint line, then drive across it, so the checkpoint counts.
            if(player.distance<target)player.distance=Math.max(player.distance,Math.min(target,player.nextGate*GATE_SPACING-.1));
          }
          Object.assign(player,{x:0,yaw:0,heading:null,speed:60,slip:0});
          const before=new Set(racers.filter(liveCar).map(r=>r.id));
          const last=active[0]?.id;
          update(STEP);
          for(const r of racers)if(before.has(r.id)&&r.eliminatedAt!=null)out.push([r.id,last]);
          if(player.eliminatedAt!=null)return {out,playerOut:true};
        }
        return {out,playerOut:player.eliminatedAt!=null,finished:player.finishTime!=null};
      }
    };
    resize(); setupSavedRace();`
    );
    await page.route('**/game.js', r => r.fulfill({ contentType: 'text/javascript', body: source }));
    const open = () => page.goto(pathToFileURL(process.cwd() + '/index.html').href);
    for (const track of [0, 2, 3]) {
      await open();
      await page.evaluate(t => pos.start('quick', t), track);
      const r = await page.evaluate(() => pos.overtake());
      console.log(track, { ...r, standings: undefined });
      assert.equal(r.wrong, 0, 'position is right on every step');
      assert.equal(r.rank, 1);
      assert.equal(r.lap, 2);
      assert.equal(new Set(r.passed).size, 5);
      assert(!/−1 lap/.test(r.standings.split('race-standing')[1]), 'the leader is not shown a lap down');
      assert(
        (await page.evaluate(() => pos.gap())).some(t => /(Ahead|Behind).*[−+]\d+\.\d s/.test(t)),
        'gap shows a time'
      );
    }
    await open();
    await page.evaluate(() => pos.start('elimination', 0));
    const e = await page.evaluate(() => pos.elimination());
    console.log(e);
    assert.equal(e.playerOut, false);
    assert.equal(e.finished, true);
    assert(e.out.length === 5 && e.out.every(([id, last]) => id === last), 'only the real last car is cut');
    assert.deepEqual(errors, []);
    console.log('PASS position, laps, gaps, overtakes and elimination order');
  } finally {
    await browser.close();
  }
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
