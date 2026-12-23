import {wt} from './worldText';
import { CAPSULE_RADIUS, GRAVITY, JUMP_VEL, LAYER_AMBER as A, LAYER_INDIGO as I, LAYER_STATIC as S,
  MAX_HORIZONTAL_SPEED, RUN_SPEED, WALL_ATTACH_DIST, WALL_GRAVITY, WALL_MAX_TIME, WALL_MIN_TANGENT_SPEED } from '../config/constants';
import type { ActivePhase, BoostPad, BoxCollider, Checkpoint, Collider, LevelData, PhaseLayer, RampCollider,
  ReachabilityLink, ReachabilityReportItem, Vec3 } from '../engine/types';

// Design distances below are chainage: metres forwards from spawn. World z = -chainage.
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const c: Collider[] = [];
const legs: ReachabilityLink[] = [];
const checkpoints: Checkpoint[] = [];
const boostPads: BoostPad[] = [];
const low = -26 * Math.tan(22 * Math.PI / 180);
const sluice = low - 12.2, lip = sluice - 11.8, arrival = lip - 3.4;
const deckThickness = 1.35;

function block(id: string, sector: number, layer: PhaseLayer, l: number, r: number, a: number, b: number,
  bottom: number, top: number, flags: Pick<BoxCollider, 'wallRunnable' | 'isBarrier'> = {}) {
  c.push({ kind: 'box', id, sector, layer, center: v((l+r)/2, (top+bottom)/2, -(a+b)/2),
    halfExtents: v((r-l)/2, (top-bottom)/2, (b-a)/2), yaw: 0, ...flags });
}
function deck(id: string, s: number, layer: PhaseLayer, l: number, r: number, a: number, b: number, top: number) {
  block(id, s, layer, l, r, a, b, top - deckThickness, top);
}
function slope(id: string, s: number, l: number, r: number, a: number, b: number, nearY: number, farY: number) {
  c.push({ kind: 'ramp', id, sector:s, layer:S, minX:l,maxX:r,minZ:-b,maxZ:-a,
    baseY: Math.min(nearY, farY), topY: Math.max(nearY, farY), highEdge: nearY>farY ? '+z' : '-z' });
}
function wall(id: string, s: number, layer: ActivePhase, l: number, r: number, a: number, b: number, floor: number) {
  block(id,s,layer,l,r,a,b,floor-4, floor+7,{wallRunnable:true});
}
function field(id: string, s: number, layer: ActivePhase, l: number,r: number, d: number, floor: number, h = 5.8) {
  block(id,s,layer,l,r,d-.5,d+.5,floor-.24,floor+h,{isBarrier:true});
}
function gateCheck(id: string,s: number,d: number,y: number,phase: ActivePhase, width: number, respawnX=0) {
  checkpoints.push({id,sector:s,center:v(0,y+2,-d),halfExtents:v(width/2,2.2,1.15),
    respawn:v(respawnX,y,-(d+1.4)),phase,yaw:0});
}
function boost(id: string,s: number,l: number,r: number,a: number,b: number,y: number,speed: number) {
  boostPads.push({id,sector:s,center:v((l+r)/2,y+.56,-(a+b)/2),halfExtents:v((r-l)/2,.64,(b-a)/2),direction:v(0,0,-1),speed});
}
function flight(id:string, kind:'jump'|'wallrun', x:number,a:number,b:number,y0:number,y1:number,speed:number,note:string) {
  legs.push({id,kind,from:v(x,y0,-a),to:v(x,y1,-b),speed,note});
}
function walk(id:string,x0:number,d0:number,y0:number,x1:number,d1:number,y1:number,note?:string) {
  legs.push({id,kind:'walk',from:v(x0,y0,-d0),to:v(x1,y1,-d1),speed:RUN_SPEED,note});
}

// 01 / Slipway. Pad is after, not embedded in, the inclined surface.
deck('01/start',1,S,-7,7,-8,23,0);
slope('01/slipway',1,-7,7,23,49,0,low);
deck('01/recovery',1,S,-7,7,49,78,low);
boost('01/induction',1,-6.7,6.7,49.8,53,low,22);
gateCheck('CP 01',1,70,low,A,13.8);
walk('01 / 22° slipway',0,22.7,0,0,49.3,low);

