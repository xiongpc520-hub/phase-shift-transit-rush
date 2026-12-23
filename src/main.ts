import * as THREE from 'three';
import {FIXED_DT,MAX_FRAME_DT,PHASE_COOLDOWN,COLLAPSE_RESET_DELAY,FOV_MIN,FOV_MAX_SPEED,CAPSULE_RADIUS} from './config/constants';
import type {Vec3,GameEventType,InputSnapshot,GameSettings,Checkpoint,SplitTime} from './engine/types';
import {InputManager} from './engine/input';
import {EyeTrack} from './engine/eyeTrack';
import {createPlayer,stepPlayer} from './engine/controller';
import {attemptTogglePhase} from './engine/phase';
import {validateLevelReachability} from './world/level1';
import {CLASSIC_MAP,MAPS} from './world/mapRegistry';
import {ArcadeWorld,disposeGroup} from './world/arcade';
import {WeaponView} from './world/equipment';
import {SceneBuilder} from './world/sceneBuilder';
import {PostFX} from './world/postfx';
import {FirstPersonArms} from './world/viewmodel';
import {SynthAudio} from './audio/synth';
import {GhostRecorder,recordKey} from './engine/ghost';
import {ActiveRunClock} from './engine/runClock';
import {loadSettings,saveSettings} from './engine/settings';
import {Telemetry} from './engine/telemetry';
import {HUD} from './ui/hud';
import {NavigationHUD} from './ui/navigation';
import {Overlay} from './ui/overlay';
import {tr} from './i18n';
import './ui/styles.css';
import './ui/coach.css';

const app=document.querySelector<HTMLElement>('#app');
if(!app) throw new Error(tr('Game container is missing','缺少游戏容器'));
let currentMap=CLASSIC_MAP;let level=currentMap.level;
console.table(validateLevelReachability(level));
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(FOV_MIN,innerWidth/Math.max(innerHeight,1),0.07,1500);
camera.rotation.order='YXZ';
scene.add(camera);
const arms=new FirstPersonArms(camera);
const fx=new PostFX(app,scene,camera);
let world=new SceneBuilder(scene,level);
let decor=new THREE.Group();scene.add(decor);currentMap.decorate?.(decor);
let arcade=new ArcadeWorld(scene,currentMap);
const equipment=new WeaponView(camera);
const mapOptions=MAPS.map(m=>({id:m.level.id,get name(){return m.level.name},get difficulty(){return m.difficulty},get description(){return m.description},accent:m.accent}));
const audio=new SynthAudio(), telemetry=new Telemetry(), clock=new ActiveRunClock();
const records=new Map<string,GhostRecorder>();
function recorder(id:string,standard:boolean){const key=recordKey(id,standard?'standard':'practice');let r=records.get(key);if(!r){r=new GhostRecorder(key);records.set(key,r)}return r;}
const hud=new HUD(app);hud.setMap(level.id);const nav=new NavigationHUD(app);nav.setMap(currentMap);
const input=new InputManager(fx.renderer.domElement);
let settings:GameSettings=loadSettings();let runStandard=settings.strictMode,deaths=0,ghost=recorder(level.id,runStandard);audio.setMap(level.id);
let player=createPlayer({...level.spawn},level.spawnPhase);
const eyeTrack=new EyeTrack(player.feetPos,player.eyeHeight);
function syncEye(){eyeTrack.snap(player.feetPos,player.eyeHeight);}
let mode:'start'|'running'|'paused'|'finished'='start';
let started=false, elapsed=0, accumulator=0, previous=performance.now(), fps=0, debug=false;
let checkpoint:Checkpoint|null=null, checkpointLabel:()=>string=()=>'', splits:SplitTime[]=[], highestSector=1, splitStart=0;
const activated=new Set<string>(), padContacts=new Set<string>();
let pendingJump=false, pendingPhase=false,pendingFire=false, collapseDelay=0, traceClock=0;
let look:InputSnapshot={forward:0,right:0,yaw:0,pitch:0,jumpPressed:false,jumpHeld:false,slideHeld:false,phasePressed:false};

