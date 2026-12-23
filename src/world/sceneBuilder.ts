import {tr} from '../i18n';
import {wt} from './worldText';
import {localizedTexture} from './localizedTexture';
import {cinematicSet} from './cinematicSet';
import {ARCHIVE_SKY,SPIRE_SKY} from './stationAtmosphere';
import {buildStationLandmarks} from './stationLandmarks';
import {station} from '../ui/courseIdentity';
import * as THREE from 'three';
import { CAPSULE_RADIUS, COLOR_AMBER, COLOR_INDIGO_EDGE, LAYER_AMBER, LAYER_INDIGO, LAYER_STATIC,
  MIN_COLLIDER_THICKNESS, TRAIL_CAPACITY } from '../config/constants';
import type { ActivePhase, BoxCollider, Collider, GhostFrame, LevelData, PhaseLayer, Vec3 } from '../engine/types';
import { rampHeight } from './level1';
import { makeSurfaceMaterial, SKY_VERTEX, SKY_FRAGMENT, FACADE_VERTEX, FACADE_FRAGMENT } from './shaders';

type P=[number,number,number];
type Tint=readonly [number,number,number];
type Soup={p:number[]; n:number[]; e:number[]; panel:number[]};
type Ink={p:number[];c:number[]};
const soup=():Soup=>({p:[],n:[],e:[],panel:[]});
const ink=():Ink=>({p:[],c:[]});
const MINT='#8ffbd1', ICE='#b7eee8', AMBER=COLOR_AMBER, BLUE=COLOR_INDIGO_EDGE;
const faces=[[0,1,2,3],[4,7,6,5],[3,2,6,7],[1,0,4,5],[0,3,7,4],[2,1,5,6]];
const edges=[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
const quadTriangles=[0,1,2,0,2,3];
const xyz=(x:number,y:number,z:number):P=>[x,y,z];
function octet(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number):P[]{
  return [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]];
}
function corners(c:Collider):P[]{
  if(c.kind==='ramp'){
    const pts=octet(c.minX,c.maxX,c.baseY-MIN_COLLIDER_THICKNESS,c.topY,c.minZ,c.maxZ);
    for(let i=4;i<8;i++)pts[i][1]=rampHeight(c,pts[i][0],pts[i][2]);
    return pts;
  }
  const h=c.halfExtents,p=c.center,cos=Math.cos(c.yaw),sin=Math.sin(c.yaw);
  return octet(-h.x,h.x,-h.y,h.y,-h.z,h.z).map(([x,y,z])=>[p.x+cos*x+sin*z,p.y+y,p.z-sin*x+cos*z]);
}
function appendSolid(s:Soup,pts:P[]):void{
  for(const face of faces){
    const a=pts[face[0]],b=pts[face[1]],c=pts[face[2]];
    const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const len=Math.hypot(...n)||1;
    const d=pts[face[3]],su=Math.hypot(...u),sv=Math.hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2]);
    const uv=[[0,0],[su,0],[su,sv],[0,sv]];
    for(const j of quadTriangles){s.p.push(...pts[face[j]]);s.n.push(n[0]/len,n[1]/len,n[2]/len);s.panel.push(...uv[j],su,sv);}
  }
  for(const [a,b] of edges)s.e.push(...pts[a],...pts[b]);
}
function geom(positions:number[], normals?:number[], colors?:number[]):THREE.BufferGeometry{
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  if(normals)g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  if(colors)g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeBoundingSphere();return g;
}
function quad(out:Ink,pts:P[],rgb:Tint){
  for(const j of quadTriangles){out.p.push(...pts[j]);out.c.push(...rgb);}
}
function tint(css:string,amount=1):Tint{
  const c=new THREE.Color(css).multiplyScalar(amount);
  return [c.r,c.g,c.b];
}
function paintBox(out:Ink,l:number,r:number,b:number,t:number,z0:number,z1:number,css:string,brightness=1){
  const p=octet(l,r,b,t,z0,z1),faceShade=[.40,1.0,.83,.58,.63,.77];
  for(let i=0;i<faces.length;i++)quad(out,faces[i].map(j=>p[j]),tint(css,brightness*faceShade[i]));
}
// Oriented box sections for structural bracing, lattice masts and solar collectors.
function beam(out:Ink,a:P,b:P,w:number,t:number,color:string,energy=1):void{
  const dir=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),len=dir.length();if(len<.001)return;
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.multiplyScalar(1/len));
  const p=octet(-w/2,w/2,0,len,-t/2,t/2).map(([x,y,z])=>{
    const v=new THREE.Vector3(x,y,z).applyQuaternion(q);return xyz(v.x+a[0],v.y+a[1],v.z+a[2]);
  });
  const shades=[.55,1.,.82,.61,.70,.90];
  for(let i=0;i<faces.length;i++)quad(out,faces[i].map(j=>p[j]),tint(color,energy*shades[i]));
}
function markerMesh(out:Ink,options:THREE.MeshBasicMaterialParameters={}){
  return new THREE.Mesh(geom(out.p,undefined,out.c),new THREE.MeshBasicMaterial({
    vertexColors:true,side:THREE.DoubleSide,...options
  }));
}
function boxLocal(b:BoxCollider,x:number,z:number){
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw),dx=x-b.center.x,dz=z-b.center.z;
  return {x:c*dx-s*dz,z:s*dx+c*dz};
}
function driveSurface(level:LevelData,x:number,z:number):Collider|undefined{
  let pick:Collider|undefined,high=-Infinity;
  for(const b of level.colliders){
    if(b.kind==='ramp'){
      if(x<b.minX||x>b.maxX||z<b.minZ||z>b.maxZ)continue;
    }else{
      if(b.isBarrier||b.wallRunnable||b.id.includes('/frame-'))continue;
      const p=boxLocal(b,x,z);
      if(Math.abs(p.x)>b.halfExtents.x||Math.abs(p.z)>b.halfExtents.z)continue;
    }
    const y=topAt(b,x,z);
    if(y>high){high=y;pick=b;}
  }
  return pick;
}
const topAt=(c:Collider,x:number,z:number)=>c.kind==='ramp'?rampHeight(c,x,z):c.center.y+c.halfExtents.y;

