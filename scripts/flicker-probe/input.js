(()=>{
 let locked=null;
 Object.defineProperty(document,'pointerLockElement',{get:()=>locked});
 document.hasFocus=()=>true;
 HTMLCanvasElement.prototype.requestPointerLock=function(){locked=this;document.dispatchEvent(new Event('pointerlockchange'));return Promise.resolve()};
 document.exitPointerLock=()=>{locked=null;document.dispatchEvent(new Event('pointerlockchange'))};
 const log={frames:0,webglLost:0,errors:[]};window.__captureStats=log;let prev=0,dt=[],armed=false;log.armPacing=()=>{prev=0;dt=[];armed=true;};log.pacing=()=>{const a=dt.slice().sort((x,y)=>x-y),q=p=>+(a[Math.min(a.length-1,Math.floor(a.length*p))]||0).toFixed(2);return {n:a.length,p50:q(.5),p95:q(.95),p99:q(.99),max:q(1),over33:a.filter(d=>d>33).length}};
 function tick(t){log.frames++;if(armed){if(prev&&t>prev)dt.push(t-prev);prev=t;}requestAnimationFrame(tick)}requestAnimationFrame(tick);
 document.addEventListener('webglcontextlost',()=>log.webglLost++,true);
 window.addEventListener('error',e=>log.errors.push(String(e.message)));
})()