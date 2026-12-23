import * as T from 'three';
import {atmosphericQuality} from './qualityUniforms';
import {rampHeight} from './level1';
import type {LevelData} from '../engine/types';
type V=[number,number,number];
const add=(a:V,b:V):V=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const mul=(a:V,f:number):V=>[a[0]*f,a[1]*f,a[2]*f];
const sub=(a:V,b:V):V=>add(a,mul(b,-1));
const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=(a:V)=>mul(a,1/(Math.hypot(...a)||1));
const pos=(x:number,y:number,d:number):V=>[x,y,-d];
// A single baked mesh per zone carries real thickness, directional key light and depth,
// rather than an emissive outline around each box. Scenery never enters the physics world.
export function cinematicSet(level:LevelData):T.Group{
 const grp=new T.Group();grp.name='V6 / original architectural set';
 const zone=level.id==='city'?1:level.id==='puzzle'?2:level.id==='extreme'?3:0;
 const positions:number[]=[],colors:number[]=[],normals:number[]=[],lights:number[]=[];
 const sp:number[]=[],suv:number[]=[];const rgb=new T.Color();
 function tri(a:V,b:V,c:V,color:string,emit=0){
  const n=norm(cross(sub(b,a),sub(c,a)));rgb.set(color);
  for(const v of [a,b,c]){positions.push(...v);normals.push(...n);colors.push(rgb.r,rgb.g,rgb.b);lights.push(emit);}
 }
 function quad(a:V,b:V,c:V,d:V,col:string,em=0){tri(a,b,c,col,em);tri(a,c,d,col,em);}
 function beam(a:V,b:V,w:number,h:number,col:string,em=0){
  const u=norm(sub(b,a));let right=norm(cross(u,Math.abs(u[1])>.96?[1,0,0]:[0,1,0]));right=mul(right,w/2);
  const top=mul(norm(cross(norm(right),u)),h/2);const shape=(v:V)=>[add(add(v,right),top),add(sub(v,right),top),sub(sub(v,right),top),add(sub(v,top),right)];
  const aa=shape(a),bb=shape(b);for(let j=0;j<4;j++)quad(aa[j],bb[j],bb[(j+1)%4],aa[(j+1)%4],col,em);
  quad(aa[3],aa[2],aa[1],aa[0],col,em);quad(bb[0],bb[1],bb[2],bb[3],col,em);
 }
 function block(x:number,y:number,d:number,w:number,h:number,l:number,c:string,e=0){beam(pos(x,y,d-l/2),pos(x,y,d+l/2),w,h,c,e);}
 function taper(x:number,d:number,y:number,lo:number,hi:number,h:number,n:number,col:string,dx=0,dz=0){
  const r=(i:number,rad:number,j:number)=>pos(x+Math.cos(i*2*Math.PI/n)*rad+dx*j,y+h*j,d+Math.sin(i*2*Math.PI/n)*rad+dz*j);
  for(let i=0;i<n;i++){quad(r(i,lo,0),r(i+1,lo,0),r(i+1,hi,1),r(i,hi,1),col);
   if(hi>.05)tri(pos(x+dx,y+h,d+dz),r(i,hi,1),r(i+1,hi,1),col);}
 }
 function arc(cx:number,cy:number,d:number,rx:number,ry:number,a0:number,a1:number,w:number,col:string,n=18){
  let a=pos(cx+rx*Math.cos(a0),cy+ry*Math.sin(a0),d);
  for(let j=1;j<=n;j++){const t=a0+(a1-a0)*j/n,b=pos(cx+rx*Math.cos(t),cy+ry*Math.sin(t),d);beam(a,b,w,w*.66,col);a=b;}
 }
 function ground(x:number,z:number):number|null{
  let y:number|null=null;for(const b of level.colliders){if(b.layer!==1)continue;let top:number;
   if(b.kind==='ramp'){if(x<b.minX||x>b.maxX||z<b.minZ||z>b.maxZ)continue;top=rampHeight(b,x,z);}
   else{if(b.isBarrier||b.wallRunnable)continue;const dx=x-b.center.x,dz=z-b.center.z,cs=Math.cos(b.yaw),sn=Math.sin(b.yaw);
    if(Math.abs(cs*dx-sn*dz)>b.halfExtents.x||Math.abs(sn*dx+cs*dz)>b.halfExtents.z)continue;top=b.center.y+b.halfExtents.y;}
   if(y===null||y<top)y=top;
  }return y;
 }
 function shadow(x:number,d:number,xx:number,dd:number,w:number){
  const dx=xx-x,dz=d-dd,len=Math.hypot(dx,dz);if(len<.01)return;const qx=-dz*w/len,qz=dx*w/len;
  const around:[[number,number],[number,number],[number,number],[number,number]]=[[x+qx,-d+qz],[x-qx,-d-qz],[xx-qx,-dd-qz],[xx+qx,-dd+qz]];
  const y=around.map(a=>ground(a[0],a[1]));if(y.some(n=>n===null)||Math.max(...y as number[])-Math.min(...y as number[])>.34)return;
  for(const i of [0,1,2,0,2,3]){sp.push(around[i][0],y[i]!+.042,around[i][1]);suv.push(i===0||i===3?0:1,i<2?0:1);}
 }
 if(zone===0){
  // Landing terminal: cantilever roofs, full-height ribs, suspended warm luminaires,
  // an off-line covered concourse and a large alignment dish above the first descent.
  for(const side of [-1,1])for(const [a,b,y] of [[-8,19,0],[52,73,-10.5],[269,289,-10.5],[543,567,-27]]){
   const x=side*9.6;
   for(let d=a;d<b;d+=7){
    const span=Math.min(6.85,b-d),z=d+span/2;
    block(side*12.1,y+1.2,z,5,2.7,span,'#334653');
    block(side*12.1,y+1.95,z,5.16,.23,span,'#a99879');
    beam(pos(x,y-2,d),pos(x+side*.75,y+6,d),.32,.42,'#66747b');
    beam(pos(x+side*.75,y+6,d),pos(side*7.85,y+7.2,d+1.0),.32,.24,'#a58868');
    for(let k=0;k<3;k++)beam(pos(side*(7.55+k*.98),y+7.2-k*.28,d+.1),pos(side*(7.55+k*.98),y+7.2-k*.28,d+span),.65,.13,k===1?'#6d8b92':'#4a5a65');
    block(side*8.52,y+6.62,z,.13,.09,span*.65,'#f7c687',.8);
    const xa=side*11.5;
    for(let k=0;k<3;k++){const dz=d+.65+k*1.8;block(xa,y+3.65,dz,.19,2.5,1.57,k%2?'#497381':'#3a6578');block(xa-side*.12,y+3.2,dz,.13,.09,1.53,'#a79e88');}
    beam(pos(xa,y+2.4,d),pos(xa,y+4.3,d+span),.13,.10,'#b99f7a');
    shadow(side*6.55,d+1,side*.9,d+4.7,.20);shadow(side*6.65,d+3,side*4.1,d+4.3,.44);
   }
  }
  arc(19.5,7.8,46,8.5,8.5,.10,Math.PI*1.88,.50,'#a29078',33);
  arc(19.5,7.8,46.8,7.7,7.7,.22,Math.PI*1.69,.20,'#a2a99c',30);
 }else if(zone===1){
  // Five road crossings stay clear: the shop roofs sit on the actual curb walls,
  // not in traffic or shortcut space. The different bay widths prevent wallpaper repetition.
  for(const side of [-1,1])for(const [a,b] of [[-7.5,5.5],[13.8,18.6],[36.5,65.5],[76.1,105.4],[175,197.2],[206.2,218.7]]){
   for(let d=a,idx=0;d<b-1.4;idx++){const length=Math.min(b-d,4.2+(idx%3)*.92),z=d+length/2,front=side*10.88;
    const tone=['#a26246','#5e827e','#a78864'][(idx+(side>0?1:0))%3];
    // Folded weather canopies and brackets, not boxes painted over the facade.
    const xs=[10.94,11.77,13.28],ys=[4.15,5.11,5.25];
    for(let j=0;j<2;j++)quad(pos(side*xs[j],ys[j],d),pos(side*xs[j+1],ys[j+1],d),pos(side*xs[j+1],ys[j+1],d+length-.16),pos(side*xs[j],ys[j],d+length-.16),tone);
    block(front,4.10,z,.13,.21,length-.14,tone);block(front-side*.08,4.01,z,.06,.055,length*.82,'#e9b778',.8);
    beam(pos(front,3.34,d+.18),pos(side*10.58,4.16,d+.18),.07,.08,'#796b59');
    for(const t of [.20,.73]){const sd=d+t*length;block(side*10.96,2.35,sd,.15,3.05,.14,'#516a6b');}
    block(side*11.58,5.63,z,.90,.62,length*.70,'#4f5457');
    if(idx%2===0){const fanZ=d+length*.65;
     for(let j=0;j<4;j++){const θ=j*Math.PI*.5;beam(pos(side*10.86,4.88+.24*Math.sin(θ),fanZ+.24*Math.cos(θ)),pos(side*10.86,4.88+.05*Math.sin(θ+.9),fanZ+.05*Math.cos(θ+.9)),.10,.075,'#a4a79a');}
    }
    shadow(side*10.45,d+.8,side*7.2,d+2.0,1.12);d+=length;
   }
  }
  // Canopy garlands: warm rice-paper lanterns are revolved, framed and suspended
  // from catenaries above safe headroom. They break the rectangular skyline at street level.
  for(const [di,d] of [15.2,39,82,184].entries()){
   const points:V[]=[];for(let j=0;j<=12;j++){const x=-12+j*2,t=x/12;points.push(pos(x,7.6+2.3*t*t,d+.50*t));
    if(j)beam(points[j-1],points[j],.046,.046,'#434a4c');
    if(j===0||j===12||j%2!==0)continue;const cy=7.45+2.3*t*t-.48,sz=di===0?.53:.43;
    const color=j%4===0?'#dc8358':'#ddad74',slats=12;
    const profile=[[.04,.70],[.67,.58],[1.,.25],[1.,-.26],[.65,-.60],[.16,-.65]];
    const po=(j:number,h:number,r:number)=>pos(x+Math.cos(j*2*Math.PI/slats)*r*sz,cy+h*sz,d+.50*t+Math.sin(j*2*Math.PI/slats)*r*sz);
    for(let k=1;k<profile.length;k++)for(let j=0;j<slats;j++){
     quad(po(j,profile[k-1][1],profile[k-1][0]),po(j+1,profile[k-1][1],profile[k-1][0]),
          po(j+1,profile[k][1],profile[k][0]),po(j,profile[k][1],profile[k][0]),j%4===0?'#995640':color,j%4===0?.18:.54);
    }
    const zz=d+.5*t;beam(pos(x,cy+.7*sz,zz),points[j],.037,.037,'#6a5551');
    block(x,cy-.67*sz,zz,.25,.095,.25,'#9d7448');
    beam(pos(x,cy-.70*sz,zz),pos(x+.035,cy-1.3*sz,zz),.055,.055,'#ae6451');
   }
  }
  // Hand-drawn copper fish, the ferry-market's sign. Keep its silhouette off-center.
  for(const si of [-1,1]){
   const x=si*9.1,d=si<0?13.6:47,cy=5.25;
   beam(pos(si*12.3,cy+1.3,d),pos(x,cy+1.3,d),.13,.12,'#778381');
   beam(pos(x,cy+1.3,d),pos(x,cy+.33,d),.055,.055,'#7b7c69');
   const f=(dx:number,dy:number)=>pos(x+si*dx,cy+dy,d);
   const outline=[[-1.27,.04],[-.80,.51],[-.10,.64],[.63,.36],[.94,.05],[.59,-.30],[-.11,-.51],[-.79,-.31]];
   for(let j=0;j<outline.length;j++){const a=outline[j],b=outline[(j+1)%outline.length];tri(f(0,0),f(a[0],a[1]),f(b[0],b[1]),'#b77f56');beam(f(a[0],a[1]),f(b[0],b[1]),.067,.078,'#e6cc92',.50);}
   tri(f(-1.08,.05),f(-1.65,.48),f(-1.65,-.43),'#c79466');block(x+si*.54,cy+.17,d-.07,.11,.11,.10,'#142729');
  }
  // A real, visually supported sign bridge rather than a sign floating in midair.
  for(const side of [-1,1]){beam(pos(side*13,.05,4),pos(side*12.6,8.5,4),.34,.34,'#58676b');beam(pos(side*12.6,8.5,4),pos(side*3.5,7.45,7.1),.25,.22,'#879191');
   for(let i=0;i<4;i++)beam(pos(side*(11.5-i*2),8.1-i*.15,4.3+i*.65),pos(side*(9.9-i*1.9),7.45-i*.11,5.0+i*.6),.09,.08,'#627574');
   shadow(side*9,5,side*1.4,9.2,.21);}
 }else if(zone===2){
  // Solid brass ribs make the observatory legible as architecture, not floating wire circles.
  for(const d of [3,22,47,74,102,131,165,199]){
   const R=d>35?20:14;
   for(const s of [-1,1]){taper(s*(R+.8),d,-8,2.6,1.15,13,8,'#506968');
    arc(0,3.8,d,R,9.0,s<0?Math.PI*.50:0,s<0?Math.PI:Math.PI*.50,.46,'#9e8c68',14);
    arc(0,3.7,d+.65,R+.12,9.1,s<0?Math.PI*.60:.07,s<0?Math.PI*.99:Math.PI*.43,.16,'#778c83',14);
    for(let j=0;j<4;j++)block(s*(R+.8),5.0+j*.53,d,.96,.13,2.4,'#b49a6e');
   }
   shadow(-5.1,d+.3,3.5,d+3.1,.20);
  }
 }else{
  // Split mineral strata and asymmetrical weathered stems, always outside jump corridors.
  for(let i=0;i<18;i++){const s=i%2?-1:1, x=s*(19+(i*31%17)),d=3+i*9.4,top=6+(i*7%15);
   taper(x,d,-28,5.1,3.1,top+28,6,'#493b4d',s*1.9,1.2);
   taper(x+s*1.9,d+1.2,top,3.1,.14,6+i%5,6,'#595063',s*1.9,-1.8);
   for(let j=0;j<3;j++)taper(x+s*1.7,d+.8,top-j*.62,3.25-j*.061,3.21-j*.06,.16,6,j===0?'#ae7d70':'#6e5961');
  }
 }
 if(positions.length){
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setAttribute('aEmit',new T.Float32BufferAttribute(lights,1));g.computeBoundingSphere();
 const air=['#897f8e','#475e76','#6e8587','#81535e'][zone],sun=['#ebba82','#e6bb94','#bbbba2','#dc9c86'][zone];
 const mat=new T.ShaderMaterial({vertexColors:true,side:T.DoubleSide,uniforms:{uShade:atmosphericQuality.shadow,uRange:atmosphericQuality.range,uAir:{value:new T.Color(air)},uSun:{value:new T.Color(sun)}},
 vertexShader:`attribute float aEmit;varying vec3 vP,vN,vC;varying float vE;void main(){vP=position;vN=normal;vC=color;vE=aEmit;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform vec3 uAir,uSun;uniform float uShade,uRange;varying vec3 vP,vN,vC;varying float vE;void main(){
 vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.),V=normalize(cameraPosition-vP);float key=max(0.,dot(n,normalize(vec3(-.57,.74,-.36)))),sky=.5+.5*n.y;
 float bounce=mix(.54,.27+.35*sky,uShade);vec3 c=vC*(vec3(bounce)+key*(.60+uSun*.55))+vE*vC;
 float rim=pow(1.-abs(dot(n,V)),3.);c+=.075*rim*uSun;
 c=mix(c,uAir,smoothstep(33.,min(uRange*.92,240.),distance(cameraPosition,vP))*.71);
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});const m=new T.Mesh(g,mat);m.name='V6 / daylight architecture';grp.add(m);}
 if(sp.length){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(sp,3));g.setAttribute('uv',new T.Float32BufferAttribute(suv,2));
 const mat=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,uniforms:{uShade:atmosphericQuality.shadow},
 vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform float uShade;varying vec2 vUv;void main(){float foot=smoothstep(0.,.2,vUv.y)*(1.-smoothstep(.6,1.,vUv.y));float pen=smoothstep(0.,.20,vUv.x)*(1.-smoothstep(.67,1.,vUv.x));gl_FragColor=vec4(.008,.012,.019,.50*uShade*foot*pen);}`});
 const m=new T.Mesh(g,mat);m.renderOrder=1;m.name='V6 / cast penumbrae';grp.add(m);}
 return grp;
}
