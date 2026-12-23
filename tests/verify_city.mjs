import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,ctx,next){return next(specifier.startsWith('.')&&!/\.[cm]?[jt]s$/.test(specifier)?specifier+'.ts':specifier,ctx);}});
const {CITY_MAP:m}=await import('../src/world/maps/city.ts');
const L=m.level,{createPlayer,stepPlayer}=await import('../src/engine/controller.ts');
const {attemptTogglePhase}=await import('../src/engine/phase.ts');
const {sampleGround,computeCapsuleOverlap}=await import('../src/engine/collision.ts');
const {validateLevelReachability}=await import('../src/world/level1.ts');
const C=await import('../src/config/constants.ts'),THREE=await import('three');
const dt=C.FIXED_DT;
const {hazardPosition}=await import('../src/world/arcade.ts');
const hazardsAt=t=>m.hazards.map(h=>{
  const c=hazardPosition(h,t);
  return {id:h.id,kind:'box',layer:h.layer??1,center:c,halfExtents:h.halfExtents,yaw:0,sector:0};
});
assert.equal(m.pickups.length,10);
for(const point of m.pickups){
  const feet={...point,y:point.y-.8};
  assert(sampleGround(feet,C.CAPSULE_RADIUS,L.colliders,3),'pickup off a solid surface: '+JSON.stringify(point));
  assert(!computeCapsuleOverlap(feet,C.STAND_HEIGHT,C.CAPSULE_RADIUS,L.colliders,3).collided,'pickup obstructed');
}
for(const cp of L.checkpoints){assert(sampleGround(cp.respawn,C.CAPSULE_RADIUS,L.colliders,1|cp.phase));
  assert(!computeCapsuleOverlap(cp.respawn,C.STAND_HEIGHT,C.CAPSULE_RADIUS,L.colliders,1|cp.phase).collided);}
for(const item of validateLevelReachability(L))assert(item.reachable,JSON.stringify(item));
const group=new THREE.Group;m.decorate(group);group.updateMatrixWorld(true);
let instanceCount=0;
group.traverse(o=>{if(o.isInstancedMesh){instanceCount+=o.count;assert(o.boundingSphere.radius>0);
  assert([...o.instanceMatrix.array].every(Number.isFinite));}});
assert(instanceCount>600);
const route=[[0,0],[31,0],[40,6],[62,6],[77,-3.7],[151,-3.7],[175,2.8],[196,2.8],[207,0],[221,0]];
const lane=d=>{for(let i=1;i<route.length;i++)if(d<=route[i][0]){
  const [d1,x]=route[i-1],[d2,y]=route[i];return x+(d-d1)*(y-x)/(d2-d1);}return 0;};
function runRoute(delay){
const slideStarts=[];
const cpIds=new Set,shifts=[],jumps=[],crossings=[];
const p=createPlayer(L.spawn,L.spawnPhase);
const inBox=o=>Math.abs(p.feetPos.x-o.center.x)<=o.halfExtents.x+C.CAPSULE_RADIUS &&
  Math.abs(p.feetPos.z-o.center.z)<=o.halfExtents.z+C.CAPSULE_RADIUS&&
  p.feetPos.y+p.height>=o.center.y-o.halfExtents.y && p.feetPos.y<=o.center.y+o.halfExtents.y;
const pending=[50.1,123.9];
let i=0, highest=0;
for(;i<6000&&!inBox(L.goal);i++){
  const d=-p.feetPos.z, obstacles=hazardsAt((i+1)*dt+delay),solid=[...L.colliders,...obstacles];
  // Enlarge each moving body by 22 cm: geometric contact cannot masquerade as
  // a valid crossing merely because the solver pushed the player out afterward.
  for(const b of obstacles){const ext={...b,halfExtents:{x:b.halfExtents.x+.22,y:b.halfExtents.y,z:b.halfExtents.z+.22}};
    assert(!computeCapsuleOverlap(p.feetPos,p.height,C.CAPSULE_RADIUS,[ext],1|p.activePhase).collided,'traffic at '+b.id+' t='+i*dt);}
  const phase=d<84.35?2:d<179.5?4:2;
  p.phaseCooldown=Math.max(0,p.phaseCooldown-dt);
  if(p.activePhase!==phase){const changed=attemptTogglePhase(p,solid,p.phaseCooldown);
    assert(changed.changed&&!changed.collapsed);p.phaseCooldown=C.PHASE_COOLDOWN;shifts.push(phase);}
  const jumpPressed=pending.length>0&&d>=pending[0]&&d<pending[0]+.5&&p.onGround;
  if(jumpPressed)pending.shift();
  const slideHeld=(d>=59.3&&d<=63.55)||(d>=92.6&&d<=97.55);
  const dx=lane(d+3)-p.feetPos.x,yaw=-Math.atan2(dx,3);
  const ev=stepPlayer(p,{forward:1,right:0,yaw,pitch:0,jumpPressed,jumpHeld:false,slideHeld,phasePressed:false},solid,dt);
  assert(p.feetPos.y>=L.fallY,'fell at d='+d.toFixed(2));highest=Math.max(highest,p.feetPos.y);
  if(ev.includes('slide_start'))slideStarts.push(+d.toFixed(2));
  if(ev.includes('jump'))jumps.push(+d.toFixed(2));
  for(const cp of L.checkpoints)if(inBox(cp))cpIds.add(cp.id);
  for(const d0 of [24,31.4,53,62,89.9,95.7,127,161.4,169,186.5])if(d<d0&&-p.feetPos.z>=d0){
    crossings.push({d:d0,phase:p.activePhase,y:+p.feetPos.y.toFixed(2),x:+p.feetPos.x.toFixed(2)});
    if(d0===62||d0===95.7)assert(p.height<=C.SLIDE_HEIGHT+.01,'must slide through a low roof');
    if(d0===53)assert(p.feetPos.y>=1.03,'must clear parcel rail');
    if(d0===127)assert(!p.onGround&&p.feetPos.y>1.8,'must jump bridge gap');
  }
}
assert(inBox(L.goal),'did not finish: '+JSON.stringify(p.feetPos));
assert.equal(slideStarts.length,2);assert.equal(cpIds.size,L.checkpoints.length);assert.equal(crossings.length,10);assert.deepEqual(shifts,[4,2]);assert.equal(jumps.length,2);
console.log('CITY: 120 Hz physical route; no shooting, teleport, gear, pickups, boosts or respawn.',
  {departureDelay:delay,seconds:+(i*dt).toFixed(3),checkpoints:cpIds.size,jumps,shifts,slideStarts,highest:+highest.toFixed(2),movingHazards:m.hazards.length,
  pickupsChecked:m.pickups.length,decorativeInstances:instanceCount,crossings});
}
for(const delay of [0,.32,.8])runRoute(delay);

