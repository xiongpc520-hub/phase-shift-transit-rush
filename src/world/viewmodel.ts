import * as THREE from 'three';
import {rigProjection} from './viewPose';
import { COLOR_AMBER, COLOR_INDIGO_EDGE, LAYER_AMBER, RUN_SPEED } from '../config/constants.js';
import type { ActivePhase, MoveState } from '../engine/types.js';

type V = [number, number, number];
type Side = -1 | 1;
type Paint = { tint: THREE.Color; gloss: number; emission: number; fabric: number };
type Joint = { pivot: V; strength: number };
type Ring = [zDistance: number, radiusX: number, radiusY: number, shiftX?: number, shiftY?: number];
const TAU = Math.PI * 2, UPPER = .246, FORE = .258;
const FWD = new THREE.Vector3(0, 0, -1);
const V0: V = [0, 0, 0];
const paint = (css: string, gloss: number, emission = 0, fabric = 0): Paint =>
  ({ tint: new THREE.Color(css), gloss, emission, fabric });
const weave = paint('#293947', .15, 0, .9), seam = paint('#44565d', .23, 0, .45);
const rubber = paint('#151e25', .15), carbon = paint('#374b53', .42, 0, .3);
const ceramic = paint('#d9d6c8', .63), ceramicEdge = paint('#eee9d7', .68);
const metal = paint('#70868a', .81), ink = paint('#273638', .25);
const lamp = paint('#ebf3e8', .35, 1), dimLamp = paint('#c6d7cd', .35, .60);
const inert: Joint = { pivot: V0, strength: 0 };
const full: [number, number] = [0, TAU];
const signPow = (n: number, e: number) => Math.sign(n) * Math.abs(n) ** e;

class PartBuilder {
  private pos: number[] = [];
  private indices: number[] = [];
  private colors: number[] = [];
  private props: number[] = [];
  private hinges: number[] = [];

  private point(p: THREE.Vector3, brush: Paint, joint: Joint): number {
    const i = this.pos.length / 3, c = brush.tint;
    this.pos.push(p.x, p.y, p.z); this.colors.push(c.r, c.g, c.b);
    this.props.push(brush.gloss, brush.emission, brush.fabric, joint.strength);
    this.hinges.push(...joint.pivot);
    return i;
  }

  // Convex, tapered elliptical/superelliptical sections. Partial arcs form separate bevelled plates.
  shell(rings: readonly Ring[], brush: Paint, arc: [number, number] = full, count = 16,
        exponent = 1, origin: V = V0, rotation?: THREE.Quaternion, joint: Joint = inert): void {
    const closed = arc[1] - arc[0] >= TAU - .00001;
    const cols = closed ? count : count + 1, start = this.pos.length / 3;
    const tmp = new THREE.Vector3(), offset = new THREE.Vector3(...origin);
    const add = (x: number, y: number, z: number) => {
      tmp.set(x, y, z); if (rotation) tmp.applyQuaternion(rotation); tmp.add(offset);
      return this.point(tmp, brush, joint);
    };
    for (const [d, rx, ry, sx = 0, sy = 0] of rings) {
      for (let j = 0; j < cols; j++) {
        const theta = arc[0] + (arc[1] - arc[0]) * j / count;
        add(sx + rx * signPow(Math.cos(theta), exponent), sy + ry * signPow(Math.sin(theta), exponent), -d);
      }
    }
    for (let row = 0; row < rings.length - 1; row++) for (let col = 0; col < count; col++) {
      const j = (col + 1) % cols;
      const a = start + row * cols + col, d = start + row * cols + j;
      const b = a + cols, c = d + cols;
      this.indices.push(a, b, c, a, c, d);
    }
    if (closed) {
      for (const end of [0, rings.length - 1]) {
        const r = rings[end], center = add(r[3] ?? 0, r[4] ?? 0, -r[0]);
        for (let i = 0; i < count; i++) {
          const a = start + end * cols + i, b = start + end * cols + (i + 1) % cols;
          if (end === 0) this.indices.push(center, a, b); else this.indices.push(center, b, a);
        }
      }
    }
  }

  // Rounded, tapered segments can follow any line: glove phalanges, actuator pins and elbow pivots.
  segment(a: V, b: V, rx: number, ry: number, brush: Paint, joint: Joint = inert, endScale = .82): void {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = dir.length();
    if (len < .00001) return;
    const rot = new THREE.Quaternion().setFromUnitVectors(FWD, dir.multiplyScalar(1 / len));
    this.shell([[0, rx * .61, ry * .61], [len * .15, rx, ry], [len * .65, rx * .98, ry],
      [len * .87, rx * endScale, ry * endScale], [len, rx * endScale * .52, ry * endScale * .52]],
    brush, full, 12, .86, a, rot, joint);
  }

