import {localizedTexture} from '../localizedTexture';
import {wt} from '../worldText';
import * as THREE from 'three';
import { LAYER_AMBER as A, LAYER_INDIGO as B, LAYER_STATIC as S, RUN_SPEED } from '../../config/constants';
import type { ActivePhase, Collider, Checkpoint, PhaseLayer, ReachabilityLink, Vec3 } from '../../engine/types';
import type { GameMap, HazardSpec, PuzzleSwitch } from '../mapTypes';

// The Eclipse Archive: five immutable latches in a mechanical ephemeris.
// d = distance north from spawn. Route: Moon I -> Sun II (west) -> Moon III
// (east, unlocked by II) -> Moon IV (side pocket) -> Sun V -> eclipse.
const point = (x:number, d:number, y=0):Vec3 => ({x, y, z:-d});
const floors:Collider[] = [], hazards:HazardSpec[] = [], switches:PuzzleSwitch[] = [];
const checkpoints:Checkpoint[] = [], links:ReachabilityLink[] = [];
const gold='#ffb559', moon='#78d6ff', patina='#77bdaa', bone='#f3deb1';
function solid(id:string,s:number,layer:PhaseLayer,l:number,r:number,a:number,b:number,lo:number,hi:number,isBarrier=false) {
  floors.push({kind:'box',id:'archive/'+id,sector:s,layer,
    center:point((l+r)/2,(a+b)/2,(lo+hi)/2),halfExtents:{x:(r-l)/2,y:(hi-lo)/2,z:(b-a)/2},yaw:0,isBarrier});
}
function deck(id:string,s:number,p:PhaseLayer,l:number,r:number,a:number,b:number) {
  solid(id,s,p,l,r,a,b,-1.25,0);
}
function phaseField(id:string,s:number,p:ActivePhase,l:number,r:number,d:number) {
  solid(id,s,p,l,r,d-.48,d+.48,-3,7,true);
}
function latch(n:number,phase:ActivePhase,x:number,d:number,gx:number,gd:number,hx:number,hint:string) {
  const id='eclipse.gate.'+n;
  switches.push({id:'eclipse.seal.'+n,center:point(x,d,.62),phase,radius:1.7,gateIds:[id],get hint(){return wt(hint);}});
  // Permanent *except* when its matched latch fires. Never also add it to floors.
  hazards.push({id,kind:'gate',layer:S,center:point(gx,gd,1.5),halfExtents:{x:hx,y:6.5,z:.65},
    color:phase===A?gold:moon});
}
function masonry(id:string,s:number,l:number,r:number,d0:number,d1:number) {
  solid(id,s,S,l,r,d0,d1,-8,8);
}
function portal(n:number,s:number,d:number) {
  // A narrow live door between deep, fixed buttresses; no paper-thin gate
  // the player can bypass in the neighbouring phase.
  masonry('portal-'+n+'-west',s,-23,-3.6,d-1.75,d+1.75);
  masonry('portal-'+n+'-east',s,3.6,23,d-1.75,d+1.75);
}
function cp(n:number,d:number,p:ActivePhase,x=0) {
  checkpoints.push({id:'archive.sync.'+n,sector:n,center:point(x,d,1.9),halfExtents:{x:3.4,y:2.05,z:.75},
    respawn:point(x,d+.9),phase:p,yaw:0});
}
function jump(id:string,x:number,from:number,to:number,note:string) {
  links.push({id,kind:'jump',from:point(x,from),to:point(x,to),speed:RUN_SPEED,note});
}
function walk(id:string,x:number,d0:number,xx:number,d1:number,note:string) {
  links.push({id,kind:'walk',from:point(x,d0),to:point(xx,d1),speed:RUN_SPEED,note});
}

// I · Calibration. Read the colour of the road separately from the colour
// of the receiver: the amber approach ends at a safe, neutral changeover.
deck('entry',1,S,-6,6,-8,8);
deck('hour-hand',1,A,-2.9,2.9,8,21);
deck('meridian',1,S,-14,6,21,31);
deck('throat-i',1,S,-3.6,3.6,31,38);
portal(1,1,34);
latch(1,B,-10.4,26,0,34,3.65,'① 左侧切蓝，靠近蓝机关');
walk('I · hour hand',0,2,0,25,'Amber hand; change to blue on the stone dial.');

