import {tr,onLanguageChange} from '../i18n';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { TexturePass } from 'three/examples/jsm/postprocessing/TexturePass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { atmosphericQuality } from './qualityUniforms';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CHROMATIC_PULSE } from './shaders';

// The world is opaque. Clamp at the two HDR boundaries (resolved beauty, additive
// glow), not in OutputPass: a single NaN from an FP16 sample can spread through the
// bloom pyramid and erase valid geometry if the final RGB/alpha are merely masked.
const finiteBeauty = `uniform sampler2D tDiffuse; varying vec2 vUv;
  float finiteChannel(float x){return (isnan(x)||isinf(x))?0.0:clamp(x,0.0,32.0);}
  void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;gl_FragColor=vec4(finiteChannel(c.r),finiteChannel(c.g),finiteChannel(c.b),1.0);}`;
const finiteGlow = `uniform sampler2D tDiffuse; uniform float opacity; varying vec2 vUv;
  void main(){vec4 g=texture2D(tDiffuse,vUv);
    // A damaged glow sample contributes NOTHING, preserving the valid scene underneath.
    gl_FragColor=(any(isnan(g))||any(isinf(g)))?vec4(0.0):clamp(g,0.0,32.0)*opacity;}`;

export class PostFX {
  readonly renderer:THREE.WebGLRenderer;
  private readonly composer:EffectComposer;
  private readonly bloom:UnrealBloomPass;
  private readonly chromatic:ShaderPass;
  private readonly beauty:TexturePass;
  private readonly fxaa:FXAAPass;
  private readonly capture:THREE.WebGLRenderTarget;
  private readonly supportedSamples:number[];
  private scale=1; private aa:'msaa'|'fxaa'|'off'='fxaa'; private quality='high';
  private readonly output:OutputPass;
  private readonly targetPixels=new THREE.Vector2();
  private readonly camera:THREE.PerspectiveCamera;
  private readonly scene:THREE.Scene;
  private readonly observer:ResizeObserver|null;
  private width=0;
  private height=0;
  private rawDpr=0;
  private enabled=true;
  private impulse=0;
  private lastNow=0;
  private motionTime=0;
  private readonly lastEyeXZ=new THREE.Vector2();
  private flow=0;
  private readonly reduceMotion=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
  private disposed=false;
  private offLanguage=()=>{};
  private pulseWarm=false;
  private readonly resetPulseWarm=()=>{this.pulseWarm=false;};

