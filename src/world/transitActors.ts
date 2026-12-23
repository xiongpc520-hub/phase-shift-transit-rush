import * as T from 'three';
import type {HazardSpec} from './mapTypes';
type V=[number,number,number];
const COL=new T.Color(),M=new T.Matrix4(),N=new T.Matrix3(),P=new T.Vector3(),Q=new T.Vector3();
class PaintedMesh{
 p:number[]=[];n:number[]=[];c:number[]=[];r:number[]=[];e:number[]=[];
 add(geo:T.BufferGeometry,color:string,shine:number,emit:number,matrix?:T.Matrix4){
  const g=geo.index?geo.toNonIndexed():geo,pa=g.getAttribute('position'),no=g.getAttribute('normal');if(matrix)N.getNormalMatrix(matrix);COL.set(color);
  for(let j=0;j<pa.count;j++){P.fromBufferAttribute(pa,j);Q.fromBufferAttribute(no,j);if(matrix){P.applyMatrix4(matrix);Q.applyMatrix3(N).normalize();}
   this.p.push(P.x,P.y,P.z);this.n.push(Q.x,Q.y,Q.z);this.c.push(COL.r,COL.g,COL.b);this.r.push(shine);this.e.push(emit);}
  if(g!==geo)g.dispose();geo.dispose();
 }
 part(geo:T.BufferGeometry,at:V,scale:V,color:string,sh=.25,em=0,rot:V=[0,0,0]){
  M.compose(new T.Vector3(...at),new T.Quaternion().setFromEuler(new T.Euler(...rot)),new T.Vector3(...scale));this.add(geo,color,sh,em,M);
 }
 box(at:V,sz:V,col:string,sh=.2,em=0){this.part(new T.BoxGeometry(),at,sz,col,sh,em);}
 quad(a:V,b:V,c:V,d:V,col:string,sh=.3,em=0){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...a,...c,...d],3));g.computeVertexNormals();this.add(g,col,sh,em);}
 ell(at:V,scale:V,col:string,sh=.35,em=0){this.part(new T.SphereGeometry(1,14,10),at,scale,col,sh,em);}
 wheel(at:V,radius:number,thick:number,col:string){this.part(new T.CylinderGeometry(1,1,1,20),at,[radius,thick,radius],col,.13,0,[0,0,Math.PI/2]);}
 link(a:V,b:V,r:number,col:string){const start=new T.Vector3(...a),end=new T.Vector3(...b),d=end.clone().sub(start),q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize());M.compose(start.addScaledVector(d,.5),q,new T.Vector3(r,d.length(),r));this.add(new T.CylinderGeometry(1,1,1,10),col,.24,0,M);}
 mesh(name:string){const g=new T.BufferGeometry();for(const [id,vals,k] of [['position',this.p,3],['normal',this.n,3],['color',this.c,3],['aClear',this.r,1],['aGlow',this.e,1]] as const)g.setAttribute(id,new T.Float32BufferAttribute(vals,k));g.computeBoundingSphere();
 const m=new T.ShaderMaterial({vertexColors:true,side:T.DoubleSide,vertexShader:`
 attribute float aClear,aGlow;varying vec3 nrm,eye,col;varying float shine,glow;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);eye=-mv.xyz;nrm=normalMatrix*normal;col=color;shine=aClear;glow=aGlow;gl_Position=projectionMatrix*mv;}`,
 fragmentShader:`varying vec3 nrm,eye,col;varying float shine,glow;void main(){vec3 n=normalize(nrm)*(gl_FrontFacing?1.:-1.),v=normalize(eye);
 vec3 key=normalize((viewMatrix*vec4(-.45,.79,-.36,0.)).xyz),up=normalize((viewMatrix*vec4(0,1,0,0)).xyz);
 float sky=.5+.5*dot(n,up),l=max(0.,dot(n,key)),f=pow(1.-max(0.,dot(n,v)),3.);
 vec3 c=col*(vec3(.27,.34,.39)+sky*.30+vec3(1.02,.90,.72)*l*.72)+col*glow;
 vec3 refl=reflect(-v,n);c+=shine*(f*vec3(.144,.207,.26)+pow(max(0.,dot(refl,key)),24.)*vec3(.62,.48,.31)+.09*smoothstep(.12,.43,dot(refl,up))*vec3(.32,.51,.62));gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});const mesh=new T.Mesh(g,m);mesh.name=name;return mesh;}
}
export function transitVehicle(s:HazardSpec):T.Mesh{
 const g=new PaintedMesh(),{x:hx,y:hy,z:hz}=s.halfExtents,axisX=!!s.path&&Math.abs(s.path.to.x-s.path.from.x)>Math.abs(s.path.to.z-s.path.from.z);
 const w=2*(axisX?hz:hx),d=2*(axisX?hx:hz),h=hy*2;
 const paint=s.color??'#87c7c4',rubber='#182129',trim='#49535a',glass='#213647',metal='#9ca9aa';
 const service=/bus|feeder|van/.test(s.id),bus=/bus/.test(s.id);const pt=(x:number,y:number,z:number):V=>[x*w,y*h,z*d];
 // Each ring is an eight-sided cross section: rolled shoulder, lower rocker and cut corners.
 const ring=(z:number,width:number,bottom:number,top:number,roll:number):V[]=>[
  pt(-width*.82,bottom,z),pt(width*.82,bottom,z),pt(width,bottom+roll,z),pt(width,top-roll*.74,z),
  pt(width*.86,top,z),pt(-width*.86,top,z),pt(-width,top-roll*.74,z),pt(-width,bottom+roll,z)];
 const loft=(sections:V[][],colors:string[],gloss:number)=>{
  for(let k=0;k<sections.length-1;k++)for(let j=0;j<8;j++){const n=(j+1)%8;g.quad(sections[k][j],sections[k][n],sections[k+1][n],sections[k+1][j],colors[j%colors.length],gloss);}
  for(const idx of [0,sections.length-1]){const a=sections[idx];for(let j=1;j<7;j++)g.quad(a[0],a[j],a[j+1],a[0],colors[2],gloss);}
 };
 loft([ring(-.485,.405,-.31,.035,.068),ring(-.395,.485,-.342,.132,.080),ring(.26,.487,-.34,.145,.083),ring(.405,.455,-.29,.094,.079),ring(.485,.355,-.23,.01,.065)],[rubber,trim,paint,paint,paint,paint,paint,trim],.57);
 const kz=service?-.385:-.31,fz=service?.35:.285,topY=service?.425:.36,roofZ=service?-.32:-.225,roofFront=service?.285:.047;
 loft([ring(kz,.402,.085,.17,.024),ring(roofZ,.393,.08,topY,.05),ring(roofFront,.389,.08,topY,.048),ring(fz,.395,.08,.13,.023)],[trim,trim,glass,glass,service?'#798f94':paint,glass,glass,trim],.88);
 // Inset side glazing, pillars, frames and a separate shoulder stripe / door cut.
 for(const side of [-1,1]){
  const x=side*.407,lower=.13,upper=topY-.043,a=roofZ+.026,b=roofFront-.008,count=bus?5:service?3:2;
  for(let j=0;j<count;j++){const z0=a+(b-a)*j/count+.009,z1=a+(b-a)*(j+1)/count-.012;
   g.quad(pt(x,lower,z0),pt(x,lower,z1),pt(x*.947,upper,z1),pt(x*.947,upper,z0),'#39596a',.86);
   g.link(pt(x,lower,z0),pt(x*.947,upper,z0),.017*w,'#53636b');
  }
  g.link(pt(side*.477,-.066,-.36),pt(side*.477,-.066,.335),.008*w,service?'#e4bf83':'#b1c4bf');
  const zh=[-.19,.106];for(const z of zh){g.box(pt(side*.485,.041,z),[.018*w,.025*h,.052*d],'#5f6a6e',.65);}
  // Real round tyres, deep telephone-dial alloys, raised hub/spokes and wheel well shadows.
  const r=Math.min(.239*h,.115*d),wy=-hy+r+.017,wx=side*w*.432;
  for(const zz of [-.30,.30]){const wz=zz*d;g.wheel([wx,wy,wz],r,w*.115,rubber);
   g.wheel([side*w*.491,wy,wz],r*.70,w*.012,'#879399');g.wheel([side*w*.498,wy,wz],r*.54,w*.005,'#323f4a');
   for(let k=0;k<5;k++){const t=k*Math.PI*.4;g.link([side*w*.498,wy+Math.sin(t)*r*.16,wz+Math.cos(t)*r*.16],[side*w*.498,wy+Math.sin(t+.15)*r*.53,wz+Math.cos(t+.15)*r*.53],r*.07,metal);}
   g.wheel([side*w*.499,wy,wz],r*.20,w*.002,metal);
  }
  g.ell(pt(side*.30,-.04,.473),[w*.072,h*.031,d*.013],'#e7e6c7',.3,1.3);
  g.ell(pt(side*.30,-.047,-.477),[w*.068,h*.034,d*.012],'#e85f58',.22,1.);
  g.box(pt(side*.455,-.043,.36),[.015*w,.03*h,.077*d],'#e0aa59',.2,.8);
 }
 g.box(pt(0,-.21,.467),[.43*w,.085*h,.025*d],rubber);
 for(const z of [-.48,.483])g.box(pt(0,-.157,z),[w*.18,h*.059,.013*d],'#c6ba94',.3);
 if(service){g.box(pt(0,topY+.027,-.16),[w*.52,h*.066,d*.20],'#68777c');for(let j=0;j<5;j++)g.box(pt(0,topY+.062,-.22+j*.025),[w*.42,h*.007,.009*d],trim);}
 else {g.box(pt(0,topY+.040,-.035),[w*.27,h*.075,.073*d],'#e6b76b',.3,.5);}
 const mesh=g.mesh(bus?'V6 / electric articulated shuttle':service?'V6 / market service van':'V6 / low-slung transit cab');mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox!;
 const fit=(half:number,lo:number,hi:number)=>Math.min(1,half/Math.max(.001,Math.abs(lo),Math.abs(hi)));
 mesh.geometry.scale(fit(w/2,b.min.x,b.max.x),fit(h/2,b.min.y,b.max.y),fit(d/2,b.min.z,b.max.z));mesh.geometry.computeBoundingBox();
 mesh.rotation.y=axisX?Math.PI/2:0;return mesh;
}
export function transitRobot(s:HazardSpec):T.Mesh{
 const g=new PaintedMesh(),{x:w,y:h,z:d}=s.halfExtents,cls=s.color??'#c78959',steel='#566b73',joint='#233138';
 const p=(x:number,y:number,z:number):V=>[x*w,y*h,z*d];const shape=(a:V,sc:V,c:string,v=.42,e=0)=>g.ell(p(...a),p(...sc),c,v,e);
 // A delivery automaton: curved ceramic shell, continuous dark visor, two articulated
 // support struts and an asymmetrical parcel sling. No humanoid skin or human anatomy assets.
 shape([0,.66,.015],[.69,.29,.66],'#a4aaa5');shape([0,.66,.26],[.66,.204,.53],'#172d3a',.95);
 for(const i of [-1,1]){shape([i*.265,.685,.741],[.084,.052,.031],'#b4edda',.3,.95);}
 shape([0,.20,0],[.65,.32,.53],cls);shape([0,.24,.26],[.535,.25,.33],'#abb1a4');
 g.box(p(0,.17,.59),p(.47,.10,.06),'#283940',.6);g.box(p(.04,.17,.628),p(.23,.028,.01),'#abdacc',.3,.65);
 shape([0,-.20,0],[.44,.17,.39],joint);g.link(p(0,.38,0),p(0,.55,0),w*.23,joint);
 for(const side of [-1,1]){
  shape([side*.68,.316,0],[.228,.127,.241],steel);const elbow=p(side*.80,-.014,side*.09),hand=p(side*.79,-.24,.20);
  g.link(p(side*.68,.29,0),elbow,.102*w,joint);shape([side*.78,.105,.04],[.154,.17,.16],cls);g.ell(elbow,p(.14,.095,.15),steel);
  g.link(elbow,hand,w*.11,joint);g.ell(hand,p(.155,.113,.16),'#768987');
  const knee=p(side*.31,-.58,.10);g.link(p(side*.29,-.24,-.02),knee,w*.175,joint);g.ell(knee,p(.23,.14,.27),steel);
  g.link(knee,p(side*.32,-.86,-.10),w*.12,steel);shape([side*.31,-.85,.074],[.29,.14,.446],'#40525a');
  shape([side*.31,-.77,.01],[.23,.17,.25],cls);
 }
 g.box(p(-.31,.0,-.46),p(.45,.31,.20),'#6e725f',.25);
 const m=g.mesh('V6 / articulated ferry courier');return m;
}
