import assert from 'node:assert/strict';
import * as THREE from 'three';
import {WeaponView} from '../src/world/equipment.ts';
import {FirstPersonArms} from '../src/world/viewmodel.ts';
const dt=1/120;
function exercise(aspect, fov) {
 const c=new THREE.PerspectiveCamera(fov,aspect,.07,600),arms=new FirstPersonArms(c),rig=new WeaponView(c);
 const knife=c.getObjectByName('K-7 / tide cutter'),rifle=c.getObjectByName('ARX-47 / prismatic courier'),off=c.getObjectByName('Relay / first-person runner');
 function frame(){
  arms.update(dt,3,'grounded',2,true,false,true);rig.update(dt,2,true,3,true,arms.getRightGrip());
  arms.setEquipmentPose(rig.visibleWeapon==='knife',rig.holsterDrop);c.updateMatrixWorld(true);
  assert.equal(knife.visible,rig.visibleWeapon==='knife');assert.equal(rifle.visible,!knife.visible);assert.equal(off.visible,knife.visible);
  assert.equal(c.getObjectByName('Transit / articulated right sleeve').visible,knife.visible);
 }
 const v=new THREE.Vector3();
 function screen(pt,object,side=1){v.copy(pt);object.localToWorld(v);const depth=-v.z,k=Math.tan(88*Math.PI/360),s=Math.min(1,Math.max(.55,aspect/1.3));
  return {x:v.x/(depth*k*aspect)*s+side*.48*((1-s)+(1-1.68/aspect)*s),y:v.y/(depth*k)*s-.72*(1-s),depth};}
 function maxY(){let m=-99;
  for(const parent of [c.getObjectByName('arcade equipment'),off])parent.traverseVisible(o=>{
   if(!o.isMesh)return;let side=1;if(o.name.startsWith('L / '))side=-1;
   const a=o.geometry.attributes.position;const b=new THREE.Vector3();for(let i=0;i<a.count;i++){b.fromBufferAttribute(a,i);const p=screen(b,o,side);if(p.depth>=.12)m=Math.max(m,p.y);}
  });return m;}
 frame();rig.toggle();let changes=0,lastShown=rig.visibleWeapon,previousY=0,worst=-10;
 for(let i=0;i<225;i++){if([49,55,59,62,88,103,109,120,170].includes(i))rig.toggle();frame();const y=maxY();
  if(rig.visibleWeapon!==lastShown){changes++;worst=Math.max(worst,y,previousY);assert.ok(y<-1&&previousY< -1,'both sides of handoff fully outside');}
  lastShown=rig.visibleWeapon;previousY=y;
 }
 assert.ok(changes>=2);if(rig.active!=='knife')rig.toggle();for(let i=0;i<52;i++)frame();
 const tip=new THREE.Vector3(-.056,.457,0),curves=[];
 for(let pass=0;pass<2;pass++){const x=[],ys=[];rig.fire();
  for(let i=0;i<52;i++){frame();const p=screen(tip,knife);x.push(p.x);ys.push(p.y);assert(p.depth>.4);}
  const peak=x.indexOf(Math.max(...x.slice(0,9))),left=x.indexOf(Math.min(...x));
  assert(left>peak&&left<37);assert(x[peak]-x[left]>.34,'positive right-to-left travel');assert(ys[peak]-ys[left]>.09,'tip descends across stroke');
  let worstStep=0;for(let i=peak+1;i<=left;i++){assert(x[i]<=x[i-1]+.003);worstStep=Math.max(worstStep,Math.abs(x[i]-x[i-1]));}
  assert(worstStep<.23,'no discontinuous pose');curves.push(+(x[peak]-x[left]).toFixed(3));
 }
 assert(Math.abs(curves[0]-curves[1])<.02,'same visual direction on consecutive presses');rig.dispose();arms.dispose();
 return {aspect,fov,swaps:changes,highestHandoffNDC:+worst.toFixed(3),rightToLeftNDC:curves};
}
for(const [a,f] of [[16/9,55],[16/9,72],[4/3,95],[21/9,95],[.85,72]])console.log('PASS',exercise(a,f));