interface Sign {d:number;x:number;y:number;width:number;code:string;title:string;caption:string;color:string}
type TrackSegment={mesh:THREE.Mesh; layer:PhaseLayer;barrier:boolean;edge:THREE.LineSegments};
type PhaseInk={material:THREE.MeshBasicMaterial;layer:PhaseLayer;alpha:number};
const signs:Sign[]=[
  {d:16,x:-10.5,y:3.3,width:6.7,code:'01 / SLIPWAY',title:'起跑滑道',caption:'按住 C 滑下 22° 长坡',color:MINT},
  {d:85,x:9.3,y:3.0,width:5.6,code:'02 / RELAY',title:'空中切相',caption:'空格起跳 · 右键换靛蓝',color:BLUE},
  {d:130,x:-9.4,y:3.1,width:5.7,code:'02 / TRANSFER',title:'先琥珀，再靛蓝',caption:'白台换琥珀 · 前方横墙换蓝',color:AMBER},
  {d:175,x:-8.9,y:4.05,width:5.8,code:'03 A / WALLRUN',title:'贴左 · 琥珀',caption:'沿亮线起跳 · 靠墙保速',color:AMBER},
  {d:215,x:9.4,y:3.3,width:5.6,code:'03 B / WALLRUN',title:'贴右 · 靛蓝',caption:'换到对侧 · 蓝墙起跳',color:BLUE},
  {d:281,x:0,y:5.25,width:8.4,code:'04 / JUNCTION',title:'左：稳线    右：捷径',caption:'低路阶梯与双闸  /  高路连续蹬墙',color:MINT},
  {d:320,x:-34.6,y:3.3,width:5.2,code:'04 L / SERVICE',title:'低路 · 双闸',caption:'保持在宽台 · 两次换色',color:ICE},
  {d:315,x:13.7,y:3.4,width:5.3,code:'04 R / EXPRESS',title:'右墙 → 左墙',caption:'琥珀 → 靛蓝 · 保住动量',color:AMBER},
  {d:421,x:9.6,y:3.35,width:6.1,code:'05 / SLUICE',title:'滑入交替闸阵',caption:'穿琥珀闸用靛蓝 · 反之亦然',color:BLUE},
  {d:515,x:-10.2,y:3.65,width:6.3,code:'06 / LAUNCH',title:'终极发射',caption:'琥珀踏板 → 空格跃出',color:AMBER},
  {d:544,x:10.1,y:3.45,width:6.5,code:'06 / DOUBLE SHIFT',title:'空中：靛蓝 → 琥珀',caption:'第一道琥珀闸 · 第二道靛蓝闸',color:BLUE}
];