const overlay=new Overlay(app,{start:()=>begin(true),resume:()=>begin(false),restart:()=>begin(true),settingsChanged:(next)=>applySettings(next),exportJSON:()=>telemetry.exportJSON(),exportCSV:()=>telemetry.exportCSV(),selectMap:(id)=>changeMap(id)},settings);
applySettings(settings);overlay.setMaps(mapOptions,level.id);
function changeMap(id:string){
 const next=MAPS.find(m=>m.level.id===id);if(!next||mode==='running')return;
 if(document.pointerLockElement)document.exitPointerLock();
 if(next!==currentMap){
  world.dispose();arcade.dispose();disposeGroup(decor);
  currentMap=next;level=next.level;nav.setMap(next);world=new SceneBuilder(scene,level);decor=new THREE.Group();scene.add(decor);next.decorate?.(decor);arcade=new ArcadeWorld(scene,next);
  console.table(validateLevelReachability(level));
 }
 mode='start';started=false;hud.setMap(level.id);audio.setMap(level.id);nav.coach.clearFeedback();resetRun(false);overlay.setMaps(mapOptions,id);overlay.showStart();
}
function applySettings(next:GameSettings){
 // Never let an in-progress practice run become a standard score from a settings callback.
 settings=saveSettings({...next,strictMode:mode==='start'?next.strictMode:runStandard});
 if(mode==='start'){runStandard=settings.strictMode;ghost=recorder(level.id,runStandard);}
 fx.applyQuality(settings);audio.setMuted(settings.muted);input.setSensitivity(settings.sensitivity??1);input.setInvertY(settings.invertY);
 audio.setLevels(settings.volume??.8,settings.ambience);document.documentElement.style.setProperty('--ps-hud-scale',String(settings.hudScale));nav.setHudScale(settings.hudScale);
 if(!settings.cameraMotion)camera.rotation.z=0;
}
function selectSector(z:number):number{
 for(const s of level.sectors)if(z<=Math.max(s.startZ,s.endZ)&&z>=Math.min(s.startZ,s.endZ))return s.id;
 return z>level.sectors[0].startZ?level.sectors[0].id:level.sectors[level.sectors.length-1].id;
}
function intersects(center:Vec3,half:Vec3):boolean{
 const p=player.feetPos;return Math.abs(p.x-center.x)<=half.x+CAPSULE_RADIUS&&Math.abs(p.z-center.z)<=half.z+CAPSULE_RADIUS&&p.y+player.height>=center.y-half.y&&p.y<=center.y+half.y;
}
function emit(type:GameEventType,detail?:string){
 telemetry.record({type,time:elapsed,pos:{...player.feetPos},vel:{...player.vel},speed:player.speed,phase:player.activePhase,sector:player.sector,state:player.state,detail});
 audio.playEvent(type,player.activePhase);
}
function resetRun(keepHistory=true){
 runStandard=settings.strictMode;ghost=recorder(level.id,runStandard);deaths=0;nav.setProgress(activated,runStandard);
 player=createPlayer({...level.spawn},level.spawnPhase);
 elapsed=0;accumulator=0;previous=performance.now();audio.updateContinuous(0,'airborne',0);splitStart=0;splits=[];highestSector=selectSector(player.feetPos.z);player.sector=highestSector;
 checkpoint=null;checkpointLabel=()=>'';activated.clear();padContacts.clear();collapseDelay=0;traceClock=0;syncEye();
 look={...look,yaw:0,pitch:0};input.setLook(0,0);input.resetTransient();pendingJump=false;pendingPhase=false;pendingFire=false;
 arms.reset();equipment.reset();arcade.reset(runStandard);camera.rotation.set(0,0,0);ghost.reset();ghost.record({time:0,pos:{...player.feetPos},yaw:0,pitch:0,phase:player.activePhase,height:player.height,speed:0});telemetry.reset(keepHistory);world.syncPhaseVisuals(player.activePhase);world.updateGhostMesh(null);
 previous=performance.now();clock.reset(previous,mode==='running'&&input.isLocked);
}
function respawn(){arcade.respawn();equipment.reset();previous=performance.now();audio.updateContinuous(0,"airborne",0);
 arms.reset();
 if(runStandard){resetRun(true);return}
 const pos=checkpoint?.respawn??level.spawn;
 const phase=checkpoint?.phase??level.spawnPhase;
 const yaw=checkpoint?.yaw??0;
 player=createPlayer({...pos},phase);syncEye();player.sector=selectSector(pos.z);
 input.setLook(yaw,0);look.yaw=yaw;look.pitch=0;input.resetTransient();pendingJump=false;pendingPhase=false;pendingFire=false;
 accumulator=0;collapseDelay=0;padContacts.clear();world.syncPhaseVisuals(phase);
}
function begin(restart:boolean){
 void audio.unlock();
 if(restart||!started){nav.coach.clearFeedback();resetRun(true);started=true;mode='paused'}
 if(input.isLocked){mode='running';overlay.hide();previous=performance.now();clock.start(previous)}
 else input.requestLock();
}
input.onLockChange=(locked)=>{
 syncEye();pendingJump=false;pendingPhase=false;pendingFire=false;accumulator=0;previous=performance.now();
 if(locked&&(document.hidden||!document.hasFocus())){if(document.pointerLockElement)document.exitPointerLock();return;}
 if(locked&&mode!=='finished'&&started){mode='running';clock.start(previous);overlay.hide()}
 else if(!locked&&mode==='running'){clock.pause(previous);elapsed=clock.seconds(previous);mode='paused';audio.updateContinuous(0,'airborne',0);overlay.showPause()}
 else if(!locked&&mode==='paused'&&started){overlay.showPause(()=>tr('Mouse not captured. Click Resume to try again.','鼠标未锁定；点击继续重试。'))}
};
input.onAction=(action)=>{
 if(action==='restart'&&started){nav.coach.clearFeedback();resetRun(true);if(input.isLocked){mode='running';clock.start(performance.now());overlay.hide()}else {mode='paused';overlay.showPause()}}
 if(action==='checkpoint'&&mode==='running'&&started){
   respawn();const sector=checkpoint?.sector;checkpointLabel=()=>sector!==undefined?tr('Returned to checkpoint ','已返回最近检查点 ')+sector:tr('Returned to start','已返回起点');
 }
 if(action==='debug')debug=!debug;
 if(mode==='running'&&action==='weapon')equipment.toggle();
 if(mode==='running'&&action==='inspect')equipment.inspect();
 if(mode==='running'&&action==='ability'){
  const {x,y,z}=player.feetPos,used=arcade.use(player,look.yaw);
  if(x!==player.feetPos.x||y!==player.feetPos.y||z!==player.feetPos.z)syncEye(); // blink: do not fly through intervening scenery
  if(used){emit('ability');fx.triggerChromaticPulse(.35);}
 }
 if(action==='mute'){applySettings({...settings,muted:!settings.muted});overlay.setSettings(settings)}
};
document.addEventListener('keydown',e=>{if(mode==='running'&&input.isLocked&&!e.repeat&&e.code==='KeyT'){e.preventDefault();nav.coach.toggle();}});
function pause(){
 if(mode==='running'){syncEye();const now=performance.now();clock.pause(now);elapsed=clock.seconds(now);mode='paused';accumulator=0;pendingJump=false;pendingPhase=false;pendingFire=false;input.resetTransient();audio.updateContinuous(0,'airborne',0);if(document.pointerLockElement)document.exitPointerLock();overlay.showPause()}
}
window.addEventListener('blur',pause);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
function finish(){
 if(mode!=='running')return;
 const now=performance.now();clock.pause(now);elapsed=clock.seconds(now);
 emit('finish');splits.push({sector:highestSector,time:Math.max(0,elapsed-splitStart)});
 const previousBest=ghost.bestTime,previousSplits=ghost.bestSplits;
 const newPB=ghost.saveIfBest(elapsed,splits);mode='finished';accumulator=0;audio.updateContinuous(0,'airborne',0);
 if(document.pointerLockElement)document.exitPointerLock();
 overlay.showFinish({time:elapsed,newPB,bestTime:ghost.bestTime,splits:[...splits],mode:runStandard?'standard':'practice',deaths,previousBest,previousSplits});
}
function simulationStep(s:InputSnapshot,dt:number){
 if(collapseDelay>0){collapseDelay-=dt;if(collapseDelay<=0)respawn();return}
 arcade.tick(dt,player);
 if(equipment.canAttack&&(s.firePressed||s.fireHeld)){
   const yaw=s.yaw+(settings.cameraMotion?equipment.aimYawOffset:0);
   const pitch=Math.max(-1.48,Math.min(1.48,s.pitch+(settings.cameraMotion?equipment.aimPitchOffset:0)));
   const rifle=equipment.active==='rifle';
   if(rifle?arcade.shoot(player,yaw,pitch):arcade.slash(player,yaw,pitch)){equipment.fire();emit(rifle?'shoot':'slash');}
 }
 player.phaseCooldown=Math.max(0,player.phaseCooldown-dt);
 if(s.phasePressed){
   const {x,y,z}=player.feetPos;
   const result=attemptTogglePhase(player,arcade.colliders,player.phaseCooldown);
   if(result.collapsed&&!arcade.absorbCollapse()){deaths++;nav.coach.failed('collapse',performance.now());emit('collapse');telemetry.markDeath({...player.feetPos});collapseDelay=COLLAPSE_RESET_DELAY;fx.triggerChromaticPulse(1);return}
   if(result.changed){if(x!==player.feetPos.x||y!==player.feetPos.y||z!==player.feetPos.z)syncEye();nav.coach.mark('phase');player.phaseCooldown=PHASE_COOLDOWN;world.syncPhaseVisuals(player.activePhase);emit('phase_shift');fx.triggerChromaticPulse(0.35)}
 }
 for(const type of stepPlayer(player,s,arcade.colliders,dt)){
  if(type==='jump'||type==='wall_jump')nav.coach.mark('jump');
  if(type==='slide_start')nav.coach.mark('slide');
  emit(type);
 }
 if((s.forward||s.right)&&player.speed>2)nav.coach.mark('move');
 if(s.sprintHeld&&s.forward>0&&player.speed>12)nav.coach.mark('sprint');
 player.sector=selectSector(player.feetPos.z);
 if(player.sector>highestSector){splits.push({sector:highestSector,time:elapsed-splitStart});highestSector=player.sector;splitStart=elapsed}
 if(player.feetPos.y<level.fallY){deaths++;nav.coach.failed('fall',performance.now());emit('fall');telemetry.markDeath({...player.feetPos});respawn();return}
 for(const pad of level.boostPads){
   const inside=intersects(pad.center,pad.halfExtents);
   if(!inside){padContacts.delete(pad.id);continue}
   if(padContacts.has(pad.id))continue;
   padContacts.add(pad.id);const mag=Math.hypot(pad.direction.x,pad.direction.z);
   if(mag>1e-6){const speed=Math.max(pad.speed,player.speed);player.vel.x=pad.direction.x/mag*speed;player.vel.z=pad.direction.z/mag*speed;player.speed=speed}
   emit('boost',pad.id);fx.triggerChromaticPulse(0.55);
 }
 for(const c of level.checkpoints){
   if(!activated.has(c.id)&&intersects(c.center,c.halfExtents)){
     activated.add(c.id);checkpoint=c;checkpointLabel=()=>tr('Checkpoint ','检查点 ')+c.sector;emit('checkpoint',c.id);
   }
 }
 ghost.record({time:elapsed,pos:{...player.feetPos},yaw:s.yaw,pitch:s.pitch,phase:player.activePhase,height:player.height,speed:player.speed});
 traceClock+=dt;if(traceClock>=1/30){traceClock-=1/30;telemetry.sample({...player.feetPos},player.speed)}
 audio.updateContinuous(player.speed,player.state,dt);
 if(intersects(level.goal.center,level.goal.halfExtents)&&arcade.allSolved)finish();
}
function resize(){const w=app!.clientWidth||innerWidth,h=app!.clientHeight||innerHeight;camera.aspect=w/Math.max(1,h);camera.updateProjectionMatrix();fx.resize(w,h)}
window.addEventListener('resize',resize);resize();resetRun(false);overlay.showStart();
let nextPaint=0,lastPaint=0,lastCap=-1;
function frame(now:number){
 requestAnimationFrame(frame);const rawDt=Math.max(0,(now-previous)/1000),dt=Math.min(MAX_FRAME_DT,rawDt);previous=now;
 // The active clock and fixed-step simulation never depend on the presentation cap.
 if(mode==='running'&&(document.hidden||!document.hasFocus()))pause();
 if(mode==='running'&&input.isLocked){
  elapsed=clock.seconds(now);
  look=input.consumeFrameSnapshot();pendingJump ||= look.jumpPressed;pendingPhase ||= look.phasePressed;pendingFire ||= !!look.firePressed;
  // Fixed simulation and clock are unchanged; only the displayed eye is interpolated.
  accumulator+=dt;
  while(accumulator+1e-10>=FIXED_DT&&mode==='running'){
    accumulator-=FIXED_DT;
    simulationStep({...look,jumpPressed:pendingJump,phasePressed:pendingPhase,firePressed:pendingFire},FIXED_DT);
    eyeTrack.push(player.feetPos,player.eyeHeight);
    pendingJump=false;pendingPhase=false;pendingFire=false;
  }
 }
 const baseFov=settings.fov;const target=baseFov+Math.min(24,118-baseFov)*Math.sqrt(Math.min(player.speed/FOV_MAX_SPEED,1));
 const nextFov=settings.cameraMotion?target:baseFov;
 camera.fov+=(nextFov-camera.fov)*(1-Math.exp(-8*dt));camera.updateProjectionMatrix();
 // Keep the world moving through phase/boost effects. Aim still uses the latest mouse sample.
 eyeTrack.sample(mode==='running'?accumulator/FIXED_DT:1,camera.position);
 if(mode==='running' || mode==='paused' || mode==='finished'){
  camera.rotation.x=Math.max(-1.48,Math.min(1.48,look.pitch+(settings.cameraMotion&&mode==='running'?equipment.aimPitchOffset:0)));
  camera.rotation.y=look.yaw+(settings.cameraMotion&&mode==='running'?equipment.aimYawOffset:0);
 }
 const roll=settings.cameraMotion?THREE.MathUtils.degToRad(player.wallRollDeg):0;
 camera.rotation.z+=(roll-camera.rotation.z)*(1-Math.exp(-12*dt));
 const sprinting=mode==='running'&&!!look.sprintHeld&&look.forward>0&&!look.slideHeld&&player.state==='grounded';
 arms.update(dt,player.speed,player.state,player.activePhase,mode==='running',sprinting,settings.cameraMotion);
 equipment.update(dt,player.activePhase,mode==='running',player.speed,settings.cameraMotion,arms.getRightGrip());
 arms.setEquipmentPose(mode==='running'&&equipment.visibleWeapon==='knife',equipment.holsterDrop);
 nav.update(player,look.yaw,arcade.status,equipment.active,mode==='running',arcade.markers);
 world.updateAnimatedProps(now/1000);
 world.updateGhostMesh(mode==='running'?ghost.sampleBest(elapsed):null);
 world.updateDebugOverlay(telemetry.trail,telemetry.deaths,debug);
 hud.update({speed:player.speed,time:elapsed,phase:player.activePhase,sector:player.sector,state:player.state,fps,vel:{...player.vel},coyoteTimer:player.coyoteTimer,jumpBufferTimer:player.jumpBufferTimer,debug,traceVisible:debug,sprinting,sectorCount:level.sectors.length,checkpointLabel:checkpointLabel(),bestTime:ghost.bestTime});
 const cap=settings.frameLimit;if(lastCap!==cap){lastCap=cap;nextPaint=0;}
 if(!cap||now+.4>=nextPaint){
  fx.render();if(lastPaint&&now>lastPaint)fps+=(1000/(now-lastPaint)-fps)*.12;lastPaint=now;
  if(cap){const interval=1000/cap;nextPaint=nextPaint&&now<nextPaint+interval?nextPaint+interval:now+interval;}
 }
}
requestAnimationFrame(frame);
window.addEventListener('pagehide',()=>{input.dispose();overlay.dispose();hud.dispose();nav.dispose();audio.dispose();arms.dispose();equipment.dispose();arcade.dispose();disposeGroup(decor);world.dispose();fx.dispose()},{once:true});
