const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const box={window:{}};
for(const source of ['rally-physics.js','rally-garage.js','rally-damage.js','rally-cars.js'])
 vm.runInNewContext(fs.readFileSync(source,'utf8'),box);
const {rallyDamage:D,timberlinePhysics:P,rallyGarage:G}=box.window;
const impacts=[
 ['front',{nx:0,nz:-1,type:'tree',offset:-1},'engine','transmission'],
 ['rear',{nx:0,nz:1,type:'building'},'transmission','glass'],
 ['right',{nx:-1,nz:0,type:'vehicle'},'tires','engine']
];
for(const [zone,contact,affected,unaffected] of impacts){
 const damage=D.clean();
 assert.equal(D.impact(damage,.45,contact),zone);
 assert(damage[affected]>0&&damage[unaffected]===0);
 const original=box.window.createRallyFleet(true,{index:0,build:G.defaults(0)})[0];
 const changed=D.deform(original,damage,G.cars[0]);
 assert.notDeepEqual(changed,original);
 assert(changed.flatMap(face=>face.points).flat().every(Number.isFinite));
}
const run=(input,condition,mode,speed=0)=>{
 const car={...P.makeMotion(),speed,spec:G.cars[0],damageFactors:D.factors(condition,mode)};
 for(let i=0;i<204;i++)P.step(car,input,'snow',P.STEP);
 return car;
};
const faults=D.validate({engine:.8,brakes:.8,steering:.8,tires:.8,suspension:.8,transmission:.8});
assert.equal(run({gas:true},faults,0).speed,run({gas:true},faults,1).speed);
assert(run({gas:true},faults,2).speed<run({gas:true},faults,1).speed);
assert(run({gas:true},faults,3).speed<run({gas:true},faults,2).speed);
assert(run({brake:true},faults,3,100).speed>run({brake:true},D.clean(),3,100).speed);
assert(run({right:true},faults,3,64).yawRate<run({right:true},D.clean(),3,64).yawRate);
const wall={x:0,z:0,wide:3,long:1,yaw:0,type:'building',id:'wall'};
const front=P.sweepObstacle([0,-5],[0,3],[wall],.55);
assert(front&&front.nz===-1&&front.t<.5);
const side=P.sweepObstacle([5,0],[0,0],[wall],.55);
assert(side&&side.nx===1);
assert.equal(P.sweepObstacle([4,-5],[4,3],[wall],.55),null);
const a=P.impactResponse(100,0,0,-1,'building',1.25),b=P.impactResponse(100,0,0,-1,'snowbank',.85);
assert(a.impact>b.impact);
assert(Number.isFinite(a.speed));
assert.equal(D.service({version:1,cars:[{health:-200,condition:{engine:5}}]}).cars[0].health,0);
assert.equal(D.service({version:1,cars:[{health:70,condition:{engine:5}}]}).cars[0].condition.engine,1);
console.log('PASS front/rear/side damage, visual deformation, four damage modes, physical penalties, swept barriers and service validation');
