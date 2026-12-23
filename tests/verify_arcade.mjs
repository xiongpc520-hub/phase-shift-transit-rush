import {setLanguage} from '../src/i18n.ts';
setLanguage('zh-CN'); // Existing expectations exercise the Chinese locale explicitly.
import assert from 'node:assert/strict';import * as THREE from 'three';
import {ArcadeWorld,SKILLS,hazardPosition} from '../src/world/arcade.ts';
import {WeaponView} from '../src/world/equipment.ts';
import {createPlayer,stepPlayer} from '../src/engine/controller.ts';
const v=(x,y,z)=>({x,y,z});
const floor={kind:'box',id:'floor',layer:1,center:v(0,-.5,0),halfExtents:v(20,.5,20),yaw:0,sector:1};
const level={id:'test',name:'test',spawn:v(0,0,0),spawnPhase:2,colliders:[floor],boostPads:[],checkpoints:[],goal:{center:v(0,1,-19),halfExtents:v(1,1,1),sector:1},sectors:[{id:1,name:'test',startZ:20,endZ:-20}],fallY:-20,reachabilityLinks:[]};
const map={level,difficulty:'中等',description:'',accent:'#fff',pickups:[v(0,.9,0)],hazards:[],switches:[]};
const scene=new THREE.Scene();const random=Math.random;const dt=1/120;
try{
for(const [i,name] of Object.keys(SKILLS).entries()){
 Math.random=()=> (i+.1)/Object.keys(SKILLS).length;
 const p=createPlayer(level.spawn,2);const a=new ArcadeWorld(scene,map);a.tick(dt,p);
 assert.equal(a.status.held,name);assert(a.use(p,0));assert.equal(a.status.held,null);
 switch(name){
 case 'jet':{
   const input={forward:0,right:0,yaw:0,pitch:0,jumpPressed:false,jumpHeld:false,slideHeld:false,phasePressed:false};
   for(let i=0;i<80;i++){a.tick(dt,p);stepPlayer(p,input,a.colliders,dt)}
   assert(p.feetPos.y>4,'jet lift');assert(a.status.jet>0);break;}
 case 'blink':assert(p.feetPos.z<=-11.9&&p.feetPos.z>=-12.001);break;
 case 'dash':assert(p.vel.z<=-30);assert(a.status.dash>=.64);break;
 case 'spring':assert(p.vel.y>=20);break;
 case 'stasis':assert.equal(a.status.stasis,8);break;
 case 'shield':assert.equal(a.status.shieldCharges,2);assert(a.absorbCollapse());assert.equal(a.status.shieldCharges,1);assert(a.absorbCollapse());assert(!a.absorbCollapse());assert.equal(p.activePhase,2);break;
 }
 // Move back to the pickup after its cooldown: new crystal appears, can be collected.
 p.feetPos=v(0,0,0);for(let i=0;i<2400;i++)a.tick(dt,p);
 assert.equal(a.status.held,name);a.dispose();console.log('PASS',name);
}
const hazard=(id,kind,z,hp=1)=>({id,kind,center:v(0,1,z),halfExtents:v(.6,1,.6),hp});
const p=createPlayer(level.spawn,2),a=new ArcadeWorld(scene,{...map,pickups:[],hazards:[hazard('car','vehicle',-6,2),hazard('robot','npc',-12),hazard('locked','gate',-16)],switches:[{id:'lock',center:v(5,.9,0),radius:1.1,phase:4,gateIds:['locked'],hint:'test'}]});
assert(a.shoot(p,0,0));assert.equal(a.colliders.length,4);for(let i=0;i<30;i++)a.tick(dt,p);
assert(a.shoot(p,0,0));assert.equal(a.colliders.length,3);for(let i=0;i<30;i++)a.tick(dt,p);
assert(a.shoot(p,0,0));assert.equal(a.colliders.length,2);for(let i=0;i<30;i++)a.tick(dt,p);
assert(a.shoot(p,0,0));assert.equal(a.colliders.length,2,'locked gate invulnerable');
p.feetPos=v(5,0,0);a.tick(dt,p);assert(!a.allSolved);p.activePhase=4;a.tick(dt,p);assert(a.allSolved);assert.equal(a.colliders.length,1);
a.reset();assert(!a.allSolved);assert.equal(a.colliders.length,4);a.dispose();
assert.deepEqual(hazardPosition({...hazard('moving','vehicle',-5),path:{from:v(-3,1,-5),to:v(3,1,-5),period:2}},1),v(3,1,-5));
Math.random=()=>.2;
const wall={kind:'box',id:'solid',layer:1,center:v(0,1,-3),halfExtents:v(2,1, .5),yaw:0,sector:1};
const b=new ArcadeWorld(scene,{...map,level:{...level,colliders:[floor,wall]},hazards:[hazard('behind','npc',-6)]});const pp=createPlayer(level.spawn,2);b.tick(dt,pp);assert.equal(b.status.held,'blink');assert(b.use(pp,0));assert(pp.feetPos.z>-2.13);pp.feetPos=v(0,0,0);assert(b.shoot(pp,0,0));assert.equal(b.colliders.length,3,'wall occludes shot');b.dispose();
console.log('PASS vehicle hp, NPC breakaway, invulnerable puzzle gate, switch and reset, car movement, collision-safe blink and wall occlusion');
const near=hazard('close','npc',-1.75),distant=hazard('far','npc',-4.3),P=createPlayer(level.spawn,2);
const scan=(s,name)=>{const objects=[];s.traverse(o=>{if(o.name===name)objects.push(o)});return objects;};
const fx=new THREE.Scene(),arc=new ArcadeWorld(fx,{...map,pickups:[],hazards:[near,distant]});
assert(arc.slash(P,0,0));assert.equal(arc.colliders.length,2);assert(scan(fx,'VFX / red hologram fragments').length>0);
assert(!arc.slash(P,0,0));for(let i=0;i<60;i++)arc.tick(dt,P);
assert(arc.slash(P,0,0));assert.equal(arc.colliders.length,2);for(let i=0;i<60;i++)arc.tick(dt,P);
assert(arc.shoot(P,0,0));assert.equal(arc.colliders.length,1);assert.equal(scan(fx,'VFX / visible shot tracer').length,2);
for(let i=0;i<90;i++)arc.tick(dt,P);assert.equal(scan(fx,'VFX / visible shot tracer').length,0);assert.equal(scan(fx,'VFX / red hologram fragments').length,0);arc.dispose();
const blocked=new THREE.Scene(),divider={...wall,center:v(0,1,-1),halfExtents:v(2,1,.1)};
const cover=new ArcadeWorld(blocked,{...map,pickups:[],level:{...level,colliders:[floor,divider]},hazards:[near]});
assert(cover.slash(P,0,0));assert.equal(cover.colliders.length,3);for(let i=0;i<54;i++)cover.tick(dt,P);
assert(cover.shoot(P,0,0));assert(scan(blocked,'VFX / impact sparks').length>0);
const tracer=scan(blocked,'VFX / visible shot tracer')[0];tracer.updateWorldMatrix(true,false);
assert(Math.abs(tracer.localToWorld(new THREE.Vector3(0,.5,0)).z+.9)<.001,'tracer ends on first wall');cover.dispose();
const order=new ArcadeWorld(scene,{...map,level:{...level,id:'puzzle'},pickups:[],hazards:[hazard('g1','gate',-5),hazard('g2','gate',-7)],
 switches:[{id:'first',center:v(4,.9,0),radius:1,phase:2,gateIds:['g1'],hint:'A'},{id:'second',center:v(0,.9,0),radius:1,phase:2,gateIds:['g2'],hint:'B'}]});
order.tick(dt,P);assert.equal(order.status.solved,0);assert.equal(order.status.nextSwitch.id,'first');assert.match(order.status.message,/先前往/);
P.feetPos=v(4,0,0);order.tick(dt,P);assert.equal(order.status.nextSwitch.id,'second');P.feetPos=v(0,0,0);order.tick(dt,P);assert(order.allSolved);assert.equal(order.status.nextSwitch,null);order.dispose();
const cam=new THREE.PerspectiveCamera(88,1.68,.07,500),rig=new WeaponView(cam),stepView=n=>{for(let i=0;i<n;i++)rig.update(dt,2,true,0,true,null);};
stepView(1);assert.equal(rig.active,'knife');rig.fire();assert.equal(rig.aimPitchOffset,0);
assert.equal(rig.toggle(),'rifle');assert(!rig.canAttack);stepView(5);assert.equal(rig.visibleWeapon,'knife');stepView(33);assert.equal(rig.visibleWeapon,'rifle');stepView(20);
assert(rig.canAttack);rig.fire();const lifted=rig.aimPitchOffset;assert(lifted>0&&Math.abs(rig.aimYawOffset)>0);stepView(10);assert(rig.aimPitchOffset<lifted);rig.fire();rig.inspect();stepView(190);assert(rig.aimPitchOffset<.0001);
rig.toggle();stepView(60);assert.equal(rig.active,'knife');const blade=cam.getObjectByName('K-7 / tide cutter'),idle=blade.rotation.z;
rig.inspect();stepView(35);assert(Math.abs(blade.rotation.z-idle)>.12,'inspection changes visible blade angle');rig.fire();stepView(12);assert(Math.abs(blade.rotation.z-idle)>.12,'melee swing changes visible blade angle');stepView(80);assert.equal(rig.aimYawOffset,0);rig.reset();rig.dispose();
console.log('PASS slash range, blocking, signal fragments, tracer endpoint, puzzle order, swap, inspect and recoil');
}finally{Math.random=random}