  finish(name: string): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.name = name;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('aSurface', new THREE.Float32BufferAttribute(this.props, 4));
    g.setAttribute('aHinge', new THREE.Float32BufferAttribute(this.hinges, 3));
    g.setIndex(this.indices);
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

function upperGeometry(): THREE.BufferGeometry {
  const b = new PartBuilder();
  b.shell([[0,.075,.071],[.030,.080,.069],[.112,.068,.060],[.183,.058,.052],[UPPER,.047,.049]], weave, full, 20);
  b.shell([[.023,.077,.068],[.034,.081,.073],[.102,.072,.065],[.119,.066,.060]], carbon,[.14,2.96],14,.88);
  b.shell([[.038,.080,.073],[.045,.083,.075],[.086,.076,.069],[.097,.072,.065]], ceramic,[.28,2.68],14,.91);
  for (const [z, r] of [[.146,.064],[.160,.062],[.175,.060],[.190,.057],[.205,.055]]) {
    b.shell([[z,r,r*.89],[z+.0025,r+.002,r*.89+.002],[z+.006,r-.001,r*.89]], seam, full, 16);
  }
  return b.finish('Relay / articulated sleeve');
}

function foreGeometry(): THREE.BufferGeometry {
  const b = new PartBuilder();
  b.shell([[-.025,.039,.042],[-.012,.054,.053],[.017,.061,.058],[.077,.062,.055],
    [.147,.052,.047],[.218,.038,.035],[FORE,.035,.032]], weave, full, 22);
  // A distinct curved elbow cup, its hinge with recessed axle and a contrasting rim.
  b.shell([[-.032,.035,.039],[-.020,.057,.058],[.004,.067,.065],[.040,.066,.063],[.060,.059,.055]],
    carbon,[-.16,3.28],17,.84);
  b.shell([[-.023,.048,.052],[-.010,.064,.066],[.013,.069,.069],[.035,.066,.064],[.049,.061,.059]],
    ceramic,[.26,2.90],15,.80);
  for (const s of [-1,1]) {
    b.segment([s*.050,.004,-.012],[s*.069,.004,-.012],.025,.025,metal);
    b.segment([s*.064,.004,-.012],[s*.071,.004,-.012],.016,.016,rubber);
    b.segment([s*.069,.004,-.012],[s*.073,.004,-.012],.008,.008,dimLamp);
  }
  // Braced forearm: dark carrier underneath two overlapping porcelain shells.
  b.shell([[.045,.061,.056],[.054,.066,.063],[.103,.064,.060],[.167,.053,.052],[.203,.044,.042]],
    carbon,[.11,3.03],19,.80);
  b.shell([[.050,.061,.057],[.060,.068,.066],[.095,.068,.067],[.143,.059,.058],[.156,.051,.051]],
    ceramic,[.25,2.83],18,.79);
  b.shell([[.142,.054,.054],[.151,.058,.059],[.181,.052,.053],[.204,.044,.043]],
    ceramicEdge,[.45,2.68],15,.84);
  // Flush dual phase inlays running along different facets: a long rail and four pulse indices.
  b.shell([[.065,.069,.067],[.076,.070,.069],[.110,.066,.066],[.139,.059,.060]],
    lamp,[1.03,1.155],3,.79);
  for (const [z, r] of [[.079,.069],[.095,.068],[.111,.065],[.127,.062]]) {
    b.shell([[z,r,.001+r],[z+.006,r-.001,r]], ink,[1.81,2.22],4,.82);
  }
  b.shell([[.156,.058,.060],[.179,.053,.055],[.193,.050,.050]], dimLamp,[1.16,1.32],4,.83);
  // Compression cuff and narrow ceramic lip make the wrist joint read independently from the sleeve.
  b.shell([[.201,.041,.039],[.207,.046,.043],[.220,.044,.043],[.225,.040,.039]], rubber,full,18,.84);
  b.shell([[.208,.045,.043],[.210,.047,.045],[.216,.046,.045],[.218,.044,.042]], metal,full,18,.83);
  b.shell([[.223,.039,.036],[.229,.042,.039],[.238,.040,.038],[.241,.037,.035]], carbon,full,18);
  b.shell([[.230,.043,.040],[.235,.043,.040]], lamp,[.25,2.49],12);
  b.shell([[.240,.037,.035],[.247,.040,.036],[FORE+.007,.034,.033]], rubber,full,18);
  return b.finish('Relay / ceramic bracer and elbow articulation');
}

function handGeometry(): THREE.BufferGeometry {
  const b = new PartBuilder();
  b.shell([[-.014,.033,.029],[.003,.038,.031],[.028,.045,.032,0,.001],[.058,.053,.030,-.002,.005],
    [.083,.053,.028,0,.007],[.102,.046,.019,0,.010],[.109,.036,.013,0,.010]], carbon,full,24,.70);
  // Raised dorsal shield with bevels and a two-stroke, split-phase insignia.
  b.shell([[.009,.030,.027,0,.003],[.019,.043,.036,0,.003],[.046,.048,.037,-.002,.006],
    [.070,.049,.033,0,.007],[.081,.043,.027,0,.007]], rubber,[.21,2.92],17,.76);
  b.shell([[.015,.033,.032,0,.004],[.023,.042,.038,0,.004],[.046,.047,.040,-.002,.006],
    [.065,.047,.037,0,.007],[.075,.040,.031,0,.008]], ceramic,[.41,2.73],16,.73);
  b.shell([[.027,.044,.040,0,.005],[.035,.046,.041,-.001,.006],[.054,.047,.039,0,.008]],
    ink,[1.36,1.94],7,.72);
  b.segment([-.008,.047,-.032],[-.003,.049,-.049],.0025,.0017,lamp);
  b.segment([.001,.048,-.035],[.005,.048,-.047],.0019,.0014,lamp);

  // Four staggered fingers. Each has three separately tapered phalanges, exposed joint gaps,
  // a moulded knuckle and a hard dorsal tip. The thumb has its own diagonal silhouette.
  const fingers: ReadonlyArray<[number,number,number,number]> = [
    [-.038,.093,1.03,.0115],[-.013,.102,1.07,.012],[.013,.100,.99,.0114],[.037,.088,.80,.0100]
  ];
  for (let i=0;i<fingers.length;i++) {
    const [x,z,length,r]=fingers[i], splay=(i-1.5)*.003;
    const a:V=[x,.015,-z], b1:V=[x+splay,.016,-z-.034*length],
      c:V=[x+1.6*splay,-.001,-z-.054*length], d:V=[x+1.8*splay,-.026,-z-.052*length];
    const hinge:Joint={pivot:a,strength:.82+.045*i};
    b.segment([x,.018,-z+.013],[x,.021,-z-.006],r*1.14,r*.95,metal);
    b.segment([x,.024,-z+.013],[x,.025,-z-.006],r*.94,r*.68,ceramicEdge);
    b.segment(a,b1,r,r*.96,carbon,hinge,.94);
    b.segment([x,.024,-z-.006],[b1[0],.025,-z-.027*length],r*.82,r*.55,i===0||i===3?ceramic:metal,hinge);
    b.segment(b1,c,r*.91,r*.93,rubber,hinge,.86);
    b.segment([b1[0],b1[1]+.005,b1[2]-.001],[c[0],c[1]+.005,c[2]],r*.72,r*.67,carbon,hinge);
    b.segment(c,d,r*.84,r*.85,carbon,hinge,.79);
    b.segment([d[0],d[1]+.009,d[2]-.002],d,r*.74,r*.70,seam,hinge);
  }
  const a:V=[-.037,-.001,-.034],t1:V=[-.066,-.011,-.054],
    t2:V=[-.079,-.013,-.078],tip:V=[-.069,-.023,-.100];
  const thumb:Joint={pivot:a,strength:.48};
  b.segment(a,t1,.019,.016,carbon,thumb);
  b.segment(t1,t2,.016,.014,carbon,thumb,.90);
  b.segment([-.063,-.003,-.055],[-.075,-.006,-.074],.013,.009,ceramic,thumb);
  b.segment(t2,tip,.013,.012,rubber,thumb);
  return b.finish('Relay / five-digit articulating glove');
}

const VERTEX=`
  attribute vec4 aSurface; attribute vec3 aHinge;
  uniform float uRelease,uFovFit,uAspect,uSide;
  varying vec3 vTint,vNormal,vView,vLocal; varying vec3 vSurface;
  ${rigProjection}
  void main() {
    float a=uRelease*aSurface.w;
    mat2 curl=mat2(cos(a),sin(a),-sin(a),cos(a));
    vec3 p=position, n=normal;
    p.yz=aHinge.yz+curl*(p.yz-aHinge.yz); n.yz=curl*n.yz;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    gl_Position=rigClip(mv,projectionMatrix,uFovFit,uAspect,uSide);
    vTint=color; vNormal=normalMatrix*n; vView=-mv.xyz; vLocal=p; vSurface=aSurface.xyz;
  }`;
const FRAGMENT=`
  uniform vec3 uPhase; varying vec3 vTint,vNormal,vView,vLocal; varying vec3 vSurface;
  void main() {
    vec3 n=normalize(vNormal), v=normalize(vView), light=normalize(vec3(-.38,.84,.48));
    float lam=max(dot(n,light),0.), rim=pow(1.-abs(dot(n,v)),2.);
    float spec=pow(max(dot(n,normalize(light+v)),0.),mix(12.,48.,vSurface.x));
    float stitch=(vLocal.x*1.1+vLocal.z)*860.;
    float textile=.5+.5*sin(stitch)*sin(890.*vLocal.y-235.*vLocal.z);
    textile*=1.-smoothstep(.6,3.,fwidth(stitch));
    vec3 surf=vTint*(.48+.68*lam+.13*rim)*(1.-.09*vSurface.z*textile);
    surf+=vec3(.27,.34,.37)*(spec*vSurface.x+.11*rim);
    float emiss=vSurface.y;
    surf=mix(surf,uPhase*(1.34+.48*lam)+vec3(.035)*lam,clamp(emiss,0.,1.));
    gl_FragColor=vec4(surf,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
type Arm = { side:Side; upper:THREE.Mesh; fore:THREE.Mesh; hand:THREE.Mesh; mat:THREE.ShaderMaterial };

export class FirstPersonArms {
  private readonly root=new THREE.Group();
  private readonly geos=[upperGeometry(),foreGeometry(),handGeometry()];
  private readonly arms:Arm[]=[];
  private readonly shoulder=new THREE.Vector3(); private readonly elbow=new THREE.Vector3(); private readonly wrist=new THREE.Vector3();
  private readonly axis=new THREE.Vector3(); private readonly pole=new THREE.Vector3(); private readonly bone=new THREE.Vector3();
  private phase:ActivePhase=LAYER_AMBER;
  private stride=0; private run=0; private sprint=0; private slide=0;
  private air=0; private left=0; private right=0; private disposed=false;

  constructor(private readonly camera:THREE.PerspectiveCamera) {
    this.root.name='Relay / first-person runner';
    for (const side of [-1,1] as const) {
      const mat=new THREE.ShaderMaterial({name:'Relay / glove '+(side<0?'L':'R'),vertexShader:VERTEX,fragmentShader:FRAGMENT,
        vertexColors:true,depthTest:true,depthWrite:true,uniforms:{
          uRelease:{value:0},uFovFit:{value:1},uAspect:{value:1.68},uSide:{value:side},
          uPhase:{value:new THREE.Color(COLOR_AMBER)}
        }});
      const parts=this.geos.map(g=>{
        const mesh=new THREE.Mesh(g,mat); mesh.name=(side<0?'L / ':'R / ')+g.name;
        mesh.frustumCulled=false; mesh.renderOrder=9100; mesh.scale.x=side; this.root.add(mesh); return mesh;
      });
      this.arms.push({side,upper:parts[0],fore:parts[1],hand:parts[2],mat});
    }
    camera.add(this.root);this.reset();
  }

  reset():void {
    if (this.disposed) return;
    this.stride=0;this.run=this.sprint=this.slide=this.air=this.left=this.right=0;
    for (const arm of this.arms) this.pose(arm,false);
    this.root.visible=false;
  }

  update(dt:number,speed:number,state:MoveState,phase:ActivePhase,running:boolean,sprinting:boolean,motionEnabled:boolean):void {
    if (this.disposed) return;
    this.root.visible=running;
    if (phase!==this.phase) {
      this.phase=phase;
      for (const rig of this.arms) (rig.mat.uniforms.uPhase.value as THREE.Color).set(phase===LAYER_AMBER?COLOR_AMBER:COLOR_INDIGO_EDGE);
    }
    if (!running) return;
    const step=Number.isFinite(dt)?THREE.MathUtils.clamp(dt,0,.08):0;
    const speedRatio=Number.isFinite(speed)?THREE.MathUtils.clamp(speed/RUN_SPEED,0,1.22):0;
    const a=1-Math.exp(-step*11), b=1-Math.exp(-step*14);
    this.run+=((state==='grounded'?speedRatio:0)-this.run)*a;
    this.sprint+=((sprinting&&state==='grounded'?1:0)-this.sprint)*a;
    this.slide+=((state==='slide'?1:0)-this.slide)*b;
    this.air+=((state==='airborne'?1:0)-this.air)*b;
    this.left+=((state==='wallrun_left'?1:0)-this.left)*b;
    this.right+=((state==='wallrun_right'?1:0)-this.right)*b;
    if (motionEnabled && this.run>.018) this.stride=(this.stride+TAU*step*(1.12+.74*Math.min(1,speedRatio)+.42*this.sprint))%TAU;
    const effective=this.camera.getEffectiveFOV();
    const fit=Math.tan(THREE.MathUtils.degToRad(Number.isFinite(effective)?effective:88)*.5)/Math.tan(THREE.MathUtils.degToRad(88)*.5);
    const aspect=THREE.MathUtils.clamp(Number.isFinite(this.camera.aspect)?this.camera.aspect:1.68,.3,5);
    for (const arm of this.arms) {
      arm.mat.uniforms.uFovFit.value=fit;arm.mat.uniforms.uAspect.value=aspect;
      this.pose(arm,motionEnabled);
      // Keep the original wrist as a movement anchor; the knife rig owns its closed right glove.
      arm.upper.visible=arm.fore.visible=arm.hand.visible=arm.side<0;
    }
  }

  setEquipmentPose(show:boolean,drop:number){this.root.visible=show;this.root.position.y=-drop;}
  getRightGrip():THREE.Object3D|null{return this.arms.find(a=>a.side===1)?.hand??null;} private pose(arm:Arm,motion:boolean):void {
    const s=arm.side, run=motion?this.run:0, spr=motion?this.sprint:0;
    const sl=motion?this.slide:0, air=motion?this.air:0;
    const brace=motion?(s<0?this.left:this.right):0, free=motion?(s<0?this.right:this.left):0;
    const wave=(s>0?1:-1)*Math.sin(this.stride), swing=wave*run*(1+.46*spr);
    const lift=motion?Math.sin(2*this.stride-.4)*.006*run:0;
    const hand=this.wrist.set(s*(.327-.026*swing+.062*sl+.046*air+.155*brace-.009*free),
      -.302+.049*swing+lift+.029*sl+.064*air+.110*brace+.012*free+(s<0?.004:0),
      -.494-.078*swing-(s<0?.083:.056)*sl-.046*air-.071*brace-.012*free);
    const shoulder=this.shoulder.set(s*(.450+.024*sl+.049*brace),-.424+lift*.55+.035*brace,
      -.176-.032*swing-.030*sl-.032*air-.046*brace);
    // Physical arm lengths remain constant. Elbow pole points out/down, mirrored per arm.
    const dir=this.axis.subVectors(hand,shoulder), d=THREE.MathUtils.clamp(dir.length(),.080,UPPER+FORE-.004);
    dir.normalize(); hand.copy(shoulder).addScaledVector(dir,d);
    const along=(UPPER*UPPER-FORE*FORE+d*d)/(2*d), off=Math.sqrt(Math.max(0,UPPER*UPPER-along*along));
    const pole=this.pole.set(s*(.82+.18*brace),-.46+.26*sl+.19*brace,-.02);
    pole.addScaledVector(dir,-pole.dot(dir)).normalize();
    const elbow=this.elbow.copy(shoulder).addScaledVector(dir,along).addScaledVector(pole,off);
    arm.upper.position.copy(shoulder);
    arm.upper.quaternion.setFromUnitVectors(FWD,this.bone.subVectors(elbow,shoulder).normalize());
    arm.upper.rotateZ(s*(-.14+.05*swing));
    arm.fore.position.copy(elbow);
    arm.fore.quaternion.setFromUnitVectors(FWD,this.bone.subVectors(hand,elbow).normalize());
    arm.fore.rotateZ(s*(-.18+.11*swing+.36*brace-.17*sl));
    arm.hand.position.copy(hand);
    arm.hand.rotation.set(.11+.11*swing-.13*sl+.08*air+.13*brace,
      s*(.14+.08*swing-.18*air-.20*brace-.19*sl),s*(-.24-.13*swing+.19*spr-.24*sl+.17*air+1.53*brace),'YXZ');
    arm.mat.uniforms.uRelease.value=.15-.13*spr+.67*sl+.49*air+.72*brace+.13*free;
  }

  dispose():void {
    if(this.disposed)return;this.disposed=true;this.root.removeFromParent();this.root.clear();
    for(const g of this.geos)g.dispose();
    for(const arm of this.arms)arm.mat.dispose();
    this.arms.length=0;
  }
}