export class SceneBuilder {
  private readonly root=new THREE.Group();
  private readonly trackSegments:TrackSegment[]=[];
  private readonly surfaces=new Map<string,THREE.ShaderMaterial>();
  private readonly contours=new Map<PhaseLayer,THREE.LineBasicMaterial>();
  private readonly phaseInks:PhaseInk[]=[];
  private traffic:THREE.InstancedMesh|null=null;
  private readonly travelMatrix=new THREE.Matrix4();
  private readonly textures=new Set<THREE.Texture>();
  private readonly gateMats:THREE.ShaderMaterial[]=[];
  private readonly boostLights:THREE.MeshBasicMaterial[]=[];
  private readonly goalRings:THREE.Object3D[]=[];
  private readonly ghost=new THREE.Group();
  private readonly ghostFill=new THREE.ShaderMaterial({
    uniforms:{uColor:{value:new THREE.Color(BLUE)}},transparent:true,depthWrite:false,
    vertexShader:`varying vec3 vN; varying vec3 vV;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-mv.xyz;gl_Position=projectionMatrix*mv; }`,
    fragmentShader:`uniform vec3 uColor;varying vec3 vN;varying vec3 vV;
      void main(){float rim=pow(1.-abs(dot(normalize(vN),normalize(vV))),2.);gl_FragColor=vec4(uColor*(1.0+rim),.07+.55*rim);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`
  });
  private readonly ghostBand=new THREE.LineBasicMaterial({color:BLUE,transparent:true,opacity:.75,depthWrite:false});
  private readonly debug=new THREE.Group();
  private readonly tracePos=new THREE.BufferAttribute(new Float32Array(TRAIL_CAPACITY*3),3).setUsage(THREE.DynamicDrawUsage);
  private readonly traceColor=new THREE.BufferAttribute(new Float32Array(TRAIL_CAPACITY*3),3).setUsage(THREE.DynamicDrawUsage);
  private readonly deathPos=new THREE.BufferAttribute(new Float32Array(512*3),3).setUsage(THREE.DynamicDrawUsage);
  private readonly traceGeo=new THREE.BufferGeometry();
  private readonly deathGeo=new THREE.BufferGeometry();
  private readonly palette=[new THREE.Color('#478fff'),new THREE.Color('#ffe172'),new THREE.Color('#ff3f37')];
  private readonly tone=new THREE.Color();
  private disposed=false;
  private active:ActivePhase=LAYER_AMBER;
  constructor(scene:THREE.Scene,level:LevelData){
    this.root.name='PHASE SHIFT / skyline relay';scene.add(this.root);
    const sky=new THREE.Mesh(new THREE.SphereGeometry(1,38,22),new THREE.ShaderMaterial({
      name:'Relay / stratosphere',vertexShader:SKY_VERTEX,fragmentShader:level.id==='puzzle'?ARCHIVE_SKY:level.id==='extreme'?SPIRE_SKY:SKY_FRAGMENT,side:THREE.BackSide,depthWrite:false,depthTest:false
    }));
    sky.frustumCulled=false; sky.renderOrder=-100; this.root.add(sky);
    this.buildTrack(level); if(level.id==='phase-shift/relay-01'){this.buildArchitecture(level);this.buildRoadPaint(level);this.buildWayfinding(level);}
    this.root.add(buildStationLandmarks(level),cinematicSet(level));this.buildTriggers(level);this.buildGhostAndDebug();
    this.syncPhaseVisuals(level.spawnPhase);this.updateAnimatedProps(0);
  }
  private buildTrack(level:LevelData){
    const batches=new Map<string,{layer:PhaseLayer;barrier:boolean;facade:boolean;buffer:Soup}>();
    const district=level.id==='city'?1:level.id==='puzzle'?2:level.id==='extreme'?3:0;
    for(const b of level.colliders){
      const barrier=b.kind==='box' && !!b.isBarrier;
      const facade=district===1&&b.layer===LAYER_STATIC&&b.kind==='box'&&b.halfExtents.y>1.5;
      const key=[b.sector,b.layer,Number(barrier),Number(facade)].join('/');
      let entry=batches.get(key);if(!entry){entry={layer:b.layer,barrier,facade,buffer:soup()};batches.set(key,entry);}
      appendSolid(entry.buffer,corners(b));
    }
    for(const [k,{layer,barrier,facade,buffer}] of batches){
      const key=layer+'/'+Number(barrier)+'/'+Number(facade);let mat=this.surfaces.get(key);
      if(!mat){mat=makeSurfaceMaterial(layer,barrier,district,facade);this.surfaces.set(key,mat);}
      let lineMat=this.contours.get(layer);
      if(!lineMat){
        const css=layer===LAYER_STATIC?'#c0d6d6':layer===LAYER_AMBER?'#ffbd58':BLUE;
        lineMat=new THREE.LineBasicMaterial({color:new THREE.Color(css).multiplyScalar(layer===LAYER_STATIC?.87:1.65),
          transparent:true,opacity:.8,depthWrite:false});
        this.contours.set(layer,lineMat);
      }
      const surface=geom(buffer.p,buffer.n);surface.setAttribute('aPanel',new THREE.Float32BufferAttribute(buffer.panel,4));
      const mesh=new THREE.Mesh(surface,mat),edge=new THREE.LineSegments(geom(buffer.e),lineMat);
      mesh.name='Track / '+k;edge.name='Contour / '+k;edge.renderOrder=5;
      this.root.add(mesh,edge);this.trackSegments.push({mesh,layer,barrier,edge});
    }
  }
  private buildArchitecture(level:LevelData){
    const structure=ink(),facades=ink(),light=ink();
    let seed=0x49727;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const elevation=(d:number)=>{const b=driveSurface(level,0,-d)??driveSurface(level,-24,-d);return b?topAt(b,0,-d):d>545?-34:d>455?-20:-10.5;};
    // Recessed bridge trusses are strictly beneath walkable solids. Open voids
    // remain unambiguously open; scenery has no collision or route influence.
    for(const b of level.colliders){
      if(b.kind!=='box'||b.layer!==LAYER_STATIC||b.wallRunnable||b.isBarrier||b.id.includes('/frame-')||b.halfExtents.z<5)continue;
      const x=b.center.x,y=b.center.y-b.halfExtents.y,n=Math.max(1,Math.floor(b.halfExtents.z/7.8));
      for(let i=0;i<n;i++){
        const z=b.center.z-b.halfExtents.z+(i+.5)*2*b.halfExtents.z/n,w=Math.min(b.halfExtents.x*.77,6);
        paintBox(structure,x-w,x+w,y-.55,y,z-.42,z+.42,'#6f7884');
        beam(structure,[x-w,y-.34,z],[x-.8,y-3.9,z],.43,.58,'#48556a');
        beam(structure,[x+w,y-.34,z],[x+.8,y-3.9,z],.43,.58,'#48556a');
        paintBox(structure,x-.98,x+.98,y-5.6,y-3.7,z-.40,z+.40,'#485568');
        paintBox(light,x-.99,x+.99,y-4.4,y-4.26,z+.39,z+.43,'#80c9c1',1.22);
      }
    }
    // Two receding layers of suspended islands. Tops and undersides are deliberately
    // separated from the cloud sea. Lit facades share one draw call, not one light/window.
    for(const side of [-1,1])for(let row=0;row<2;row++){
      let prev:P|null=null;
      for(let d=-52;d<795;d+=row===0?36:46){
        const x=side*((row===0?61:105)+rand()*(row===0?30:80)),z=-d+rand()*13,deck=elevation(Math.max(0,d))-21+rand()*10;
        const w=5+rand()*5,l=5.5+rand()*7,h=10+rand()*(row===0?34:55);
        const palette=row===0?['#505a73','#5b637c','#626a7a']:['#73768a','#7d8094','#787b91'];
        const cl=palette[Math.floor(rand()*3)];
        paintBox(structure,x-w*1.23,x+w*1.23,deck-1.20,deck,z-l*1.16,z+l*1.16,'#49566b');
        paintBox(structure,x-w*.81,x+w*.81,deck-3.05,deck-1.2,z-l*.78,z+l*.78,'#445063');
        for(const s of [-1,1]){
          beam(structure,[x+s*w,deck-1.1,z],[x+s*w*.49,deck-7.1,z+1.1],.84,1.1,'#475269');
          paintBox(light,x+s*w-.10,x+s*w+.1,deck-2,deck-.1,z+l*1.14,z+l*1.17,'#dfac88');
        }
        paintBox(facades,x-w*.73,x+w*.73,deck,deck+h,z-l*.72,z+l*.72,cl);
        const cap=deck+h;
        paintBox(structure,x-w*.78,x+w*.78,cap-.48,cap+.35,z-l*.76,z+l*.76,'#778094');
        paintBox(facades,x-w*.54,x+w*.42,cap+.35,cap+3+rand()*5,z-l*.51,z+l*.45,cl);
        if(rand()>.48)beam(structure,[x,cap+3,z],[x,cap+11+rand()*7,z],.35,.4,'#9193aa');
        if(rand()>.29){
          const sx=x+side*w*1.05,sy=deck+h*(.28+rand()*.29);
          paintBox(facades,sx-w*.41,sx+w*.41,deck-2.5,sy,z-l*.43,z+l*.40,cl);
          paintBox(light,sx-w*.41,sx+w*.41,sy-.30,sy-.15,z+l*.405,z+l*.425,row?'#91adbb':'#c9ae9c');
        }
        if(prev && rand()>.55)beam(structure,prev,[x,deck-1,z],1.48,1.1,row?'#6f788f':'#546175');
        prev=[x,deck-1,z];
      }
    }
    // A suspended metro is kept entirely outside the playable corridor.
    for(const side of [-1,1]){
      const x=side*46,y=side<0?.7:6.2;
      for(const dx of [-.64,.64])paintBox(structure,x+dx-.14,x+dx+.14,y-.35,y,-765,80,'#626e81');
      for(let z=65;z> -752;z-=44){
        paintBox(structure,x-.96,x+.96,y-.77,y-.38,z-.17,z+.17,'#5d697d');
        beam(structure,[x,y-.5,z],[x+side*6,y-10,z+2],.31,.43,'#626a7e');
      }
    }
    const car=ink();
    paintBox(car,-.49,.49,.12,.79,-2.25,2.25,'#586977');
    paintBox(car,-.38,.38,.79,1.02,-1.85,1.6,'#a3a8a6');
    for(const s of [-1,1])paintBox(car,s*.49-.023,s*.49+.023,.43,.62,-1.99,1.76,'#aedbcb',1.35);
    paintBox(car,-.39,.39,.32,.43,-2.28,-2.24,'#ffb498',1.62);
    this.traffic=new THREE.InstancedMesh(geom(car.p,undefined,car.c),new THREE.MeshBasicMaterial({vertexColors:true}),12);
    this.traffic.name='Arcology / maglev service';this.traffic.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.traffic.frustumCulled=false;this.root.add(this.traffic);
    // District identities, kept off the centerline. Their asymmetry leaves a
    // clean forward sight line to each phase wall and every take-off lip.
    for(const [i,d] of [12,82,166,272,419,514,590].entries()){
      const y=elevation(d),z=-d,x=i===3?13.3:9.25,k=i===4?2:1;
      const accent=['#90e3cb','#f7bc78','#8fbdff','#b1dbcb','#99c5fa','#f5bf8f','#f4d68b'][i];
      for(const s of [-1,1])for(let j=0;j<k;j++){
        const zz=z-j*7.6,top=y+(s<0?7.2:5.6)+(i===6?2.:0.);
        beam(structure,[s*x,y-2.5,zz],[s*(x+1.15),top,zz-.42],.34,.53,'#586676');
        beam(structure,[s*(x+1.15),top,zz-.42],[s*(x-1.52),top+.8,zz-.9],.30,.47,'#9d9a9c');
        beam(light,[s*(x+.80),top+.10,zz-.15],[s*(x-1.36),top+.75,zz-.54],.065,.076,accent,1.55);
      }
    }
    // Three floating heliostats are landmarks at launch, at the fork and at
    // ejection. All ribs are batched flat geometry and stay outside the route.
    const heliostat=(cx:number,cy:number,cz:number,r:number,yaw:number,accent:string)=>{
      const p=(a:number,rad:number,back=0):P=>{
        const xx=Math.cos(a)*rad,yy=Math.sin(a)*rad;
        return [cx+xx*Math.cos(yaw)+yy*.085+back*Math.sin(yaw),cy+yy,cz-xx*Math.sin(yaw)+yy*.09+back*Math.cos(yaw)];
      };
      for(let i=0;i<54;i++){
        const a=i/54*Math.PI*2,b=(i+.94)/54*Math.PI*2;
        if(i%18!==0){
          quad(structure,[p(a,r*.865,.24),p(a,r,.24),p(b,r,.24),p(b,r*.865,.24)],tint(i%7<2?'#afb1a8':'#708398'));
          quad(structure,[p(a,r,-.45),p(b,r,-.45),p(b,r,.24),p(a,r,.24)],tint('#536277'));
          if(i%6!==0)quad(light,[p(a,r*.94,.32),p(a,r*.960,.32),p(b,r*.960,.32),p(b,r*.94,.32)],tint(accent,1.65));
          if(i%3===0)beam(structure,p(a,r*.82,-.30),p(a,r*1.01,-.32),.19,.26,'#748196');
        }
        if(i%18===5)beam(structure,p(a,r*.42,-.5),p(a,r*.872,-.5),.36,.50,'#616e80');
      }
      beam(structure,[cx-1.1,cy-r*.91,cz],[cx-4.6,cy-r-7.5,cz+.8],1.,1.2,'#4f5e70');
      beam(structure,[cx+1.1,cy-r*.91,cz],[cx+4.6,cy-r-7.5,cz-.8],1.,1.2,'#4f5e70');
    };
    heliostat(25,9,-63,11.5,-.35,'#ffb779');
    heliostat(-48,3,-325,12.8,.55,'#b0ddd6');
    heliostat(28,-12,-566,14.1,-.54,'#ffcea0');
    const hardware=markerMesh(structure,{side:THREE.DoubleSide}),diodes=markerMesh(light,{side:THREE.DoubleSide});
    hardware.name='Arcology / gantries, foundries and collectors';diodes.name='Arcology / circuit diodes';
    const city=new THREE.Mesh(geom(facades.p,undefined,facades.c),new THREE.ShaderMaterial({
      vertexShader:FACADE_VERTEX,fragmentShader:FACADE_FRAGMENT,vertexColors:true,side:THREE.FrontSide,name:'Relay / distant city windows'
    }));city.name='Arcology / facades';this.root.add(hardware,diodes,city);
  }
  private buildRoadPaint(level:LevelData){
    const fields=new Map<PhaseLayer,Ink>();
    const target=(layer:PhaseLayer)=>{let b=fields.get(layer);if(!b){b=ink();fields.set(layer,b);}return b;};
    // World-space painted chevrons are mesh geometry only, never collision.
    const chevron=(x:number,d:number,ux:number,uz:number,width:number,color:string)=>{
      const surface=driveSurface(level,x,-d);if(!surface)return;
      const vz=uz,vx=ux,rx=-vz,rz=vx;
      const pt=(s:number,f:number):P=>{const xx=x+rx*s+vx*f,zz=-d+rz*s+vz*f;return [xx,topAt(surface,xx,zz)+.027,zz];};
      const buf=target(surface.layer),rgb=tint(color,1.0);
      quad(buf,[pt(-width,-.46),pt(0,.18),pt(0,.47),pt(-width,-.15)],rgb);
      quad(buf,[pt(0,.18),pt(width,-.46),pt(width,-.15),pt(0,.47)],rgb);
    };
    const drawPath=(path:number[][],color:string,spacing=8,width=.83)=>{
      let next=3;
      for(let j=1;j<path.length;j++){
        const a=path[j-1],b=path[j],dx=b[0]-a[0],dd=b[1]-a[1],l=Math.hypot(dx,dd);
        if(l<.001)continue;
        for(;next<=l;next+=spacing)chevron(a[0]+dx*next/l,a[1]+dd*next/l,dx/l,-dd/l,width,color);
        next-=l;
      }
    };
    drawPath([[0,0],[0,160],[-3.25,180],[-3.25,201.5],[3.25,223],[3.25,250],[0,265]],MINT);
    drawPath([[0,265],[-6,280],[-12,307],[-24,324],[-26,353],[-13.5,384],[-10,398],[0,411]],ICE,6.8);
    drawPath([[0,265],[5,280],[8.25,311],[8.25,336],[2.85,353],[2.85,370],[4,394],[0,411]],'#f5d492',6.2,.67);
    drawPath([[0,411],[0,597]],MINT,8);
    for(const b of level.colliders){
      if(b.kind==='box'&&(b.wallRunnable||b.isBarrier||b.id.includes('/frame-')||b.yaw!==0))continue;
      const l=b.kind==='ramp'?b.minX:b.center.x-b.halfExtents.x,r=b.kind==='ramp'?b.maxX:b.center.x+b.halfExtents.x;
      const far=b.kind==='ramp'?b.minZ:b.center.z-b.halfExtents.z,near=b.kind==='ramp'?b.maxZ:b.center.z+b.halfExtents.z;
      if(r-l<3)continue;
      const buf=target(b.layer);
      for(let z=Math.ceil((far+1)/5)*5;z<near-1;z+=5){
        for(const side of [-1,1]){
          const x=side<0?l+.32:r-.32;
          quad(buf,[[x-.032,z-.69],[x+.032,z-.69],[x+.032,z+.69],[x-.032,z+.69]].map(([xx,zz])=>xyz(xx,topAt(b,xx,zz)+.022,zz)),
            tint(b.layer===LAYER_STATIC?'#526e78':'#d8edeb',1.08));
        }
      }
      // Six short transverse threshold bars make the take-off line legible at speed.
      if(['02/amber-quay','03/left-approach','03/cross-island','04/high-launch','04/high-middle','06/amber-lip'].includes(b.id)){
        for(let i=0;i<12;i++){
          const x=l+.4+(r-l-.8)*i/12,dx=(r-l-.8)/12*.48,z=far+.47;
          quad(buf,[[x,z-.1],[x+dx,z-.1],[x+dx,z+.10],[x,z+.10]].map(([xx,zz])=>xyz(xx,topAt(b,xx,zz)+.03,zz)),
            tint('#ffefcb',1.25));
        }
      }
    }
    // Physiologically high-contrast arrows on the real runnable face; dim with its
    // parent phase. They remain useful even for players who cannot distinguish hues.
    for(const b of level.colliders){
      if(b.kind!=='box'||!b.wallRunnable||b.yaw!==0)continue;
      const inner=(b.id.includes('left-guide')||b.id.includes('inner-wall'))?1:-1;
      const x=b.center.x+inner*(b.halfExtents.x+.013),buf=target(b.layer),col=tint('#d9f3ed',1.2);
      for(let zz=b.center.z+b.halfExtents.z-1.7;zz>b.center.z-b.halfExtents.z+1.3;zz-=4.7){
        const yy=b.center.y+.22;
        quad(buf,[[x,yy-.42,zz+.48],[x,yy,zz-.29],[x,yy,zz-.53],[x,yy-.42,zz+.24]],col);
        quad(buf,[[x,yy,zz-.29],[x,yy+.42,zz+.48],[x,yy+.42,zz+.24],[x,yy,zz-.53]],col);
      }
    }
    for(const [layer,buf] of fields){
      const mesh=markerMesh(buf,{depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
      mesh.name='Road / direction paint '+layer;mesh.renderOrder=4;this.root.add(mesh);
      this.phaseInks.push({material:mesh.material,layer,alpha:1});
    }
  }
  private makePlate(sign:Sign):THREE.Mesh|null{
    const canvas=document.createElement('canvas');canvas.width=1152;canvas.height=369;
    const ctx=canvas.getContext('2d');if(!ctx)return null;const tex=localizedTexture(canvas,()=>{ctx.scale(1.5,1.5);
    const bg=ctx.createLinearGradient(0,0,768,246);bg.addColorStop(0,'#0c1d28');bg.addColorStop(1,'#1a303c');
    ctx.fillStyle=bg;ctx.fillRect(0,0,768,246);
    ctx.fillStyle=sign.color;ctx.fillRect(0,0,9,246);ctx.fillRect(38,60,58,3);
    ctx.fillStyle='#465362';ctx.fillRect(103,60,621,2);
    ctx.fillStyle='#29384a';ctx.beginPath();ctx.moveTo(594,75);ctx.lineTo(768,75);ctx.lineTo(768,225);ctx.lineTo(531,225);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#3f4d5a';ctx.lineWidth=1;for(let col=0;col<6;col++)for(let row=0;row<4;row++)ctx.strokeRect(645+col*17,86+row*19,2,2);
    ctx.fillStyle=sign.color;ctx.font='600 26px Consolas, ui-monospace, monospace';ctx.fillText(wt(sign.code),38,44);
    ctx.textAlign='right';ctx.fillStyle='#afc9c9';ctx.font='18px Consolas, monospace';ctx.fillText(tr('PHASE  /  RELAY','相位  /  中继'),728,43);
    ctx.textAlign='left';ctx.fillStyle='#eff7f2';ctx.font='bold 58px "Microsoft YaHei UI", "PingFang SC", sans-serif';
    ctx.fillText(wt(sign.title),35,137,693);
    ctx.fillStyle='#c5d9d8';ctx.font='31px "Microsoft YaHei UI","PingFang SC",sans-serif';ctx.fillText(wt(sign.caption),38,194,688);
    ctx.fillStyle=sign.color;
    for(let i=0;i<11;i++)ctx.fillRect(38+i*13,220,i%3===0?9:4,5);
    ctx.fillStyle='#718b8e';ctx.fillRect(222,221,504,2);
    });tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;this.textures.add(tex);
    const plate=new THREE.Mesh(new THREE.PlaneGeometry(sign.width,sign.width*246/768),
      new THREE.MeshBasicMaterial({map:tex,toneMapped:false}));
    plate.name='Wayfinding / '+sign.code;return plate;
  }
  private buildWayfinding(level:LevelData){
    for(const s of signs){
      const plate=this.makePlate(s);if(!plate)continue;
      // use the adjacent carriageway to reference elevation, not sky beneath a sign.
      const support=driveSurface(level,s.x,-s.d)??driveSurface(level,0,-s.d)
        ??driveSurface(level,s.d===320?-24:7,-s.d);
      const base=support?topAt(support,s.x,-s.d):-10.5;
      plate.position.set(s.x,base+s.y,-s.d);plate.rotation.y=s.x<-6?.17:s.x>6?-.17:0;
      this.root.add(plate);
    }
  }
  private buildTriggers(level:LevelData){
    const frame=(x:number,z:number,floor:number,width:number,height:number,index:number,goal:boolean)=>{
      const color=goal?'#ffe093':MINT,half=width/2,y=floor+.025;
      const outline=ink(),rgb=tint(color,1.62);
      const ribbon=(ax:number,ay:number,bx:number,by:number,r:number,shade:Tint=rgb)=>{
        const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy)||1,nx=-dy*r/len,ny=dx*r/len;
        quad(outline,[[x+ax+nx,y+ay+ny,z],[x+bx+nx,y+by+ny,z],[x+bx-nx,y+by-ny,z],[x+ax-nx,y+ay-ny,z]],shade);
      };
      const cut=Math.min(1.02,height*.21);
      const key=[[-half,0],[-half,height-cut],[-half+cut,height],[half-cut,height],[half,height-cut],[half,0]];
      for(let i=1;i<key.length;i++)ribbon(key[i-1][0],key[i-1][1],key[i][0],key[i][1],goal?.115:.065);
      for(const side of [-1,1])for(let k=0;k<4;k++)ribbon(side*(half+.13),.31+k*.39,side*(half+.38),.31+k*.39,.025);
      ribbon(-half,.028,half,.028,.027,tint(color,.82));
      const arch=markerMesh(outline,{depthWrite:false});arch.renderOrder=4;arch.name='Trigger / '+(goal?'finish':'checkpoint '+index);
      this.root.add(arch);
      const glow=new THREE.ShaderMaterial({
        transparent:true,depthWrite:false,side:THREE.FrontSide,
        uniforms:{uTime:{value:0},uTint:{value:new THREE.Color(color)},uSeed:{value:index*.21}},
        vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
        fragmentShader:`uniform vec3 uTint;uniform float uTime;uniform float uSeed;varying vec2 vUv;
          void main(){
            float sides=pow(1.0-min(vUv.x,1.0-vUv.x)*2.0,8.0);
            float crest=pow(vUv.y,14.);
            float sweep=exp(-abs(vUv.y-fract(uTime*.21+uSeed))*53.)*(sides+.07);
            gl_FragColor=vec4(uTint*(.83+sweep),.017+.10*sides+.12*crest+.18*sweep);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      });
      const glass=new THREE.Mesh(new THREE.PlaneGeometry(width,height),glow);
      glass.position.set(x,floor+height/2,z+.015);glass.name='Trigger / field';glass.renderOrder=2;
      this.root.add(glass);this.gateMats.push(glow);
      const plate=this.makePlate({d:-z,x,y:0,width:goal?5.3:2.6,get code(){return goal?tr('ARRIVAL / LINE ','到达 / 线路 ')+station(level.id).code:tr('SYNC / ','同步 / ')+String(index).padStart(2,'0');},
        get title(){return goal?tr(level.name+' · Finish',station(level.id).name+' · 终点'):tr('Checkpoint ','检查点 ')+String(index).padStart(2,'0');},get caption(){return goal?tr('End of line',station(level.id).name):'中继记录  /  CHECKPOINT';},color});
      if(plate){plate.position.set(x,floor+height+(goal?.82:.43),z);this.root.add(plate);}
      if(goal){
        for(let j=0;j<2;j++){
          const pts:number[]=[],r=half*(j===0?.90:.95);
          for(let i=0;i<96;i++){if(i%12>=8)continue;
            const t=i*Math.PI*2/96,tt=(i+1)*Math.PI*2/96;
            pts.push(Math.cos(t)*r,Math.sin(t)*r,0,Math.cos(tt)*r,Math.sin(tt)*r,0);
          }
          const ring=new THREE.LineSegments(geom(pts),new THREE.LineBasicMaterial({
            color:new THREE.Color(color).multiplyScalar(1.4),transparent:true,opacity:j===0?.78:.39,depthWrite:false
          }));
          ring.position.set(x,floor+2.6,z-1.8-j*.34);this.root.add(ring);this.goalRings.push(ring);
        }
      }
    };
    level.checkpoints.forEach((p,i)=>frame(p.center.x,p.center.z,p.respawn.y,p.halfExtents.x*2,p.center.y+p.halfExtents.y-p.respawn.y,i+1,false));
    const gate=level.goal,surface=driveSurface(level,gate.center.x,gate.center.z);
    const floor=surface?topAt(surface,gate.center.x,gate.center.z):gate.center.y-gate.halfExtents.y;
    frame(gate.center.x,gate.center.z,floor,gate.halfExtents.x*2,gate.center.y+gate.halfExtents.y-floor,0,true);
    for(const pad of level.boostPads){
      const p=pad.center,h=pad.halfExtents,under=driveSurface(level,p.x,p.z);
      const buf=ink(),layer=under?.layer??LAYER_STATIC;
      const f=new THREE.Vector2(pad.direction.x,pad.direction.z).normalize(),right=new THREE.Vector2(-f.y,f.x);
      const pick=(x:number,z:number)=>under?topAt(under,x,z):p.y;
      const point=(r:number,a:number,lift=.040):P=>{
        const x=p.x+right.x*r+f.x*a,z=p.z+right.y*r+f.y*a;return [x,pick(x,z)+lift,z];
      };
      const w=h.x*.88,len=h.z*.92;
      quad(buf,[point(-w,-len),point(w,-len),point(w,len),point(-w,len)],tint('#254d50',.85));
      const lit=tint('#acffd3',2.3);
      for(let j=0;j<4;j++){
        const off=-len+(j+.32)*2*len/4,thick=Math.min(len*.115,.16),peak=len*.25;
        quad(buf,[point(-w*.93,off,.05),point(0,off+peak,.05),point(0,off+peak+thick,.05),point(-w*.93,off+thick,.05)],lit);
        quad(buf,[point(0,off+peak,.05),point(w*.93,off,.05),point(w*.93,off+thick,.05),point(0,off+peak+thick,.05)],lit);
      }
      const mesh=markerMesh(buf,{depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
      mesh.name='Boost / '+pad.id;mesh.renderOrder=4;this.root.add(mesh);
      this.boostLights.push(mesh.material);this.phaseInks.push({material:mesh.material,layer,alpha:1});
    }
  }
  private buildGhostAndDebug(){
    const r=CAPSULE_RADIUS*.91,length=1.8-2*r;
    const shell=new THREE.Mesh(new THREE.CapsuleGeometry(r,length,5,16),this.ghostFill);
    const p:number[]=[];
    for(const y of [-.37,.18,.52]){
      for(let i=0;i<32;i++){
        const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
        p.push(r*Math.cos(a),y,r*Math.sin(a), r*Math.cos(b),y,r*Math.sin(b));
      }
    }
    // A small nose tick encodes the ghost's recorded yaw.
    p.push(0,.18,-r,0,.18,-r-.16);
    const rings=new THREE.LineSegments(geom(p),this.ghostBand);
    this.ghost.name='Personal best / ghost';this.ghost.visible=false;this.ghost.add(shell,rings);this.root.add(this.ghost);
    this.traceGeo.setAttribute('position',this.tracePos);this.traceGeo.setAttribute('color',this.traceColor);this.traceGeo.setDrawRange(0,0);
    const line=new THREE.Line(this.traceGeo,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.90,depthWrite:false}));
    this.deathGeo.setAttribute('position',this.deathPos);this.deathGeo.setDrawRange(0,0);
    const points=new THREE.Points(this.deathGeo,new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`void main(){vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;gl_PointSize=clamp(235./max(-mv.z,.1),3.,16.);}`,
      fragmentShader:`void main(){vec2 q=gl_PointCoord-.5;float d=length(q);
        if(d>.49)discard;gl_FragColor=vec4(1.55,.055,.04,(1.-smoothstep(.22,.49,d))*.9);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    }));
    line.frustumCulled=false;points.frustumCulled=false;
    this.debug.name='Debug / trajectory and deaths';this.debug.visible=false;this.debug.add(line,points);this.root.add(this.debug);
  }
  syncPhaseVisuals(activePhase:ActivePhase):void{
    this.active=activePhase;
    for(const {mesh,layer,barrier} of this.trackSegments){
      const active=layer===LAYER_STATIC||layer===activePhase;
      const material=mesh.material as THREE.ShaderMaterial;
      material.uniforms.uGhost.value=active?0:1;
      material.transparent=!active||barrier;
      material.depthWrite=active;material.opacity=active?1:.14;
      mesh.renderOrder=!active?3:barrier?1:0;
    }
    for(const [layer,material] of this.contours){
      material.opacity=layer===LAYER_STATIC?.15:layer===activePhase?.99:.56;
    }
    for(const bit of this.phaseInks){
      const solid=bit.layer===LAYER_STATIC||bit.layer===this.active;
      bit.material.opacity=bit.alpha*(solid?1:.12);bit.material.transparent=bit.material.opacity<1;
    }
  }
  updateGhostMesh(frame:GhostFrame|null):void{
    this.ghost.visible=!!frame;
    if(!frame)return;
    const height=THREE.MathUtils.clamp(frame.height,.5,2.3);
    this.ghost.position.set(frame.pos.x,frame.pos.y+height/2,frame.pos.z);
    this.ghost.scale.set(1,height/1.8,1);this.ghost.rotation.y=frame.yaw;
    const color=frame.phase===LAYER_AMBER?AMBER:BLUE;
    const uni:THREE.Color=this.ghostFill.uniforms.uColor.value;
    uni.set(color);this.ghostBand.color.set(color).multiplyScalar(1.45);
  }
  updateDebugOverlay(trail:Array<{pos:Vec3;speed:number}>,deaths:Vec3[],visible:boolean):void{
    this.debug.visible=visible;if(!visible)return;
    const n=Math.min(TRAIL_CAPACITY,trail.length),start=trail.length-n;
    for(let i=0;i<n;i++){
      const {pos,speed}=trail[i+start],t=THREE.MathUtils.clamp(speed/30,0,1);
      this.tracePos.setXYZ(i,pos.x,pos.y+.14,pos.z);
      this.tone.lerpColors(this.palette[t<.5?0:1],this.palette[t<.5?1:2],t<.5?2*t:2*t-1);
      this.traceColor.setXYZ(i,this.tone.r,this.tone.g,this.tone.b);
    }
    this.tracePos.needsUpdate=true;this.traceColor.needsUpdate=true;this.traceGeo.setDrawRange(0,n);
    const m=Math.min(this.deathPos.count,deaths.length);
    for(let i=0;i<m;i++){const p=deaths[deaths.length-m+i];this.deathPos.setXYZ(i,p.x,p.y+.25,p.z);}
    this.deathPos.needsUpdate=true;this.deathGeo.setDrawRange(0,m);
  }
  updateAnimatedProps(timeSec:number):void{
    if(!Number.isFinite(timeSec))return;
    for(const m of this.surfaces.values())m.uniforms.uTime.value=timeSec;
    for(const m of this.gateMats)m.uniforms.uTime.value=timeSec;
    for(const [i,m] of this.boostLights.entries())m.color.setScalar(.87+.14*Math.sin(timeSec*4.3+i*.74));
    if(this.traffic){
      for(let i=0;i<this.traffic.count;i++){
        const side=i%2===0?-1:1,route=(i*.137+(timeSec%10000)*(side<0?.011:.015))%1;
        this.travelMatrix.makeTranslation(side*46,side<0?.74:6.24,side<0?78-route*840:-762+route*840);
        this.traffic.setMatrixAt(i,this.travelMatrix);
      }
      this.traffic.instanceMatrix.needsUpdate=true;
    }
    for(const [i,r] of this.goalRings.entries())r.rotation.z=timeSec*(i===0?.105:-.075);
  }
  dispose():void{
    if(this.disposed)return;this.disposed=true;
    const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
    this.root.traverse(obj=>{
      if(obj instanceof THREE.Mesh||obj instanceof THREE.Line||obj instanceof THREE.Points){
        if(obj instanceof THREE.InstancedMesh)obj.dispose();
        geometries.add(obj.geometry);
        const list:THREE.Material[]=Array.isArray(obj.material)?obj.material:[obj.material];
        for(const m of list)materials.add(m);
      }
    });
    this.root.removeFromParent();this.root.clear();this.ghost.clear();this.debug.clear();this.traffic=null;
    for(const g of geometries)g.dispose();for(const m of materials)m.dispose();
    for(const t of this.textures)t.dispose();this.textures.clear();
    this.trackSegments.length=0;this.phaseInks.length=0;this.goalRings.length=0;
    this.boostLights.length=0;this.gateMats.length=0;this.surfaces.clear();this.contours.clear();
  }
}
