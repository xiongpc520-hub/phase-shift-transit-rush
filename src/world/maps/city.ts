import {localizedTexture} from '../localizedTexture';
import {wt} from '../worldText';
import {atmosphericQuality} from '../qualityUniforms';
import * as THREE from 'three';
import type { ActivePhase, BoxCollider, Checkpoint, Collider, LevelData, PhaseLayer, Vec3 } from '../../engine/types';
import type { GameMap, HazardSpec } from '../mapTypes';

// Last train, Pier Nine. Authoring coordinates are metres from the ticket kiosk:
// x = across the street, d = forward, y = surface height. No random geometry affects play.
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const pt = (x: number, d: number, y = 0): Vec3 => v(x, y, -d);
const colliders: Collider[] = [];
function box(id: string, sector: number, l: number, r: number, a: number, b: number, bottom: number, top: number,
  layer: PhaseLayer = 1, flags: Pick<BoxCollider, 'wallRunnable' | 'isBarrier'> = {}) {
  colliders.push({ id: 'city/'+id, kind: 'box', sector, layer, yaw: 0, center: pt((l+r)/2,(a+b)/2,(bottom+top)/2),
    halfExtents: v((r-l)/2,(top-bottom)/2,(b-a)/2), ...flags });
}
function deck(id: string, sector: number, l: number, r: number, a: number, b: number, y = 0) {
  box(id, sector, l,r,a,b,y-1,y);
}
function ramp(id: string, sector: number, a: number, b: number, up: boolean) {
  colliders.push({id:'city/'+id,kind:'ramp',sector,layer:1,minX:-9,maxX:2,minZ:-b,maxZ:-a,
    baseY:0,topY:1.8,highEdge:up?'-z':'+z'});
}
const cp = (id: string, sector: number, x: number, d: number, width: number, phase: ActivePhase): Checkpoint => ({
  id:'city/'+id, sector, center:pt(x,d,2), halfExtents:v(width/2,2.1,.95), respawn:pt(x,d+1.7), phase, yaw:0
});
deck('arcade',1,-11,11,-8,40);
deck('delivery-lane',2,-11,11,40,76);
deck('shutter-market',3,-11,11,76,107);
deck('station-square',5,-11,11,153,221);
// Five distinct intersection widths. The first two east shoulders are genuinely
// connected by a parallel slow street, rather than painted side-street dead ends.
const streets=[
  {n:1,a:19,b:36,s:1,reach:30},{n:2,a:156,b:174,s:5,reach:31},
  {n:3,a:6,b:13.4,s:1,reach:23},{n:4,a:67,b:75.6,s:2,reach:22},
  {n:5,a:198,b:205.8,s:5,reach:23}
];
for(const [a,b,s] of [[-8,6,1],[13.4,19,1],[36,40,1],[40,67,2],[75.6,107,3],[153,156,5],[174,198,5],[205.8,221,5]]){
  for(const dir of [-1,1]){const x=dir*11.5;
    box('curbside-'+a+'-'+dir,s,x-.5,x+.5,a,b,-1,5,1,{wallRunnable:true});}
}
for(const {n,a,b,s,reach} of streets){
  for(const dir of [-1,1]){
    const l=dir<0?-reach:11,r=dir<0?-11:reach,x=dir*(reach+.5);
    deck('cross-street-'+n+'-'+dir,s,l,r,a,b);
    box('street-end-'+n+'-'+dir,s,x-.5,x+.5,a,b,-1,2.1);
    for(const [k,d] of [a-.5,b+.5].entries()){
      const gap=dir>0&&((n===3&&k===1)||(n===1&&k===0));
      for(const [i,[left,right]] of (gap?[[l,16.8],[21.8,r]]:[[l,r]]).entries()){
        box('corner-'+n+'-'+dir+'-'+k+'-'+i,s,left,right,d-.5,d+.5,-1,4.7);
      }
    }
  }
}
deck('tea-lane-loop',1,16.8,21.8,13.4,19);
for(const x of [16.3,22.3])box('tea-lane-wall-'+x,1,x-.5,x+.5,13.4,19,-1,3.2);
box('departure-wall',1,-12,12,-9,-8,-1,4);
box('service-block',2,-11,1.4,43,63,0,6.8,1,{wallRunnable:true});
box('parcel-rail',2,1.4,11,52.5,53.55,0,1.03);
box('lantern-block',3,.5,11,80,99,0,7.3,1,{wallRunnable:true});
box('afterhours-shutter',3,-11,.5,89.6,90.5,-.1,4.6,2,{isBarrier:true});
ramp('bridge-ascent',4,107,117,true);
deck('bridge-west',4,-9,2,117,125.5,1.8);
deck('bridge-east',4,-9,2,129.6,143,1.8);
ramp('bridge-descent',4,143,153,false);
// A tall, static loading building fills one half of each block. A heavy canopy
// seals the remaining lane; no middle pillar, paper lip, colour bypass or jump-over.
box('freight-low-clearance',2,1.4,11,61.0,63.0,1.08,5.90);
box('market-low-clearance',3,-11,.5,94.5,96.9,1.02,6.35);
box('station-works',5,-11,-2,178,193.5,0,4.8,1,{wallRunnable:true});
box('blue-ticket-check',5,-2,11,186,187,-.1,4.8,4,{isBarrier:true});
const stations = ['雨棚骑楼','快件后巷','灯笼夜市','潮汐栈桥','九号码头站'];
const boundaries = [-8,40,76,107,153,221];
const level: LevelData = {
  id:'city', get name(){return wt('雨港 · 末班九号线');},spawn:pt(0,0),spawnPhase:2,colliders,fallY:-5.8,
  sectors:stations.map((name,i)=>({id:i+1,get name(){return wt(name);},startZ:-boundaries[i],endZ:-boundaries[i+1]})),
  checkpoints:[cp('freight',2,0,40.8,21.8,2),cp('market',3,0,76.8,21.8,2),cp('canal',3,-3.5,103,14.8,4),cp('station',5,0,154,21.8,4)],
  boostPads:[],goal:{sector:5,center:pt(0,212,2.3),halfExtents:v(7.8,2.5,1.3)},
  reachabilityLinks:[
    {id:'city/vault',kind:'jump',from:pt(6,50.3),to:pt(6,57.3),speed:11,note:'Jump the 1.03 m parcel divider.'},
    {id:'city/canal-gap',kind:'jump',from:pt(-3.5,124,1.8),to:pt(-3.5,130.6,1.8),speed:11,note:'4.1 m expansion gap, static footing on either side.'},
    {id:'city/inbound',kind:'walk',from:pt(-3.5,105),to:pt(-3.5,121,1.8),speed:11},
    {id:'city/outbound',kind:'walk',from:pt(-3.5,133,1.8),to:pt(-3.5,154),speed:11}
  ]
};
const moving = (id: string, kind: 'vehicle'|'npc', d: number, from: number, to: number, y: number,
  half: Vec3, period: number, offset: number, color: string): HazardSpec => ({
  id:'city/'+id,kind,center:pt(from,d,y),halfExtents:half,color,hp:kind==='vehicle'?3:1,
  path:{from:pt(from,d,y),to:pt(to,d,y),period,offset}
});
const hazards: HazardSpec[] = [
  moving('mint-cab','vehicle',24,-25,25,.76,v(2.48,.76,.99),8.8,.12,'#44eee1'),
  moving('saffron-cab','vehicle',31.4,25,-25,.89,v(3.55,.89,1.06),17.4,.64,'#ffbd63'),
  moving('last-mile-bus','vehicle',161.4,25,-25,1.02,v(4.55,1.02,1.16),18.8,.60,'#ff697a'),
  moving('aqua-cab','vehicle',169,-25,25,.69,v(2.37,.69,.95),8.1,.92,'#71b7ff'),
  moving('slow-tea-van','vehicle',10.5,-18,18,.72,v(2.52,.72,.94),19.2,.61,'#97cf87'),
  moving('alley-van','vehicle',71.4,15,-16,.73,v(2.48,.73,.96),15.7,.58,'#f6c891'),
  moving('station-feeder','vehicle',201.6,-17,17,.70,v(2.47,.70,.95),14.7,.63,'#a3dbb1'),
  {id:'city/local-parallel',kind:'vehicle',center:pt(19.4,9,.65),halfExtents:v(.90,.65,1.75),color:'#dfc28e',hp:3,
   path:{from:pt(19.4,9,.65),to:pt(19.4,27.5,.65),period:16.8,offset:.29}},
  moving('courier-bot','npc',14,-6,-2.1,.83,v(.48,.83,.48),8.5,.3,'#f7ae66'),
  moving('tea-bot','npc',57.9,8.7,9.9,.85,v(.48,.85,.48),8.1,.75,'#fa8898'),
  moving('lamp-bot','npc',100.6,-8.8,-7.2,.85,v(.50,.85,.46),6.9,.5,'#85eddf'),
  moving('ticket-bot','npc',199,3.7,7.2,.85,v(.50,.85,.48),9.3,.19,'#c2b0ff')
];
const pickups = [[0,9,0],[6,40,0],[6.1,59.6,0],[-3.8,83,0],[-3.7,101,0],[-3.5,120,1.8],
  [-3.5,137.5,1.8],[1.9,175.8,0],[2.7,194.9,0],[.2,205,0]].map(([x,d,y])=>pt(x,d,y+.8));

