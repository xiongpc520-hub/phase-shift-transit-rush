import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {rigProjection,HolsterTrack,cutPose} from './viewPose';
import type {ActivePhase} from '../engine/types';
import {COLOR_AMBER,COLOR_INDIGO_EDGE} from '../config/constants';
export type Weapon='knife'|'rifle';
// Exactly the same projection as the runner's offhand: no seam on swaps.
const VERT=`uniform float uFit,uAspect;varying vec3 n,v; ${rigProjection}
void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=rigClip(mv,projectionMatrix,uFit,uAspect,1.);n=normalMatrix*normal;v=-mv.xyz;}`;
const FRAG=`uniform vec3 uColor;uniform float uEmission;varying vec3 n,v;void main(){vec3 N=normalize(n),L=normalize(vec3(-.3,.8,.45)),V=normalize(v);float lam=.38+.62*max(dot(N,L),0.);float spec=pow(max(dot(N,normalize(L+V)),0.),18.);float rim=pow(1.-abs(dot(N,V)),2.);gl_FragColor=vec4(uColor*(lam+uEmission)+vec3(.38,.49,.55)*spec*.45+uColor*rim*.35,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
export class WeaponView{
 private root=new THREE.Group();private knife=new THREE.Group();private rifle=new THREE.Group();
 private materials:THREE.ShaderMaterial[]=[];private geos:THREE.BufferGeometry[]=[];private luminous:THREE.ShaderMaterial[]=[];
 private track=new HolsterTrack();private sleeve=new THREE.Group();private end=new THREE.Vector3();private ray=new THREE.Vector3();private up=new THREE.Vector3(0,1,0);
 private pulse=0;private walk=0;private flash:THREE.Mesh;private checking=0;private inspection=0;private swipe=0;private pendingCut=false;private shots=0;private kickP=0;private kickY=0;private flashAge=1;
 constructor(private camera:THREE.PerspectiveCamera){
  camera.add(this.root);this.root.add(this.knife,this.rifle);this.root.name='arcade equipment';
  const mat=(color:string,em=0,phase=false)=>{const m=new THREE.ShaderMaterial({vertexShader:VERT,fragmentShader:FRAG,uniforms:{uColor:{value:new THREE.Color(color)},uEmission:{value:em},uFit:{value:1},uAspect:{value:1.68}},depthWrite:true,depthTest:true});this.materials.push(m);if(phase)this.luminous.push(m);return m};
  const add=(g:THREE.Group,geo:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number)=>{this.geos.push(geo);const p=new THREE.Mesh(geo,m);p.position.set(x,y,z);p.frustumCulled=false;p.renderOrder=9150;g.add(p);return p};
  const plate=mat('#d1e9ef'),black=mat('#263344'),grip=mat('#0d1924'),trim=mat('#617888'),glow=mat(COLOR_AMBER,1.4,true),flash=mat('#c9fff3',3);
  const cube=(g:THREE.Group,m:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>add(g,new THREE.BoxGeometry(w,h,d),m,x,y,z);
  const cyl=(g:THREE.Group,m:THREE.Material,x:number,y:number,z:number,r:number,len:number)=>{const o=add(g,new THREE.CylinderGeometry(r,r,len,10),m,x,y,z);o.rotation.x=Math.PI/2;return o};
  const copper=mat('#c97950'),pale=mat('#eff7ea'),edge=mat('#eaf8ff',.28),teal=mat('#5be1d8',.85),red=mat('#f25f6c',.52);
  const poly=(g:THREE.Group,m:THREE.Material,pts:number[][],thick:number,side=false,x=0,y=0,z=0)=>{
   const sh=new THREE.Shape();pts.forEach(([a,b],i)=>i?sh.lineTo(a,b):sh.moveTo(a,b));sh.closePath();
   const geo=new THREE.ExtrudeGeometry(sh,{depth:thick,bevelEnabled:true,bevelSegments:1,bevelThickness:.002,bevelSize:.002,steps:1});
   geo.translate(0,0,-thick/2);if(side)geo.rotateY(Math.PI/2);return add(g,geo,m,x,y,z);
  };
  // Inlaid tide cutter: +Y points toward the tip. A closed glove surrounds the tang.
  this.knife.name='K-7 / tide cutter';this.rifle.name='ARX-47 / prismatic courier';
  poly(this.knife,plate,[[-.028,.072],[.021,.080],[.047,.167],[.060,.295],[.020,.399],[-.056,.457],[-.010,.322],[-.025,.236],[-.045,.142]],.016);
  poly(this.knife,edge,[[-.044,.141],[-.025,.237],[-.01,.322],[-.054,.454],[-.02,.401],[.006,.321],[-.01,.215]],.003,false,0,0,.011);
  poly(this.knife,glow,[[.005,.117],[.014,.137],[.030,.290],[.016,.347],[.019,.290]],.003,false,0,0,.012);
  poly(this.knife,trim,[[-.014,.116],[.017,.131],[.033,.248],[.023,.266],[.007,.191]],.003,false,0,0,.014);
  cube(this.knife,black,0,-.012,0,.047,.174,.041);
  for(let k=0;k<5;k++)cube(this.knife,trim,.001,-.082+k*.033,0,.052,.018,.048).rotation.z=.08;
  poly(this.knife,copper,[[-.058,.059],[-.064,.098],[-.033,.101],[-.014,.083],[.047,.080],[.053,.065]],.060);
  cube(this.knife,glow,0,-.104,0,.042,.015,.036);
  const cuff=new THREE.Group();cuff.position.set(.013,-.049,.004);this.knife.add(cuff);
  add(cuff,new THREE.CapsuleGeometry(.045,.055,4,9),grip,.013,0,-.037).rotation.z=-.18;
  for(let k=0;k<4;k++){const y=-.035+k*.025;add(cuff,new THREE.CapsuleGeometry(.016,.038,3,8),black,-.005,y,.021).rotation.z=1.39;
   cube(cuff,k===2?glow:trim,-.014,y,.041,.036,.011,.010);}
  add(cuff,new THREE.CapsuleGeometry(.020,.045,3,8),trim,.034,.036,.012).rotation.z=-.71;
  // Cuff stitched around the grip. The sleeve is solved in camera-local space, not
  // parented to the blade: rolling the wrist must not pivot the elbow in front of the eye.
  add(cuff,new RoundedBoxGeometry(.076,.061,.084,2,.012),trim,.024,-.027,-.036).rotation.z=-.16;
  add(cuff,new RoundedBoxGeometry(.050,.014,.048,2,.004),plate,.030,.005,-.038);
  for(let i=0;i<3;i++)cube(cuff,i===0?teal:copper,.019+i*.012,.014,-.041,.005,.006,.026);
  this.sleeve.name='Transit / articulated right sleeve';this.root.add(this.sleeve);
  const band=(p:number,q:number,r0:number,r1:number,m:THREE.Material)=>add(this.sleeve,
   new THREE.CylinderGeometry(r1,r0,q-p,12),m,0,(p+q)/2,0);
  band(0,1,.033,.057,black);band(.045,.15,.038,.041,grip);band(.15,.22,.042,.044,teal);
  band(.23,.56,.044,.051,trim);band(.29,.32,.046,.047,copper);band(.58,.78,.052,.055,black);
  for(let i=0;i<3;i++)band(.79+i*.05,.806+i*.05,.057,.057,grip);
  // Fictional pulse courier: open stock, copper panels, split emitter and swept charge pack.
  const side=(m:THREE.Material,pts:number[][],w:number,x=0)=>poly(this.rifle,m,pts,w,true,x);
  side(black,[[-.115,.060],[.198,.094],[.253,.060],[.237,-.044],[.075,-.027],[-.104,-.126],[-.141,-.092]],.10);
  side(copper,[[-.106,.031],[.158,.071],[.146,.031],[-.080,-.036],[-.115,-.064]],.012,-.058);
  side(black,[[.126,.062],[.258,.113],[.526,.111],[.594,.073],[.581,-.056],[.189,-.067],[.130,-.010]],.138);
  side(trim,[[.177,.085],[.281,.127],[.49,.127],[.554,.103],[.504,.077],[.181,.054]],.142);
  side(plate,[[.261,.077],[.315,.099],[.502,.098],[.470,.056],[.338,.028],[.269,.030]],.008,-.075);
  side(glow,[[.309,.052],[.328,.062],[.449,.070],[.421,.058],[.337,.046]],.009,-.081);
  side(copper,[[.508,.067],[.590,.086],[.758,.083],[.790,.047],[.738,-.016],[.552,-.028]],.125);
  for(let k=0;k<5;k++){cube(this.rifle,grip,-.065,.046,-(.548+k*.038),.013,.039,.023).rotation.x=-.38;
   cube(this.rifle,teal,-.074,.022,-(.55+k*.038),.008,.008,.017);}
  side(black,[[.350,-.048],[.462,-.048],[.475,-.124],[.514,-.193],[.565,-.234],[.513,-.285],[.441,-.246],[.389,-.178]],.081);
  side(copper,[[.369,-.079],[.438,-.071],[.458,-.147],[.494,-.204],[.530,-.239],[.508,-.253],[.450,-.218],[.397,-.155]],.009,-.046);
  for(let k=0;k<3;k++)cube(this.rifle,k<2?glow:grip,-.052,-.105-k*.036,-(.406+k*.015),.008,.009,.043).rotation.x=-.27;
  side(grip,[[.212,-.04],[.292,-.055],[.246,-.191],[.177,-.176]],.069);
  side(trim,[[.268,-.046],[.361,-.043],[.339,-.113],[.263,-.125],[.260,-.110],[.326,-.098],[.341,-.061],[.269,-.063]],.043);
  cyl(this.rifle,trim,0,.052,-.824,.043,.140);cyl(this.rifle,glow,0,.052,-.888,.036,.025);
  for(const s of [-1,1]){cube(this.rifle,black,s*.041,.049,-.933,.028,.068,.14);
   cube(this.rifle,plate,s*.041,.083,-.931,.032,.010,.094);cube(this.rifle,glow,s*.043,.049,-.994,.025,.029,.012);}
  cube(this.rifle,black,0,.141,-.338,.087,.032,.119);add(this.rifle,new THREE.TorusGeometry(.035,.007,5,18),trim,0,.181,-.333);
  cube(this.rifle,red,0,.156,-.342,.009,.012,.018);
  for(let k=0;k<3;k++)cube(this.rifle,pale,-.077,.001,-(.202+k*.022),.008,.013,.009);
  for(let i=0;i<3;i++){const m=cube(this.rifle,i===0?teal:trim,-.041,.062,-(.022+i*.042),.013,.009,.031);m.rotation.x=-.12;}
  // Gloved supports form part of the view rig, not gameplay collision.
  for(const [x,y,z,roll] of [[.050,-.17,-.23,.35],[-.072,-.108,-.65,-.66]]){
   const g=new THREE.Group();g.position.set(x,y,z);g.rotation.z=roll;this.rifle.add(g);cube(g,grip,0,0,0,.095,.085,.125);
   cube(g,plate,0,.043,-.01,.090,.018,.10);for(let i=0;i<4;i++)cube(g,trim,-.036+i*.024,.013,-.077,.019,.045,.05);
   // A continuous tapered sleeve exits the viewport; no detached capsule ends below the glove.
   const start=new THREE.Vector3(x,y-.013,z+.024),end=new THREE.Vector3(x<0?-.54:.32,-.49,.12);
   const along=end.clone().sub(start),unit=along.clone().normalize(),orient=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),unit);
   const segment=(t0:number,t1:number,r0:number,r1:number,paint:THREE.Material)=>{
    const mid=start.clone().addScaledVector(along,(t0+t1)/2);
    const part=add(this.rifle,new THREE.CylinderGeometry(r1,r0,along.length()*(t1-t0),10),paint,mid.x,mid.y,mid.z);part.quaternion.copy(orient);};
   segment(0,1,.042,.078,black);segment(.12,.19,.051,.056,trim);segment(.195,.227,.055,.057,glow);
   segment(.24,.48,.058,.068,plate);segment(.47,.51,.068,.067,trim);segment(.65,.71,.069,.074,grip);
   cube(g,plate,0,-.09,.055,.103,.05,.105);
  }
  this.flash=add(this.rifle,new THREE.OctahedronGeometry(.1),flash,0,.052,-1.00);this.flash.scale.set(.55,.55,1.8);this.flash.visible=false;
  this.reset();
 }
 reset(){this.track.reset();this.pulse=this.walk=this.checking=this.inspection=this.swipe=this.shots=this.kickP=this.kickY=0;this.pendingCut=false;this.flashAge=1;this.root.visible=false;this.root.position.set(0,0,0);}
 toggle():Weapon{this.flashAge=1;this.pendingCut=false;return this.track.toggle();}
 get active():Weapon{return this.track.target;}
 get visibleWeapon():Weapon{return this.track.shown;}
 get holsterDrop():number{return this.track.drop;}
 get canAttack():boolean{return this.track.ready;}
 get aimPitchOffset():number{return this.active==='rifle'?this.kickP:0;}
 get aimYawOffset():number{return this.active==='rifle'?this.kickY:0;}
 inspect():void{if(this.canAttack&&!this.swipe){this.checking=1.28;}}
 fire():void{
  if(!this.canAttack)return;this.checking=0;this.pulse=1;
  if(this.active==='knife'){if(this.swipe>0)this.pendingCut=true;else this.swipe=.38;return;}
  this.flashAge=0;this.shots++;this.kickP=Math.min(.095,this.kickP+.030);
  this.kickY=THREE.MathUtils.clamp(this.kickY+Math.sin(this.shots*2.33+.4)*.008,-.029,.029);
 }
 update(dt:number,phase:ActivePhase,running:boolean,speed:number,motion:boolean,grip:THREE.Object3D|null){
  dt=THREE.MathUtils.clamp(Number.isFinite(dt)?dt:0,0,.1);this.root.visible=running;if(!running)return;
  this.track.step(dt);this.root.position.y=-this.track.drop;
  this.knife.visible=this.sleeve.visible=this.visibleWeapon==='knife';this.rifle.visible=this.visibleWeapon==='rifle';
  this.walk+=dt*(2.1+speed*.50);this.pulse*=Math.exp(-15*dt);this.kickP*=Math.exp(-7.8*dt);this.kickY*=Math.exp(-10.2*dt);
  this.flashAge+=dt;this.swipe=Math.max(0,this.swipe-dt);this.checking=Math.max(0,this.checking-dt);
  const fit=Math.tan(THREE.MathUtils.degToRad(this.camera.getEffectiveFOV())/2)/Math.tan(THREE.MathUtils.degToRad(88)/2);
  for(const m of this.materials){m.uniforms.uFit.value=fit;m.uniforms.uAspect.value=this.camera.aspect;}
  for(const m of this.luminous)m.uniforms.uColor.value.set(phase===2?COLOR_AMBER:COLOR_INDIGO_EDGE);
  const bob=motion?Math.sin(this.walk)*Math.min(.009,speed*.0006):0;
  const q=this.checking>0?1-this.checking/1.28:0,desired=Math.pow(Math.max(0,Math.sin(Math.PI*q)),1.4);
  this.inspection+=(desired-this.inspection)*(1-Math.exp(-dt*35));const inspect=this.inspection;
  if(this.swipe<=0&&this.pendingCut&&this.visibleWeapon==='knife'&&this.canAttack){this.pendingCut=false;this.swipe=.38;}
  const u=this.swipe>0?1-this.swipe/.38:0,[cx,cy,cz,roll,tilt]=cutPose(u),g=grip?.position;
  this.knife.position.set(.334+(g?THREE.MathUtils.clamp(g.x-.327,-.055,.055)*.43:0)+cx-.064*inspect,
    -.245+(g?THREE.MathUtils.clamp(g.y+.302,-.070,.070)*.40:0)+cy+.032*inspect,-.565+cz-.023*inspect);
  this.knife.rotation.set(-.51+tilt+.18*inspect,-.15+.51*inspect,-.27+roll+.70*inspect,'YXZ');
  // The right wrist tracks the screen action. A slim sleeve stretches from it down
  // through the lower-right edge; only the glove follows the prop roll.
  this.end.set(.037,-.066,-.025).applyQuaternion(this.knife.quaternion).add(this.knife.position);
  this.sleeve.position.copy(this.end);this.ray.set(.61+.28*cx,-.78+cy*.16,-.425).sub(this.end);
  this.sleeve.scale.set(1,this.ray.length(),1);this.sleeve.quaternion.setFromUnitVectors(this.up,this.ray.normalize());
  this.rifle.scale.setScalar(.85);this.rifle.position.set(.244+bob-.056*inspect,-.252+Math.abs(bob)+.052*inspect,-.404+.052*this.pulse);
  this.rifle.rotation.set(.003+.095*this.pulse-.036*inspect,.16+.48*inspect,-.037+bob+.52*inspect,'YXZ');
  this.flash.visible=this.visibleWeapon==='rifle'&&this.canAttack&&this.flashAge<.054;this.flash.scale.set(.50,.50,1.5+this.pulse*.6);
 }
 dispose(){this.root.removeFromParent();for(const g of this.geos)g.dispose();for(const m of this.materials)m.dispose()}
}
