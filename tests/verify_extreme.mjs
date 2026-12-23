// Run: node --import tsx tests/verify_extreme.mjs
// Continuous 120 Hz replay using only keyboard-sized controls; no state resets,
// injected velocities, guessed ballistic landings, consumables or skipped colliders.
import assert from 'node:assert/strict';
import { EXTREME_MAP as map } from '../src/world/maps/extreme.ts';
import * as C from '../src/config/constants.ts';
import { createPlayer,stepPlayer } from '../src/engine/controller.ts';
import { attemptTogglePhase } from '../src/engine/phase.ts';
import { sampleGround,computeCapsuleOverlap } from '../src/engine/collision.ts';
import { validateLevelReachability } from '../src/world/level1.ts';
const L=map.level,dt=C.FIXED_DT;
const names='dock vesper umbra nox lock-1 source receiver redshift lock-2 zenith occult penumbra apogee lock-3 wall-catch lock-4 needle umbilical corona perigee observatory'.split(' ');
const full=[...L.colliders,...map.hazards.map(h=>({kind:'box',id:h.id,layer:h.layer??C.LAYER_STATIC,center:h.center,halfExtents:h.halfExtents,yaw:0,sector:1}))];
const byId=name=>L.colliders.find(c=>c.id==='ecl/'+name);
const floorY=b=>b.center.y+b.halfExtents.y;
const input={yaw:0,pitch:0,forward:0,right:0,jumpPressed:false,jumpHeld:false,slideHeld:false,phasePressed:false};
const ground=p=>sampleGround(p.feetPos,C.CAPSULE_RADIUS,full,1|p.activePhase);
const inBox=(p,b)=>Math.abs(p.feetPos.x-b.center.x)<=b.halfExtents.x+C.CAPSULE_RADIUS&&Math.abs(p.feetPos.z-b.center.z)<=b.halfExtents.z+C.CAPSULE_RADIUS&&p.feetPos.y+p.height>=b.center.y-b.halfExtents.y&&p.feetPos.y<=b.center.y+b.halfExtents.y;
for(const c of L.colliders)assert(Math.min(c.halfExtents.x,c.halfExtents.y,c.halfExtents.z)*2>=.8,c.id);
for(const link of validateLevelReachability(L))assert(link.reachable,JSON.stringify(link));
for(const pt of map.pickups){const b=L.colliders.find(b=>b.layer===C.LAYER_STATIC &&Math.abs(pt.x-b.center.x)<=b.halfExtents.x-.25&&Math.abs(pt.z-b.center.z)<=b.halfExtents.z-.25&&pt.y>floorY(b)&&pt.y-floorY(b)<1.2);assert(b,'Pickup lacks static footing: '+JSON.stringify(pt));for(const phase of [2,4]){const standing={...pt,y:floorY(b)};assert(!computeCapsuleOverlap(standing,C.STAND_HEIGHT,C.CAPSULE_RADIUS,full,1|phase).collided,'Obstructed pickup: '+JSON.stringify(pt));}}
for(let i=1;i<L.sectors.length;i++)assert.equal(L.sectors[i-1].endZ,L.sectors[i].startZ);
function replay(cp,variation=0){
  const p=createPlayer(cp?.respawn??L.spawn,cp?.phase??L.spawnPhase),captures=new Set();
  const visited=[],phaseInputs=[],wallHits=[],doubles=[];let ticks=0,won=false,worst=Infinity,leg='';
  const note=()=>leg+' @ '+JSON.stringify(p.feetPos)+' v='+JSON.stringify(p.vel);
  function step(cmd={},shift=false){
    p.phaseCooldown=Math.max(0,p.phaseCooldown-dt);
    if(shift){
      const t=attemptTogglePhase(p,full,p.phaseCooldown);assert(t.changed&&!t.collapsed,note()+' phase blocked');
      p.phaseCooldown=C.PHASE_COOLDOWN;phaseInputs.push([ticks,p.activePhase,p.onGround,leg]);
    }
    const events=stepPlayer(p,{...input,...cmd,phasePressed:shift},full,dt);
    if(events.includes('wall_attach'))wallHits.push(p.wallColliderId);
    for(const gate of L.checkpoints)if(inBox(p,gate))captures.add(gate.id);
    if(inBox(p,L.goal))won=true;ticks++;
    assert(ticks<10000&&p.feetPos.y>=L.fallY,note());return events;
  }
  function brake(){
    for(let i=0;i<100&&p.speed>.45;i++){
      assert(p.onGround,note()+' cannot brake in air');
      // S opposes travel; same input as holding W while looking backward.
      const yaw=Math.atan2(-p.vel.x,-p.vel.z);
      step({yaw,forward:-1});
    }
    for(let i=0;i<45;i++)step();
    assert(p.onGround,note()+' braked off platform');
  }
  const d=()=>-p.feetPos.z;
  function hop(name){
    leg=name;
    const b=byId(name),x=b.center.x,z=name==='lock-3'?-84.1:b.center.z,top=floorY(b);
    const dx=x-p.feetPos.x,dz=z-p.feetPos.z,len=Math.hypot(dx,dz);
    const yaw=Math.atan2(-dx,-dz);
    const tof=(C.JUMP_VEL+Math.sqrt(C.JUMP_VEL**2-2*C.GRAVITY*(top-p.feetPos.y)))/C.GRAVITY;
    // Pick the whole ground-acceleration tick whose jump+braking distance best
    // matches the mark. Airborne trajectory is untouched. Release W if coasting.
    let jumped=false;
    for(let k=0;k<75;k++){
      const s=p.speed,next=Math.min(C.RUN_SPEED,s+C.GROUND_ACCEL*dt);
      const remain=Math.hypot(x-p.feetPos.x,z-p.feetPos.z);
      const reach=s=>s*tof+s*s/(2*C.GROUND_ACCEL);
      const now=remain-reach(s),later=remain-next*dt-reach(next);
      if(s>4&&(now<=0||Math.abs(now)<=Math.abs(later)&&later<0)){
        assert(p.onGround,note()+' left before launch');
        const e=step({jumpPressed:true});assert(e.includes('jump'),note()+' no jump');jumped=true;break;
      }
      step({yaw,forward:1});
    }
    assert(jumped,note()+' no takeoff');
    const begin=ticks;let landed=false;
    const mandatory=(name==='receiver'||name==='corona');
    const curtain=name==='receiver'?[35.53,39.27]:[127.38,129.86];
    const startPhaseEvents=phaseInputs.length;
    for(let i=0;i<160;i++){
      let wanted=p.activePhase;
      if(mandatory){
        const offset=variation*.12;
        wanted=d()>=curtain[1]+offset?2:d()>=curtain[0]+offset?4:2;
      }else if(b.layer!==1&&ticks-begin>18+variation)wanted=b.layer;
      const oldD=d();step({},wanted!==p.activePhase);
      if(mandatory)for(const [mark,phase] of (name==='receiver'?[[38.12,4]]:[[128.72,4],[131.97,2]])){
        if(oldD<mark&&d()>=mark){assert.equal(p.activePhase,phase);assert(!p.onGround,note()+' crossed a shutter on foot');}
      }
      if(!p.onGround)continue;
      assert.equal(ground(p)?.collider.id,b.id,note());
      const margin=Math.min(b.halfExtents.x-Math.abs(p.feetPos.x-b.center.x),b.halfExtents.z-Math.abs(p.feetPos.z-b.center.z));
      assert(margin>=.02,note()+' landed only on capsule lip: '+margin);
      worst=Math.min(worst,margin);landed=true;visited.push(name);break;
    }
    assert(landed,note()+' missed');
    if(mandatory){
      const turns=phaseInputs.slice(startPhaseEvents);assert.deepEqual(turns.map(t=>[t[1],t[2]]),[[4,false],[2,false]]);
      assert((turns[1][0]-turns[0][0])*dt>=C.PHASE_COOLDOWN);doubles.push([name,(turns[1][0]-turns[0][0])*dt]);
    }
    brake();assert.equal(ground(p)?.collider.id,b.id,note()+' after brake');
  }
  function wall(){
    leg='wall-catch';if(p.activePhase!==2)step({},true);
    let launch=false;for(let i=0;i<380;i++){
      const correction=Math.max(-.55,Math.min(.55,(-4.05-p.feetPos.x)*.55));
      const yaw=p.wallColliderId?0:-Math.atan(correction);
      const jumpPressed=!launch&&d()>=89.75+variation*.35;if(jumpPressed)launch=true;
      step({yaw,forward:1,jumpPressed},p.activePhase===2&&d()>104.6+variation*.16);
      if(!p.onGround||ground(p)?.collider.id!==byId(leg).id)continue;
      const b=byId(leg),margin=Math.min(b.halfExtents.x-Math.abs(p.feetPos.x-b.center.x),b.halfExtents.z-Math.abs(p.feetPos.z-b.center.z));
      assert(margin>.02,note()+' wall catch grazed lip: '+margin);worst=Math.min(worst,margin);
      visited.push(leg);break;
    }
    assert.equal(visited.at(-1),leg,note()+' missed wall landing');
    leg='lock-4';
    while(d()<112.85)step({yaw:-Math.atan((-4.05-p.feetPos.x)*.6),forward:1});
    brake();assert.equal(ground(p)?.collider.id,byId(leg).id,note());visited.push(leg);
  }
  for(let i=0;i<5;i++)step();
  let first=1;
  if(cp)first=names.indexOf('lock-'+cp.id.slice(-1))+1;
  for(let i=first;i<names.length;i++){
    if(names[i]==='wall-catch'){wall();i++;continue;}
    hop(names[i]);
  }
  assert(won,'No goal');for(let i=1;i<phaseInputs.length;i++)assert((phaseInputs[i][0]-phaseInputs[i-1][0])*dt+1e-9>=C.PHASE_COOLDOWN);
  if(!cp){assert.equal(captures.size,4);assert.deepEqual(wallHits,['ecl/magnetic-spine']);assert.equal(doubles.length,2);}
  return {start:cp?.id??'spawn',routeLegs:visited.length,ticks,shifts:phaseInputs.length,wallHits,doubles,minLandingEdgeClearance:+worst.toFixed(3)};
}
for(const variation of [-1,0,1])console.log('shift timing variation',variation,replay(null,variation));
for(const cp of L.checkpoints)console.log('checkpoint recovery',replay(cp));