// 02 / Relay. The second amber island forces a return to amber. A static apron then
// gives time to switch back before the amber curtain. A like-coloured wall is SOLID.
deck('02/amber-quay',2,A,-6.3,6.3,78,101,low);
deck('02/blue-span',2,I,-6.3,6.3,107,131,low);
deck('02/changeover',2,S,-6.3,6.3,131,138,low);
deck('02/amber-island',2,A,-6.3,6.3,138,150,low);
deck('02/filter-apron',2,S,-6.5,6.5,150,164,low);
field('02/amber-filter',2,A,-6.9,6.9,157.4,low);
flight('02 / phase bridge', 'jump',0,101,107,low,low,RUN_SPEED,'Amber take-off; switch to indigo over the six-metre gap.');

// 03 / Weave. Both wall faces continue past the landing. A 30 m central exchange
// island permits deliberate lateral repositioning and a phase change between runs.
deck('03/left-approach',3,S,-6.5,6.5,164,190,low);
wall('03/left-guide',3,A,-5,-3.95,180,213,low);
deck('03/cross-island',3,S,-6.7,6.7,200.4,231,low);
wall('03/right-guide',3,I,3.95,5,221,254,low);
deck('03/recovery',3,S,-7.2,7.2,241.5,265,low);
gateCheck('CP 02',3,168,low,A,12.8,-3.25);
flight('03 / left amber', 'wallrun',-3.25,190,200.4,low,low,WALL_MIN_TANGENT_SPEED,'Approach 0.70 m from the amber left wall.');
flight('03 / right indigo','wallrun',3.25,231,241.5,low,low,WALL_MIN_TANGENT_SPEED,'Cross the island; approach the indigo right wall from inside.');

// 04 / Bifurcation. A high straight cut with two voids; a longer continuous left
// staircase with two extra fields. There is no middle deck in the fork.
deck('04/fork',4,S,-11,11,265,283,low);
gateCheck('CP 03',4,270,low,A,20);
deck('04/low-mouth',4,S,-14,-2.2,283,299,low);
deck('04/step-1',4,S,-18,-2.2,299,305,low-.5);
deck('04/step-2',4,S,-23,-5,305,311,low-1);
deck('04/step-3',4,S,-31,-9,311,318,low-1.5);
deck('04/step-4',4,S,-32,-18,318,342,low-2);
deck('04/low-outer',4,S,-34,-19,342,356,low-2.5);
deck('04/low-turn',4,S,-34,-12,356,368,low-2.5);
deck('04/low-return',4,S,-26,-11,368,380,low-2.5);
deck('04/low-heel',4,S,-22,-7,380,385,low-2.5);
slope('04/low-ascent',4,-16,-5,385,397,low-2.5,low);
field('04/low-field-a',4,A,-32.4,-17.6,331,low-2);
field('04/low-field-i',4,I,-34.4,-11.6,362,low-2.5);
deck('04/high-mouth',4,S,2.3,10.8,283,290,low);
slope('04/high-ascent',4,2.3,10.8,290,305,low,low+3);
deck('04/high-launch',4,S,2.3,11.2,305,321,low+3);
boost('04/express',4,3,10.6,309,311,low+3,17);
wall('04/high-outer-wall',4,A,8.95,10.05,312,348,low+3);
deck('04/high-middle',4,S,1.4,12,335,355,low+2.4);
wall('04/high-inner-wall',4,I,1.05,2.15,347,383,low+2.4);
deck('04/high-return',4,S,1.3,12,368.5,383,low+2);
slope('04/high-descent',4,1.3,12,383,397,low+2,low);
deck('04/merge',4,S,-16,12,397,405,low);
walk('04 / low entry',-5,279,low,-12,307,low-1);
walk('04 / low steps',-12,307,low-1,-24,324,low-2);
walk('04 / low outer',-24,324,low-2,-26,353,low-2.5);
walk('04 / low turn',-26,353,low-2.5,-13.5,384,low-2.5);
walk('04 / low rejoin',-13.5,384,low-2.5,-10,398,low);
walk('04 / high entry',5,278,low,8.25,312,low+3);
flight('04 / express A','wallrun',8.25,321,335,low+3,low+2.4,WALL_MIN_TANGENT_SPEED,'Optional. Right wall; allow room for a wall-jump if needed.');
walk('04 / high transfer',8.25,335.4,low+2.4,2.85,353,low+2.4);
flight('04 / express I','wallrun',2.85,355,368.5,low+2.4,low+2,WALL_MIN_TANGENT_SPEED,'Optional. Left wall; both lanes rejoin on one static plaza.');
walk('04 / high rejoin',2.85,369,low+2,4,398,low);

