import {wt} from '../world/worldText';
import type {Checkpoint,LevelData,Vec3} from './types';

/** Optional checkpoints are signposts rather than required gates. Shortcuts should never be directed backwards. */
export function nextCourseCheckpoint(level:LevelData,p:Vec3,activated:ReadonlySet<string>):Checkpoint|undefined{
 const x=level.goal.center.x-level.spawn.x,z=level.goal.center.z-level.spawn.z, norm=Math.hypot(x,z)||1;
 const forward=(v:Vec3)=>((v.x-p.x)*x+(v.z-p.z)*z)/norm;
 if(forward(level.goal.center)<=1.5)return undefined;
 return level.checkpoints.find(c=>!activated.has(c.id)&&forward(c.center)>=-Math.max(.25,Math.min(1,c.halfExtents.z)));
}
type Move='move'|'sprint'|'jump'|'slide'|'phase';
const bits:Record<Move,number>={move:1,sprint:2,jump:4,slide:8,phase:16};
export type Lesson={kicker:string;title:string;body:string};
const lesson=(title:string,body:string,kicker=wt('首次引导'))=>({kicker,title,body});
export class RouteCoach{
 private mask=0;private hidden=false;private death:'fall'|'collapse'|null=null;private until=0;
 private readonly key='phase-shift:coach:v5';
 constructor(){try{const data=JSON.parse(globalThis.localStorage?.getItem(this.key)??'null');if(data&&Number.isInteger(data.mask)){this.mask=data.mask&31;this.hidden=data.hidden===true}}catch{/* Private mode keeps session state. */}}
 private save(){try{globalThis.localStorage?.setItem(this.key,JSON.stringify({mask:this.mask,hidden:this.hidden}));}catch{/* Optional storage. */}}
 mark(move:Move){if(this.hidden||this.mask&bits[move])return;this.mask|=bits[move];this.save();}
 toggle(){if(this.hidden||this.mask===31){this.hidden=false;this.mask=0;}else this.hidden=true;this.death=null;this.save();}
 failed(why:'fall'|'collapse',now:number){this.death=why;this.until=now+5200;}
 clearFeedback(){this.death=null;}
 read(mapId:string,chainage:number,_phase:number,standard:boolean,now:number):Lesson|null{
  if(this.hidden)return null;
  if(this.death&&now<this.until)return lesson(this.death==='collapse'?wt('切相时与同色实体重叠'):wt('落点没有接住你'),
   (this.death==='collapse'?wt('离开墙体再换相。'):wt('对准实线平台；虚线是另一相位。'))+(standard?wt(' 标准计时：已从起点重新开始。'):wt(' R 回检查点；Shift + R 全程重开。')),wt('失误回放'));
  if(this.mask===31)return null;
  const known=(m:Move)=>!!(this.mask&bits[m]);
  if(!known('move'))return lesson(wt('W A S D  移动'),wt('鼠标转向，朝前方的路线旗起步。'));
  if(!known('sprint')&&chainage<40)return lesson(wt('Shift + W  冲刺'),wt('按住两键加速；松开方向键后会有少量惯性。'));
  const classic=mapId!=='city'&&mapId!=='puzzle'&&mapId!=='extreme';
  if(classic){
   if(!known('slide')&&chainage>=12&&chainage<51)return lesson(wt('下坡前按住 Ctrl / C  滑铲'),wt('先跑起来，再压低身位，沿滑道保住速度。'));
   if(chainage>=69&&chainage<109&&(!known('jump')||!known('phase')))return lesson(wt('琥珀起跳，在空中右键切靛蓝'),wt('前方断桥：空格越过缺口，落地前让蓝色平台变实。'));
   if(chainage>=109&&chainage<150&&!known('phase'))return lesson(wt('右键  切换相位'),wt('在白色地板上换回琥珀，接上前方橙色平台。'));
  }
  if(mapId==='city'&&((chainage>52&&chainage<65)||(chainage>83&&chainage<98))&&!known('slide'))return lesson(wt('低门：按住 Ctrl / C'),wt('保持前进，从门下滑过，通过后再松开。'));
  if(mapId==='puzzle'&&!known('phase'))return lesson(wt('右键  切到机关要求的颜色'),wt('查看地图下方的「下一机关」。靠近同色机关即可同步。'));
  if(mapId==='extreme'&&!known('jump'))return lesson(wt('空格  离台起跳'),wt('先找下一个落点，再起跳；必要时在空中右键换相。'));
  if(chainage<9)return null;
  if(!classic&&!known('jump'))return lesson(wt('空格  越过障碍'),wt('平地先试跳一次；按住 Shift 向前能跳得更远。'));
  if(!classic&&!known('phase'))return lesson(wt('右键  切换相位'),wt('白色地板可安全换相。同色平台为实体，异色平台不可踩。'));
  return null;
 }
}
