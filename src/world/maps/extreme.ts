import {localizedTexture} from '../localizedTexture';
import {wt} from '../worldText';
import * as THREE from 'three';
import { LAYER_AMBER as A, LAYER_INDIGO as I, LAYER_STATIC as S, RUN_SPEED } from '../../config/constants';
import type { ActivePhase, BoxCollider, Checkpoint, PhaseLayer, ReachabilityLink, Vec3 } from '../../engine/types';
import type { GameMap } from '../mapTypes';

// Station survey: d is forward chainage in metres; y is the WALKABLE surface, not its center.
const v = (x:number,y:number,z:number):Vec3 => ({x,y,z});
type Pin = readonly [id:string, sector:number, layer:PhaseLayer, x:number, d:number, y:number, width:number, length:number];
const survey:readonly Pin[] = [
  ['dock',1,S,0,0,0,5,6.8],
  ['vesper',1,I,3,7.25,.35,1.80,2.05],
  ['umbra',1,A,-.3,13.15,.82,1.58,1.88],
  ['nox',1,I,-3.95,19.05,1.19,1.50,1.90],
  ['lock-1',2,S,-3,26.45,1.45,4.4,5.2],
  ['source',2,A,-3,33.95,1.62,1.48,2.00],
  ['receiver',2,A,-3,41.85,1.62,1.40,2.15],
  ['redshift',2,I,.25,48.40,2.00,1.65,2.00],
  ['lock-2',3,S,1.10,55.85,2.40,4.70,5.20],
  ['zenith',3,I,5.95,60.50,3.15,1.62,1.82],
  ['occult',3,A,2.12,65.85,3.93,1.48,1.78],
  ['penumbra',3,I,-3.30,69.78,4.55,1.47,1.80],
  ['apogee',3,A,-6.13,75.90,5.14,1.42,1.85],
  ['lock-3',4,S,-4,87.20,5.65,4.80,13.60],
  ['wall-catch',4,I,-4.05,108.98,13.15,3.30,4.44],
  ['lock-4',5,S,-4.05,113.50,13.15,4.40,4.60],
  ['needle',5,I,-1.76,120.12,13.55,1.46,1.82],
  ['umbilical',5,A,2.40,125.74,14.03,1.42,1.85],
  ['corona',5,A,2.40,133.64,14.03,1.30,1.84],
  ['perigee',5,I,-.45,140.02,14.51,1.44,1.86],
  ['observatory',5,S,-3.15,147.07,14.75,4.60,6.20]
];
const colliders:BoxCollider[] = survey.map(([id,sector,layer,x,d,y,w,l])=>({
  id:'ecl/'+id,kind:'box',sector,layer,center:v(x,y-.6,-d),halfExtents:v(w/2,.6,l/2),yaw:0
}));
function shutter(id:string,sector:number,layer:ActivePhase,x:number,d:number,y:number){
  colliders.push({kind:'box',id:'ecl/'+id,sector,layer,isBarrier:true,yaw:0,
    center:v(x,y+1.5,-d),halfExtents:v(4.2,4.1,.43)});
}
shutter('umbra-veil',2,A,-3,38.12,1.62);
shutter('gold-knife',5,A,2.40,128.72,14.03);
shutter('blue-knife',5,I,2.40,131.97,14.03);
colliders.push({id:'ecl/magnetic-spine',kind:'box',sector:4,layer:A,wallRunnable:true,yaw:0,
  center:v(-5.21,9,-99.18),halfExtents:v(.55,11,10.38)});