// II · The fork is a physical circuit: west opens EAST, east opens NORTH.
// The east entry stays locked until II, but the permanent side exit never locks.
// At its central end a 2.9 m drop prevents entering the east cell through the exit by ordinary jump.
deck('return-bus',2,S,-14.5,14.5,38,47);
cp(2,40,B);
deck('west-arm',2,B,-13.5,-7.5,47,58);
deck('west-contact',2,S,-14.5,-6.6,58,66);
deck('east-arm',2,A,7.5,13.5,47,55.6);
deck('east-cell',2,S,7.5,13.5,55.6,66);
masonry('east-cell-l-front',2,6.5,7.5,54.6,62.05);
masonry('east-cell-l-back',2,6.5,7.5,65.75,67);
floors.push({id:'archive/east-return-rise',kind:'ramp',sector:2,layer:S,
  minX:4.85,maxX:9.45,minZ:-65.7,maxZ:-62.1,baseY:0,topY:2.9,highEdge:'-x'});
solid('east-return-lip',2,S,2.55,4.85,62.1,65.7,-1.25,2.9);
masonry('east-cell-r',2,13.5,14.5,54.6,67);
masonry('east-cell-back',2,7.5,13.5,66,67);
deck('ephemeris-spine',2,S,-3.6,3.6,47,78);
portal(3,2,74);
latch(2,A,-10.5,62,10.5,55.5,3.05,'② 左室切金，靠近金机关开右门');
latch(3,B,10.5,62,0,74,3.65,'③ 右室切蓝靠近机关，再走白坡回中央');
walk('II · west',-10.5,44,-10.5,62,'Blue bridge, then sun dial on stone.');
walk('III · east',10.5,44,10.5,62,'Once west has latched: amber bridge, stone moon cell.');

// III · Refraction: landing on blue buys a neutral shoulder on which to turn
// ninety degrees. The phase usable on the side spur is NOT the key it carries.
deck('collimator',3,S,-4.2,4.2,78,88);
cp(3,80,B);
deck('prism-blue',3,B,-4.2,2.6,91.4,98);
deck('prism-elbow',3,S,-4.2,2.6,98,109);
deck('prism-amber',3,A,2.6,10.8,99.5,107.5);
deck('prism-pocket',3,S,10.8,16.7,98,109);
deck('prism-return',3,B,-4.2,2.6,109,118);
deck('throat-iv',3,S,-3.6,3.6,118,125);
portal(4,3,121.5);
latch(4,B,14,103.5,0,121.5,3.65,'④ 右室切蓝触发，切金过桥返回');
jump('IV · prism gap',0,87.7,91.7,'Jump from stone to blue; no boost needed.');
walk('IV · side circuit',0,103.5,14,103.5,'Cross amber horizontally, change to blue on the isolated receiver.');

// IV · A coloured deck needs the matching phase. A coloured shutter needs
// the opposite phase. Each transition has a five-metre neutral rest in it.
deck('analyzer-entry',4,S,-3.8,3.8,125,133);
cp(4,127,B);
deck('blue-spectrum',4,B,-3.6,3.6,133,144);
phaseField('amber-mask',4,A,-4.1,4.1,138.6);
deck('neutral-band',4,S,-4.25,4.25,144,152);
deck('amber-spectrum',4,A,-3.6,3.6,152,163);
phaseField('blue-mask',4,B,-4.1,4.1,157.4);
deck('equation-stone',4,S,-5.2,10.5,163,171);
deck('throat-v',4,S,-3.6,3.6,171,178);
portal(5,4,174);
latch(5,A,7,167.5,0,174,3.65,'⑤ 右侧切金靠近机关，回中央直走');
walk('V · analyzer',0,130,0,166,'Blue over blue under the amber mask; reverse the pairing after the neutral band.');

// V · Final mnemonic: like an eclipse the two discs line up only in flight.
// The launch and landing are deliberately generous for ordinary 11 m/s runs.
deck('umbra-plaza',5,S,-4.8,4.8,178,187);
cp(5,180,B);
deck('umbra-blue',5,B,-3.5,3.5,187,198);
deck('corona-gold',5,A,-4.5,4.5,201.7,213);
deck('archive-core',5,S,-7,7,213,229);
jump('V · penumbra',0,197.7,202,'Blue take-off → amber landing; toggle after leaving the lip.');

