import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(s,c,next){return next(s.startsWith('.')&&!/\.[cm]?[jt]s$/.test(s)?s+'.ts':s,c);}});
const {LEVEL_1:L}=await import('../src/world/level1.ts'),C=await import('../src/config/constants.ts');
const {createPlayer,stepPlayer}=await import('../src/engine/controller.ts'),{attemptTogglePhase}=await import('../src/engine/phase.ts');
const common=[[0,0],[160,0],[175,-3.25],[197,-3.25],[202,-3],[218,3.25],[237,3.25],[243,3.1],[258,0]];
const low=[[262,0],[274,-3.6],[284,-6],[297,-10.5],[307,-12.5],[317,-22],[326,-24],[341,-25],[355,-25],[366,-23],[377,-17],[384,-13.5],[394,-11],[400,-8],[414,0]];
const hi=[[262,0],[274,3.7],[284,5.7],[300,7.5],[310,8.25],[327,8.25],[332,7.6],[344,3],[353,2.85],[365,2.85],[373,4],[395,4],[414,0]];
const interpolate=(w,d)=>{for(let i=1;i<w.length;i++)if(d<=w[i][0]){const[a,x]=w[i-1],[b,y]=w[i];return x+(y-x)*(d-a)/(b-a);}return 0;};
for(const fast of [false,true]){
 const points=[...common,...(fast?hi:low),[417,0],[607,0]],p=createPlayer(L.spawn,L.spawnPhase);
 const pending=new Set([99.65,188.75,229.6,...(fast?[319.5,353.8]:[]),554.45]),cp=new Set,pads=new Set,shifts=[],passes=[],walls=[];
 const desired=d=>d<102.4?2:d<133?4:d<152?2:d<168?4:d<201?2:d<245?4:d<328.4?2:d<(fast?368.7:349)?4:d<405?2:d<439?4:d<455?2:d<469?4:d<556?2:d<562.2?4:2;
 const inside=o=>Math.abs(p.feetPos.x-o.center.x)<=o.halfExtents.x+C.CAPSULE_RADIUS&&Math.abs(p.feetPos.z-o.center.z)<=o.halfExtents.z+C.CAPSULE_RADIUS&&p.feetPos.y+p.height>=o.center.y-o.halfExtents.y&&p.feetPos.y<=o.center.y+o.halfExtents.y;
 const dt=C.FIXED_DT;let i=0;
 for(;i<12000&&!inside(L.goal);i++){
  const d=-p.feetPos.z;assert(p.feetPos.y>=L.fallY,'fall');p.phaseCooldown=Math.max(0,p.phaseCooldown-dt);
  if(p.activePhase!==desired(d)&&p.phaseCooldown<=1e-9){const r=attemptTogglePhase(p,L.colliders,p.phaseCooldown);assert(r.changed&&!r.collapsed,'collapse');p.phaseCooldown=C.PHASE_COOLDOWN;if(d>550)shifts.push([i,p.state,p.activePhase]);}
  let jumpPressed=false;for(const j of pending)if(d>=j&&d<j+2.1&&(p.onGround||p.coyoteTimer>0)){pending.delete(j);jumpPressed=true;break;}
  const dx=interpolate(points,d+5)-p.feetPos.x;let yaw=-Math.atan2(dx,5),forward=1,right=0;
  if(p.wallColliderId)yaw=0;else if(!p.onGround&&Math.abs(dx)>.34){yaw=0;forward=0;right=Math.sign(dx-.29*p.vel.x);}
  const slideHeld=(d>=23.1&&d<48.4)||(d>=419&&d<476.3)||(d>=514.6&&d<555.05);
  const events=stepPlayer(p,{yaw,forward,right,slideHeld,jumpPressed,jumpHeld:false,pitch:0,phasePressed:false},L.colliders,dt);
  if(events.includes('wall_attach'))walls.push(p.wallColliderId);
  for(const b of L.boostPads){if(!inside(b)){pads.delete(b.id);continue;}if(pads.has(b.id))continue;pads.add(b.id);const s=Math.max(b.speed,p.speed),n=Math.hypot(b.direction.x,b.direction.z);p.vel.x=b.direction.x*s/n;p.vel.z=b.direction.z*s/n;p.speed=s;}
  for(const b of L.checkpoints)if(inside(b))cp.add(b.id);
  for(const u of [559,566.5])if(d<u&&-p.feetPos.z>=u)passes.push([p.state,p.activePhase]);
 }
 assert(inside(L.goal));assert.equal(cp.size,5);assert.equal(walls.length,fast?4:2);
 assert.deepEqual(shifts.map(s=>s.slice(1)),[['airborne',4],['airborne',2]]);assert.deepEqual(passes,[['airborne',4],['airborne',2]]);
 assert((shifts[1][0]-shifts[0][0])*dt>=C.PHASE_COOLDOWN);assert(Math.abs(i*dt-(fast?46.2583333333333:47.925))<dt/2);
 console.log(fast?'HIGH':'LOW',{seconds:i*dt,checkpoints:cp.size,walls,finalSwitchInterval:(shifts[1][0]-shifts[0][0])*dt,passes});
}
