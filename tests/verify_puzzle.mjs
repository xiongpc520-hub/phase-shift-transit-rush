// Run from the project root: node --import tsx tests/verify_puzzle.mjs
// Real controller, phase transactions and live ArcadeWorld. No direct position
// or velocity writes, sprint, slide, items, or teleportation on the winning run.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {PUZZLE_MAP as map} from '../src/world/maps/puzzle.ts';
import {validateLevelReachability} from '../src/world/level1.ts';
import {ArcadeWorld} from '../src/world/arcade.ts';
import {createPlayer,stepPlayer} from '../src/engine/controller.ts';
import {attemptTogglePhase} from '../src/engine/phase.ts';
import {sampleGround} from '../src/engine/collision.ts';
import {CAPSULE_RADIUS,FIXED_DT as dt,PHASE_COOLDOWN} from '../src/config/constants.ts';
const {level:L}=map,A=2,B=4,scene=new THREE.Scene(),world=new ArcadeWorld(scene,map);
const p=createPlayer(L.spawn,L.spawnPhase),activated=[],checkpoints=new Set(),unlocked=new Set();
const inside=(o,pos=p.feetPos)=>Math.abs(pos.x-o.center.x)<=o.halfExtents.x&&
  Math.abs(pos.z-o.center.z)<=o.halfExtents.z&&pos.y+p.height>=o.center.y-o.halfExtents.y&&pos.y<=o.center.y+o.halfExtents.y;
let ticks=0,jumps=0,shifts=0,airShift=false;
function phase(target){
  if(p.activePhase===target)return;
  const tx=attemptTogglePhase(p,world.colliders,p.phaseCooldown);assert(tx.changed&&!tx.collapsed,'bad shift at '+JSON.stringify(p.feetPos));
  p.phaseCooldown=PHASE_COOLDOWN;shifts++;if(!p.onGround)airShift=true;
}
function tick(input={}) {
  p.phaseCooldown=Math.max(0,p.phaseCooldown-dt);
  const n=world.status.solved;
  world.tick(dt,p);
  for(const s of map.switches)for(const id of s.gateIds)if(!unlocked.has(id)&&!world.colliders.some(c=>c.id==='hazard/'+id)){
    unlocked.add(id);activated.push(s.id);assert.equal(world.status.solved,n+1);
  }
  const ev=stepPlayer(p,{forward:0,right:0,yaw:0,pitch:0,jumpPressed:false,jumpHeld:false,phasePressed:false,slideHeld:false,...input},world.colliders,dt);
  jumps+=ev.filter(e=>e==='jump').length;
  assert(p.feetPos.y>-.6,'failed to make landing at '+JSON.stringify(p.feetPos));
  for(const c of L.checkpoints)if(inside(c))checkpoints.add(c.id);
  ticks++;
}
function travel(x,d,{launch=Infinity,airChange=Infinity}={}) {
  let airborne=false;
  for(let i=0;i<1800;i++){
    const dx=x-p.feetPos.x,dd=d+p.feetPos.z,dist=Math.hypot(dx,dd);
    if(dist<.13&&p.speed<1.25){tick();return}
    const chain=-p.feetPos.z;
    if(chain>=airChange&&p.activePhase!==A){assert(!p.onGround,'final transfer must be airborne');phase(A);}
    const jumpPressed=!airborne&&chain>=launch&&p.onGround;
    if(jumpPressed)airborne=true;
    tick({forward:Math.min(1,dist/2.3),yaw:-Math.atan2(dx,dd),jumpPressed});
  }
  assert.fail('stalled heading to '+JSON.stringify([x,d])+' at '+JSON.stringify(p.feetPos));
}
function blocked(id,d) {
  const total=world.status.solved;
  for(let i=0;i<200;i++){tick({forward:1});if(i%36===0)world.shoot(p,0,0);}
  assert(-p.feetPos.z<d-.55,'wrongly crossed a locked portal');
  assert(-p.feetPos.z>d-2,'never reached this portal');
  assert(world.colliders.some(c=>c.id==='hazard/'+id),'shooting destroyed a puzzle door');
  assert.equal(world.status.solved,total);
}
const support=(q,layer)=>sampleGround({...q,y:0},CAPSULE_RADIUS,L.colliders,1|layer,.03);
assert.deepEqual(L.spawn,{x:0,y:0,z:-0});assert.equal(map.switches.length,5);
for(let i=1;i<L.sectors.length;i++)assert.equal(L.sectors[i].startZ,L.sectors[i-1].endZ);
for(const q of map.pickups){assert.equal(q.y,.8);assert.equal(support(q,A)?.collider.layer,1);assert.equal(support(q,B)?.collider.layer,1);}
for(const c of L.checkpoints)assert(support(c.respawn,c.phase),'unsafe respawn '+c.id);
const report=validateLevelReachability(L);assert(report.every(r=>r.reachable),JSON.stringify(report));
for(const s of map.switches)for(const id of s.gateIds){
  assert(map.hazards.some(h=>h.kind==='gate'&&h.id===id));assert(!L.colliders.some(c=>c.id===id||c.id==='hazard/'+id));
}
travel(0,26);blocked('eclipse.gate.1',34);travel(0,26);travel(-10.4,26);
assert.equal(world.status.solved,0,'wrong-colour I');phase(B);tick();assert.equal(world.status.solved,1);
travel(0,26);travel(0,42);travel(10.5,42);phase(A);travel(10.5,52);blocked('eclipse.gate.2',55.5);
travel(10.5,42);travel(-10.5,42);phase(B);travel(-10.5,62);assert.equal(world.status.solved,1,'wrong-colour II');
phase(A);tick();assert.equal(world.status.solved,2);for(let i=0;i<26;i++)tick();phase(B);
travel(-10.5,43);travel(10.5,43);phase(A);travel(10.5,62);
// Exact reported state: 2/5, inside the east receiver in amber. Exit without changing
// phase or advancing the puzzle, then use the proper entrance to solve stage three.
assert.equal(world.status.solved,2);travel(10.5,63.9);travel(1.15,63.9);travel(0,58);
assert.equal(p.activePhase,A);assert.equal(world.status.solved,2);
travel(0,43);travel(10.5,43);travel(10.5,62);phase(B);tick();assert.equal(world.status.solved,3);
for(let i=0;i<26;i++)tick();travel(10.5,63.9);travel(1.2,63.9);travel(0,70);travel(0,82);phase(B);
travel(0,103.5,{launch:86.7});phase(A);travel(14,103.5);phase(B);tick();assert.equal(world.status.solved,4);
for(let i=0;i<26;i++)tick();phase(A);travel(0,103.5);phase(B);travel(0,148);
phase(A);travel(0,167.5);travel(7,167.5);assert.equal(world.status.solved,5);travel(0,167.5);travel(0,182.5);
phase(B);travel(0,222,{launch:196.7,airChange:199});
assert(inside(L.goal));assert(world.allSolved);assert.deepEqual(activated,map.switches.map(s=>s.id));
assert.equal(checkpoints.size,L.checkpoints.length);assert.equal(jumps,2);assert(airShift);
world.respawn();assert(world.allSolved,'fall should preserve solved latches');world.reset();assert(!world.allSolved);
assert.equal(world.colliders.length,L.colliders.length+map.hazards.length);
world.dispose();
const decor=new THREE.Group();map.decorate(decor);assert(decor.children.length>0);decor.traverse(o=>{if(o.geometry)assert(o.geometry.attributes.position?.count>0)});
console.log('ECLIPSE ARCHIVE PASS',{ticks,simulatedSeconds:(ticks*dt).toFixed(2),jumps,phaseShifts:shifts,
  checkpoints:checkpoints.size,solved:activated.length,blockedThenPulseProof:2,noSkillUsed:true,reachableLinks:report.length});