const CYAN='#5ef4de', CORAL='#ff827c', GOLD='#ffc875', LILAC='#bdaeec';
type P = [number,number,number]; // rendering coordinates x,y,z (not chainage)
type Crate = { mat:THREE.Matrix4; col:THREE.Color };
type Sign = {x:number;y:number;d:number;w:number;h:number;yaw:number;main:string;sub:string;color:string;key:string};
const clamp = THREE.MathUtils.clamp;
const shops = [
  ['雨燕邮局','SWIFT POST'],['南岛冰室','ISLAND COFFEE'],['九号修理社','REPAIR NO.09'],['光华照相馆','KWONG WAH PHOTO'],
  ['新月唱片','CRESCENT RECORDS'],['深夜食堂','NIGHT CANTEEN'],['海港钟表','HARBOUR CLOCKS'],['木棉书屋','KAPOK BOOKS']
];
const skyVS = `varying vec3 dir;
void main(){dir=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`;
const skyFS = `varying vec3 dir;
void main(){
  vec3 d=normalize(dir); float y=max(0.,d.y); vec3 moon=normalize(vec3(.16,.48,-1.));
  float md=length(d-moon);float aa=max(fwidth(md),.0002);
  vec3 sky=mix(vec3(.082,.062,.14),vec3(.009,.014,.045),smoothstep(.00,.76,y));
  float cloud=sin(d.x*21.+d.z*7.+sin(d.y*13.))*sin(d.y*42.+d.z*9.);
  sky+=vec3(.009,.011,.024)*smoothstep(.1,.7,cloud)*(1.-smoothstep(.16,.68,y));
  sky+=.12*exp(-14.*md)*vec3(.38,.69,1.);
  float disc=1.-smoothstep(.025-aa,.025+aa,md);float eclipse=smoothstep(.021,.023,length(d-normalize(moon+vec3(.012,.006,0.))));
  sky+=disc*(.10+.90*eclipse)*vec3(.59,.83,.95);
  gl_FragColor=vec4(sky,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function decorate(root: THREE.Group): void {
  const g = new THREE.Group(); g.name='Rainport / Pier Nine night market';root.add(g);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1,32,18),new THREE.ShaderMaterial({
    vertexShader:skyVS,fragmentShader:skyFS,side:THREE.BackSide,depthTest:false,depthWrite:false
  })); sky.renderOrder=-90;sky.frustumCulled=false;g.add(sky);
  let seed=0x95e9; const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  const solids:Crate[]=[], lamps:Crate[]=[], towers:Crate[]=[], globes:Crate[]=[], signs:Sign[]=[];
  const dummy=new THREE.Object3D();
  function piece(list:Crate[],x:number,y:number,z:number,w:number,h:number,d:number,css:string,
    yaw=0,gain=1,rz=0){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(0,yaw,rz,'YXZ');dummy.updateMatrix();
    list.push({mat:dummy.matrix.clone(),col:new THREE.Color(css).multiplyScalar(gain)});
  }
  function bar(list:Crate[],a:P,b:P,w:number,t:number,css:string,gain=1){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),delta=end.clone().sub(start);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.clone().normalize());
    list.push({mat:new THREE.Matrix4().compose(start.addScaledVector(delta,.5),q,new THREE.Vector3(w,delta.length(),t)),col:new THREE.Color(css).multiplyScalar(gain)});
  }
  function sign(x:number,y:number,d:number,w:number,h:number,yaw:number,main:string,sub:string,color:string,key:string) {
    signs.push({x,y,d,w,h,yaw,main,sub,color,key});
  }
  const hemi=new THREE.HemisphereLight('#d7e6ff','#91849d',1.25);g.add(hemi);
  const keyLight=new THREE.DirectionalLight('#c7e7ff',1.55);keyLight.position.set(-36,45,19);g.add(keyLight);
  // Three layers of massing: shaded shopfronts, shoulder buildings, then the city.
  // Lit windows are evaluated per tower face in one draw, not individual point lights.
  for(const side of [-1,1])for(let row=0;row<3;row++){
    for(let d=-18;d<278;d+=row===0?17:row===1?23:33){
      const w=6+rand()*(row?12:4),depth=9+rand()*(row?9:3),h=13+rand()*([22,48,78][row]);
      const z=-d+rand()*5;const reach=streets.reduce((m,s)=>-z+depth/2>=s.a&&-z-depth/2<=s.b?Math.max(m,s.reach+2):m,24);
      const x=side*((row===0?reach:row===1?47:76)+w*.5+rand()*6);
      const css=['#384053','#404e63','#475164','#42475e'][Math.floor(rand()*4)];
      piece(towers,x,h/2-1,z,w,h,depth,css);
      piece(solids,x,h-1,z,w*1.04,.53,depth*1.04,'#657486');
      const off=side*w*.09;
      piece(towers,x+off,h+1.1,z,w*.64,4.2,depth*.67,css);
      if(rand()<.48){
        piece(solids,x+off,h+5.7,z,.10,5.3,.1,'#8c929c');
        piece(lamps,x+off,h+8.4,z,.13,.14,.13,CORAL,0,2.1);
      }
      if(row===0 && rand()<.5)piece(lamps,x-side*w*.501,h*.63,z,.055,.10,depth*.91,rand()<.5?CYAN:CORAL,0,1.55);
    }
  }
  // Recessed fascia immediately beyond the solid street wall. All projecting
  // ornaments above the main lane stay above the highest normal jump.
  let serial=0;
  for(const side of [-1,1]){
    for(const d of [-3,7,15,41,50,59,68,77,86,95,103,181,190,199,208,217]){
      if(streets.some(s=>d+3.85>s.a&&d-3.85<s.b))continue;
      const n=serial++,x=side*14.3,z=-d,palette=['#526065','#526277','#72585c','#566973'],accent=[CYAN,GOLD,CORAL,LILAC][n%4];
      const h=7+rand()*3,front=side*10.97;
      piece(solids,x,h/2,z,6,h,7.7,palette[n%4]);
      piece(solids,x,h+.22,z,6.45,.48,8.2,'#627278');
      // Applied glass, mullions and awnings are faces on existing physical walls.
      piece(solids,front,1.7,z,.08,2.8,6.5,'#24343e');
      for(const k of [-2,-1,0,1,2])piece(lamps,front-side*.075,1.8,z+k*1.27,.045,2.3,.045,accent,0,.68);
      piece(solids,front-side*.12,3.58,z,.42,.3,7.15,'#465765');
      piece(lamps,front-side*.35,3.44,z,.035,.075,7.07,accent,0,1.65);
      for(const k of [-1,0,1]){
        piece(solids,front,5.68,z+k*2.1,.06,1.0,1.5,'#283549');
        piece(lamps,front-side*.05,5.77,z+k*2.1,.025,.64,1.28,k===n%3-1?GOLD:'#94b8cf',0,k===n%3-1?.89:.52);
      }
      const [title,latin]=shops[(n+(side<0?2:0))%shops.length];
      sign(front-side*.055,4.3,d,6.6,1.02,-side*Math.PI/2,title,latin,accent,String(10+n));
      if(n%3===0){ // Perpendicular blade signs face the runner, high and outboard.
        piece(solids,side*11.0,6.65,z,2.0,.12,.14,'#869099');
        sign(side*10.95,5.6,d-.11,1.95,1.64,0,title.slice(0,2),latin,accent,'RP');
      }
    }
  }
  // The two streets crossing the race line continue past their playable turnouts.
  // Stop lights, striped crosswalks and overhead bilingual signs anticipate traffic.
  for(const [d0,d1,label,street] of [[24,31.4,'东渡大道','EAST FERRY ROAD'],[161.4,169,'车站大道','STATION AVENUE']] as const){
    const mid=(d0+d1)/2;
    for(const side of [-1,1]){
      piece(solids,side*39,-.55,-mid,30,.95,16.8,'#353e4c');
      for(const edge of [mid-8.5,mid+8.5]){
        piece(solids,side*38,-.4,-edge,29,1.13,.55,'#61727b');
        for(const xx of [27,34,43])piece(lamps,side*xx,.2,-edge,2.5,.055,.055,CYAN,0,.95);
      }
      const x=side*11.8;
      piece(solids,x,3.2,-(d0-3.9),.19,6.4,.21,'#78868a');
      piece(solids,x-side*1.9,6.33,-(d0-3.9),3.95,.19,.19,'#798b91');
      piece(solids,x-side*3.55,5.8,-(d0-3.9),.57,1.15,.35,'#29383d');
      for(const [j,c] of [CORAL,'#615739','#465c59'].entries())
        piece(globes,x-side*3.55,6.1-j*.29,-(d0-4.1),.23,.23,.12,c,0,j===0?1.9:.55);
    }
    sign(-8.6,5.7,d0-3.95,3.65,.83,0,label,street,CYAN,'09');
  }
  // Horizontal street paint lies 2 cm above support: no props in traffic paths.
  const wetFloors:THREE.Vector3[]=[];
  const roadRect=(l:number,r:number,a:number,b:number,y:number)=>{
    const vs=[[l,y,-a],[r,y,-a],[r,y,-b],[l,y,-b]];
    for(const k of [0,1,2,0,2,3])wetFloors.push(new THREE.Vector3(...vs[k] as P));
  };
  roadRect(-11,11,-8,107,.009);roadRect(-11,11,153,221,.009);
  for(const {a,b,reach} of streets)for(const [l,r] of [[-reach,-11],[11,reach]])roadRect(l,r,a,b,.009);
  roadRect(16.8,21.8,13.4,19,.009);
  const road=new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(wetFloors),new THREE.ShaderMaterial({
    uniforms:{uShade:atmosphericQuality.shadow},
    vertexShader:`varying vec2 ground;void main(){ground=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 ground; uniform float uShade;
    float gh(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+31.37);return fract((a.x+a.y)*a.z);}
    float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1.,0.)),f.x),mix(gh(i+vec2(0.,1.)),gh(i+1.),f.x),f.y);}
    void main(){
      vec2 p=ground,foot=fwidth(p);float curb=abs(p.x),sgn=p.x<0.?-1.:1.;
      float swell=gn(p*vec2(.35,.18)),rough=gn(p*vec2(10.,8.)),aa=1.-smoothstep(.025,.22,max(foot.x,foot.y));
      float aggregate=(gn(p*vec2(69.,67.))-.50)*aa;
      vec3 vp=cameraPosition-vec3(p.x,.01,p.y);float dist=length(vp),fres=pow(1.-clamp(vp.y/max(.01,dist),0.,1.),2.);
      vec3 c=mix(vec3(.035,.042,.049),vec3(.064,.078,.083),swell)+rough*.006+aggregate*.020;
      float damp=smoothstep(.18,.82,swell),edge=smoothstep(2.5,10.6,curb);
      float row=floor((p.y+p.x*.31)/6.7),stripe=fract((p.y+p.x*.31)/6.7);
      float broken=.66+.34*rough;float soft=exp(-pow((stripe-.48)*3.4,2.));
      vec3 signHue=mix(vec3(.076,.182,.179),vec3(.30,.149,.064),step(.58,gh(vec2(row,sgn))));
      c+=signHue*(.25+edge*1.15)*(.23+.77*damp)*fres*soft*broken;
      float joint=abs(fract((p.y+.7)/8.4)-.5)*8.4;
      c*=.86+.14*smoothstep(.026,.065+foot.y,joint);
      float drains=1.-smoothstep(.05,.14+foot.x,abs(curb-9.38));float grate=.44+.45*smoothstep(.04,.12+foot.y,abs(fract(p.y*2.1)-.5));
      c=mix(c,vec3(.042,.056,.060)*grate,drains);
      float vignette=exp(-pow((11.2-curb)*.48,2.));
      c*=1.-uShade*(vignette*.25+.09*(1.-swell));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }));road.name='Rainport / sodium and jade reflected in wet asphalt';g.add(road);
  const paint=(x:number,y:number,d:number,w:number,depth:number,c:string)=>piece(lamps,x,y,-d,w,.012,depth,c,0,.91);
  for(const {a,b} of streets){
    for(const xx of [-8.7,2.8])for(let z=a+1.5;z<b-1;z+=1.55)paint(xx,.026,z,2.8,.66,'#b6c2be');
    for(let x=-22;x<=22;x+=3.7)if(Math.abs(x+8.7)>2.5&&Math.abs(x-2.8)>2.5)paint(x,.026,(a+b)/2,2.05,.13,'#d9bd77');
  }
  const line=(l:number,r:number,d:number,css:string)=>paint((l+r)/2,.029,d,r-l,.10,css);
  line(1.55,10.85,49.35,GOLD);line(1.55,10.85,50.0,GOLD);
  // Route marks are world geometry, so they remain legible on low settings.
  for(const [x,d,y,dx] of [[0,5,0,0],[0,13,0,0],[3,38,0,.44],[6,45,0,0],[6,60,0,0],[3,68,0,-.62],
    [-2.4,75,0,-.35],[-3.6,82,0,0],[-3.6,94,0,0],[-3.6,100,0,0],[-3.6,120,1.8,0],
    [-3.6,136,1.8,0],[1,176,0,.25],[2.6,191.5,0,0],[.6,204,0,0]]){
    const p:P=[x,y+.040,-d], angle=Math.atan(dx),sn=Math.sin(angle),cs=Math.cos(angle);
    for(const k of [-1,1]){
      const x0=k*.63*cs-.46*sn,z0=k*.63*sn+.46*cs;
      bar(lamps,[p[0]+x0,p[1],p[2]+z0],[p[0]+.48*sn,p[1],p[2]-.48*cs],.105,.11,CYAN,1.19);
    }
  }
  // Do not place a backing panel across a phase shutter; when it vanishes the
  // opening must read as open. The permanently solid vault rail is painted instead.
  for(let x=1.6;x<10.85;x+=.86){
    piece(lamps,x,.79,-52.474,.43,.14,.024,GOLD,0,1.0);
    piece(lamps,x,1.044,-53.03,.43,.016,.92,'#ffb656',0,1.12);
  }
  // Hatching belongs to a real bulkhead and the lane below it is intentionally empty.
  for(const [x,l,r,a,b,h,letter] of [[6.2,1.4,11,61,63,1.08,'A'],[-5.25,-11,.5,94.5,96.9,1.02,'B']] as const){
    for(let xx=l+.26;xx<r-.13;xx+=.65){
      piece(lamps,xx,h+.20,-a+.022,.37,.13,.036,GOLD,0,1.1,-.30);
      piece(lamps,xx,h+.020,-(a+b)/2,.30,.016,b-a-.12,'#eab45a',0,.76);
    }
    for(const dd of [a-1.7,a-1.34])paint(x,.033,dd,2.25,.15,CORAL);
    sign(x,2.60,a-.045,Math.min(r-l-.45,7.35),1.14,0,'低门：按住 Ctrl / C','跑起来 → 红线滑铲 → 穿过后松开',GOLD,letter);
  }
  for(const [x,d,w,main,sub] of [[7.4,7.0,5.6,'右转：茶巷慢街','慢线绕行 · 到下一个路口左转返回主路'],
    [-6,18.75,7.4,'快车横过，先看两边','东渡大道：近道快车 / 远道慢车'],
    [6,65.75,6.5,'前方支路有送货车','松开滑铲 → 向左进入夜市'],
    [-6,155.5,6.9,'慢巴士 / 快出租','先等大巴通过，再看远车道'],
    [7.0,196.2,5.9,'站前小街','支路慢车 · 终点直行']] as const){
    sign(x,4.65,d,w,1.12,0,main,sub,CYAN,'09');
  }
  const directions:Sign[]=[
    {x:0,y:5.7,d:10.2,w:7.6,h:1.50,yaw:0,main:'雨 港 末 班 线',sub:'RAINPORT  /  LAST TRAIN TO PIER 09',color:CYAN,key:'09'},
    {x:-2.8,y:3.45,d:42.89,w:5.8,h:1.45,yaw:0,main:'后巷　向右 →',sub:'SERVICE ALLEY  /  VAULT THE PARCEL RAIL',color:GOLD,key:'02'},
    {x:4.9,y:3.72,d:79.89,w:6.15,h:1.48,yaw:0,main:'← 灯市　切蓝',sub:'NIGHT MARKET  /  SHIFT TO BLUE',color:CYAN,key:'03'},
    {x:-4.3,y:6.15,d:108,w:6.5,h:1.3,yaw:0,main:'潮汐桥　注意断缝',sub:'TIDE BRIDGE  /  JUMP THE GAP',color:GOLD,key:'04'},
    {x:-6.0,y:3.25,d:177.90,w:6.55,h:1.34,yaw:0,main:'检票　切琥珀 →',sub:'TICKET GATE  /  SHIFT TO AMBER',color:GOLD,key:'05'}
  ];signs.push(...directions);
  // Service block: industrial roll-up doors, corrugated hoods, grille and pipework.
  for(const [x,d,w,y] of [[-4.8,42.96,11.2,5.23],[5.7,79.96,8.6,5.66],[-6.3,177.96,8.3,4.12]]){
    piece(solids,x,y+.15,-d,w,.52,.20,'#4a5759');
    for(let j=0;j<Math.floor(w/.35);j++)piece(solids,x-w*.47+j*.34,y-.09,-d+.013,.12,.14,.18,'#74878c');
    piece(lamps,x,y-.2,-d+.112,w*.92,.07,.026,CYAN,0,1.4);
  }
  // Catenaries with a slight sag; lanterns never drop below unobstructed headroom.
  for(let d=69;d<=103;d+=8){
    let last:P=[-11.5,8.0,-d];
    for(let i=1;i<=8;i++){
      const t=i/8,x=-11.5+23*t,y=8.0-1.13*4*t*(1-t),z=-d-.6*t;
      bar(solids,last,[x,y,z],.045,.04,'#807783');last=[x,y,z];
      if(i%2===1){
        piece(solids,x,y-.18,z,.045,.41,.045,'#a48f7b');
        piece(globes,x,y-.52,z,.54,.66,.55,i%4===1?CORAL:GOLD,0,1.32);
        piece(solids,x,y-.82,z,.31,.08,.31,'#785c48');
        piece(lamps,x,y-1.00,z,.055,.29,.055,GOLD,0,1.0);
      }
    }
  }
  // A full transverse canal is visible below the expansion gap and beside both ramps.
  // Water and passing merchant boats are well below fallY and never support a jump.
  piece(solids,0,-7.5,-130,138,.3,49,'#244653');
  for(let i=0;i<180;i++){const x=rand()*132-66,d=107+rand()*46;
    piece(lamps,x,-7.33,-d,.4+rand()*4,.02,.04+rand()*.10,i%4?CYAN:CORAL,0,.27+rand()*.35);}
  for(const side of [-1,1]){
    const x=side<0?-9.55:2.55;
    // Mark the two open lips: no trans-gap railing or fake walkway.
    for(const [a,b] of [[108,125.45],[129.65,152.5]]){
      const height=(d:number)=>clamp(Math.min(d-107,153-d)/10,0,1)*1.8;
      for(let d=a;d<b;d+=2.4){
        const end=Math.min(d+2.40,b),y=height(d),yy=height(end);
        piece(solids,x,y+.58,-d,.14,1.25,.17,'#81919c');
        bar(solids,[x,y+1.12,-d],[x,yy+1.12,-end],.13,.15,'#80929d');
        bar(lamps,[x,y+.90,-d],[x,yy+.90,-end],.07,.065,CYAN,1.5);
      }
    }
    // Frame of the bascule bridge: keep supports outside the playable bridge deck.
    for(const d of [114,141.4]){
      piece(solids,x,3.4,-d,.53,11.5,.69,'#536b78');
      piece(lamps,x,7.0,-d+.37,.12,3.15,.02,CYAN,0,1.56);
      bar(solids,[x,8.8,-d],[x,-1.1,-(d+7.0)],.24,.31,'#65818e');
    }
  }
  for(const d of [114,141.4]){
    piece(solids,-3.5,9.0,-d,12.9,.45,.62,'#718593');
    piece(lamps,-3.5,8.72,-d,9.7,.055,.12,'#cef7dc',0,1.4);
  }
  for(const d of [125.31,129.82])for(let x=-8.7;x<=1.70;x+=.75)paint(x,1.82,d,.40,.22,GOLD);
  for(const [x,d] of [[-24,132],[18,139],[36,118],[-41,145]]){
    piece(solids,x,-6.73,-d,9,.82,2.8,'#53636e');
    piece(solids,x+.65,-5.74,-d,3.8,1.4,2.26,'#435460');
    piece(lamps,x+.65,-5.38,-d+1.14,3.35,.29,.04,GOLD,0,1.8);
  }
  // Terminus façade and a double-deck electric train behind the finish arch.
  for(const side of [-1,1]){
    for(const d of [195,204,214,221]){
      const x=side*11.68;piece(solids,x,4.45,-d,.8,8.9,.75,'#425967');
      bar(solids,[x,5.9,-d],[x-side*3.8,9.4,-d],.31,.34,'#657d8b');
      piece(lamps,x-side*.44,3.1,-d,.035,4.9,.19,CYAN,0,1.45);
    }
  }
  for(let d=196;d<223;d+=3.2){
    for(const side of [-1,1])bar(solids,[side*12,7.2,-d],[0,10.3,-d],.39,.37,'#587080');
    if(Math.round(d*10)%64===40)piece(lamps,0,9.95,-d,8.1,.13,.15,'#f4deb4',0,1.75);
  }
  for(const sx of [-1,1]){
    piece(solids,sx*7.1,11.9,-219,7,7.3,3.5,'#546770');
    for(let j=0;j<6;j++)piece(lamps,sx*7.1,9.65+j*.75,-217.24,6.5,.16,.035,j%3?CYAN:GOLD,0,1.09);
  }
  piece(solids,0,9.6,-219,8.6,6.4,4.3,'#3b4d60');
  sign(0,6.48,208,8,1.36,0,'九 号 码 头 站','PIER NINE  /  DEPARTURES',GOLD,'09');
  // Clock: 23:47, the last ferry connection. Its radial index is visible from across the canal.
  piece(globes,0,12.0,-216.72,5.4,5.4,.38,'#a6ab96',0,.73);
  piece(globes,0,12.0,-216.50,4.92,4.92,.20,'#273b49',0,.77);
  for(let j=0;j<12;j++){
    const a=j*Math.PI/6,r=2.13,x=r*Math.sin(a),y=12+r*Math.cos(a);
    piece(lamps,x,y,-216.37,.085,j%3===0?.40:.24,.07,'#f7e5ae',0,1.50,-a);
  }
  for(const [a,r] of [[47*Math.PI/30,1.79],[(11+47/60)*Math.PI/6,1.13]])bar(lamps,[0,12,-216.29],[Math.sin(a)*r,12+Math.cos(a)*r,-216.29],.14,.08,GOLD,1.68);
  for(let j=-3;j<=3;j++){
    const x=j*7.25;piece(solids,x,1.55,-224,7.11,3.1,2.9,'#7a9096');
    piece(solids,x,.49,-224,7.14,.57,2.93,'#374956');
    piece(lamps,x,.97,-222.51,6.96,.15,.035,CORAL,0,1.45);
    for(let k=-2;k<=2;k++)piece(lamps,x+k*1.22,2.10,-222.52,.78,.78,.03,'#9ddad5',0,.86);
  }
  // Atlas lettering uses the browser's local CJK fallback, never external fonts.
  // Each label has a uniform graphic hierarchy but independent text and destination.
  if(typeof document!=='undefined' && signs.length){
    const canvas=document.createElement('canvas'),colCount=4,cw=480,ch=120;
    const rows=Math.ceil(signs.length/colCount),dpi=1.5;canvas.width=colCount*cw*dpi;canvas.height=rows*ch*dpi;
    const ctx=canvas.getContext('2d');
    if(ctx){
      const atlas=localizedTexture(canvas,()=>{ctx.scale(dpi,dpi);
      for(const [i,s] of signs.entries()){
        const col=i%colCount,row=Math.floor(i/colCount),ox=col*cw,oy=row*ch;
        ctx.save();ctx.translate(ox,oy);ctx.fillStyle='#14212c';ctx.fillRect(0,0,cw,ch);
        ctx.fillStyle=s.color;ctx.fillRect(6,6,7,ch-12);ctx.fillRect(17,7,cw-24,2);
        ctx.fillStyle='#2f414a';ctx.fillRect(18,ch-34,cw-25,27);ctx.textBaseline='middle';
        ctx.fillStyle=s.color;ctx.font='bold 46px "Microsoft YaHei","Noto Sans CJK SC",sans-serif';
        ctx.fillText(wt(s.main),24,49,cw-103);ctx.font='bold 21px ui-monospace,monospace';
        ctx.fillText(wt(s.sub),25,ch-20,cw-42);
        ctx.fillStyle=s.color;ctx.fillRect(cw-70,19,55,46);ctx.fillStyle='#16252f';
        ctx.font='bold 29px ui-monospace,monospace';ctx.textAlign='center';ctx.fillText(s.key,cw-43,42,51);
        ctx.restore();
      }});
      const pos:number[]=[],uv:number[]=[];
      for(const [i,s] of signs.entries()){
        const col=i%colCount,row=Math.floor(i/colCount),ox=col*cw,oy=row*ch;
        const cs=Math.cos(s.yaw),sn=Math.sin(s.yaw),corner=(a:number,b:number):P=>[s.x+a*s.w*cs,s.y+b*s.h,-s.d-a*s.w*sn];
        const pts=[corner(-.5,-.5),corner(.5,-.5),corner(.5,.5),corner(-.5,.5)];
        const u0=(ox+2)/(colCount*cw),u1=(ox+cw-2)/(colCount*cw);
        const v1=1-(oy+2)/(rows*ch),v0=1-(oy+ch-2)/(rows*ch),tex=[[u0,v0],[u1,v0],[u1,v1],[u0,v1]];
        for(const j of [0,1,2,0,2,3]){pos.push(...pts[j]);uv.push(...tex[j]);}
      }
      atlas.colorSpace=THREE.SRGBColorSpace;atlas.anisotropy=8;
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      const mat=new THREE.MeshBasicMaterial({map:atlas,color:new THREE.Color(1.30,1.30,1.30)});
      mat.addEventListener('dispose',()=>atlas.dispose());
      const letters=new THREE.Mesh(geo,mat);letters.name='Rainport / enamel lettering atlas';g.add(letters);
    }
  }
  const facade=new THREE.ShaderMaterial({
    vertexShader:`varying vec3 world;varying vec3 n;varying vec3 tint;varying vec3 origin;void main(){
      vec4 p=instanceMatrix*vec4(position,1.); world=p.xyz;n=normal;tint=instanceColor;origin=instanceMatrix[3].xyz;
      gl_Position=projectionMatrix*modelViewMatrix*p;
    }`,
    fragmentShader:`varying vec3 world;varying vec3 n;varying vec3 tint;varying vec3 origin;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){
      float family=hash(floor(origin.xz*.79));
      vec2 p=vec2(abs(n.x)>.5?world.z:world.x,world.y)/(family<.33?vec2(1.12,2.84):family<.68?vec2(2.65,1.41):vec2(1.91,2.10));
      vec2 uv=abs(fract(p)-.5),edge=max(fwidth(p)*.86,vec2(.002));vec2 win=1.-smoothstep(vec2(.295,.24)-edge,vec2(.295,.24)+edge,uv);
      vec2 cell=floor(p);float code=hash(cell+floor((world.x+world.z)*.002));
      float col=.18+.82*smoothstep(.42,.80,code);vec3 glass=mix(vec3(.15,.33,.40),vec3(.85,.50,.21),step(.83,code));
      vec3 wall=tint*(.45+.30*(n.y+.2)+.17*abs(n.x))+vec3(.007,.008,.017);
      float floorBand=1.-smoothstep(.03,.12+fwidth(p.y),abs(fract(p.y)-.5));float core=step(.76,fract((p.x+family*13.)/7.1));
      float lod=1.-smoothstep(.21,.74,max(fwidth(p.x),fwidth(p.y)));vec3 refl=mix(vec3(.013,.024,.038),vec3(.062,.102,.139),smoothstep(0.,1.,n.x*.39+.40));
      wall=mix(wall,wall*.58+refl*.45,win.x*win.y*(1.-abs(n.y)));
      wall+=win.x*win.y*(1.-abs(n.y))*col*glass*(.24+.43*hash(vec2(cell.y,floor(origin.x))))*(1.-.79*core)*lod;
      wall*=1.-.13*floorBand*(1.-abs(n.y))*lod;wall+=vec3(.015,.026,.033)*smoothstep(.74,1.,family)*core;
      float haze=smoothstep(40.,180.,distance(cameraPosition,world))*.44;
      gl_FragColor=vec4(mix(wall,vec3(.047,.059,.101),haze),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const cube=new THREE.BoxGeometry(1,1,1);
  function batch(name:string,entries:Crate[],geo:THREE.BufferGeometry,mat:THREE.Material){
    const mesh=new THREE.InstancedMesh(geo,mat,entries.length);
    entries.forEach((e,i)=>{mesh.setMatrixAt(i,e.mat);mesh.setColorAt(i,e.col);});mesh.computeBoundingSphere();
    mesh.name='Rainport / '+name;g.add(mesh);
  }
  batch('urban fabric',solids,cube,new THREE.MeshLambertMaterial());
  batch('light strips and street markings',lamps,cube,new THREE.MeshBasicMaterial());
  batch('occupied skyline',towers,cube,facade);
  batch('lanterns, lenses and clockwork',globes,new THREE.SphereGeometry(.5,16,10),new THREE.MeshBasicMaterial());
}
export const CITY_MAP: GameMap = {
  level, get difficulty(){return wt('中等');}, get description(){return wt('五个大小路口、茶巷慢线与横穿快车。翻过货栏，按住 Ctrl / C 连过两处低门，再跳过断桥。');},
  accent:CYAN,pickups,hazards,switches:[],decorate
};
