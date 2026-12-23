import {tr,lang,onLanguageChange} from '../i18n';
import {nextCourseCheckpoint,RouteCoach} from '../engine/routeGuide';
import type {ActivePhase,Collider,PhaseLayer,PlayerState,Vec3} from '../engine/types';
import {SKILLS,type ArcadeStatus,type Skill} from '../world/arcade';
import type {GameMap} from '../world/mapTypes';
type Marker={pos:Vec3;kind:'pickup'|'hazard'|'switch'|'gate';phase?:PhaseLayer;active:boolean};
type Target={id:string;center:Vec3;phase:ActivePhase;hint:string};
type Live=ArcadeStatus&{shieldCharges?:number;dash?:number;nextSwitch?:Target|null};
const W=212,H=147,X=106,Y=89,K=3,amber='#ffd083',blue='#73cfff',mint='#96f3df',red='#ff9890';
const ink=(l?:PhaseLayer)=>l===2?amber:l===4?blue:'#cfdfd9';
const d=(a:Vec3,b:Vec3)=>Math.hypot(b.x-a.x,b.z-a.z);
const headings={en:['N','NE','E','SE','S','SW','W','NW'],'zh-CN':['北','东北','东','东南','南','西南','西','西北']};
const dir=(a:Vec3,b:Vec3)=>headings[lang()][(8+Math.round(Math.atan2(b.x-a.x,a.z-b.z)*4/Math.PI))%8];
const tips:Record<Skill,string>={get shield(){return tr("Protects a blocked shift. It will not take you through a wall.","切相受阻时保住本次跑酷；不会让你穿墙。");},get jet(){return tr("Face the landing and use the jet to clear a gap or ledge.","面朝落点起飞，越过断层或高台。");},get stasis(){return tr("Pass hazards while they are frozen. They remain solid.","趁障碍静止时通过；它们仍是实体。");},get blink(){return tr("Aim for the landing. Solid objects block a blink.","面向落点使用；实体会挡住瞬移。");},get spring(){return tr("Spring from a platform edge and hold toward the landing.","从平台边缘弹起，朝落点继续移动。");},get dash(){return tr("Line up with a straight or a takeoff. Avoid dashing into walls.","对准直道或起跳口，避免正面撞墙。");}};
function plan(c:Collider){
 let pts:[number,number][],wall=false;
 if(c.kind==='ramp')pts=[[c.minX,c.minZ],[c.maxX,c.minZ],[c.maxX,c.maxZ],[c.minX,c.maxZ]];
 else{const h=c.halfExtents,co=Math.cos(c.yaw),si=Math.sin(c.yaw);wall=!!(c.isBarrier||c.wallRunnable)||(h.y>2.7&&Math.min(h.x,h.z)<3.5);
 pts=[[-h.x,-h.z],[h.x,-h.z],[h.x,h.z],[-h.x,h.z]].map(([x,z])=>[c.center.x+co*x+si*z,c.center.z-si*x+co*z]);}
 return {pts,wall,layer:c.layer,l:Math.min(...pts.map(v=>v[0])),r:Math.max(...pts.map(v=>v[0])),t:Math.min(...pts.map(v=>v[1])),b:Math.max(...pts.map(v=>v[1]))};
}
const markup=()=>('<aside class="pn-atlas"><header><b>◈ '+tr("Route map","区域导航")+'</b><span>'+tr('FIXED NORTH','固定朝北')+'</span></header><div class="pn-screen"><canvas role="img" aria-label="'+tr("North is up. The white arrow is you. Solid outlines show your phase; dashed outlines show the other phase.","上北右东。白色箭头是你；实线为当前相位，虚线为虚影")+'"></canvas><i>▲ N</i></div>')+
 ('<div class="pn-legend"><span>◇ '+tr("Ability","技能")+'</span><span>× '+tr("Hazard","障碍")+'</span><span>⚑ '+tr("Checkpoint","存档")+'</span></div><section class="pn-target"><small data-v="target"></small><strong data-v="hint"></strong><span data-v="bearing"></span></section><section class="pn-lesson" hidden aria-live="polite"><small data-v="lesson-label"></small><strong data-v="lesson-title"></strong><span data-v="lesson-body"></span></section></aside>')+
 ('<aside class="pn-dock" aria-label="'+tr("Equipment and abilities","装备与技能")+'"><b class="pn-effects" data-v="effects"></b><section class="pn-card"><kbd>F</kbd><div><small data-v="category"></small><strong data-v="name"></strong><p data-v="desc"></p><p data-v="tip"></p></div></section>')+
 '<span class="pn-loadout" data-v="weapon"></span><span class="pn-message" role="status" data-v="notice"></span></aside>';
