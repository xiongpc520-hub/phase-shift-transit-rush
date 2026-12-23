export type Language='en'|'zh-CN';
const KEY='phase-shift:v6:language:1';
const listeners=new Set<()=>void>();
function readLanguage():Language{
 try{return globalThis.localStorage?.getItem(KEY)==='zh-CN'?'zh-CN':'en'}catch{return 'en'}
}
let current:Language=readLanguage();
function updateDocument(){if(typeof document!=='undefined'){document.documentElement.lang=current;document.title=current==='en'?'Phase Shift':'相位冲刺'}}
updateDocument();
export function lang():Language{return current}
export function tr(en:string,zh:string):string{return current==='zh-CN'?zh:en}
export function setLanguage(value:Language):void{
 if(value!=='en'&&value!=='zh-CN')return;
 try{globalThis.localStorage?.setItem(KEY,value)}catch{}
 if(current===value)return;
 current=value;updateDocument();
 for(const listener of [...listeners])listener();
}
export function onLanguageChange(callback:()=>void):()=>void{listeners.add(callback);return ()=>{listeners.delete(callback)}}