// 05 / Sluice. All fields touch the local slope instead of floating above its low end.
deck('05/entry',5,S,-16,12,405,418,low);
gateCheck('CP 04',5,410,low,I,28);
slope('05/sluice',5,-6.7,6.7,418,477,low,sluice);
const sluiceY=(d:number)=>low+(sluice-low)*(d-418)/59;
for (const [index,d] of [429,445,461,475].entries()) {
  field('05/field-'+(index+1),5,index%2===0?A:I,-7.1,7.1,d,sluiceY(d+.5));
}
deck('05/exit',5,S,-6.7,6.7,477,500,sluice);
walk('05 / sluice',0,417.6,low,0,477.4,sluice);

// 06 / Ejection. The final amber deck, FULL-WIDTH pad and static landing are
// deliberate. Between frames there is 7.5 m, enough to clear a 1 m curtain plus
// a full capsule and the 0.15 second cooldown even at maximum permitted speed.
deck('06/entry',6,S,-7,7,500,514,sluice);
gateCheck('CP 05',6,504,sluice,A,13.8);
slope('06/drop',6,-6.7,6.7,514,546,sluice,lip);
deck('06/amber-lip',6,A,-6.7,6.7,546,555,lip);
boost('06/eject',6,-6.75,6.75,553.5,555,lip,22);
for (const [index,d] of [559,566.5].entries()) {
  const layer: ActivePhase = index===0?A:I;
  field('06/air-field-'+index,6,layer,-6.75,6.75,d,lip-4,10.1);
  for (const side of [-1,1]) {
    const x=side*7.2;
    block('06/frame-'+index+'/'+side,6,S,x-.45,x+.45,d-.55,d+.55,lip-4.8,lip+6.7);
  }
  block('06/frame-'+index+'/lintel',6,S,-7.65,7.65,d-.55,d+.55,lip+6.1,lip+7.05);
}
deck('06/landing',6,S,-8,8,568,610,arrival);
flight('06 / aerial phase double','jump',0,555,568,lip,arrival,22,'Boosted amber lip; switch to indigo for field A, then amber for field I.');
walk('06 / ejection ramp',0,513.8,sluice,0,546.2,lip);

export const LEVEL_1: LevelData = {
  id:'phase-shift/relay-01', get name(){return wt('相位冲刺 · 天际中继线');}, spawn:v(0,0,0),spawnPhase:A, colliders:c,boostPads,checkpoints,
  goal:{sector:6,center:v(0,arrival+2.6,-600),halfExtents:v(8,2.85,1.25)},
  sectors:[
    {id:1,get name(){return wt('起跑滑道');},startZ:8,endZ:-78}, {id:2,get name(){return wt('相位中继');},startZ:-78,endZ:-164},
    {id:3,get name(){return wt('交错壁廊');},startZ:-164,endZ:-265}, {id:4,get name(){return wt('双线分流');},startZ:-265,endZ:-405},
    {id:5,get name(){return wt('光闸水道');},startZ:-405,endZ:-500}, {id:6,get name(){return wt('终极发射');},startZ:-500,endZ:-610}
  ], fallY:arrival-25,reachabilityLinks:legs
};

