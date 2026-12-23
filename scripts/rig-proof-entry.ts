import * as THREE from 'three';
import {FirstPersonArms} from '../src/world/viewmodel';
import {WeaponView} from '../src/world/equipment';
import {SceneBuilder} from '../src/world/sceneBuilder';
import {CLASSIC_MAP} from '../src/world/mapRegistry';
import {PostFX} from '../src/world/postfx';
async function main(){
 const app=document.querySelector<HTMLElement>('#app')!,scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(72,16/9,.07,600);
 const errors:string[]=[];const old=console.error.bind(console);console.error=(...a)=>{errors.push(a.join(' '));old(...a)};
 scene.add(camera);const arms=new FirstPersonArms(camera),gear=new WeaponView(camera);
 const fx=new PostFX(app,scene,camera),canvas=fx.renderer.domElement;
 fx.applyQuality({renderScale:1,antiAlias:'off',drawDistance:480,postFx:false,quality:'balanced',shadows:'off'});fx.resize(1280,720);
 const bg=new THREE.Color('#6e8090');scene.background=bg;
 const tab=document.createElement('canvas');tab.width=160;tab.height=90;const ctx=tab.getContext('2d',{willReadFrequently:true})!;
 let prev:Uint8ClampedArray|null=null,coord=[0,0,0],maxCover=0,maxChanged=0,maxTop=0,maxMean=0,n=0;
 const metrics=()=>{
  fx.render();ctx.drawImage(canvas,0,0,160,90);const a=ctx.getImageData(0,0,160,90).data;
  if(!prev)coord=[...a.slice(0,3)];let cover=0,diff=0,top=0,mae=0;
  for(let i=0;i<a.length;i+=4){const c=[0,1,2].some(j=>Math.abs(a[i+j]-coord[j])>12);
   if(c){cover++;if(i<160*20*4)top++;}
   if(prev){if([0,1,2].some(j=>Math.abs(a[i+j]-prev![i+j])>24))diff++;mae+=Math.abs(a[i]-prev[i])+Math.abs(a[i+1]-prev[i+1])+Math.abs(a[i+2]-prev[i+2]);}
  }
  maxCover=Math.max(maxCover,cover/14400);maxChanged=Math.max(maxChanged,diff/14400);maxTop=Math.max(maxTop,top/3200);maxMean=Math.max(maxMean,mae/(14400*3));prev=a;n++;
 };
 function frame(dt=1/60){arms.update(dt,0,'grounded',2,true,false,true);gear.update(dt,2,true,0,true,arms.getRightGrip());arms.setEquipmentPose(gear.visibleWeapon==='knife',gear.holsterDrop);}
 const step=(count:number)=>{for(let i=0;i<count;i++)frame();};
 async function snap(name:string){fx.render();const png=await new Promise<Blob>((r,j)=>canvas.toBlob(v=>v?r(v):j(Error('capture'))));const resp=await fetch('/shot/'+name,{method:'POST',body:png});if(!resp.ok)throw Error('save');}
 frame();metrics();gear.toggle();
 for(let i=0;i<26;i++){frame();metrics();}
 gear.toggle();for(let i=0;i<38;i++){if([2,4,7,10].includes(i))gear.toggle();frame();metrics();}
 gear.fire();for(let i=0;i<26;i++){frame();metrics();}
 const level=CLASSIC_MAP.level;new SceneBuilder(scene,level);const decor=new THREE.Group();scene.add(decor);CLASSIC_MAP.decorate?.(decor);
 camera.position.set(level.spawn.x,level.spawn.y+1.6,level.spawn.z);gear.reset();arms.reset();
 fx.applyQuality({renderScale:1,antiAlias:'fxaa',drawDistance:480,postFx:true,quality:'balanced',shadows:'off'});
 frame();await snap('01-cutter-ready');gear.fire();step(4);await snap('02-cutter-start');step(8);await snap('03-cutter-cross');step(16);await snap('04-cutter-recover');
 gear.toggle();step(5);await snap('05-lowering');step(6);await snap('06-handoff');step(17);await snap('07-drawn');
 gear.toggle();step(30);gear.inspect();step(35);await snap('08-inspect');
 const report={width:canvas.width,height:canvas.height,frames:n,maxCoverageFraction:maxCover,maxAdjacentChangeFraction:maxChanged,top22pctMaxCoverage:maxTop,maxMeanRGBDelta:maxMean,errors};
 if(errors.length||canvas.width!==1280||canvas.height!==720||maxCover>.24||maxChanged>.17||maxTop>.025||maxMean>13)throw Error(JSON.stringify(report));
 await fetch('/done',{method:'POST',body:JSON.stringify(report)});
}
main().catch(e=>fetch('/bad',{method:'POST',body:String(e.stack||e)}));