// Everything in decorate is optical: flat ink on real permanent stone or
// distant/overhead celestial hardware. No decorative bridge outruns a collider.
function decorate(root:THREE.Group) {
  const g=new THREE.Group(); g.name='Eclipse Archive / brass instruments'; root.add(g);
  const pos:number[]=[], colors:number[]=[];
  const vec=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
  function stroke(a:THREE.Vector3,b:THREE.Vector3,c:string) {
    const t=new THREE.Color(c); pos.push(a.x,a.y,a.z,b.x,b.y,b.z);colors.push(t.r,t.g,t.b,t.r,t.g,t.b);
  }
  function ring(at:THREE.Vector3,u:THREE.Vector3,w:THREE.Vector3,r:number,c:string,lo=0,hi=Math.PI*2,num=68) {
    let last:THREE.Vector3|undefined; for(let j=0;j<=num;j++) {
      const a=lo+(hi-lo)*j/num,p=at.clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(w,r*Math.sin(a));
      if(last)stroke(last,p,c);last=p;
    }
  }
  function gear(at:THREE.Vector3,r:number,i:number) {
    const u=vec(.45+.08*(i%4),.03,1).normalize(),w=vec(-.08,1,0).normalize(),axis=vec(1,0,-.3).normalize();
    ring(at,u,w,r,'#936f58');ring(at,u,w,r*.94,'#b18b66');
    ring(at,axis,w,r*.78,'#728d91');ring(at,axis,vec(0,.62,-.78),r*.7,patina);
    const teeth=48;for(let j=0;j<teeth;j++){
      const t=j/teeth*2*Math.PI,d=u.clone().multiplyScalar(Math.cos(t)).addScaledVector(w,Math.sin(t));
      const outer=at.clone().addScaledVector(d,r*(j%4===0?1.12:1.04));
      stroke(at.clone().addScaledVector(d,r*.985),outer,j%4===0?gold:'#ad8462');
      if(j%12===0)stroke(at.clone().addScaledVector(d,r*.17),at.clone().addScaledVector(d,r*.9),'#916658');
    }
    ring(at,u,w,r*.17,gold,0,Math.PI*2,26);
  }
  // Paired, differently canted meridian wheels stand beyond the playable track.
  for(let i=0;i<7;i++) {
    const d=16+i*33;
    for(const sign of [-1,1]){
      const x=sign*(33+(i*3)%8),r=8+(i%3)*2;
      const at=vec(x,8+(i%2)*6,-d+sign*4);gear(at,r,i+(sign===1?1:0));
      stroke(vec(x,-24,at.z),at,'#946e53');
      stroke(vec(x+sign*7,-17,at.z-6),at,'#66534b');
    }
  }
  // The large eclipse is a true flat astronomical disc beyond the finish,
  // not a sphere floating on a virtual platform. Crescent is real overlap.
  const disc=(x:number,y:number,d:number,r:number,c:string)=>{
    const mesh=new THREE.Mesh(new THREE.CircleGeometry(r,96),new THREE.MeshBasicMaterial({color:c,toneMapped:false}));
    mesh.position.set(x,y,-d);g.add(mesh);
  };
  disc(0,23,260,14,'#ffca76');disc(2.1,23.8,259.7,13.7,'#192636');
  const axis=vec(1,0,0),up=vec(0,1,0),sky=vec(0,23,-259.5);
  ring(sky,axis,up,15.8,'#d4a259');ring(sky,axis,up,17.4,'#afafa5',.21,Math.PI*1.77);
  for(let j=0;j<72;j++) {
    const a=j/72*2*Math.PI,dir=vec(Math.cos(a),Math.sin(a),0);
    stroke(sky.clone().addScaledVector(dir,16.1),sky.clone().addScaledVector(dir,j%6===0?18.8:16.5),j%6===0?bone:'#9d816b');
  }
  // Engraved bezels exist only on static platforms. Colour + shape + tally
  // encode every latch, so phase information isn't colour-only.
  const flat=vec(0,0,-1);
  for(const [i,s] of switches.entries()){
    const p=vec(s.center.x,.032,s.center.z),c=s.phase===A?gold:moon;
    ring(p,axis,flat,1.97,c,.22,5.9,42);
    ring(p,axis,flat,2.18,patina,.6,5.62,40);
    for(let j=0;j<=i;j++){const x=(j-i/2)*.24;stroke(p.clone().add(vec(x,0,1.52)),p.clone().add(vec(x,0,2.06)),bone);}
  }
  for(const [d,side] of [[42,-1],[43.3,1],[102.5,1],[167,1]]){
    // Short directional engravings lie ONLY on the actual neutral stone.
    for(let i=0;i<3;i++){
      const x=side*(.45+i*.5),z=-d,p=vec(x,.035,z);
      stroke(p.clone().add(vec(-side*.33,0,.28)),p,patina);stroke(p,p.clone().add(vec(-side*.33,0,-.28)),patina);
    }
  }
  // High-contrast arrows follow the actual safety ramp and point down to the centre.
  for(const x of [8.8,7.45,6.1,4.8,3.55]) {
    const height=(xx:number)=>.05+2.9*Math.min(1,Math.max(0,(9.45-xx)/4.6));
    for(const dz of [-.32,.32])stroke(vec(x+.32,height(x+.32),-63.9+dz),vec(x-.31,height(x-.31),-63.9),'#c5fff2');
  }
  // Inlaid meridian scales on the real doorposts. Every lock repeats the
  // phase sigil AND numeral of its remote transmitter. Shutter mesh belongs
  // to ArcadeWorld; the stationary tracery never spans that opening.
  for(const [i,s] of switches.entries()) {
    const gate=hazards.find(h=>h.id===s.gateIds[0])!;
    const c=s.phase===A?gold:moon, small=i===1;
    const z=gate.center.z+(small?.90:1.75)+.018;
    for(const side of [-1,1]){
      const x=gate.center.x+side*(gate.halfExtents.x+(small?.38:1.85));
      const p=vec(x,3.75,z),r=small?.30:.94;
      ring(p,axis,up,r*1.3,'#9a745b',.26,6.02,37);
      if(s.phase===A) {
        ring(p,axis,up,r*.53,c,0,Math.PI*2,26);
        for(let k=0;k<8;k++){const a=k*Math.PI*.25,ray=vec(Math.cos(a),Math.sin(a),0);
          stroke(p.clone().addScaledVector(ray,r*.72),p.clone().addScaledVector(ray,r),c);}
      }else{
        // Twin arcs share both tips: a hand-engraved crescent, not a full moon.
        ring(p,axis,up,r*.73,c,Math.PI*.28,Math.PI*1.72,35);
        const h=r*.42,tipX=r*.73*Math.cos(Math.PI*.28),tipY=r*.73*Math.sin(Math.PI*.28);
        const tipA=Math.atan2(tipY,tipX-h);
        ring(p.clone().add(vec(h,0,0)),axis,up,Math.hypot(tipX-h,tipY),c,tipA,2*Math.PI-tipA,32);
      }
      for(let k=0;k<=i;k++){const xx=x+(k-i/2)*(small?.09:.22);
        stroke(vec(xx,1.25,z),vec(xx,small?1.6:1.91,z),c);}
      if(!small){
        for(let k=0;k<13;k++) {
          const xx=gate.center.x+side*(6.6+k*1.11);
          stroke(vec(xx,.18,z),vec(xx,k%3===0?1.16:.63,z),'#907960');
          stroke(vec(xx,7.73,z),vec(xx,k%3===0?6.7:7.27,z),'#c2a378');
        }
        for(const yy of [.22,7.7])stroke(vec(x+side*1.4,yy,z),vec(gate.center.x+side*22.5,yy,z),'#936e5f');
      }
    }
  }
  // The differential visibly transmits WEST -> EAST -> NORTH. These signal
  // threads live overhead; none looks like a jumpable rail over the void.
  for(const [coords,c] of [
    [[[-10.5,7.9,-62],[-10.5,10.3,-62],[10.5,10.3,-62],[10.5,8.9,-55.5]],gold],
    [[[10.5,8.6,-64],[10.5,11.6,-65],[1.5,11.6,-74],[1.5,8.7,-74]],moon]
  ] as [number[][],string][]) {
    for(let i=1;i<coords.length;i++){
      const a=coords[i-1],b=coords[i];stroke(vec(a[0],a[1],a[2]),vec(b[0],b[1],b[2]),c);
    }
  }
  // A single solid-line draw, plus a faint field of points, keeps the orrery inexpensive.
  const lines=new THREE.BufferGeometry();lines.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  lines.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.add(new THREE.LineSegments(lines,new THREE.LineBasicMaterial({vertexColors:true,toneMapped:false})));
  let seed=317;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const stars:number[]=[];for(let i=0;i<400;i++)stars.push((rand()-.5)*230,17+rand()*57,20-rand()*326);
  const starGeo=new THREE.BufferGeometry();starGeo.setAttribute('position',new THREE.Float32BufferAttribute(stars,3));
  g.add(new THREE.Points(starGeo,new THREE.PointsMaterial({size:.15,color:'#d1e4c9',depthWrite:false,toneMapped:false})));

  // Observatory plates: local canvas lettering, no fonts/URLs/assets to fetch.
  if(typeof document==='undefined')return;
  function plate(x:number,d:number,y:number,w:number,n:string,title:string,caption:string,c:string,yaw=0) {
    const can=document.createElement('canvas');can.width=960;can.height=258;
    const ctx=can.getContext('2d');if(!ctx)return;
    const tex=localizedTexture(can,()=>{ctx.fillStyle='#101e26';ctx.fillRect(0,0,960,258);
    ctx.strokeStyle='#82694c';ctx.lineWidth=7;ctx.strokeRect(5,5,950,248);
    ctx.fillStyle=c;ctx.fillRect(30,28,8,198);ctx.fillRect(62,170,835,2);
    ctx.font='bold 28px monospace';ctx.fillText(wt(n),61,61,815);
    ctx.fillStyle=bone;ctx.font='bold 65px "Microsoft YaHei",sans-serif';ctx.fillText(wt(title),57,142,849);
    ctx.fillStyle='#c8e6db';ctx.font='32px "Microsoft YaHei",sans-serif';ctx.fillText(wt(caption),62,222,845);
    });tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
    const mat=new THREE.MeshBasicMaterial({map:tex,toneMapped:false});
    mat.addEventListener('dispose',()=>tex.dispose());
    const panel=new THREE.Mesh(new THREE.PlaneGeometry(w,w*258/960),mat);
    panel.position.set(x,y,-d);panel.rotation.y=yaw;panel.name='Archive plate / '+n;g.add(panel);
  }
  plate(-3.1,10.9,4.8,7.5,'01 | 操作','金桥直走，到白台左转','右键切换相位。只有和你同色的桥是实体。',gold);
  plate(-10.4,29.9,3.8,6.7,'机关 ① | 左侧白台','右键切蓝，靠近蓝环','触发后往右回中央，穿过正前方第一扇门。',moon);
  plate(0,46.8,5.15,11.1,'02 | 中央分岔','先左室②，再右室③','先切蓝走左桥；左室白台切金，靠近金环。',patina);
  plate(-10.5,65.7,3.25,7.3,'机关 ② | 左室','切金，靠近金环','回程：切蓝、转身过蓝桥。回到岔口走右路。',gold);
  plate(10.5,65.9,3.25,5.85,'机关 ③ | 右室','右键切蓝，靠近蓝环','蓝环熄灭后，走左边白坡回中央。无需切回金色。',moon);
  plate(5.9,5.4,65.1,3.45,'EXIT | 永久开放','白坡出口','走上白坡，落到中央白道。',patina,Math.PI/2);
  plate(-3.5,3.55,63.95,5.6,'02 | 回到中央','面向远处大门前进','若右室蓝环仍亮，先返回右室，切蓝再靠近。',patina,Math.PI/2);
  plate(0,85.6,4.65,8,'03 | 断桥','切蓝起跳，落地后右转','到中央白台切金，沿金桥向右走。',moon);
  plate(13.9,108.78,3.45,5.8,'机关 ④ | 右侧白台','切蓝，靠近蓝环','切金 → 走回左侧白台 → 切蓝向前过门。',moon);
  plate(0,132.5,4.65,8.2,'04 | 两道滤墙','蓝桥用蓝，金桥用金','在中间的白台切金，再穿过蓝墙。',patina);
  plate(6.8,170.45,3.6,5.8,'机关 ⑤ | 右侧白台','切金，靠近金环','回中央白道，穿过已经打开的门。',gold);
  plate(0,186.6,4.65,8.5,'05 | 终点跳跃','蓝台起跳，空中切金','落在金台上，直走穿过终点。',gold);
}

