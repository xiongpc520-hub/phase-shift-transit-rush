import {atmosphericQuality} from './qualityUniforms';
import * as THREE from 'three';
import { COLOR_AMBER, COLOR_INDIGO, COLOR_INDIGO_EDGE, COLOR_STATIC, LAYER_AMBER, LAYER_STATIC } from '../config/constants';
import type { PhaseLayer } from '../engine/types';

// ShaderMaterial supplies the WebGL2 compatibility declarations. The geometry is
// batched in world coordinates; no per-box UV stretching or crawling grid textures.
export const WORLD_VERTEX = `
attribute vec4 aPanel;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec4 vPanel;
void main(){
  vec4 world = modelMatrix * vec4(position,1.0);
  vWorld = world.xyz;
  vPanel = aPanel;
  vNormalW = normalize(mat3(modelMatrix)*normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const GRID_GLSL = `
// fwidth converts distances to *pixel* coverage. Suppress a family of lines
// before its period reaches Nyquist; do this per axis even at grazing angles.
float gridAA(vec2 p,float stepSize,float thickness){
  vec2 cell=p/stepSize;
  vec2 footprint=max(fwidth(cell),vec2(0.00005));
  vec2 edge=abs(fract(cell+0.5)-0.5);
  vec2 cover=1.0-smoothstep(footprint*max(0.0,thickness-0.55), footprint*(thickness+0.55),edge);
  cover *= 1.0-smoothstep(vec2(0.14),vec2(0.44),footprint);
  return max(cover.x,cover.y);
}
float periodicAA(float v,float duty){
  float fw=max(fwidth(v),0.0001);
  float dist=abs(fract(v+0.5)-0.5);
  return (1.0-smoothstep(max(0.0,duty*0.5-fw),duty*0.5+fw,dist))*(1.0-smoothstep(0.17,0.48,fw));
}
`;

export const GHOST_GLSL = `
vec4 ghostSurface(vec3 n,vec3 viewDir,vec2 uv,float dist,float major){
  float fres=pow(1.0-abs(dot(n,viewDir)),2.4);
  float scan=periodicAA(vWorld.y*3.8+vWorld.z*0.045-uTime*0.55,0.17)
            *(1.0-smoothstep(24.0,90.0,dist));
  float pulse=periodicAA((vWorld.z+uTime*4.0)/12.0,0.09);
  vec3 light=mix(uBase,uEdge,0.68)*(0.70+0.48*fres+0.20*scan+0.24*major);
  float opacity=0.085+0.10*fres+0.040*scan+0.046*major+0.017*pulse;
  // At ordinary viewing angles the body is ~0.14; the independent contour stays legible.
  return vec4(light,opacity);
}
`;

export const WARNING_GLSL = `
vec4 warningSurface(vec2 uv,float dist,float ghost){
  float diag=periodicAA(uv.x*0.48+uv.y*0.37-uTime*0.16,0.39);
  float scan=periodicAA(vWorld.y*2.7+uTime*0.4,0.115)*(1.0-smoothstep(26.0,80.0,dist));
  if(ghost>0.5) return vec4(mix(uBase,uEdge,0.70)*(0.45+diag*0.40), 0.038+0.062*diag+0.020*scan);
  vec3 face=mix(uBase*0.34,1.55*uEdge,diag*0.78)+0.18*uEdge*scan;
  return vec4(face,0.70+0.23*diag);
}
`;

export const SURFACE_FRAGMENT = `
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec4 vPanel;
uniform float uTime;
uniform float uGhost;
uniform float uBarrier;
uniform float uDistrict;
uniform float uFacade;
uniform float uSceneShade;
uniform float uSight;
uniform float uIsPhase;
uniform vec3 uBase;
uniform vec3 uEdge;
` + GRID_GLSL + GHOST_GLSL + WARNING_GLSL + `
float lineAt(float d,float w){float aa=max(.001,fwidth(d));return 1.-smoothstep(max(0.,w-aa),w+aa,abs(d));}
float hashDeck(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);
}
float noiseDeck(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hashDeck(i),hashDeck(i+vec2(1,0)),f.x),mix(hashDeck(i+vec2(0,1)),hashDeck(i+1.),f.x),f.y);}
float covered(float v,float center,float radius,float aa){return 1.-smoothstep(radius-aa,radius+aa,abs(v-center));}
vec3 storefront(vec3 p,vec3 n,vec2 uv,float spec,float dist){
 float x=uv.x+((abs(n.z)>.5)?1.8:0.),y=p.y;float bay=floor(x/4.5);
 float rnd=hashDeck(vec2(bay,floor((p.x+p.z)*.07)));vec2 px=max(fwidth(uv),vec2(.003));
 float lx=mod(x,4.5)-2.25;
 vec3 cladding=mix(vec3(.113,.132,.126),vec3(.254,.188,.143),rnd*.63);
 float strata=noiseDeck(uv*vec2(.14,.63));
 cladding*=.72+.29*strata;
 float mortar=gridAA(uv*vec2(1.6,3.2),1.,.46)*(1.-smoothstep(24.,64.,dist));cladding*=1.-mortar*.20;
 float pane=covered(lx,0.,1.86,px.x)*covered(y,2.12,1.28,px.y);
 float ribs=periodicAA((x+.04)/.91,.047);
 vec3 lamp=mix(vec3(.52,.24,.084),vec3(.111,.32,.29),step(.64,rnd)); 
 vec3 reflection=mix(vec3(.012,.031,.048),lamp*.45,noiseDeck(vec2(x*.7,y*.48)));
 float blind=periodicAA((y+x*.035)*3.1,.13)*(1.-smoothstep(20.,60.,dist));
 float shelf=covered(y,1.28,.14,px.y)+covered(y,2.15,.06,px.y);
 reflection+=lamp*(.08+.34*shelf)*(1.-ribs*.95);
 float interior=step(.43,rnd);
 reflection=mix(reflection*(1.-blind*.49),vec3(.042,.072,.086)*(1.+.60*blind),interior*.72);
 vec3 result=mix(cladding,reflection,pane);result=mix(result,vec3(.035,.044,.048),pane*ribs*.82);
 float cill=covered(y,.77,.083,px.y)*covered(lx,0.,1.98,px.x);
 result=mix(result,vec3(.26,.26,.22),cill);
 float fascia=covered(y,3.67,.36,px.y);result=mix(result,cladding*.40,fascia);
 result+=covered(y,3.94,.023,px.y)*covered(lx,0.,1.88,px.x)*lamp*1.05;
 float kick=smoothstep(.02,.49,y);result*=mix(1.,.63+.37*kick,uSceneShade);
 result*=1.-uSceneShade*.30*exp(-max(0.,3.47-y)*4.)*step(y,3.47);
 return result+.055*spec*vec3(.32,.47,.52);
}
void main(){
  vec3 n=normalize(vNormalW),axis=abs(n);
  vec2 uv=axis.y>=max(axis.x,axis.z)?vWorld.xz:(axis.x>=axis.z?vWorld.zy:vWorld.xy);
  vec3 view=cameraPosition-vWorld;
  float dist=length(view),up=smoothstep(.18,.88,n.y);
  float nearLOD=1.-smoothstep(36.,92.,dist);
  float fine=gridAA(uv,1.,.40)*nearLOD;
  float major=gridAA(uv,5.,.65)*(1.-smoothstep(72.,210.,dist));
  vec2 e=min(vPanel.xy,vPanel.zw-vPanel.xy);
  float edge=max(0.,min(e.x,e.y)),panelAA=max(.003,fwidth(edge));
  float rim=1.-smoothstep(.27-panelAA,.27+panelAA,edge);
  float bead=lineAt(edge-.075,.024)*(1.-smoothstep(100.,215.,dist));
  float inlay=lineAt(edge-.235,.020)*nearLOD;
  float sideAlong=e.x<e.y?vPanel.y:vPanel.x;
  float tick=periodicAA(sideAlong/1.9,.17);
  float coldLight=.45+.55*max(dot(n,normalize(vec3(-.45,.71,-.44))),0.);
  float tile=sin(dot(floor(uv/5.),vec2(2.39,5.21)))*.5+.5;
  float broad=sin(uv.x*.40+sin(uv.y*.27))*sin(uv.y*.29)*.012;
  // Warm overhead bounce makes the graphite deck readable in shade. The silvery
  // fillet, dark steel trim, segmented diode and inset seams never alter its silhouette.
  vec3 slab=mix(vec3(.055,.075,.116),vec3(.158,.191,.232),up)*(.76+.31*coldLight)
            +(tile*.019+broad)*up+uBase*.024;
  slab*=1.-fine*.108-major*.19;
  slab=mix(slab,vec3(.041,.068,.089)+coldLight*vec3(.030,.034,.041),rim);
  float brushed=periodicAA((uv.x+uv.y*.023)*3.5,.10)*nearLOD;
  slab+=rim*.017*brushed;
  vec3 trim=mix(vec3(.28,.49,.55),vec3(.82,1.24,1.04),tick);
  slab+=bead*trim*(.49+.31*up)+inlay*vec3(.20,.26,.29);
  vec3 solid=uBase*(.43+.25*up+.15*coldLight)+uEdge*(fine*.075+major*.21);
  solid=mix(solid,solid*.48+uEdge*.075,rim);
  solid+=uEdge*(bead*1.35+inlay*.48);
  // A longitudinal inlaid circuit distinguishes runnable phase walls from fields.
  float rail=lineAt(abs(fract((vWorld.y+.38)/2.8)-.5)*2.8-.032,.027);
  solid+=uEdge*rail*(1.-up)*(.38+.38*periodicAA(vWorld.z/5.+uTime*.20,.22))*nearLOD;
  // Authored material families. Aperiodic broad grain and distance-filtered aggregate,
  // staggered sheets, recessed gaskets and contact shade replace the repeated grid.
  vec2 st=uv+vec2(.29*.5*floor(uv.y/3.8),0.);
  float coarse=noiseDeck(st*vec2(.40,.23)),medium=noiseDeck(st*vec2(2.7,2.3));
  float micro=noiseDeck(st*vec2(48.,37.))*(1.-smoothstep(.05,.23,max(fwidth(st.x),fwidth(st.y))));
  float sheets=gridAA(st*vec2(.51,.263),1.,.58)*nearLOD;
  vec3 pigment=uDistrict<.5?vec3(.107,.128,.151):uDistrict<1.5?vec3(.052,.073,.078):uDistrict<2.5?vec3(.125,.159,.141):vec3(.096,.074,.097);
  float varied=(coarse-.5)*.39+(medium-.5)*.17+(micro-.39)*.07;
  vec3 body=pigment*(.7+.30*coldLight+varied)*(1.-sheets*.42);
  float sideShade=.78+.22*coldLight;
  body=mix(body*.75,body,up)*sideShade;
  float fres=pow(1.-max(dot(n,view/max(.001,dist)),0.),3.);
  vec3 keyColor=uDistrict<.5?vec3(.30,.15,.07):uDistrict<1.5?vec3(.08,.22,.25):uDistrict<2.5?vec3(.11,.19,.18):vec3(.21,.09,.10);
  body+=keyColor*fres*(.10+.24*coarse);
  float jointAo=1.-uSceneShade*(sheets*.20+rim*.08);
  slab=mix(slab,body*jointAo, .78*(1.-rim*.78)*(1.-bead));
  if(uDistrict<.5&&up>.70&&uIsPhase<.5){
    float hardEdge=abs(vWorld.x);
    float guide=covered(hardEdge,4.94,.065,max(.007,fwidth(uv.x)))*periodicAA((vWorld.z+.5)/7.6,.65);
    float lane=covered(hardEdge,5.40,.27,max(.007,fwidth(uv.x)))*periodicAA((vWorld.z+vWorld.x*.62)/2.6,.48);
    float peeled=smoothstep(.04,.31,medium);
    slab=mix(slab,vec3(.43,.385,.285),peeled*max(guide*.92,lane*.62));
    vec2 hatch=vec2(vWorld.x-3.18,mod(vWorld.z+1.9,13.)-6.5);
    float plate=covered(hatch.x,0.,.51,max(.008,fwidth(hatch.x)))*covered(hatch.y,0.,.84,max(.008,fwidth(vWorld.z)));
    float bolt=length(abs(hatch)-vec2(.37,.67));
    slab=mix(slab,slab*.62+vec3(.018,.025,.031),plate*.97);
    slab+=vec3(.14,.15,.14)*(1.-smoothstep(.026,.054+fwidth(bolt),bolt))*plate;
  }
  if(uFacade>.5&&up<.36)slab=storefront(vWorld,n,uv,fres,dist);
  vec4 surface=vec4(mix(slab,solid,uIsPhase),1.);
  if(uGhost>.5)surface=ghostSurface(n,view/max(dist,.001),uv,dist,major);
  if(uBarrier>.5)surface=warningSurface(uv,dist,uGhost);
  float haze=smoothstep(36.,min(uSight*.89,300.),dist)*.52;
  vec3 air=uDistrict<.5?vec3(.212,.190,.238):uDistrict<1.5?vec3(.048,.074,.108):uDistrict<2.5?vec3(.096,.147,.177):vec3(.149,.070,.085);
  surface.rgb=mix(surface.rgb,air,haze);
  gl_FragColor=surface;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeSurfaceMaterial(layer:PhaseLayer,isBarrier:boolean,district=0,facade=false):THREE.ShaderMaterial {
  const col=layer===LAYER_STATIC?COLOR_STATIC:layer===LAYER_AMBER?COLOR_AMBER:COLOR_INDIGO;
  const edge=layer===LAYER_STATIC?'#8bc5c9':layer===LAYER_AMBER?'#ffc55e':COLOR_INDIGO_EDGE;
  return new THREE.ShaderMaterial({
    name:'Relay / '+(isBarrier?'warning grille':'world-space grid')+' '+layer,
    vertexShader:WORLD_VERTEX,fragmentShader:SURFACE_FRAGMENT,side:THREE.FrontSide,
    uniforms:{uDistrict:{value:district},uFacade:{value:facade?1:0},uSceneShade:atmosphericQuality.shadow,uSight:atmosphericQuality.range,uBase:{value:new THREE.Color(col)},uEdge:{value:new THREE.Color(edge)},
      uIsPhase:{value:layer===LAYER_STATIC?0:1},uGhost:{value:0},uBarrier:{value:isBarrier?1:0},uTime:{value:0}},
    transparent:isBarrier,depthWrite:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1
  });
}

export const SKY_VERTEX = `
varying vec3 vDir;
void main(){
  vDir=position;
  mat4 rotationView=mat4(mat3(viewMatrix));
  vec4 clip=projectionMatrix*rotationView*vec4(position,1.0);
  gl_Position=clip.xyww;
}`;
export const SKY_FRAGMENT = `
varying vec3 vDir;
// Smooth cirrus on a projected upper layer, with an independent higher veil.
// A handful of sinusoids replaces a full-screen volumetric ray march.
float bandNoise(vec2 p){
  float drift=sin(p.x*.70+p.y*.11);
  return .51*sin(p.y+drift*1.4)+.28*sin(p.y*2.31+p.x*.31+.68*drift)+.21*sin(p.y*4.81-p.x*.74);
}
void main(){
  vec3 d=normalize(vDir),sunDir=normalize(vec3(-.35,.235,-.91));
  float h=d.y,align=max(dot(d,sunDir),0.),warm=pow(align,4.);
  vec3 horizon=mix(vec3(.300,.215,.327),vec3(.99,.360,.153),warm);
  vec3 rose=mix(vec3(.164,.136,.287),vec3(.464,.218,.289),warm);
  vec3 sky=mix(horizon,rose,smoothstep(-.025,.24,h));
  sky=mix(sky,vec3(.027,.042,.125),smoothstep(.10,.77,h));
  sky=mix(sky,vec3(.053,.071,.123),smoothstep(-.01,.44,-h));
  vec2 p=d.xz/max(h+.23,.17);
  float cloud=bandNoise(vec2(p.x*2.5+p.y*.7,p.y*4.7+p.x*1.12));
  float depth=smoothstep(-.04,.13,h)*(1.-smoothstep(.55,.80,h));
  float body=smoothstep(.19,.66,cloud)*depth;
  float lining=(smoothstep(.05,.26,cloud)-smoothstep(.30,.57,cloud))*depth;
  sky=mix(sky,mix(vec3(.119,.102,.195),vec3(.436,.184,.196),warm),body*.39);
  sky+=lining*(vec3(.060,.037,.068)+warm*vec3(.145,.065,.025));
  float veil=smoothstep(.46,.77,bandNoise(p*vec2(2.,12.)+vec2(3.2,.9)))*depth;
  sky+=veil*vec3(.028,.022,.052);
  vec3 ds=d-sunDir;float radius=length(ds),aa=max(fwidth(radius),.00024);
  sky+=pow(align,34.)*vec3(.40,.099,.029)+pow(align,160.)*vec3(.31,.103,.033);
  float disc=1.-smoothstep(.067-aa,.067+aa,radius);
  float band=sin((d.y-sunDir.y)*420.);
  float slots=smoothstep(-.22,.26,band)*(1.-smoothstep(-.050,.000,d.y-sunDir.y));
  sky+=disc*(1.-.51*slots)*mix(vec3(1.60,.42,.11),vec3(1.85,.94,.41),smoothstep(-.064,.060,d.y-sunDir.y));
  float arc=(1.-smoothstep(aa,aa+.0006,abs(radius-.095)))*smoothstep(-.06,.06,ds.x);
  sky+=arc*vec3(.32,.126,.048);
  gl_FragColor=vec4(sky,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Window reservoirs are evaluated only for the actual city facade batch. The
// grid fades before undersampling at distance, so no near-field window chatter.
export const FACADE_VERTEX = `
varying vec3 vP;varying vec3 vTint;
void main(){vP=(modelMatrix*vec4(position,1.)).xyz;vTint=color;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
export const FACADE_FRAGMENT = `
varying vec3 vP;varying vec3 vTint;
float hash2(vec2 p){return fract(sin(dot(p,vec2(37.13,91.77)))*4819.351);}
void main(){
  vec3 n=abs(normalize(cross(dFdx(vP),dFdy(vP))));
  vec2 face=n.x>n.z?vP.zy:vP.xy, cell=face/vec2(1.65,2.15),fw=max(fwidth(cell),vec2(.001));
  vec2 uv=abs(fract(cell)-.5);
  vec2 mask=1.-smoothstep(vec2(.31,.125)-fw,vec2(.31,.125)+fw,uv);
  float occupancy=hash2(floor(cell/vec2(3.,1.)));
  float row=mask.x*mask.y*(1.-smoothstep(.11,.48,max(fw.x,fw.y)))*(1.-smoothstep(.12,.65,n.y));
  vec3 lamps=mix(vec3(.095,.28,.34),vec3(.56,.246,.088),smoothstep(.65,.91,occupancy));
  vec3 col=vTint*(1.-row*.23)+lamps*row*smoothstep(.22,.63,occupancy);
  col=mix(col,vec3(.245,.229,.331),smoothstep(57.,365.,length(cameraPosition-vP))*.71);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const CHROMATIC_PULSE = {
  name:'Relay / radial impulse',
  uniforms:{tDiffuse:{value:null as THREE.Texture|null},uStrength:{value:0},uFlow:{value:0},uClock:{value:0},uResolution:{value:new THREE.Vector2(1,1)}},
  vertexShader:`varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
  fragmentShader:`
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    uniform float uFlow;
    uniform float uClock;
    uniform vec2 uResolution;
    varying vec2 vUv;
    void main(){
      vec2 n=vUv-.5;
      vec2 pixels=n*uResolution/max(uResolution.y,1.);
      float w=smoothstep(.04,.85,length(pixels));
      vec2 shift=normalize(pixels+vec2(0.00001))*w*uStrength*7.0/max(uResolution,vec2(1.0));
      vec2 edge=.5/max(uResolution,vec2(1.0));
      vec4 mid=texture2D(tDiffuse,vUv);
      vec3 rgb=mid.rgb;
      if(uStrength>.001){
        rgb.r=texture2D(tDiffuse,clamp(vUv+shift,edge,1.-edge)).r;
        rgb.b=texture2D(tDiffuse,clamp(vUv-shift,edge,1.-edge)).b;
      }
      // Thin, sparse peripheral wisps only above a real horizontal speed
      // threshold. The reticle and forward action area are untouched.
      if(uFlow>.001){
        float rr=length(pixels),theta=atan(pixels.y,pixels.x);
        float sector=theta*29.12,dl=abs(fract(sector)-.5);
        float line=1.-smoothstep(.027,.064+min(.08,fwidth(sector)),dl);
        float slice=fract(rr*3.5-uClock*1.55+floor(sector)*.287);
        float dash=smoothstep(.10,.36,slice)*(1.-smoothstep(.51,.84,slice));
        float opacity=line*dash*smoothstep(.42,.82,rr)*uFlow*.092;
        rgb+=vec3(.30,.50,.59)*opacity;
      }
      gl_FragColor=vec4(rgb,mid.a);
    }`
};
