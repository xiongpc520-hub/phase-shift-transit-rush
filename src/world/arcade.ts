import {tr} from '../i18n';
import {wt} from './worldText';
import {localizedTexture} from './localizedTexture';
import {transitVehicle,transitRobot} from './transitActors';
import * as THREE from 'three';
import {CAPSULE_RADIUS,LAYER_STATIC,LAYER_AMBER,MAX_HORIZONTAL_SPEED} from '../config/constants';
import {computeCapsuleOverlap} from '../engine/collision';
import type {ActivePhase,BoxCollider,Collider,PhaseLayer,PlayerState,Vec3} from '../engine/types';
import type {GameMap,HazardSpec,PuzzleSwitch} from './mapTypes';

export type Skill='jet'|'blink'|'dash'|'spring'|'stasis'|'shield';
export const SKILLS:Record<Skill,{name:string;color:string;desc:string}>={
 jet:{get name(){return wt('喷气背包');},color:'#fd914a',get desc(){return wt('喷射 2.8 秒，最高升速 15 m/s');}},
 blink:{get name(){return wt('相位瞬移');},color:'#bd9cff',get desc(){return wt('前移至多 12 米，不穿实体');}},
 dash:{get name(){return wt('动能爆发');},color:'#6ee7f9',get desc(){return wt('30 m/s 动力推进 0.65 秒');}},
 spring:{get name(){return wt('弹射核心');},color:'#bfff85',get desc(){return wt('以 20 m/s 垂直弹射');}},
 stasis:{get name(){return wt('时间冻结');},color:'#8dbaff',get desc(){return wt('冻结动态障碍 8 秒');}},
 shield:{get name(){return wt('相位稳定器');},color:'#ffd66f',get desc(){return wt('阻止两次坍缩，保留原相位');}}
};
const kinds=Object.keys(SKILLS) as Skill[];
export interface ArcadeStatus {held:Skill|null;message:string;jet:number;stasis:number;shield:boolean;shieldCharges:number;dash:number;nextSwitch:PuzzleSwitch|null;solved:number;total:number}
type Hazard={spec:HazardSpec;box:BoxCollider;mesh:THREE.Group;hp:number;gone:boolean};
type Pickup={pos:Vec3;kind:Skill;mesh:THREE.Group;wait:number;label:THREE.Sprite|null};
type Node={spec:PuzzleSwitch;mesh:THREE.Group;done:boolean};
const vec=(v:Vec3)=>new THREE.Vector3(v.x,v.y,v.z);
export function hazardPosition(s:HazardSpec,t:number):Vec3{
 if(!s.path)return {...s.center};
 const p=s.path,u=(1-Math.cos(2*Math.PI*(t/Math.max(.2,p.period)+(p.offset??0))))/2;
 return {x:p.from.x+(p.to.x-p.from.x)*u,y:p.from.y+(p.to.y-p.from.y)*u,z:p.from.z+(p.to.z-p.from.z)*u};
}
const norm=(yaw:number,pitch=0)=>new THREE.Vector3(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
function hitBox(origin:THREE.Vector3,dir:THREE.Vector3,c:Collider):number|null{
 if(c.kind==='box'){
  const o=origin.clone().sub(vec(c.center)),d=dir.clone(),up=new THREE.Vector3(0,1,0);
  o.applyAxisAngle(up,-c.yaw);d.applyAxisAngle(up,-c.yaw);
  const h=vec(c.halfExtents),b=new THREE.Box3(h.clone().negate(),h);
  if(b.containsPoint(o))return 0;const q=new THREE.Ray(o,d).intersectBox(b,new THREE.Vector3());return q?q.distanceTo(o):null;
 }
 let near=0,far=Infinity;const clip=(s:number,v:number)=>{if(Math.abs(v)<1e-8)return s<=0;
   const t=-s/v;if(v<0)near=Math.max(near,t);else far=Math.min(far,t);return near<=far;};
 const p=origin,d=dir;if(!clip(c.minX-p.x,-d.x)||!clip(p.x-c.maxX,d.x)||!clip(c.minZ-p.z,-d.z)||!clip(p.z-c.maxZ,d.z)||!clip(c.baseY-.8-p.y,-d.y))return null;
 const x=c.highEdge.endsWith('x'),pos=c.highEdge.startsWith('+'),lo=x?c.minX:c.minZ,hi=x?c.maxX:c.maxZ,s=(c.topY-c.baseY)/(hi-lo)*(pos?1:-1);
 return clip(p.y-c.baseY-s*((x?p.x:p.z)-(pos?lo:hi)),d.y-s*(x?d.x:d.z))?near:null;
}
function label(text:string|(()=>string),color:string):THREE.Sprite|null{
 if(typeof document==='undefined')return null;
 const canvas=document.createElement('canvas');canvas.width=256;canvas.height=72;
 const c=canvas.getContext('2d');if(!c)return null;
 const texture=localizedTexture(canvas,()=>{
 c.fillStyle='rgba(8,12,24,.88)';c.fillRect(0,0,256,72);c.strokeStyle=color;c.lineWidth=4;c.strokeRect(2,2,252,68);
 c.fillStyle=color;c.font='bold 26px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(typeof text==='string'?wt(text):text(),128,36,244);
 });texture.colorSpace=THREE.SRGBColorSpace;
 const s=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false}));s.scale.set(2.4,.675,1);return s;
}
function box(g:THREE.Group,x:number,y:number,z:number,w:number,h:number,d:number,color:string,glow=false){
 const mat=new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(glow?2:.87)});
 const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);o.position.set(x,y,z);g.add(o);return o;
}
function makeHazard(s:HazardSpec):THREE.Group{
 const g=new THREE.Group(),hx=s.halfExtents.x,hy=s.halfExtents.y,hz=s.halfExtents.z,col=s.color??'#ff787d';
 if(s.kind==='vehicle'){g.add(transitVehicle(s));
 }else if(s.kind==='npc'){g.add(transitRobot(s));
  const sign=label('模拟行人', '#a0fff0');if(sign){sign.position.y=hy+0.45;g.add(sign)}
 }else{
  box(g,0,0,0,hx*2,hy*2,hz*2,s.kind==='gate'?'#253241':'#52647b');
  for(const r of [-.65,0,.65])box(g,0,r*hy,hz+.02,hx*1.87,Math.max(.07,hy*.07),.06,s.kind==='gate'?'#e5ac61':col,true);
  const sign=label(s.kind==='gate'?'相位锁':'可击碎障碍',s.kind==='gate'?'#fbe0a1':col);if(sign){sign.position.y=hy+.45;g.add(sign)}
 }
 return g;
}
export function disposeGroup(g:THREE.Group):void{
 const geos=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();
 g.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Line||o instanceof THREE.Points){geos.add(o.geometry);if(o instanceof THREE.InstancedMesh)o.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])mats.add(m)}else if(o instanceof THREE.Sprite)mats.add(o.material)});
 for(const m of mats){for(const k of Object.values(m))if(k instanceof THREE.Texture)textures.add(k);m.dispose()}
 geos.forEach(x=>x.dispose());textures.forEach(x=>x.dispose());g.removeFromParent();g.clear();
}
function rngSkill():Skill{return kinds[Math.min(kinds.length-1,Math.floor(Math.random()*kinds.length))]}
export class ArcadeWorld{
 private root=new THREE.Group();
 private standard=false;
 private hazards:Hazard[]=[];private pickups:Pickup[]=[];private nodes:Node[]=[];
 private buf:Collider[]=[];private effects:{mesh:THREE.Mesh;time:number;life:number;v:THREE.Vector3|null;scale:THREE.Vector3;fade:number}[]=[];
 private held:Skill|null=null;private jet=0;private stasis=0;private shieldCharges=0;private dash=0;private dashDir=new THREE.Vector3();private motionTime=0;private fireCooldown=0;private notice:()=>string=()=>'';private noticeTime=0;
 constructor(scene:THREE.Scene,private map:GameMap){
  scene.add(this.root);
  for(const s of map.hazards){const mesh=makeHazard(s);this.root.add(mesh);this.hazards.push({spec:s,mesh,hp:s.hp??(s.kind==='vehicle'?2:1),gone:false,box:{kind:'box',id:'hazard/'+s.id,center:{...s.center},halfExtents:{...s.halfExtents},yaw:0,layer:s.layer??1,sector:0}})}
  for(const pos of map.pickups){const mesh=new THREE.Group();this.root.add(mesh);this.pickups.push({pos,kind:rngSkill(),mesh,wait:0,label:null})}
  for(const s of map.switches){const mesh=new THREE.Group(),color=s.phase===LAYER_AMBER?'#ffa534':'#4fbcff';
   const o=new THREE.Mesh(new THREE.TorusGeometry(.65,.08,8,28),new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(2)}));mesh.add(o);
   const ball=new THREE.Mesh(new THREE.OctahedronGeometry(.33),new THREE.MeshBasicMaterial({color}));mesh.add(ball);
   const name=label(()=>s.hint,color);if(name){name.position.y=1;mesh.add(name)}
   mesh.position.copy(vec(s.center));this.nodes.push({spec:s,mesh,done:false});this.root.add(mesh);
  }
  this.reset();
 }
 get status():ArcadeStatus{return {held:this.held,message:this.noticeTime>0?this.notice():'',jet:this.jet,stasis:this.stasis,shield:this.shieldCharges>0,shieldCharges:this.shieldCharges,dash:this.dash,nextSwitch:this.nodes.find(n=>!n.done)?.spec??null,solved:this.nodes.filter(n=>n.done).length,total:this.nodes.length}}
 get markers():{pos:Vec3;kind:'pickup'|'hazard'|'switch'|'gate';phase?:PhaseLayer;active:boolean}[]{return [
  ...this.pickups.map(p=>({pos:p.pos,kind:'pickup' as const,active:p.wait<=0})),
  ...this.hazards.map(h=>({pos:h.box.center,kind:h.spec.kind==='gate'?'gate' as const:'hazard' as const,phase:h.box.layer,active:!h.gone})),
  ...this.nodes.map(n=>({pos:n.spec.center,kind:'switch' as const,phase:n.spec.phase,active:!n.done}))];}
 get allSolved():boolean{return this.nodes.every(n=>n.done)}
 get colliders():readonly Collider[]{return this.buf}
 private syncColliders(){this.buf=[...this.map.level.colliders,...this.hazards.filter(h=>!h.gone).map(h=>h.box)]}
 private say(s:string|(()=>string)){this.notice=typeof s==='function'?s:()=>wt(s);this.noticeTime=2.5}
 private setPickup(p:Pickup){disposeGroup(p.mesh);const g=new THREE.Group();p.mesh=g;this.root.add(g);
  const c=SKILLS[p.kind].color;
  const gem=new THREE.Mesh(new THREE.OctahedronGeometry(.35),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(1.65)}));g.add(gem);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(.52,.04,8,30),new THREE.MeshBasicMaterial({color:c}));ring.rotation.x=Math.PI/2;g.add(ring);
  p.label=label(()=>SKILLS[p.kind].name,c);if(p.label){p.label.position.y=.72;g.add(p.label)}g.position.copy(vec(p.pos));
 }
 // Standard time trials always offer the same skill at each pad; refill is fixed at 15s.
 // Practice keeps V4's random skills and respawn delays.
 reset(standard=this.standard){
  this.standard=standard;
  this.motionTime=0;this.fireCooldown=0;this.held=null;this.jet=this.stasis=0;this.shieldCharges=0;this.dash=0;this.noticeTime=0;
  for(const h of this.hazards){h.gone=false;h.hp=h.spec.hp??(h.spec.kind==='vehicle'?2:1);h.box.center=hazardPosition(h.spec,0);h.mesh.position.copy(vec(h.box.center));h.mesh.visible=true}
  for(const [i,p] of this.pickups.entries()){p.wait=0;p.kind=standard?kinds[i%kinds.length]:rngSkill();this.setPickup(p)}
  for(const n of this.nodes){n.done=false;n.mesh.visible=true}
  this.clearEffects();this.syncColliders();
 }
 respawn(){this.jet=this.stasis=0;this.held=null;this.shieldCharges=0;this.dash=0;this.fireCooldown=0;this.noticeTime=0}
 private clearEffects(){for(const e of this.effects){e.mesh.removeFromParent();e.mesh.geometry.dispose();(e.mesh.material as THREE.Material).dispose()}this.effects=[]}
 private effect(mesh:THREE.Mesh,life:number,v:THREE.Vector3|null,fade=1){
  this.root.add(mesh);this.effects.push({mesh,time:life,life,v,scale:mesh.scale.clone(),fade});
 }
 private burst(center:Vec3,color:string,style:'gate'|'signal'|'sparks'='gate',normal?:THREE.Vector3){
  const count=style==='signal'?18:10;for(let i=0;i<count;i++){
   const a=i*2.39996,y=((i*7)%count+.5)/count*2-1,r=Math.sqrt(1-y*y),vel=new THREE.Vector3(Math.cos(a)*r,y,Math.sin(a)*r).multiplyScalar(1.4+((i*3)%7)*.27);
   if(normal)vel.addScaledVector(normal,1.25);
   const c=style==='signal'?['#ff2146','#ff405d','#ff8994'][i%3]:color;
   const mesh=new THREE.Mesh(style==='signal'?new THREE.OctahedronGeometry(1):new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(1.7),transparent:true,depthWrite:false}));
   mesh.name=style==='signal'?'VFX / red hologram fragments':'VFX / impact sparks';mesh.position.copy(vec(center));mesh.rotation.set(a*.4,a,y);
   mesh.scale.set(.055,.062,style==='sparks'?.16:.08).multiplyScalar(.85+(i%4)*.19);this.effect(mesh,.22+i%6*.032,vel);
  }
 }
 private tracer(a:THREE.Vector3,b:THREE.Vector3,phase:ActivePhase){
  const delta=b.clone().sub(a),len=delta.length();if(len<.01)return;const mid=a.clone().addScaledVector(delta,.5),
   q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
  for(const [w,color,opacity] of [[.021,'#fffbec',.99],[.062,phase===2?'#ffa646':'#76e5ff',.49]] as const){
   const mesh=new THREE.Mesh(new THREE.CylinderGeometry(w,w*.67,1,6,1,true),new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(2),opacity,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
   mesh.name='VFX / visible shot tracer';mesh.position.copy(mid);mesh.quaternion.copy(q);mesh.scale.y=len;mesh.renderOrder=6;this.effect(mesh,.15,null,opacity);}
 }
 tick(dt:number,player:PlayerState){
  this.fireCooldown=Math.max(0,this.fireCooldown-dt);this.noticeTime=Math.max(0,this.noticeTime-dt);
  if(this.stasis<=0)this.motionTime+=dt;this.stasis=Math.max(0,this.stasis-dt);
  for(const h of this.hazards){if(h.gone)continue;h.box.center=hazardPosition(h.spec,this.motionTime);h.mesh.position.copy(vec(h.box.center));const phase=h.box.layer===1||h.box.layer===player.activePhase;h.mesh.visible=phase;}
  if(this.jet>0){this.jet=Math.max(0,this.jet-dt);player.vel.y=Math.min(15,Math.max(player.vel.y,2)+62*dt);player.onGround=false;player.state='airborne'}
  if(this.dash>0){this.dash=Math.max(0,this.dash-dt);
    const step={x:player.feetPos.x+this.dashDir.x*30*dt,y:player.feetPos.y,z:player.feetPos.z+this.dashDir.z*30*dt};
    if(computeCapsuleOverlap(step,player.height,CAPSULE_RADIUS,this.buf,1|player.activePhase).maxDepth>.04)this.dash=0;
    else {player.vel.x=this.dashDir.x*30;player.vel.z=this.dashDir.z*30;player.speed=30;}}
  for(const p of this.pickups){if(p.wait>0){p.wait-=dt;if(p.wait<=0){if(!this.standard)p.kind=rngSkill();this.setPickup(p)}else continue;}
    p.mesh.position.y=p.pos.y+Math.sin(this.motionTime*2.5+p.pos.z)*.14;
    p.mesh.rotation.y+=0;for(const c of p.mesh.children)if(c instanceof THREE.Mesh)c.rotation.z+=dt*.7;
    const d=Math.hypot(player.feetPos.x-p.pos.x,player.feetPos.y+player.height/2-p.pos.y,player.feetPos.z-p.pos.z);
    if(d<1.15&&!this.held){this.held=p.kind;p.wait=this.standard?15:12+Math.random()*7;p.mesh.visible=false;const kind=p.kind;this.say(()=>tr('Picked up '+SKILLS[kind].name+' · F to use','获得 '+SKILLS[kind].name+' · F 使用'))}
  }
  const pending=this.nodes.find(n=>!n.done);
  for(const n of this.nodes){if(n.done)continue;
   if(Math.hypot(player.feetPos.x-n.spec.center.x,player.feetPos.y+player.height/2-n.spec.center.y,player.feetPos.z-n.spec.center.z)<=n.spec.radius){
    if(this.map.level.id==='puzzle'&&n!==pending){if(this.noticeTime<.05)this.say(()=>tr('Out of sequence · Go to ','终端顺序未满足 · 先前往 ')+(pending?.spec.hint??wt('上一终端')));continue;}
    if(player.activePhase!==n.spec.phase)continue;
    n.done=true;n.mesh.visible=false;
    for(const h of this.hazards)if(n.spec.gateIds.includes(h.spec.id)){h.gone=true;h.mesh.visible=false;this.burst(h.box.center,'#9dfff1')}
    const count=this.nodes.filter(n=>n.done).length+'/'+this.nodes.length;this.say(()=>tr('Phase lock opened ','相位锁已解开 ')+count);this.syncColliders();
   }
  }
  for(let i=this.effects.length-1;i>=0;i--){const e=this.effects[i];e.time-=dt;if(e.time<=0){e.mesh.removeFromParent();e.mesh.geometry.dispose();(e.mesh.material as THREE.Material).dispose();this.effects.splice(i,1)}else{const f=e.time/e.life;if(e.v){e.mesh.position.addScaledVector(e.v,dt);e.v.y-=7*dt;e.mesh.scale.copy(e.scale).multiplyScalar(.32+.68*f);} (e.mesh.material as THREE.MeshBasicMaterial).opacity=e.fade*Math.min(1,f*2.5);}}
 }
 use(player:PlayerState,yaw:number):boolean{
  if(!this.held){this.say('没有道具 · 穿过发光结晶拾取');return false}
  const s=this.held;this.held=null;const d=norm(yaw);
  switch(s){
   case 'jet':this.jet=2.8;player.vel.y=Math.max(7,player.vel.y);player.onGround=false;player.state='airborne';break;
   case 'blink':{const start={...player.feetPos};let moved=0;for(let i=1;i<=100;i++){const t=i*.12,dest={x:start.x+d.x*t,y:start.y,z:start.z+d.z*t};if(computeCapsuleOverlap(dest,player.height,CAPSULE_RADIUS,this.buf,LAYER_STATIC|player.activePhase).maxDepth>.025)break;player.feetPos=dest;moved=t;}if(moved<.2){this.held=s;this.say('瞬移路径被实体挡住');return false}player.onGround=false;break;}
   case 'dash':{const speed=Math.min(MAX_HORIZONTAL_SPEED,Math.max(30,player.speed));player.vel.x=d.x*speed;player.vel.z=d.z*speed;player.speed=speed;this.dash=.65;this.dashDir.copy(d);break;}
   case 'spring':player.vel.y=Math.max(20,player.vel.y);player.onGround=false;player.state='airborne';break;
   case 'stasis':this.stasis=8;break;
   case 'shield':this.shieldCharges=2;break;
  }
  this.say(()=>tr('Used ','已使用 ')+SKILLS[s].name);return true;
 }
 absorbCollapse():boolean{if(!this.shieldCharges)return false;this.shieldCharges--;const left=this.shieldCharges;this.say(()=>tr('Stabilizer absorbed collapse · '+left+' left','稳定器抵消坍缩 · 剩余 '+left+' 次'));return true}
 private first(origin:THREE.Vector3,dir:THREE.Vector3,phase:ActivePhase,range:number){
  let dist=range,collider:Collider|null=null;for(const c of this.buf){if(!(c.layer&(1|phase)))continue;const t=hitBox(origin,dir,c);if(t!==null&&t<dist-.00001){dist=t;collider=c;}}
  return {dist,collider,target:this.hazards.find(h=>h.box===collider&&!h.gone),at:origin.clone().addScaledVector(dir,dist)};
 }
 private impact(r:ReturnType<ArcadeWorld['first']>,dir:THREE.Vector3){
  if(!r.collider)return;const h=r.target,rev=dir.clone().negate(),at=r.at.clone().addScaledVector(rev,.03);
  if(!h||h.spec.kind==='gate'){this.burst(at,'#ffd172','sparks',rev);return;}
  h.hp--;this.burst(at,'#a9fff9',h.spec.kind==='npc'?'signal':'sparks',rev);
  if(h.hp<=0){h.gone=true;h.mesh.visible=false;this.syncColliders();this.say(h.spec.kind==='npc'?'全息信号消散':'障碍已击散');}else this.say('命中 · 障碍受损');
 }
 shoot(player:PlayerState,yaw:number,pitch:number):boolean{
  if(this.fireCooldown>0)return false;this.fireCooldown=.165;const o=vec(player.feetPos);o.y+=player.eyeHeight;
  const d=norm(yaw,pitch),r=this.first(o,d,player.activePhase,80),side=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw)),up=side.clone().cross(d),f=Math.min(1,r.dist/.92);
  const muzzle=o.clone().addScaledVector(d,.75*f).addScaledVector(side,.11*f).addScaledVector(up,-.135*f);
  this.tracer(muzzle,r.at,player.activePhase);this.impact(r,d);return true;
 }
 slash(player:PlayerState,yaw:number,pitch:number):boolean{
  if(this.fireCooldown>0)return false;this.fireCooldown=.42;const o=vec(player.feetPos);o.y+=player.eyeHeight;
  const d=norm(yaw,pitch),r=this.first(o,d,player.activePhase,2.60);if(r.collider){this.impact(r,d);return true;}
  for(const a of [-.15,.15,-.29,.29]){const ray=norm(yaw+a,pitch-.045),hit=this.first(o,ray,player.activePhase,2.47);
    if(hit.target&&hit.target.spec.kind!=='gate'){this.impact(hit,ray);break;}}
  return true;
 }
 dispose(){this.clearEffects();disposeGroup(this.root)}
}