const cars=m.hazards.filter(h=>h.kind==='vehicle'),speeds=cars.map(({path:{from,to,period}})=>Math.PI*Math.hypot(to.x-from.x,to.z-from.z)/period);
assert(Math.min(...speeds)<5&&Math.max(...speeds)>18);assert(cars.some(h=>Math.max(h.halfExtents.x,h.halfExtents.z)*2>=9));
for(const [id,x,a,b] of [['freight',6,61,63],['market',-3.5,94.5,96.9]]){
 const roof=L.colliders.find(c=>c.id.includes(id+'-low-clearance'));
 const clearance=roof.center.y-roof.halfExtents.y;assert(clearance>=.95&&clearance<=1.1&&roof.halfExtents.y*2>=.8);
 for(const shift of [false,true]){
  for(const lead of shift?[1,1.6,2.2]:[0]){
   const r=createPlayer({x,y:0,z:-(a-4.8)},4);let minHeight=2,seen=false;
   for(let k=0;k<280;k++){const d=-r.feetPos.z;stepPlayer(r,{forward:1,right:0,yaw:0,pitch:0,jumpPressed:false,jumpHeld:false,slideHeld:shift&&d>=a-lead&&d<=b+.5,phasePressed:false},L.colliders,dt);
     if(-r.feetPos.z>=a&&-r.feetPos.z<=b){minHeight=Math.min(minHeight,r.height);seen=true;}if(-r.feetPos.z>b+1.5)break;}
   if(shift){assert(-r.feetPos.z>b+1.35&&seen&&minHeight<=C.SLIDE_HEIGHT+.001,'did not slide under '+id);}
   else assert(-r.feetPos.z<a&&-r.feetPos.z>a-1,'standing runner should be stopped at '+id);
   console.log('low gate',{id,clearance,slide:shift,lead,endedAt:+(-r.feetPos.z).toFixed(2)});
  }
 }
}
console.log('traffic',{cars:cars.length,fastestPeak:+Math.max(...speeds).toFixed(2),slowestPeak:+Math.min(...speeds).toFixed(2)});

// Walk the actual parallel service loop through its two openings (not a painted road).
{
 const q=createPlayer(L.spawn,L.spawnPhase);let t=0;
 for(const [x,d] of [[0,6.95],[17.43,7.01],[17.46,20.60],[0,20.60]]) {
   let reached=false;for(let i=0;i<1000;i++){
     const dx=x-q.feetPos.x,dd=d+q.feetPos.z,dist=Math.hypot(dx,dd);
     if(dist<.18&&q.speed<1.35){reached=true;break;}
     const hazards=hazardsAt((++t)*dt);
     stepPlayer(q,{forward:Math.min(1,dist/2.3),right:0,yaw:-Math.atan2(dx,dd),pitch:0,slideHeld:false,jumpHeld:false,jumpPressed:false,phasePressed:false},[...L.colliders,...hazards],dt);
     assert(q.feetPos.y>=-.06,'side street has a break');
   }assert(reached,'loop failed at '+JSON.stringify(q.feetPos));
 }console.log('Parallel slow street: returned to the main avenue through the second junction',{ticks:t});
}
