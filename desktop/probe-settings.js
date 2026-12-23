(()=>{try{
 const click=s=>{const e=document.querySelector(s);if(!e)throw Error('Missing '+s);e.click()};
 const wait=()=>new Promise(r=>setTimeout(r,90));
 const tab=t=>click('button[data-page="'+t+'"]');
 const field=k=>{const e=document.querySelector('[data-setting="'+k+'"]');if(!e)throw Error('Missing setting '+k);return e};
 const set=(k,v)=>{const e=field(k);if(e.type==='checkbox')e.checked=v;else e.value=String(v);e.dispatchEvent(new Event('change',{bubbles:true}))};
 const near=(a,b)=>Math.abs(Number(a)-Number(b))<.015;
 const titleMaps=document.querySelectorAll('button[data-map]').length;if(titleMaps<4)throw Error('Missing routes');
 const pbKey='phase-shift:phase-shift/relay-01:standard:rules-v5:pb';
 const demoPB=JSON.stringify({v:1,time:67.25,frames:null,splits:[{sector:1,time:67.25}]});
 if(window.__phaseRead){if(localStorage.getItem(pbKey)!==demoPB)throw Error('Synthetic V6 PB missing on restart');}else localStorage.setItem(pbKey,demoPB);
 const c=document.querySelector('canvas.phase-world-canvas')||document.querySelector('canvas');const rect=c.getBoundingClientRect();const buffer=c.getContext('webgl2');const dpr=devicePixelRatio;
 const native={width:buffer.drawingBufferWidth,height:buffer.drawingBufferHeight,cssWidth:rect.width,cssHeight:rect.height,dpr};
 click('button[data-action=options]');
 if(!document.querySelector('[data-view=settings]'))throw Error('No settings screen');
 if(!window.__phaseRead){set('quality','balanced');if(field('shadows').value!=='low'||field('renderScale').value!=='0.8')throw Error('Preset did not set options');if(c.dataset.renderScale!=='0.8'||Number(c.dataset.range)<240||Number(c.dataset.shadows)>=1||c.dataset.aa!=='FXAA')throw Error('Renderer did not apply balanced: '+JSON.stringify(c.dataset));if(Math.abs(buffer.drawingBufferWidth/(rect.width*dpr)-.8)>.02)throw Error('Render scale ineffective');set('quality','high');}
 if(field('quality').value!=='high'||field('renderScale').value!=='1'||field('antiAlias').value!=='fxaa')throw Error('High quality settings not loaded');
 if(!window.__phaseRead){set('antiAlias','msaa');if(field('postFx').checked)throw Error('MSAA did not disable post-processing');set('postFx',true);if(field('antiAlias').value!=='fxaa')throw Error('Post-processing did not switch to FXAA');set('quality','high');}
 tab('sound');if(!window.__phaseRead){set('volume',.35);set('ambience',.25);set('muted',true);}
 if(!near(field('volume').value,.35)||!near(field('ambience').value,.25)||!field('muted').checked)throw Error('Audio persistence');
 tab('input');if(!window.__phaseRead){set('sensitivity',1.65);set('invertY',true);}
 if(!near(field('sensitivity').value,1.65)||!field('invertY').checked)throw Error('Input persistence');
 tab('display');if(!window.__phaseRead){set('fov',81);set('frameLimit',60);}
 if(field('fov').value!=='81'||field('frameLimit').value!=='60')throw Error('Display persistence');
 tab('access');if(!window.__phaseRead){set('hudScale',1.1);set('cameraMotion',false);}
 if(!near(field('hudScale').value,1.1)||field('cameraMotion').checked)throw Error('Accessibility persistence');
 if(window.__phaseRead){click('[data-action=opt-reset]');click('[data-action=opt-apply-reset]');tab('sound');if(!near(field('volume').value,.8)||field('muted').checked)throw Error('Reset defaults');}
 const focusables=[...document.querySelectorAll('.ps-overlay button:not([disabled]),.ps-overlay input:not([disabled]),.ps-overlay select:not([disabled])')].filter(e=>e.getClientRects().length);
 const first=focusables[0];first.focus();first.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}));if(document.activeElement!==focusables.at(-1))throw Error('Reverse-tab focus trap');
 document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));if(document.activeElement!==first)throw Error('Forward-tab focus trap');
 first.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));if(!document.querySelector('button[data-action=start]')||document.activeElement.dataset.action!=='options')throw Error('Keyboard settings return');
 if(!near(native.width/(rect.width*dpr),1)||!near(native.height/(rect.height*dpr),1))throw Error('Native pixel mismatch '+JSON.stringify(native));
 if(localStorage.getItem(pbKey)!==demoPB)throw Error('Reset affected saved PB');
 return "PASS|"+JSON.stringify({titleMaps,native,PB:'retained',AA:c.dataset.aa,far:c.dataset.range,shadows:c.dataset.shadows});}catch(e){return "FAIL|"+e.message}
})()