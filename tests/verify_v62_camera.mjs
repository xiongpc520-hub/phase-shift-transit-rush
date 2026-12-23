// Real 120 Hz controller and phase resolver. Render-only track may never affect gameplay state.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlayer,stepPlayer} from '../src/engine/controller.ts';
import {attemptTogglePhase} from '../src/engine/phase.ts';
import {EyeTrack} from '../src/engine/eyeTrack.ts';
import {FIXED_DT} from '../src/config/constants.ts';
import {LEVEL_1} from '../src/world/level1.ts';
const v=(x,y,z)=>({x,y,z}),look={yaw:0,pitch:0,forward:0,right:0,jumpPressed:false,jumpHeld:false,slideHeld:false,phasePressed:false};
const initial=()=>{const p=createPlayer(v(0,1000,0),2);p.vel.z=-11.6;p.speed=11.6;return p;};
const phaseTick=121,boostTick=181,boostSpeed=LEVEL_1.boostPads[0].speed;
function simulate(player,t,event){
 if(t===phaseTick&&event)assert(attemptTogglePhase(player,[],player.phaseCooldown).changed);
 stepPlayer(player,look,[],FIXED_DT);
 if(t===boostTick&&event){player.speed=boostSpeed;player.vel.z=-boostSpeed;}
}
function trial(hz,events){
 const p=initial(),control=initial(),track=new EyeTrack(p.feetPos,p.eyeHeight),view=v(0,0,0);
 let rem=0,ticks=0,prevZ=0,lo=100,hi=0,maxBoost=0,noMove=0;
 for(let i=1;i<=2*hz;i++){
  rem+=1/hz;
  while(rem+1e-10>=FIXED_DT){rem-=FIXED_DT;++ticks;simulate(p,ticks,events);track.push(p.feetPos,p.eyeHeight);}
  track.sample(rem/FIXED_DT,view);
  const step=prevZ-view.z;
  if(i>Math.ceil(hz*FIXED_DT)+1){
   if(step<1e-9)noMove++;
   if(ticks<boostTick-4||!events){lo=Math.min(lo,step);hi=Math.max(hi,step);}
   maxBoost=Math.max(maxBoost,step);
  }
  prevZ=view.z;
 }
 for(let t=1;t<=240;t++)simulate(control,t,events);
 assert.equal(ticks,240);assert.deepEqual(p,control,'authoritative pose unchanged');
 assert.equal(noMove,0,'no held camera frames at positive velocity');
 assert(Math.abs(hi-11.6/hz)<1e-8&&Math.abs(lo-11.6/hz)<1e-8,'constant motion through phase feedback');
 assert(maxBoost<=(events?boostSpeed:11.6)/hz+1e-8,'no post-boost catch-up beyond actual travel');
 return {hz,events,holds:noMove,phaseStep:hi.toFixed(6),largestStep:maxBoost.toFixed(6),ticks};
}
for(const hz of [60,120,144,165,240]){trial(hz,false);console.log('PASS phase + boost',trial(hz,true));}
{
 const p=initial(),track=new EyeTrack(p.feetPos,p.eyeHeight),eye=v(0,0,0);
 let rem=0,prevZ=0,wall=0;
 for(let i=0;i<240;i++){
  const d=[.004,.012,.009,.006,.022,.003][i%6];wall+=d;rem+=d;
  while(rem+1e-10>=FIXED_DT){rem-=FIXED_DT;stepPlayer(p,look,[],FIXED_DT);track.push(p.feetPos,p.eyeHeight);}
  track.sample(rem/FIXED_DT,eye);if(i>3)assert(Math.abs(prevZ-eye.z-11.6*d)<1e-8);prevZ=eye.z;
 }
 console.log('PASS irregular RAF pacing without displacement bursts');
}
{
 const t=new EyeTrack(v(0,0,0),1.6),o=v(0,0,0);t.push(v(0,0,-.12),1.6);
 const dests=[v(12,4,-20),v(12.25,4,-20),v(0,0,0),v(-1,6,-5)];
 for(const dest of dests){t.snap(dest,1.6);for(const a of [0,.1,.6,1]){t.sample(a,o);assert.deepEqual(o,v(dest.x,dest.y+1.6,dest.z));}}
 t.push(v(150,0,125),1.6);t.sample(.01,o);assert.deepEqual(o,v(150,1.6,125),'unknown discontinuity must not streak through scenery');
 t.push(v(150,0,124.9),.75);for(const a of [0,.5,1]){t.sample(a,o);assert.equal(o.y,.75,'clears 1.02m city low gate immediately');}
 t.push(v(150,0,124.8),1.6);t.sample(.5,o);assert(o.y>.75&&o.y<1.6,'standing interpolates only once collision permits');
 console.log('PASS explicit and defensive teleport reset, crouch clearance and standing');
}
const app=readFileSync(new URL('../src/main.ts',import.meta.url),'utf8');
assert(!/pulseSlow|PULSE_SECONDS/.test(app),'no view-freeze branch');
assert(/eyeTrack\.sample\([^;]+camera.position\)/.test(app)&&/eyeTrack\.push\(player.feetPos,player.eyeHeight\)/.test(app));
assert(/look=input\.consumeFrameSnapshot\(\)/.test(app)&&/camera\.rotation\.y=look\.yaw/.test(app),'pointer yaw stays on the render frame, not in delayed translation history');
assert(/arcade\.use\(player,look\.yaw\)[\s\S]{0,125}syncEye\(\)/.test(app),'blink action reset');
console.log('PASS camera integration guards');
