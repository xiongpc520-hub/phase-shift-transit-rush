import * as THREE from 'three';
import type {LevelData} from '../engine/types';
/** One static draw call per route. Scenic backdrops are outside the playable footprint. */
export function buildStationLandmarks(level:LevelData):THREE.Mesh{
 const positions:number[]=[],colors:number[]=[];type P=[number,number,number];type V=[number,number];
 const c=new THREE.Color(), ink=(v:string)=>c.set(v);
 function tri(a:P,b:P,d:P,h:string){positions.push(...a,...b,...d);ink(h);for(let i=0;i<3;i++)colors.push(c.r,c.g,c.b);}
 function poly(v:P[],h:string){for(let i=1;i<v.length-1;i++)tri(v[0],v[i],v[i+1],h);}
 const theme=level.id==='city'?['#263c49','#3e5c67','#98c7be']:level.id==='puzzle'?['#282c40','#565565','#c8ae83']:level.id==='extreme'?['#302735','#54404d','#c18580']:['#384050','#545365','#cea371'];
 let distance=Math.max(100,Math.abs(level.goal.center.z-level.spawn.z));const far=Math.max(105,distance*.35);
 for(const side of [-1,1]){
  for(let k=0;k<3;k++){
   const along=distance*(.17+k*.355)+(side<0?-13:9);const floor=level.spawn.y+(level.goal.center.y-level.spawn.y)*Math.min(1,along/distance);
   const at=level.id==='city'?56:level.id==='extreme'?42:48;
   const x=side*(at+(k%2)*9),z=-along,base=floor-12;const rise=23+((k+1)*(side<0?5:3)%9);
   const p=(a:V):P=>[x+a[0],base+a[1],z];const fill=(v:V[],h:string)=>poly(v.map(p),h);
   const line=(a:V,b:V,w:number,h:string)=>{const dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy)||1,ox=-dy/n*w,oy=dx/n*w;fill([[a[0]+ox,a[1]+oy],[b[0]+ox,b[1]+oy],[b[0]-ox,b[1]-oy],[a[0]-ox,a[1]-oy]],h);};
   const hoop=(cx:number,cy:number,r:number,rx:number,start:number,end:number,w:number,h:string)=>{let prev:V=[cx+rx*Math.cos(start),cy+r*Math.sin(start)];for(let i=1;i<=30;i++){const t=start+(end-start)*i/30;const next:V=[cx+rx*Math.cos(t),cy+r*Math.sin(t)];line(prev,next,w,h);prev=next;}};
   if(level.id==='city'){// dock gantry: hollow truss, cab, two warm working lamps.
    const h=rise+5,arm=side*-12;
    line([-3,0],[-2,h],.43,theme[0]);line([3,0],[2,h],.43,theme[0]);
    for(let t=2;t<h-3;t+=3.6)line([-2,t],[2,t+3.2],.16,theme[1]);
    fill([[-3,h-1],[arm,h+2],[arm,h+3],[3,h+1]],theme[1]);line([0,h+5],[arm,h+3],.13,theme[2]);
    line([arm,h+2],[arm,h-5],.07,theme[1]);line([arm-.65,h-5],[arm+.65,h-5],.15,theme[2]);fill([[-2,h],[2,h],[2,h+3],[-2,h+3]],theme[1]);
   }else if(level.id==='puzzle'){
    line([0,0],[0,rise],.4,theme[0]);hoop(0,rise,6.5,6.5,.35,6,.26,theme[1]);hoop(0,rise,4.5,4.5,0,Math.PI*1.65,.11,theme[2]);line([-6,rise-3],[7,rise+3.5],.19,theme[2]);line([-2,0],[2,0],.6,theme[1]);
   }else if(level.id==='extreme'){
    fill([[-7,0],[1,rise+4],[1.5,0]],theme[0]);fill([[1,rise+4],[4,.5],[1.5,0]],theme[1]);line([-.6,rise-2],[1,rise+4],.09,theme[2]);fill([[3,0],[9,rise*.78],[7,0]],theme[0]);
   }else{
    line([0,0],[0,rise+5],.42,theme[0]);line([0,rise+1],[1.8,rise+6],.13,theme[2]);line([-5,rise-2],[5,rise+1],.28,theme[1]);line([-4,rise-2.5],[4,rise],.16,theme[2]);line([-5,0],[0,rise-8],.10,theme[1]);
   }
  }
 }
 // A distant rail stroke anchors the skyline to the horizon without suggesting a playable platform.
 if(level.id==='phase-shift/relay-01'){const zz=-(distance+far);poly([[-125,-25,zz],[120,-30,zz],[120,-29.5,zz],[-125,-24.5,zz]],theme[1]);}
 const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geom.computeBoundingSphere();
 const mesh=new THREE.Mesh(geom,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));mesh.name='Transit Authority / route silhouette';return mesh;
}