function check(id:string,sector:number,x:number,d:number,y:number,phase:ActivePhase):Checkpoint{
  return {id:'ecl/'+id,sector,phase,yaw:0,center:v(x,y+.65,-d),halfExtents:v(1.85,.85,1.42),respawn:v(x,y,-d)};
}
const checkpoints=[
  check('CP1',2,-3,26.45,1.45,A),check('CP2',3,1.10,55.85,2.40,I),
  check('CP3',4,-4,84.10,5.65,A),check('CP4',5,-4.05,113.50,13.15,I)
];
const links:ReachabilityLink[]=[];
for(let k=1;k<survey.length;k++){
  const [id,, ,x,d,y,w,l]=survey[k], [, , ,px,pd,py,pw,pl]=survey[k-1];
  if(id==='wall-catch'){
    links.push({id:'magnetic ascent',kind:'wallrun',from:v(-4.02,py,-89.75),to:v(-4.02,y,-107.55),speed:13.5,
      note:'Jump beside the amber wall on the double tick. At the silver tail mark turn indigo to catch the upper deck.'});
    continue;
  }
  if(id==='lock-4'){links.push({id:'transfer',kind:'walk',from:v(x,y,-110.1),to:v(x,y,-113.5),speed:RUN_SPEED});continue;}
  const dx=x-px,dz=d-pd,dist=Math.hypot(dx,dz);
  const trim=(width:number,length:number)=>Math.min((width/2-.14)*dist/(Math.abs(dx)||1e-8),(length/2-.14)*dist/(Math.abs(dz)||1e-8),dist*.43);
  const from=trim(pw,pl),to=trim(w,l);
  links.push({id:'jump/'+id,kind:'jump',from:v(px+dx*from/dist,py,-(pd+dz*from/dist)),
    to:v(x-dx*to/dist,y,-(d-dz*to/dist)),speed:RUN_SPEED});
}
type Sign = readonly [x:number,y:number,d:number,index:string,title:string,hint:string];
const signs:readonly Sign[]=[
  [-4.3,2.5,7.3,'01 / PENUMBRA','半影跳针','不必冲刺 · 对准蓝台起跳，落地按 S 收速'],
  [1.3,3.43,29.35,'02 / SPECTROMETER','穿过金幕','金台起跳 → 右键切蓝穿金幕 → 再切金落脚'],
  [-3.4,4.47,58.45,'03 / PARALLAX','折返攀升','先看右边蓝台，落稳收速，再折返向左上方'],
  [1.1,7.4,87.65,'04 / LUNAR LIFT','磁壁升轨','贴左金壁，脚下双线起跳；墙上白标切蓝'],
  [-8.4,15.75,115.4,'05 / TOTALITY','日全食','空中切蓝穿金闸，再切金穿蓝闸并落脚']
];
// Inscriptions are emissive vertical glass, never horizontal fake platforms.
// Dispose the atlas with its materials; generic SceneBuilder owns geometries/materials.
function placards(root:THREE.Group){
  if(typeof document==='undefined')return;
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=5*248;
  const ctx=canvas.getContext('2d');if(!ctx)return;
  const atlas=localizedTexture(canvas,()=>{signs.forEach((s,i)=>{
    const y=i*248;ctx.fillStyle='#11131f';ctx.fillRect(0,y,1024,244);
    ctx.fillStyle='#ffae75';ctx.fillRect(0,y,12,244);ctx.fillRect(32,y+19,78,5);
    ctx.fillStyle='#ffa98a';ctx.font='bold 31px monospace';ctx.fillText(wt('ECLIPTIC SURVEY')+'  //  '+wt(s[3]),34,y+62);
    ctx.fillStyle='#fff0da';ctx.font='bold 70px "Microsoft YaHei",sans-serif';ctx.fillText(wt(s[4]),32,y+139,951);
    ctx.fillStyle='#dce8fa';ctx.font='38px "Microsoft YaHei",sans-serif';ctx.fillText(wt(s[5]),34,y+207,950);
  });
  });atlas.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.MeshBasicMaterial({map:atlas,toneMapped:false});material.addEventListener('dispose',()=>atlas.dispose());
  signs.forEach(([x,y,d],i)=>{
    const geo=new THREE.PlaneGeometry(4.45,1.08);const uv=geo.getAttribute('uv');
    for(let n=0;n<uv.count;n++)uv.setY(n,(5-i-1+uv.getY(n))/5);
    const face=new THREE.Mesh(geo,material);face.position.set(x,y,-d);face.rotation.y=-Math.sign(x)*.16;root.add(face);
  });
}
function decorate(root:THREE.Group){
  const decor=new THREE.Group();decor.name='ECLIPTIC SURVEY / orbital observatory';root.add(decor);
  // Black solar disc at infinity, hot inner rim, sparse corona. No point lights or assets.
  const core=new THREE.Mesh(new THREE.CircleGeometry(15.5,96),new THREE.MeshBasicMaterial({color:'#180d21',fog:false}));
  core.position.set(6,20,-194);decor.add(core);
  const corona=(inner:number,outer:number,color:string,alpha:number,z:number)=>{
    const mesh=new THREE.Mesh(new THREE.RingGeometry(inner,outer,120),
      new THREE.MeshBasicMaterial({color,transparent:true,opacity:alpha,depthWrite:false,fog:false}));
    mesh.position.set(6,20,z);decor.add(mesh);
  };
  corona(15.08,15.59,'#fff3b4',1,-193.9);corona(15.56,16.22,'#ff975e',.91,-193.96);
  corona(16.1,17,'#f86b5f',.48,-194.06);corona(17,19.5,'#d2548a',.16,-194.08);
  const xyz:number[]=[],rgb:number[]=[];
  type P=readonly [number,number,number];
  const line=(a:P,b:P,c:THREE.Color)=>{xyz.push(...a,...b);rgb.push(c.r,c.g,c.b,c.r,c.g,c.b);};
  const ink=new THREE.Color('#89496c'),copper=new THREE.Color('#fc936e'),lilac=new THREE.Color('#a383c1'),silver=new THREE.Color('#ffc8a0');
  // Paint on the actual static runway. The near pair marks the wall-run takeoff;
  // the high vertical chevrons mark where to dematerialize the wall for the catch.
  for(const d of [89.53,89.90])line([-4.55,5.677,-d],[-3.45,5.677,-d],silver);
  for(const d of [104.38,104.82]){
    line([-4.635,12.45,-d+.37],[-4.635,13.55,-d],silver);
    line([-4.635,13.55,-d],[-4.635,14.65,-d+.37],silver);
  }
  // Quiet refuge = three mint ticks; danger = the original amber/indigo geometry.
  // Mark only neutral checkpoint floors: outlined phase-off needles must remain ghosts.
  const refuge=new THREE.Color('#84e6d2');
  for(const cp of checkpoints){
    const {x,y,z}=cp.respawn;
    for(const side of [-1,1])for(let k=0;k<3;k++){
      const xx=x+side*(1.36+k*.18);
      line([xx,y+.030,z+.85],[xx,y+.030,z+.47],refuge);
    }
    for(const side of [-1,1])line([x+.32*side,y+.032,z-.02],[x,y+.032,z-.48],silver);
  }
  // Survey hoops: every strand is a wire, overhead/side/below the running envelope.
  for(let h=0;h<5;h++){
    const d=14+h*30,rad=17+h%2*2,cy=2+h*.53;
    const point=(a:number,r:number,back:number):P=>[r*Math.cos(a),cy+r*Math.sin(a),-d+back+1.75*Math.cos(a+.37*h)];
    for(let j=0;j<72;j++){
      const a=j*Math.PI/36,b=(j+1)*Math.PI/36;
      line(point(a,rad,0),point(b,rad,0),j%9<3?copper:ink);
      line(point(a,rad+1.06,-.85),point(b,rad+1.06,-.85),ink);
      if(j%2===0)line(point(a,rad,0),point(b,rad+1.06,-.85),j%6===0?lilac:ink);
      if(j%6===0)line(point(a,rad,0),point(a,rad-.75,0),silver);
    }
  }
  for(let i=0;i<96;i++){
    const a=i*Math.PI*2/96,r=15.9+(i%3)*.45;
    const ray=(k:number):P=>[6+Math.cos(a)*k,20+Math.sin(a)*k,-193.8];
    line(ray(r),ray(r+(i%8===0?3.65:.75)),i%4===0?silver:ink);
  }
  // Long, lightless instrument tines BELOW the safe depth communicate true altitude.
  for(let j=0;j<44;j++){
    const x=(j%2===0?-1:1)*(12+(j*17%12)),d=j*3.89-4,y=-13-(j*7%18);
    line([x,y,-d],[x-1.4,y-22-(j%5),-d+1],ink);
    line([x,y,-d],[x-.19,y-2.6,-d+.13],lilac);
  }
  const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geom.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  decor.add(new THREE.LineSegments(geom,new THREE.LineBasicMaterial({vertexColors:true})));
  placards(decor);
}
export const EXTREME_MAP:GameMap={
  get difficulty(){return wt('究极');},accent:'#ff927b',get description(){return wt('黑日针塔：针尖折返、高空磁壁与连续双切。金台起跳，蓝过金幕，切回金色落脚。');},
  level:{
    id:'extreme',get name(){return wt('黑日针塔 · 日蚀仪');},spawn:v(0,0,0),spawnPhase:A,colliders,checkpoints,
    sectors:[
      {id:1,get name(){return wt('半影跳针');},startZ:3.4,endZ:-23.85},
      {id:2,get name(){return wt('频谱穿膜');},startZ:-23.85,endZ:-53.25},
      {id:3,get name(){return wt('视差折返');},startZ:-53.25,endZ:-80.4},
      {id:4,get name(){return wt('磁壁升轨');},startZ:-80.4,endZ:-111.2},
      {id:5,get name(){return wt('日全食');},startZ:-111.2,endZ:-150.17}
    ],
    goal:{sector:5,center:v(-3.15,15.6,-148.25),halfExtents:v(2.05,1.35,.95)},
    reachabilityLinks:links,fallY:-13,boostPads:[]
  },
  pickups:[v(-.25,.85,1.3),v(-3,2.30,-26.45),v(1.1,3.24,-55.85),v(-4,6.47,-84.1),
    v(-3.82,6.47,-90.25),v(-4.05,14.01,-113.5),v(-3.15,15.60,-146.35)],
  hazards:[{id:'ecl/survey-case',kind:'crate',center:v(-1.77,.54,1.66),halfExtents:v(.45,.54,.48),layer:S,hp:2,color:'#cb7859'}],switches:[],decorate
};
