import * as THREE from 'three';
import {onLanguageChange} from '../i18n';
/** Repaint lettering in the same texture; never replace geometry, triggers or game state. */
export function localizedTexture(canvas:HTMLCanvasElement,draw:()=>void):THREE.CanvasTexture{
 const tex=new THREE.CanvasTexture(canvas),ctx=canvas.getContext('2d')!;
 const paint=()=>{ctx.save();try{ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);draw();}finally{ctx.restore();}tex.needsUpdate=true;};
 paint();const unsubscribe=onLanguageChange(paint);tex.addEventListener('dispose',unsubscribe);return tex;
}