export class NavigationHUD{
 private root:HTMLDivElement;private cv!:HTMLCanvasElement;private c:CanvasRenderingContext2D|null=null;private offLanguage:()=>void;private fields=new Map<string,HTMLElement>();
 readonly coach=new RouteCoach();private lesson!:HTMLElement;private courseFlags:ReadonlySet<string>=new Set();private standard=false;
 setProgress(flags:ReadonlySet<string>,standard:boolean){this.courseFlags=flags;this.standard=standard;}
 private rasterDirty=true;private rasterDpr=0;private hudScale=1;
 setHudScale(scale:number){this.hudScale=scale;this.rasterDirty=true;}
 private markRaster=()=>{this.rasterDirty=true;};
 private fitRaster(){if(!this.cv)return;const dpr=this.cv.ownerDocument.defaultView?.devicePixelRatio||1;if(!this.rasterDirty&&dpr===this.rasterDpr)return;
  const r=this.cv.getBoundingClientRect();if(!r.width)return;this.rasterDpr=dpr;this.rasterDirty=false;
  const w=Math.max(1,Math.min(1024,Math.round((r.width||W*this.hudScale)*dpr))),h=Math.max(1,Math.round(w*H/W));
  if(this.cv.width!==w||this.cv.height!==h){this.cv.width=w;this.cv.height=h;this.c?.setTransform(w/W,0,0,h/H,0,0);}}
 private map:GameMap|null=null;private plans:ReturnType<typeof plan>[]=[];private last=-Infinity;private slot:Skill|null=null;
 constructor(container:HTMLElement){const doc=container.ownerDocument;this.root=doc.createElement('div');this.root.className='ps-navigation';this.root.hidden=true;
 this.bindMarkup();container.append(this.root);doc.defaultView?.addEventListener('resize',this.markRaster);
 this.offLanguage=onLanguageChange(()=>{this.bindMarkup();this.rasterDirty=true;this.last=-Infinity;});}
 private bindMarkup(){const doc=this.root.ownerDocument;this.root.innerHTML=markup();this.fields.clear();this.root.querySelectorAll<HTMLElement>('[data-v]').forEach(el=>this.fields.set(el.dataset.v!,el));
 this.lesson=this.root.querySelector('.pn-lesson')!;this.cv=this.root.querySelector('canvas')!;const ratio=Math.min(2,Math.max(1,doc.defaultView?.devicePixelRatio??1));
 this.cv.width=Math.round(W*ratio);this.cv.height=Math.round(H*ratio);this.c=this.cv.getContext('2d');this.c?.setTransform(this.cv.width/W,0,0,this.cv.height/H,0,0);}
 private put(key:string,text:string){const el=this.fields.get(key)!;if(el.textContent!==text)el.textContent=text;}
 setMap(map:GameMap){this.map=map;this.plans=map.level.colliders.map(plan);this.last=-Infinity;this.slot=null;this.root.hidden=true;this.root.style.setProperty('--pn-accent',map.accent);}
 update(player:PlayerState,yaw:number,status:ArcadeStatus,weapon:'knife'|'rifle',running:boolean,markers:readonly Marker[]):void{
  const map=this.map,s:Live=status;this.root.hidden=!running||!map;if(!running||!map){this.last=-Infinity;return;}
  this.fitRaster();const held=s.held,item=held?SKILLS[held]:null,changed=held!==this.slot;
  if(changed){this.slot=held;this.root.style.setProperty('--pn-skill',item?.color??'#99aeb9');
   if(held&&!this.root.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches)
    this.root.querySelector('.pn-card')?.animate?.([{transform:'translateY(6px)',filter:'brightness(1.65)'},{transform:'none',filter:'brightness(1)'}],{duration:450});}
  this.root.dataset.equipped=held?'yes':'no';this.put('category',held?tr("ABILITY READY / PRESS F","技能就绪  /  按 F 使用"):tr("ABILITY SLOT / EMPTY","技能槽  /  空"));
  this.put('name',item?.name??tr("Collect a glowing crystal","穿过发光晶体拾取技能"));this.put('desc',item?.desc??'');this.put('tip',held?tips[held]:'');
  const active:string[]=[];if(s.jet>0)active.push(tr("Jet ","喷气 ")+s.jet.toFixed(1)+'s');if(s.stasis>0)active.push(tr("Stasis ","冻结 ")+s.stasis.toFixed(1)+'s');
  if((s.dash??0)>0)active.push(tr("Dash ","动能 ")+s.dash!.toFixed(1)+'s');const n=s.shieldCharges??(s.shield?1:0);if(n)active.push(tr("Stabilizer: ","稳定器 ")+n+tr(n===1?' charge · Walls stay solid':' charges · Walls stay solid',' 次保护 · 不可穿墙'));
  this.put('effects',active.length?tr("Active · ","生效中  ·  ")+active.join(' / '):'');this.put('notice',s.message||'');
  this.put('weapon',(weapon==='knife'?tr("Blade · LMB to slash","刀具 · 左键划刀"):tr("Rifle · LMB to fire","步枪 · 左键发射"))+tr(" / Q switch · V inspect","　/　Q 换装　V 检视"));
  const now=performance.now();if(now-this.last<1000/30&&!changed)return;this.last=now;
  let next:Target|null=s.nextSwitch??null;if(s.nextSwitch===undefined&&s.total>s.solved)
    next=map.switches.find(k=>markers.some(m=>m.active&&m.kind==='switch'&&d(m.pos,k.center)<.3))??(s.solved===0?map.switches[0]:null);
  const p=player.feetPos,cp=nextCourseCheckpoint(map.level,p,this.courseFlags)?.center;
  const lesson=this.coach.read(map.level.id,map.level.spawn.z-p.z,player.activePhase,this.standard,now);
  this.lesson.hidden=!lesson;if(lesson){this.put('lesson-label',lesson.kicker+tr(" / T to hide","   /   T 隐藏"));this.put('lesson-title',lesson.title);this.put('lesson-body',lesson.body);}
  const goal=map.level.goal.center,to=next?.center??(s.total>0&&s.solved===s.total?goal:cp??goal);
  this.put('target',next?tr("Next seal / ","下一机关 / ")+s.solved+' / '+s.total:to===goal?tr("Finish / EXIT","终点方位 / EXIT"):tr("Next marker / SYNC","下一路标 / SYNC"));
  this.put('hint',next?.hint??(to===goal?tr("Reach the finish gate","前往终点门"):this.standard?tr("Reach the next marker","前往下一路标"):tr("Reach the next checkpoint","前往下一检查点")));
  this.put('bearing',(next?(next.phase===2?tr("Amber required","需要琥珀"):tr("Indigo required","需要靛蓝"))+' · ':'')+Math.round(d(p,to))+' m · '+dir(p,to));
  this.fields.get('bearing')!.style.color=next?ink(next.phase):mint;this.draw(p,yaw,player.activePhase,markers,next,cp,goal,to===goal);
 }
 private draw(p:Vec3,yaw:number,phase:ActivePhase,markers:readonly Marker[],next:Target|null,cp:Vec3|undefined,goal:Vec3,exit:boolean){
  const c=this.c;if(!c)return;const sx=(x:number)=>X+(x-p.x)*K,sy=(z:number)=>Y+(z-p.z)*K;
  const x0=p.x-X/K,z0=p.z-Y/K,x1=x0+W/K,z1=z0+H/K;
  c.clearRect(0,0,W,H);c.save();c.beginPath();c.rect(0,0,W,H);c.clip();c.strokeStyle='#4e69745e';c.lineWidth=.66;c.beginPath();
  for(let x=Math.ceil(x0/5)*5;x<x1;x+=5){c.moveTo(sx(x),0);c.lineTo(sx(x),H);}
  for(let z=Math.ceil(z0/5)*5;z<z1;z+=5){c.moveTo(0,sy(z));c.lineTo(W,sy(z));}c.stroke();
  // North and horizontal projection stay fixed. Ignore yaw for all geometry and pins.
  for(let pass=0;pass<3;pass++)for(const a of this.plans){
   const ghost=a.layer!==1&&a.layer!==phase;
   if((ghost?0:a.wall?2:1)!==pass||a.r<x0||a.l>x1||a.t>z1||a.b<z0)continue;
   const color=ink(a.layer);c.globalAlpha=ghost?.55:1;c.lineWidth=a.wall?1.6:1;c.setLineDash(ghost?[2.2,2.2]:[]);
   c.fillStyle=ghost?'#19202a44':a.wall?(a.layer===1?'#827369':color):a.layer===1?'#40575d':a.layer===2?'#926334':'#3a6f89';
   c.strokeStyle=a.wall?'#ffe1bb':a.layer===1?'#80969a':color;c.beginPath();
   a.pts.forEach(([x,z],i)=>i?c.lineTo(sx(x),sy(z)):c.moveTo(sx(x),sy(z)));c.closePath();c.fill();c.stroke();
  }
  c.globalAlpha=1;c.setLineDash([]);c.lineJoin='round';c.lineCap='round';
  const visible=(x:number,y:number)=>x>4&&x<W-4&&y>4&&y<H-4;
  for(const m of markers){if(!m.active||((m.kind==='hazard'||m.kind==='gate')&&m.phase!==undefined&&m.phase!==1&&m.phase!==phase))continue;const x=sx(m.pos.x),y=sy(m.pos.z);if(!visible(x,y))continue;c.lineWidth=1.7;c.beginPath();
   if(m.kind==='pickup'){c.strokeStyle=mint;c.fillStyle='#0c3036';c.moveTo(x,y-3.7);c.lineTo(x+3,y);c.lineTo(x,y+3.7);c.lineTo(x-3,y);c.closePath();c.fill();}
   else if(m.kind==='switch'){c.strokeStyle=ink(m.phase);c.fillStyle='#162936';c.arc(x,y,3.5,0,Math.PI*2);c.fill();}
   else if(m.kind==='gate'){c.strokeStyle=red;c.moveTo(x-4.5,y);c.lineTo(x+4.5,y);c.moveTo(x-4,y-2.2);c.lineTo(x-4,y+2.2);c.moveTo(x+4,y-2.2);c.lineTo(x+4,y+2.2);}
   else{c.strokeStyle=red;c.moveTo(x-2.8,y-2.8);c.lineTo(x+2.8,y+2.8);c.moveTo(x-2.8,y+2.8);c.lineTo(x+2.8,y-2.8);}c.stroke();
  }
  const pin=(v:Vec3)=>{const dx=sx(v.x)-X,dy=sy(v.z)-Y,t=Math.min(1,(X-9)/Math.max(.01,Math.abs(dx)),(dy<0?Y-10:H-Y-10)/Math.max(.01,Math.abs(dy)));
   return {x:X+dx*t,y:Y+dy*t,edge:t<1};};
  if(cp){const a=pin(cp);if(!a.edge||(!next&&!exit)){
   if(!next&&!exit){c.strokeStyle=mint;c.lineWidth=1;c.setLineDash([2,4]);c.beginPath();c.moveTo(X,Y);c.lineTo(a.x,a.y);c.stroke();c.setLineDash([]);}
   c.strokeStyle=mint;c.lineWidth=1.6;c.beginPath();c.moveTo(a.x-2,a.y+4);c.lineTo(a.x-2,a.y-5);c.lineTo(a.x+3.4,a.y-3.6);c.lineTo(a.x-2,a.y-1.7);c.stroke();}}
  if(next||exit||visible(sx(goal.x),sy(goal.z))){const {x,y}=pin(next?.center??goal),color=next?ink(next.phase):'#ffdfa0';c.strokeStyle=color;c.lineWidth=1.4;c.setLineDash([2,4]);
   c.beginPath();c.moveTo(X,Y);c.lineTo(x,y);c.stroke();c.setLineDash([]);c.fillStyle='#10212b';c.beginPath();c.arc(x,y,6,0,Math.PI*2);c.fill();c.stroke();
   c.fillStyle=color;c.font='bold 8px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(next?'◎':'E',x,y+.5);}
  // Only the player's view cone and white direction arrow rotate.
  c.save();c.translate(X,Y);c.rotate(-yaw);c.beginPath();c.moveTo(0,0);c.arc(0,0,20,-2.13,-1.01);c.closePath();c.fillStyle='#c8fffa23';c.fill();
  c.beginPath();c.moveTo(0,-7.4);c.lineTo(4.7,5.1);c.lineTo(0,3);c.lineTo(-4.7,5.1);c.closePath();c.fillStyle='#fffef1';c.strokeStyle='#17222a';c.lineWidth=1.8;c.fill();c.stroke();c.restore();
  c.strokeStyle='#bbcaca';c.lineWidth=1;c.beginPath();c.moveTo(8,H-9);c.lineTo(8,H-6);c.lineTo(8+K*5,H-6);c.lineTo(8+K*5,H-9);c.stroke();
  c.font='8px monospace';c.textBaseline='bottom';c.textAlign='left';c.fillStyle='#d6e7df';c.fillText('5m',11+K*5,H-4);c.restore();
 }
 dispose(){this.offLanguage();this.root.ownerDocument.defaultView?.removeEventListener('resize',this.markRaster);this.root.remove();this.plans=[];this.map=null;}
}
