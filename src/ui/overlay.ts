import {tr,lang,setLanguage,onLanguageChange} from '../i18n';
import {DEFAULT_SETTINGS,applyQualityPreset,normalizeSettings} from '../engine/settings';
import {optionsHTML,pages,rangeKeys,rangeText,type Page} from './settingsPanel';
import './settingsPanel.css';
import type { FinishData, GameSettings, OverlayActions } from '../engine/types.js';
import { formatRunTime } from './hud.js';

// DOM downloads live here, not in the engine. In SSR, disabled downloads, or headless tests,
// the caller still receives its serialized JSON/CSV and gameplay remains usable.
export function downloadTelemetryFile(filename: string, content: string, type: string): boolean {
  let anchor: HTMLAnchorElement | null = null, url: string | null = null;
  try {
    if (typeof document === 'undefined' || !document.body || typeof Blob === 'undefined' ||
        typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
    url = URL.createObjectURL(new Blob([content], { type }));
    anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    return true;
  } catch { return false; }
  finally {
    anchor?.remove();
    // Safari may not have read the Blob when click() returns.
    if (url !== null) {
      const fileURL = url;
      setTimeout(() => { try { URL.revokeObjectURL(fileURL); } catch { /* Already revoked. */ } }, 1500);
    }
  }
}

import {station,stageArt} from './courseIdentity';
let overlayId=0;
type View='start'|'pause'|'finish'|'settings';
type Notice=string|(()=>string);
type Flag='muted'|'cameraMotion'|'postFx'|'strictMode'|'invertY';
type MapOption={id:string;name:string;difficulty:string;description:string;accent:string};
const flags:Flag[]=['muted','cameraMotion','postFx','strictMode','invertY'];
const controls=()=>[[tr("Move / look","移动 / 视角"),tr("WASD · Mouse","WASD · 鼠标")],[tr("Jump / wall-jump","跳跃 / 蹬墙跳"),tr("Space","空格")],[tr("Sprint / slide","冲刺 / 滑铲"),'Shift · Ctrl / C'],[tr("Shift phase","切换相位"),tr("Right mouse","鼠标右键")],[tr("Use ability","使用技能"),'F'],[tr("Toggle route coach","开关局内引导"),'T'],[tr("Switch / inspect equipment","切装备 / 检视"),'Q · V'],[tr("Use equipment","使用装备"),tr("Left mouse","鼠标左键")],[tr("Return to checkpoint","返回检查点"),'R'],[tr("Restart run","整段重跑"),'Shift + R'],[tr("Pause / mute","暂停 / 静音"),'Esc · M']];
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const kb=(label:string)=>'<kbd>'+label+'</kbd>';
const section=(title:string,content:string,cls='')=>'<details class="ps-settings '+cls+'"><summary><span>'+title+'</span><b aria-hidden="true">＋</b></summary>'+content+'</details>';
const controlsPanel=()=>section(tr("Controls","操作手册"),'<dl class="ps-controls">'+controls().map(([a,b])=>'<div><dt>'+a+'</dt><dd>'+kb(b)+'</dd></div>').join('')+'</dl>');
const check=(key:Flag,title:string,note:string,disabled=false)=>'<label><span><strong>'+title+'</strong><small>'+note+'</small></span><input type="checkbox" role="switch" data-setting="'+key+'"'+(disabled?' disabled':'')+'><i class="ps-switch" aria-hidden="true"></i></label>';
const settingsPanel=()=>('<button type="button" class="ps-secondary" data-action="options">'+tr("Settings","游戏设置")+' →</button>');
const arrow='<span aria-hidden="true">↗</span>';
const action=(label:string,id:string,primary=false)=>'<button type="button" class="'+(primary?'ps-primary':'ps-secondary')+'" data-action="'+id+'"'+(primary?' data-autofocus':'')+'>'+label+(primary?arrow:'')+'</button>';
const signed=(n:number)=>n<-.0005?tr("Ahead by ","快 ")+Math.abs(n).toFixed(3)+tr(" s"," 秒"):n>.0005?tr("Behind by ","慢 ")+n.toFixed(3)+tr(" s"," 秒"):tr("Tied","持平");
export class Overlay {
 private readonly root:HTMLDivElement;
 private readonly headingId='ps-v5-screen-'+(++overlayId);
 private settingsFrom:'start'|'pause'='start';private section:Page='graphics';private resetAsk=false;
 private lastNotice:Notice='';private finishData:FinishData|null=null;private offLanguage:()=>void;
 private view:View|null=null; private previousFocus:HTMLElement|null=null;
 private settings:GameSettings;private mapOptions:MapOption[]=[];private mapId='';
 private confirmAction:'restart'|'back'|null=null;
 constructor(container:HTMLElement,private readonly actions:OverlayActions,settings:GameSettings){
  this.root=container.ownerDocument.createElement('div');this.root.className='ps-overlay ps-v5';this.root.hidden=true;
  this.root.setAttribute('role','dialog');this.root.setAttribute('aria-modal','true');this.root.setAttribute('aria-labelledby',this.headingId);
  this.settings={...settings};this.root.ownerDocument.addEventListener('fullscreenchange',this.syncFull);this.root.addEventListener('click',this.click);this.root.addEventListener('change',this.change);this.root.addEventListener('input',this.liveRange);this.root.addEventListener('keydown',this.trapFocus);container.append(this.root);
  this.offLanguage=onLanguageChange(()=>this.redrawLanguage());
 }
 setMaps(options:MapOption[],current:string){this.mapOptions=options;this.mapId=current;}
 private redrawLanguage(){
  if(this.root.hidden||!this.view)return;
  const old=this.view, confirm=this.confirmAction, scrolled=this.root.scrollTop;
  const open=Array.from(this.root.querySelectorAll('details'),d=>d.open);
  const a=this.root.ownerDocument.activeElement as HTMLElement|null;
  const focus=a&&this.root.contains(a)?(a.dataset.setting?'[data-setting="'+a.dataset.setting+'"]':a.dataset.page?'[data-page="'+a.dataset.page+'"]':a.dataset.action?'[data-action="'+a.dataset.action+'"]':null):null;
  if(old==='settings')this.showOptions();
  else if(old==='start')this.showStart(this.lastNotice);
  else if(old==='pause'){this.showPause(this.lastNotice);if(confirm)this.confirm(confirm);}
  else if(this.finishData)this.showFinish(this.finishData);
  this.root.querySelectorAll('details').forEach((d,i)=>d.open=!!open[i]);
  this.root.scrollTop=scrolled;if(focus)this.root.querySelector<HTMLElement>(focus)?.focus({preventScroll:true});
 }
 private click=(e:MouseEvent)=>{if(!(e.target instanceof Element))return;const b=e.target.closest<HTMLButtonElement>('button[data-action]');if(!b||b.disabled||!this.root.contains(b)||!this.view)return;
  switch(b.dataset.action){
   case 'options':this.settingsFrom=this.view==='pause'?'pause':'start';this.section='graphics';this.resetAsk=false;this.showOptions();break;
   case 'opt-tab':{const p=pages().find(x=>x[0]===b.dataset.page);if(p){this.section=p[0];this.resetAsk=false;this.showOptions();this.root.querySelector<HTMLElement>('[data-page="'+this.section+'"]')?.focus();}break;}
   case 'opt-back':this.leaveOptions();break;
   case 'opt-reset':this.resetAsk=true;this.showOptions();break;
   case 'opt-cancel-reset':this.resetAsk=false;this.showOptions();break;
   case 'opt-apply-reset':this.commit({...DEFAULT_SETTINGS,strictMode:this.settings.strictMode});this.resetAsk=false;this.showOptions();break;
   case 'opt-full':{const doc=this.root.ownerDocument;void (doc.fullscreenElement?doc.exitFullscreen():doc.documentElement.requestFullscreen()).catch(()=>{const a=this.root.querySelector('[data-opt-status]');if(a)a.textContent=tr("Fullscreen was blocked. Try F11 in the game window.","全屏未获许可；可尝试窗口快捷键 F11。");});break;}
   case 'start':this.actions.start();break;
   case 'resume':this.actions.resume();break;
   case 'restart':if(this.view==='pause')this.confirm('restart');else this.actions.restart();break;
   case 'back':if(this.view==='pause')this.confirm('back');else this.actions.selectMap?.(this.mapId);break;
   case 'agree':if(this.confirmAction==='restart')this.actions.restart();else if(this.confirmAction==='back')this.actions.selectMap?.(this.mapId);break;
   case 'cancel':this.showPause();break;
   case 'map':if(b.dataset.map && this.view==='start')this.actions.selectMap?.(b.dataset.map);break;
   case 'csv':this.actions.exportCSV();break;case 'json':this.actions.exportJSON();break;
  }
 };
 private confirm(which:'restart'|'back'){this.confirmAction=which;const section=this.root.querySelector<HTMLElement>('.ps-commands');if(!section)return;
 section.innerHTML=('<p role="status">'+tr("This run will be discarded. Your saved personal best will stay.","本局计时将被丢弃，已保存的个人最佳不受影响。")+'</p>')+action(tr("Keep this run","保留本局"),'cancel',true)+action(which==='back'?tr("Discard & select route","放弃并返回选关"):tr("Discard & restart","放弃并重开"),'agree');section.querySelector<HTMLElement>('button')?.focus();}
 private commit(next:GameSettings){this.settings=normalizeSettings(next);this.actions.settingsChanged({...this.settings});this.setSettings(this.settings);}
 private showOptions(){const d=this.root.ownerDocument;this.render('settings',optionsHTML(this.section,this.resetAsk,!!d.fullscreenElement,d.fullscreenEnabled));}
 private leaveOptions(){if(this.settingsFrom==='pause')this.showPause();else this.showStart();this.root.querySelector<HTMLElement>('[data-action=options]')?.focus();}
 private syncFull=()=>{if(this.view==='settings'&&this.section==='display')this.showOptions();};
 private liveRange=(e:Event)=>{const t=e.target;if(t instanceof HTMLInputElement&&t.type==='range')this.readRange(t);};
 private readRange(t:HTMLInputElement){const k=rangeKeys.find(x=>x===t.dataset.setting);if(k&&Number.isFinite(t.valueAsNumber))this.commit({...this.settings,[k]:t.valueAsNumber});}
 private change=(e:Event)=>{const t=e.target;
  if(t instanceof HTMLSelectElement){const k=t.dataset.setting;if(k==='language'){if(t.value==='en'||t.value==='zh-CN')setLanguage(t.value);return;}if(k==='quality'){if(t.value==='performance'||t.value==='balanced'||t.value==='high')this.commit(applyQualityPreset(this.settings,t.value));return;}
   if(k==='frameLimit'||k==='drawDistance'||k==='renderScale'||k==='antiAlias'||k==='shadows'){const value=k==='antiAlias'||k==='shadows'?t.value:Number(t.value);this.commit({...this.settings,[k]:value,postFx:k==='antiAlias'&&value==='msaa'?false:this.settings.postFx,quality:k==='frameLimit'?this.settings.quality:'custom'});}return;}
  if(!(t instanceof HTMLInputElement)||t.disabled)return;if(t.type==='range'){this.readRange(t);return;}const k=flags.find(f=>f===t.dataset.setting);if(!k||t.type!=='checkbox'||(k==='strictMode'&&this.view!=='start'))return;
  this.commit({...this.settings,[k]:t.checked,antiAlias:k==='postFx'&&t.checked&&this.settings.antiAlias==='msaa'?'fxaa':this.settings.antiAlias,quality:k==='postFx'?'custom':this.settings.quality});};
 private syncText(){const m=this.root.querySelector<HTMLElement>('[data-mode]');if(m)m.textContent=this.settings.strictMode?tr("Time trial · Fixed abilities, restart on failure","标准竞速 · 技能固定，失误从头重跑"):tr("Practice · Random abilities, checkpoint respawns","练习模式 · 随机技能，检查点复活");}
 setSettings(next:GameSettings){this.settings={...next};for(const i of this.root.querySelectorAll<HTMLInputElement|HTMLSelectElement>('[data-setting]')){const k=i.dataset.setting as keyof GameSettings;if(!(k in this.settings))continue;
 if(i instanceof HTMLInputElement&&i.type==='checkbox'){i.checked=Boolean(this.settings[k]);}else{i.value=String(this.settings[k]);const r=rangeKeys.find(x=>x===k);if(r){const out=this.root.querySelector<HTMLElement>('[data-output="'+r+'"]');if(out)out.textContent=rangeText(r,Number(this.settings[r]));}}}this.syncText();}
 private trapFocus=(e:KeyboardEvent)=>{if(this.view==='settings'&&e.key==='Escape'){e.preventDefault();e.stopPropagation();this.leaveOptions();return;}if(e.key!=='Tab'||this.root.hidden)return;const els=Array.from(this.root.querySelectorAll<HTMLElement>('button:not([disabled]), summary, input:not([disabled]), select:not([disabled])')).filter(x=>x.getClientRects().length);if(!els.length)return;const f=this.root.ownerDocument.activeElement;if(e.shiftKey&&(f===els[0]||!this.root.contains(f))){e.preventDefault();els[els.length-1].focus();}else if(!e.shiftKey&&f===els[els.length-1]){e.preventDefault();els[0].focus();}};
 private render(v:View,content:string,notice:Notice=''){
 this.lastNotice=notice;const message=typeof notice==='function'?notice():notice;
 const s=station(this.mapId);if(!this.view){const a=this.root.ownerDocument.activeElement;this.previousFocus=a instanceof HTMLElement?a:null;}
 this.confirmAction=null;this.view=v;this.root.dataset.view=v;this.root.dataset.station=s.type;this.root.style.setProperty('--station',s.accent);
 this.root.innerHTML=('<div class="ps-dialog"><header class="ps-mast"><div class="ps-wordmark"><span class="ps-brand-icon" aria-hidden="true"></span><span>PHASE <b>/</b> SHIFT</span></div><div class="ps-mast-meta"><i></i><span>'+tr("Transit authority","相位交通局")+'</span><span class="ps-mono">LINE / ')+s.code+'</span></div></header>'+(message?'<p class="ps-notice" role="status">'+esc(message)+'</p>':'')+content+('<footer class="ps-footer"><span class="ps-foot-rule"></span><span>'+tr("Offline time trial","离线单人竞速")+'</span><i>/</i><span>'+tr("Records saved on this device","个人纪录保存在本机")+'</span><b>'+tr('PHASE TRANSIT AUTHORITY','相位交通局')+'</b></footer></div>');
 const mast=this.root.querySelector('.ps-mast-meta')!;
 const label=this.root.ownerDocument.createElement('label');label.className='ps-language';label.innerHTML='<span></span><select data-setting="language"><option value="en" lang="en">English</option><option value="zh-CN" lang="zh-CN">简体中文</option></select>';
 label.querySelector('span')!.textContent=tr('Language','语言');const select=label.querySelector('select')!;select.value=lang();mast.append(label);
 this.root.querySelector('h1')!.id=this.headingId;this.setSettings(this.settings);this.root.hidden=false;this.root.scrollTop=0;this.root.querySelector<HTMLElement>('[data-autofocus]')?.focus({preventScroll:true});
 }
 private deck(){return ('<section class="ps-v5-deck" aria-label="'+tr("Choose a route","选择线路")+'"><div class="ps-section-line"><h2>'+tr("Routes","线路目录")+'</h2><span class="ps-code">'+tr('SELECT LINE','选择线路')+' / ')+String(this.mapOptions.length).padStart(2,'0')+'</span></div><div class="ps-v5-cards">'+this.mapOptions.map(o=>{
 const s=station(o.id);return '<button class="ps-v5-card ps-map-card" type="button" data-action="map" data-map="'+esc(o.id)+'" aria-pressed="'+(o.id===this.mapId)+'" style="--map-accent:'+s.accent+'"><span class="ps-v5-thumbnail">'+stageArt(o.id)+'<b>'+s.code+'</b></span><strong>'+s.name+'</strong><small>'+s.tag+(o.id===this.mapId?' · '+tr("Selected","已选"):'')+'</small></button>';
 }).join('')+'</div></section>';}
 showStart(notice:Notice=''){const s=station(this.mapId);
 this.render('start',('<div class="ps-v5-home"><section class="ps-v5-intro"><p class="ps-kicker">'+tr("Timetable","轨道时刻表")+' <i>/</i> '+tr('DEPARTURES','发车')+'</p><h1 class="ps-headline">'+tr("Phase Shift","相位冲刺")+'<span class="ps-title-point">.</span></h1><p class="ps-v5-tagline">'+tr("Shift between worlds. Find your fastest route.","切换世界，跑出自己的最快一程。")+'</p><div class="ps-actions">')+action(tr("Start run","开始冲刺"),'start',true)+('<small>'+tr("Keyboard & mouse · Esc to pause","键鼠游玩 · Esc 暂停")+'</small></div><div class="ps-v5-basics"><span>')+kb('WASD')+(' '+tr("Move","移动")+'</span><span>')+kb(tr("Space","空格"))+(' '+tr("Jump","跳跃")+'</span><span>')+kb(tr("RMB","右键"))+(' '+tr("Shift phase","切换相位")+'</span></div></section><aside class="ps-v5-ticket"><div class="ps-v5-ticket-art">')+stageArt(this.mapId)+'<span>LINE / '+s.code+'</span></div><div class="ps-v5-ticket-copy"><p>'+s.latin+'</p><h2>'+s.name+'</h2><div>'+s.brief+'</div></div></aside></div>'+this.deck()+'<div class="ps-v5-utilities"><details class="ps-settings ps-mode"><summary><span data-mode></span><b aria-hidden="true">＋</b></summary><div class="ps-settings-list">'+check('strictMode',tr("Time trial","标准竞速"),tr("Fixed abilities. A failed run restarts at the beginning. Best times are separate from Practice.","固定技能；失误后从起点重计。与练习分开记录最佳。"))+'</div></details>'+controlsPanel()+settingsPanel()+'</div>',notice);}
 showPause(notice:Notice=''){const s=station(this.mapId);this.render('pause',('<div class="ps-v5-state"><section><p class="ps-kicker">'+tr("Clock stopped","计时冻结")+' <i>/</i> ')+s.latin+('</p><h1 class="ps-finish-heading">'+tr("Paused","中途停靠")+'<span class="ps-title-point">.</span></h1><p class="ps-deck">'+tr("Current route: ","你还在"))+s.name+(tr(". Resume from where you stopped.","。继续后从当前落点接着跑。")+'</p><p class="ps-mode-label" data-mode></p><div class="ps-actions ps-commands">')+action(tr("Resume run","继续冲刺"),'resume',true)+action(tr("Restart run","从起点重开"),'restart')+action(tr("Route select","返回选关"),'back')+'</div></section><aside class="ps-board"><div class="ps-v5-pause-art">'+stageArt(this.mapId)+'</div>'+controlsPanel()+settingsPanel()+('<p class="ps-side-note">'+tr("Return to route select to change course or mode. North is always up on the map; the white arrow is you.","切换线路或竞速模式需返回选关。小地图始终上北；白色箭头是你自己。")+'</p></aside></div>'),notice);}
 showFinish(data:FinishData){this.finishData=data;const s=station(this.mapId);const prev=data.previousBest,good=typeof prev==='number'&&Number.isFinite(prev);const ds=data.previousSplits??[];
 const splitRows=data.splits.filter(x=>x.time>=0&&Number.isFinite(x.time)).map(r=>{const p=ds.find(i=>i.sector===r.sector);return ('<li><span>'+tr("Sector ","区段 "))+String(r.sector).padStart(2,'0')+'</span><strong>'+formatRunTime(r.time)+'</strong><small class="'+(p&&r.time<p.time?'ps-gain':'')+'">'+(p?signed(r.time-p.time):tr("First time","首次记录"))+'</small></li>';}).join('');
 this.render('finish',('<div class="ps-v5-state"><section><p class="ps-kicker">'+tr("Finish line","终点签注")+' <i>/</i> ')+s.latin+'</p><h1 class="ps-finish-heading">'+(data.newPB?tr("New personal best","个人新纪录"):tr("Run complete","到站，完赛"))+'<span class="ps-title-point">.</span></h1><div class="ps-result-label"><strong>'+s.name+'</strong><span>'+(data.mode==='standard'?tr("Time trial","标准竞速"):tr("Practice","练习模式"))+'</span></div><div class="ps-result-time ps-mono">'+formatRunTime(data.time)+'</div><p class="ps-v5-delta">'+(good?tr("Previous best: ","对比此前个人最佳：")+signed(data.time-prev!):tr("Your first time for this route and mode is on the board.","已建立本路线、此模式的首份计时参考。"))+('</p><p class="ps-result-pb">'+tr("Personal best","个人最佳")+' <strong>')+formatRunTime(data.bestTime)+'</strong>'+(typeof data.deaths==='number'?'　·　'+tr("Mistakes: ","失误 ")+data.deaths+tr(""," 次"):'')+'</p><div class="ps-actions">'+action(tr("Run again","再跑一次"),'restart',true)+action(tr("Route select","返回选关"),'back')+('</div></section><aside class="ps-board"><div class="ps-section-line"><h2>'+tr("Sector splits","分段回执")+'</h2><span class="ps-code">'+tr('SPLIT TICKET','区段计时')+'</span></div><ol class="ps-v5-splits">')+(splitRows||('<li>'+tr("No splits recorded","无分段记录")+'</li>'))+'</ol>'+section(tr("Export run data","导出本局数据"),'<div class="ps-exports">'+action('CSV','csv')+action('JSON','json')+'</div>')+'</aside></div>');}
 hide(){const restore=this.root.contains(this.root.ownerDocument.activeElement);this.root.hidden=true;this.view=null;if(restore&&this.previousFocus?.isConnected)this.previousFocus.focus({preventScroll:true});this.previousFocus=null;}
 dispose(){this.offLanguage();this.hide();this.root.ownerDocument.removeEventListener('fullscreenchange',this.syncFull);this.root.removeEventListener('click',this.click);this.root.removeEventListener('change',this.change);this.root.removeEventListener('input',this.liveRange);this.root.removeEventListener('keydown',this.trapFocus);this.root.remove();}
}