// Also used to build the renderer's exact wedge vertices and road markings.
export function rampHeight(r:RampCollider, x:number,z:number):number {
  const tx=Math.max(0,Math.min(1,(x-r.minX)/(r.maxX-r.minX)));
  const tz=Math.max(0,Math.min(1,(z-r.minZ)/(r.maxZ-r.minZ)));
  const f=r.highEdge==='+x'?tx:r.highEdge==='-x'?1-tx:r.highEdge==='+z'?tz:1-tz;
  return r.baseY+f*(r.topY-r.baseY);
}
function local(b:BoxCollider,x:number,z:number) {
  const dx=x-b.center.x,dz=z-b.center.z,cos=Math.cos(b.yaw),sin=Math.sin(b.yaw);
  return {x:cos*dx-sin*dz,z:sin*dx+cos*dz};
}
function roadAt(level:LevelData,x:number,z:number,ref:number) {
  let height: number | undefined;
  for(const obj of level.colliders){
    let y:number;
    if(obj.kind==='ramp'){
      if(x<obj.minX-1e-5||x>obj.maxX+1e-5||z<obj.minZ-1e-5||z>obj.maxZ+1e-5)continue;
      y=rampHeight(obj,x,z);
    }else{
      if(obj.wallRunnable||obj.isBarrier||obj.id.startsWith('06/frame-'))continue;
      const p=local(obj,x,z);
      if(Math.abs(p.x)>obj.halfExtents.x+1e-5||Math.abs(p.z)>obj.halfExtents.z+1e-5)continue;
      y=obj.center.y+obj.halfExtents.y;
    }
    if(height===undefined||Math.abs(y-ref)<Math.abs(height-ref))height=y;
  }
  return height;
}
function wallBudget(level:LevelData,link:ReachabilityLink) {
  // Check the actual supporting face: both launch and landing must be within
  // attach range of the SAME face, wall height must overlap the running capsule.
  const dx=link.to.x-link.from.x,dz=link.to.z-link.from.z,span=Math.hypot(dx,dz);
  let available=0;
  for(const b of level.colliders){
    if(b.kind!=='box'||!b.wallRunnable||b.center.y+b.halfExtents.y<Math.max(link.from.y,link.to.y)+CAPSULE_RADIUS
      ||b.center.y-b.halfExtents.y>Math.min(link.from.y,link.to.y)+CAPSULE_RADIUS)continue;
    const f=local(b,link.from.x,link.from.z),t=local(b,link.to.x,link.to.z);
    for(const axis of ['x','z'] as const){
      const other=axis==='x'?'z':'x',h=b.halfExtents[axis],along=b.halfExtents[other];
      if(f[axis]*t[axis]<=0 || [f[axis],t[axis]].some(q=>Math.abs(q)-h < CAPSULE_RADIUS-.03 || Math.abs(q)-h > WALL_ATTACH_DIST+.001)
        ||Math.abs(f[other])>along+.001 || Math.abs(f[axis]-t[axis])>.08)continue;
      const d=t[other]-f[other]; if(Math.abs(d)<.01)continue;
      const end=d>0?along:-along;
      available=Math.max(available,Math.abs((end-f[other])/d)*span);
    }
  }
  return available;
}
const rnd=(n:number)=>Math.round(n*100)/100;
export function validateLevelReachability(level:LevelData):ReachabilityReportItem[] {
  return level.reachabilityLinks.map(link=>{
    const p=link.from,q=link.to,d=Math.hypot(q.x-p.x,q.z-p.z),dy=q.y-p.y;
    const s=Math.max(0,Math.min(link.speed,MAX_HORIZONTAL_SPEED));
    const first=roadAt(level,p.x,p.z,p.y),last=roadAt(level,q.x,q.z,q.y);
    let supported=first!==undefined&&last!==undefined&&Math.abs(first-p.y)<.025&&Math.abs(last-q.y)<.025;
    let max=0; let note=link.note;
    if(link.kind==='walk'){
      // 25 cm spacing detects a void, a lip too high to run up, or a missing rejoin.
      let prev=p.y;
      const steps=Math.max(1,Math.ceil(d/.25));
      for(let i=1;i<=steps;i++){
        const f=i/steps,h=roadAt(level,p.x+(q.x-p.x)*f,p.z+(q.z-p.z)*f,p.y+dy*f);
        if(h===undefined||h-prev>.19||prev-h>.62){supported=false;break;}
        prev=h; max=d*i/steps;
      }
      note=note??'Measured continuous support at 0.25 m intervals (walk margin is zero).';
    }else{
      const gravity=link.kind==='wallrun'?WALL_GRAVITY:GRAVITY;
      const discriminant=JUMP_VEL**2-2*gravity*dy;
      supported=supported&&discriminant>=0;
      const descendingTime=discriminant<0?0:(JUMP_VEL+Math.sqrt(discriminant))/gravity;
      max=link.kind==='wallrun'
        ?Math.min(wallBudget(level,link),Math.max(s,WALL_MIN_TANGENT_SPEED)*Math.min(descendingTime,WALL_MAX_TIME))
        :s*descendingTime;
    }
    return {id:link.id,kind:link.kind,distance:rnd(d),heightDelta:rnd(dy),maxDistance:rnd(max),
      margin:rnd(max-d),reachable:supported&&max+1e-7>=d,note:supported?note:'Missing supporting geometry, discontinuous route, or launch height exceeds jump apex.'};
  });
}
