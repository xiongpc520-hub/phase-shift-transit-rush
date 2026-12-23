// Only embedded as a resource used by --phase-language(-read), never injected in the normal game.
(()=>{const reports=[];const key='phase-shift:v6:language:1',cfg='phase-shift:v6:settings:1',pb='phase-shift:phase-shift/relay-01:standard:rules-v5:pb';
const mark=JSON.stringify({v:1,time:67.25,frames:null,splits:[{sector:1,time:67.25}]});
const pick=s=>document.querySelector(s),click=s=>{const el=pick(s);if(!el)throw Error('Missing '+s);el.click()};
const assert=(b,m)=>{if(!b)throw Error(m)},wait=async(fn,note)=>{for(let i=0;i<70;i++){if(fn())return;await new Promise(r=>setTimeout(r,35))}throw Error('Timed out: '+note)};
const sign=(from,text)=>window.__qaSigns.slice(from).some(r=>r[0]===1152&&r[2].trim().toLowerCase()===text.toLowerCase());
const releaseWords={en:['Launch Ramp','Skyline Relay · Finish'],'zh-CN':['起跑滑道','天际中继线 · 终点']};
const act=(a)=>'[data-action="'+a+'"]',lang=()=>document.documentElement.lang,txt=e=>e?.innerText||'',choose=()=>pick('select[data-setting="language"]');
const checkText=(lang,where)=>{let el=pick('.ps-overlay');let label=where==='start'?txt(pick(act('start'))):where==='pause'?txt(pick(act('resume'))):txt(el?.querySelector('h1,h2')||el);assert(/./.test(label),'Empty '+where);if(lang==='en'){const visible=(el.innerText||'').replace(/简体中文|中文（简体）|中文\s*\(简体\)/g,'');const at=visible.search(/[\u4e00-\u9fff]/);if(at!==-1)throw Error('Untranslated English '+where+': '+visible.slice(Math.max(0,at-20),at+80));}if(lang==='en')assert(!/[\u4e00-\u9fff]/.test(label),'Chinese unexpectedly present in English '+where+': '+label);else assert(/[\u4e00-\u9fff]/.test(label),'Missing Chinese '+where+': '+label);return label.trim().slice(0,120)};
const snapshot=()=>{const c=JSON.parse(localStorage.getItem(cfg));assert(c&&c.volume===.37&&c.sensitivity===1.45,'V6 settings mutated');assert(localStorage.getItem(pb)===mark,'V6 PB mutated')};
const set=async(v,where)=>{const field=choose(),from=window.__qaSigns.length;assert(field,'No active language control in '+where);assert(field.querySelector('option[value="en"]')&&field.querySelector('option[value="zh-CN"]'),'Missing both languages');
 field.value=v;field.dispatchEvent(new Event('change',{bubbles:true}));await wait(()=>lang()===v&&localStorage.getItem(key)===v&&choose()?.value===v,'live '+v+' selection in '+where);
 await wait(()=>releaseWords[v].every(x=>sign(from,x)),'actual '+v+' canvas signs after '+where);snapshot();reports.push({where,language:v,ui:checkText(v,where),redrawn:releaseWords[v],drawCalls:window.__qaSigns.length-from});};
const view=w=>!!pick('[data-view="'+w+'"]')&&!pick('.ps-overlay').hidden;
window.__languageReport=null;
window.__runLanguage=async(read)=>{try{
 const expected=read?'zh-CN':'en';await wait(()=>lang()===expected&&view('start'),'initial preferred language');
 assert(document.title===(read?'相位冲刺':'Phase Shift'),'Document title');assert(choose()?.value===expected,'Initial selector');assert(read?localStorage.getItem(key)==='zh-CN':[null,'en'].includes(localStorage.getItem(key)),'Initial saved language');
 assert(document.querySelectorAll('[data-map]').length===4,'Expected four routes');await wait(()=>releaseWords[expected].every(x=>sign(0,x)),'initial canvas textures');
 snapshot();reports.push({where:'startup',language:expected,ui:checkText(expected,'start'),maps:4,canvas:releaseWords[expected]});
 if(!read){
   await set('zh-CN','start');click(act('options'));await wait(()=>view('settings'),'settings');checkText('zh-CN','settings');await set('en','settings');
   click(act('opt-back'));await wait(()=>view('start'),'return to title');click(act('start'));await wait(()=>pick('.ps-overlay').hidden&&!!document.pointerLockElement,'run');await new Promise(r=>setTimeout(r,380));
   document.exitPointerLock();await wait(()=>view('pause'),'pause');await set('zh-CN','pause');
   click(act('options'));await wait(()=>view('settings'),'pause settings');checkText('zh-CN','settings');click(act('opt-back'));await wait(()=>view('pause'),'return to pause');
   assert(choose()?.value==='zh-CN','pause route language retention');reports.push({where:'pause-return',language:'zh-CN',ui:checkText('zh-CN','pause')});
 }else await set('en','start');
 snapshot();window.__languageReport='PASS|'+JSON.stringify({language:lang(),pb:'unchanged',settings:'unchanged',checks:reports});
 }catch(e){window.__languageReport='FAIL|'+String(e.message)+'|locale='+lang()+'|signs='+JSON.stringify(window.__qaSigns.slice(-36));}};
})()