  constructor(container:HTMLElement,scene:THREE.Scene,camera:THREE.PerspectiveCamera){
    this.scene=scene;this.camera=camera;
    this.renderer=new THREE.WebGLRenderer({antialias:false,alpha:false,powerPreference:'high-performance',stencil:false});
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=.98;
    this.renderer.setClearColor(0x25283f,1);
    const canvas=this.renderer.domElement;
    canvas.className='phase-world-canvas';
    canvas.addEventListener('webglcontextrestored',this.resetPulseWarm);
    const nameCanvas=()=>canvas.setAttribute('aria-label',tr('Phase Shift · 3D course','相位冲刺 · 三维赛道'));nameCanvas();this.offLanguage=onLanguageChange(nameCanvas);
    Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',display:'block'});
    container.appendChild(canvas);
    const gl=this.renderer.getContext() as WebGL2RenderingContext;
    const counts=(fmt:number):number[]=>Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,fmt,gl.SAMPLES)??[]) as number[];
    const depthSamples=counts(gl.DEPTH_COMPONENT24);this.supportedSamples=counts(gl.RGBA16F).filter(n=>n>0&&depthSamples.includes(n)).sort((a,b)=>b-a);
    this.capture=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:true,stencilBuffer:false});
    this.capture.texture.name='V6 / resolved HDR geometry';
    const buf=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false,stencilBuffer:false});
    this.composer=new EffectComposer(this.renderer,buf);
    this.beauty=new TexturePass(this.capture.texture);
    this.beauty.material.fragmentShader=finiteBeauty;
    this.fxaa=new FXAAPass();
    this.bloom=new UnrealBloomPass(new THREE.Vector2(1,1),.155,.28,1.05);
    this.bloom.blendMaterial.fragmentShader=finiteGlow;
    this.chromatic=new ShaderPass(CHROMATIC_PULSE);
    this.chromatic.enabled=false;
    this.output=new OutputPass();
    for(const pass of [this.beauty,this.bloom,this.chromatic,this.output,this.fxaa])this.composer.addPass(pass);
    this.resize(container.clientWidth||window.innerWidth,container.clientHeight||window.innerHeight);
    this.observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(entries=>{
      const rect=entries[0]?.contentRect;
      if(rect && rect.width>0 && rect.height>0)this.resize(rect.width,rect.height);
    });
    this.observer?.observe(container);
  }
  triggerChromaticPulse(strength:number):void{
    if(this.disposed||!this.enabled||!Number.isFinite(strength))return;
    this.impulse=Math.max(this.impulse,THREE.MathUtils.clamp(strength,0,1.6));
    this.lastNow=performance.now();
  }
  applyQuality(q:{quality?:string;renderScale?:number;antiAlias?:string;shadows?:string;drawDistance?:number;postFx?:boolean}):void{
    const s=q.renderScale??1,scale=[.65,.8,1].includes(s)?s:1;
    // Also guard non-UI callers and V6.0 values. Native FXAA + HDR effects remains
    // full-resolution; MSAA is supported as an explicit no-post configuration.
    const aa=q.antiAlias==='off'?'off':q.antiAlias==='msaa'&&q.postFx===false?'msaa':'fxaa';
    const qual=q.quality??'high';
    const redraw=this.scale!==scale||this.aa!==aa||this.quality!==qual;
    this.scale=scale;this.aa=aa;this.quality=qual;
    const range=q.drawDistance??480;this.camera.far=[120,240,480].includes(range)?range:480;
    this.camera.updateProjectionMatrix();atmosphericQuality.range.value=this.camera.far;
    atmosphericQuality.shadow.value=q.shadows==='off'?0:q.shadows==='low'?.46:1;
    this.setPostFxEnabled(q.postFx!==false);
    if(redraw||!this.renderer.domElement.dataset.aa){const w=this.width||1,h=this.height||1;this.rawDpr=0;this.resize(w,h);}
    this.renderer.domElement.dataset.range=String(this.camera.far);
    this.renderer.domElement.dataset.shadows=String(atmosphericQuality.shadow.value);
    if(this.enabled)this.prewarmPulse();
  }
  // Called by applyQuality while the title/options menu is active. The pulse is
  // normally disabled at level start, so compiling the world alone misses it.
  // Warm the actual pass/material against the same FP16 format, offscreen;
  // never run the composer, alter the displayed canvas, or change the run clock.
  private prewarmPulse():void{
    if(this.pulseWarm||this.disposed||this.renderer.getContext().isContextLost())return;
    const renderer=this.renderer, pass=this.chromatic;
    const input=new THREE.WebGLRenderTarget(2,2,{type:THREE.HalfFloatType,depthBuffer:false,stencilBuffer:false});
    const output=input.clone();
    const oldTarget=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    const toScreen=pass.renderToScreen,diffuse=pass.uniforms.tDiffuse.value;
    try{
      renderer.setRenderTarget(input);renderer.clear(true,false,false);
      pass.renderToScreen=false;pass.render(renderer,output,input,0,false);
      this.pulseWarm=true;
    }finally{
      pass.uniforms.tDiffuse.value=diffuse;pass.renderToScreen=toScreen;
      renderer.setRenderTarget(oldTarget,face,mip);output.dispose();input.dispose();
    }
  }
  setPostFxEnabled(enabled:boolean):void{
    this.enabled=enabled;this.bloom.enabled=enabled;
    if(enabled&&this.aa==='msaa'){
      this.aa='fxaa';this.rawDpr=0;this.resize(this.width||1,this.height||1);
    }
    if(!enabled){this.impulse=0;this.flow=0;this.motionTime=0;this.chromatic.enabled=false;}
  }
  resize(w:number,h:number):void{
    if(this.disposed||!Number.isFinite(w)||!Number.isFinite(h))return;
    const width=Math.max(1,Math.round(w)),height=Math.max(1,Math.round(h));
    const dpr=Number.isFinite(window.devicePixelRatio)?window.devicePixelRatio||1:1;
    if(this.width===width && this.height===height && this.rawDpr===dpr)return;
    this.width=width;this.height=height;this.rawDpr=dpr;
    // Native = native device pixels. Only the adapter maximum may clamp an axis.
    const maxSize=this.renderer.capabilities.maxTextureSize;
    const ratio=Math.min(dpr*this.scale,maxSize/width,maxSize/height);
    const wanted=width*height*ratio*ratio>4_000_000?2:4;
    const samples=!this.enabled&&this.aa==='msaa'?(this.supportedSamples.find(n=>n<=wanted)??0):0;
    if(this.capture.samples!==samples){this.capture.dispose();this.capture.samples=samples;}
    this.renderer.setPixelRatio(ratio);this.composer.setPixelRatio(ratio);
    this.renderer.setSize(width,height,false);this.composer.setSize(width,height);
    this.renderer.getDrawingBufferSize(this.targetPixels);this.capture.setSize(this.targetPixels.x,this.targetPixels.y);
    this.fxaa.enabled=this.aa==='fxaa'||(this.aa==='msaa'&&samples===0);
    const bloomRatio=this.quality==='performance'?.33:this.quality==='balanced'?.46:.58;
    this.bloom.setSize(Math.max(32,Math.floor(this.targetPixels.x*bloomRatio)),Math.max(32,Math.floor(this.targetPixels.y*bloomRatio)));
    this.fxaa.setSize(this.targetPixels.x,this.targetPixels.y);
    this.renderer.domElement.dataset.aa=samples?'MSAA '+samples+'x':this.fxaa.enabled?'FXAA':'off';
    this.renderer.domElement.dataset.renderScale=String(this.scale);
    const resolution:THREE.Vector2=this.chromatic.uniforms.uResolution.value;
    resolution.copy(this.targetPixels);
    this.camera.aspect=width/height;
    this.camera.updateProjectionMatrix();
  }
  render():void{
    if(this.disposed)return;
    if(this.rawDpr!==(window.devicePixelRatio||1))this.resize(this.width,this.height);
    if(!this.enabled&&!this.fxaa.enabled&&this.capture.samples===0){
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene,this.camera);
      return;
    }
    const now=performance.now(),dt=this.lastNow?(now-this.lastNow)/1000:0;
    this.lastNow=now;
    this.impulse*=Math.exp(-Math.max(0,dt)*17);
    if(this.impulse<.01)this.impulse=0;
    // Reuse the separation pass for sparse peripheral speed wisps. Measure
    // movement, never animate them in a stationary menu or across a teleport.
    const eye=this.camera.position,mt=this.motionTime?(now-this.motionTime)/1000:0;
    const travel=Math.hypot(eye.x-this.lastEyeXZ.x,eye.z-this.lastEyeXZ.y);
    const speed=mt>.001&&mt<.15&&travel<3.1?travel/mt:0;
    const target=this.reduceMotion?.matches||this.camera.fov<95?0:THREE.MathUtils.smoothstep(speed,17,27);
    this.flow+=(target-this.flow)*(1-Math.exp(-12*Math.max(0,mt)));
    if(!target&&this.flow<.006)this.flow=0;
    this.lastEyeXZ.set(eye.x,eye.z);this.motionTime=now;
    this.chromatic.enabled=this.enabled&&(this.impulse>0||this.flow>.005);
    this.chromatic.uniforms.uFlow.value=this.flow;this.chromatic.uniforms.uClock.value=(now/1000)%4096;
    this.chromatic.uniforms.uStrength.value=this.impulse;
    // Linear-HDR beauty -> lightweight bloom -> short radial separation -> one
    // output conversion. The direct path receives identical output settings.
    // Rasterize actual scene/depth into a multisampled offscreen target, then resolve
    // once; never pay for multisampling the full-screen bloom or output passes.
    this.renderer.setRenderTarget(this.capture);this.renderer.clear();this.renderer.render(this.scene,this.camera);
    this.renderer.setRenderTarget(null);
    this.composer.render(Math.min(Math.max(0,dt),.1));
  }
  dispose():void{
    if(this.disposed)return;
    this.disposed=true;this.offLanguage();
    this.observer?.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextrestored',this.resetPulseWarm);
    // EffectComposer releases its two ping-pong targets, not the added passes.
    // r187 also leaves the bloom highlight material out of UnrealBloomPass.dispose().
    if('materialHighPassFilter' in this.bloom && this.bloom.materialHighPassFilter instanceof THREE.Material) this.bloom.materialHighPassFilter.dispose();
    this.bloom.dispose();this.chromatic.dispose();this.beauty.dispose();this.output.dispose();this.fxaa.dispose();this.capture.dispose();this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