export const PUZZLE_MAP:GameMap={
  get difficulty(){return wt('解谜');},accent:'#87ccbe',get description(){return wt('依编号触发五个机关：右键切到同色、靠近光环。白台可换色；③右室有常开白坡直返中央。');},
  level:{id:'puzzle',get name(){return wt('月蚀档案馆');},spawn:point(0,0),spawnPhase:A,fallY:-14,
    colliders:floors,boostPads:[],checkpoints,reachabilityLinks:links,
    sectors:[{id:1,get name(){return wt('授时庭');},startZ:8,endZ:-38},{id:2,get name(){return wt('双臂差分机');},startZ:-38,endZ:-78},
      {id:3,get name(){return wt('折光回廊');},startZ:-78,endZ:-125},{id:4,get name(){return wt('反相校验');},startZ:-125,endZ:-178},
      {id:5,get name(){return wt('日冕');},startZ:-178,endZ:-229}],
    goal:{center:point(0,221,2),halfExtents:{x:6.8,y:2.2,z:1.15},sector:5}},
  pickups:[point(2.3,4,.8),point(-5.4,26,.8),point(-5.8,43,.8),point(-9,59.5,.8),
    point(0,82,.8),point(0,101,.8),point(0,148,.8),point(0,182.5,.8),point(1,216,.8)],
  hazards,switches,decorate
};
