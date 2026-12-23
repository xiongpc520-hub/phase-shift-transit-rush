import type {GameSettings} from './types';
type Store=Pick<Storage,'getItem'|'setItem'>;
const KEY='phase-shift:v6:settings:1';
export const QUALITY_PRESETS={
 performance:{renderScale:.65,antiAlias:'off',shadows:'off',drawDistance:120,postFx:false},
 balanced:{renderScale:.8,antiAlias:'fxaa',shadows:'low',drawDistance:240,postFx:true},
 high:{renderScale:1,antiAlias:'fxaa',shadows:'high',drawDistance:480,postFx:true}
} as const;
export const DEFAULT_SETTINGS:Readonly<GameSettings>=Object.freeze({
 quality:'high',...QUALITY_PRESETS.high,cameraMotion:true,strictMode:false,muted:false,volume:.8,sensitivity:1,
 fov:72,frameLimit:0,invertY:false,ambience:.55,hudScale:1
});
export function applyQualityPreset(s:GameSettings,preset:keyof typeof QUALITY_PRESETS):GameSettings{
 return {...s,...QUALITY_PRESETS[preset],quality:preset};
}
const num=(v:unknown,d:number,lo:number,hi:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):d;
function one<T extends string|number>(value:unknown,values:readonly T[],fallback:T):T{return values.includes(value as T)?value as T:fallback}
export function normalizeSettings(value:unknown):GameSettings {
 const v=(value && typeof value==='object'?value:{}) as Record<string,unknown>;
 const d=DEFAULT_SETTINGS, b=(k:'cameraMotion'|'strictMode'|'muted'|'postFx'|'invertY')=>typeof v[k]==='boolean'?v[k] as boolean:d[k];
 const q=one(v.quality,['performance','balanced','high','custom'] as const,d.quality);
 const base=q==='custom'?d:QUALITY_PRESETS[q];
 const s:GameSettings={quality:q,renderScale:one(v.renderScale,[.65,.8,1] as const,base.renderScale),antiAlias:one(v.antiAlias,['off','fxaa','msaa'] as const,base.antiAlias),shadows:one(v.shadows,['off','low','high'] as const,base.shadows),drawDistance:one(v.drawDistance,[120,240,480] as const,base.drawDistance),postFx:typeof v.postFx==='boolean'?v.postFx:base.postFx,cameraMotion:b('cameraMotion'),muted:b('muted'),strictMode:b('strictMode'),invertY:b('invertY'),volume:num(v.volume,.8,0,1),ambience:num(v.ambience,.55,0,1),sensitivity:num(v.sensitivity,1,.25,3),fov:num(v.fov,72,55,95),frameLimit:one(v.frameLimit,[0,30,60,120] as const,0),hudScale:num(v.hudScale,1,.85,1.3)};
 // V6.0 stored this combination. Keep resolution/effects/records; replace only its unsafe AA selection.
 if(s.antiAlias==='msaa'&&s.postFx)s.antiAlias='fxaa';
 if(q!=='custom'&&Object.entries(QUALITY_PRESETS[q]).some(([k,v])=>s[k as keyof GameSettings]!==v))s.quality='custom';
 return s;
}
function store():Store|null{try{return globalThis.localStorage??null}catch{return null}}
export function loadSettings(storage:Store|null=store()):GameSettings{try{const raw=storage?.getItem(KEY);return normalizeSettings(raw?JSON.parse(raw):null)}catch{return {...DEFAULT_SETTINGS}}}
export function saveSettings(value:GameSettings,storage:Store|null=store()):GameSettings{const s=normalizeSettings(value);try{storage?.setItem(KEY,JSON.stringify(s))}catch{}return s}