// Independent reproduction fixtures: right cell behind a LOCKED front, both phases.
for(const phase of [A,B]) {
 const room=new ArcadeWorld(new THREE.Scene(),map),runner=createPlayer({x:10.6,y:0,z:-64.1},phase);
 let crest=0,t=0;const move=(x,d)=>{
  for(let i=0;i<800;i++){
   const dx=x-runner.feetPos.x,dd=d+runner.feetPos.z,dist=Math.hypot(dx,dd);if(dist<.15&&runner.speed<1.2)return;
   room.tick(dt,runner);stepPlayer(runner,{forward:Math.min(1,dist/2.2),right:0,yaw:-Math.atan2(dx,dd),pitch:0,jumpPressed:false,jumpHeld:false,slideHeld:false,phasePressed:false},room.colliders,dt);
   crest=Math.max(crest,runner.feetPos.y);t++;assert(runner.feetPos.y>-.12,'fell off escape ramp');
  }assert.fail('right room recovery stalled: '+JSON.stringify(runner.feetPos));
 };
 move(10.5,62);assert.equal(room.status.solved,0,'early entry cannot bypass stage order');move(10.6,64.1);
 move(1.05,64.1);move(.4,58);
 assert(runner.onGround&&room.colliders.some(c=>c.id==='hazard/eclipse.gate.2'),'front entrance must remain locked');
 assert(crest>=2.89&&runner.activePhase===phase&&runner.feetPos.y<.05);room.dispose();
 console.log('East-room fail-safe: locked entrance, unchanged phase, walking exit',{phase,ticks:t,crest});
}
