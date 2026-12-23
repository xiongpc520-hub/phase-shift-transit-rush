import {tr,onLanguageChange} from '../i18n';
import {station} from './courseIdentity';
import { LAYER_AMBER, MAX_HORIZONTAL_SPEED } from '../config/constants.js';
import type { HudData, MoveState } from '../engine/types.js';

export const MOVE_LABEL: Record<MoveState, string> = {
  get grounded(){return tr("Running","地面奔跑");}, get airborne(){return tr("Airborne","滞空");}, get wallrun_left(){return tr("Left wallrun","左侧蹬墙");}, get wallrun_right(){return tr("Right wallrun","右侧蹬墙");}, get slide(){return tr("Slide","滑铲");}
};
export function formatRunTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '--:--.---';
  const ms = Math.floor(seconds * 1000 + 1e-7);
  return String(Math.floor(ms / 60000)).padStart(2, '0') + ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0');
}

const HUD_MARKUP = ()=>`
  <div class="ps-hud-top">
    <div class="ps-hud-stage ps-glass">
      <div class="ps-hud-id"><span class="ps-brand-icon" aria-hidden="true"></span><span>${tr("Phase Shift","相位冲刺")}</span><i></i><span class="ps-mono" data-h="stationCode">LINE / 01</span></div>
      <div class="ps-stage-number"><span>${tr("Sector","扇区")}</span><strong data-h="sector">01</strong><span class="ps-mono" data-h="sectorTotal">/ 06</span></div>
      <div class="ps-stage-ticks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    </div>
    <div class="ps-hud-clock ps-glass"><div class="ps-caption"><i></i>${tr("Run time","速通计时")}</div>
      <strong data-h="time">00:00.000</strong><div class="ps-pb-row">${tr("Personal best","个人最佳")} <span data-h="best" class="ps-mono">--:--.---</span></div>
    </div>
  </div>
  <div class="ps-checkpoint" data-h="checkpoint" role="status" hidden></div>
  <div class="ps-crosshair" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b></div>
  <div class="ps-hud-bottom">
    <div class="ps-hud-phase ps-glass"><span class="ps-phase-glyph" aria-hidden="true"></span><div>
      <div class="ps-caption">${tr("Active phase","当前相位")}</div><strong data-h="phase">${tr("Amber","琥珀")}</strong><em data-h="phaseCode">A / 02</em>
      <small><kbd>${tr("RMB","右键")}</kbd> ${tr("Shift","切换")}</small>
    </div></div>
    <div class="ps-hud-speed ps-glass">
      <div class="ps-speed-head"><span class="ps-caption">${tr("Speed","水平速度")}</span><span data-h="move">${tr("Running","地面奔跑")}</span></div>
      <div class="ps-speed-value"><strong data-h="speed">0.0</strong><span>m/s</span></div>
      <div class="ps-meter" aria-hidden="true"><i data-h="bar"></i></div>
      <div class="ps-range ps-mono"><span>00</span><span>16</span><span>32</span></div>
    </div>
  </div>
  <section class="ps-debug" data-h="debug" aria-label="${tr("Diagnostics","开发者调试")}" hidden>
    <div class="ps-debug-title"><span class="ps-live-dot" aria-hidden="true"></span>${tr("Diagnostics","开发者调试")} <kbd>F3</kbd></div>
    <dl><dt>${tr("Frame rate","帧率")}</dt><dd data-h="fps"></dd><dt>${tr("Velocity","速度向量")}</dt><dd data-h="vel"></dd>
      <dt>${tr("Movement","运动状态")}</dt><dd data-h="state"></dd><dt>${tr("Coyote time","离台宽限")}</dt><dd data-h="coyote"></dd>
      <dt>${tr("Jump buffer","预输入窗口")}</dt><dd data-h="buffer"></dd><dt>${tr("Sector","扇区")}</dt><dd data-h="dbgSector"></dd>
      <dt>${tr("Trail / death markers","轨迹 / 死亡红点")}</dt><dd data-h="trace"></dd></dl>
  </section>`;

export class HUD {
  private readonly root: HTMLDivElement;
  private readonly nodes: Record<string, HTMLElement> = Object.create(null) as Record<string, HTMLElement>;
  private ticks!: NodeListOf<HTMLElement>;
  private mapId=""; private offLanguage:()=>void;
  private lastData:HudData|null=null;
  private lastSector = -1;
  private lastBar = -1;

  constructor(container: HTMLElement) {
    const doc = container.ownerDocument;
    this.root = doc.createElement('div');
    this.root.className = 'ps-hud';
    this.root.dataset.phase = 'amber';
    this.bindLabels();
    this.offLanguage=onLanguageChange(()=>{
      this.bindLabels();this.lastSector=-1;this.lastBar=-1;
      const s=station(this.mapId);this.put('stationCode','LINE / '+s.code);this.nodes.stationCode.title=s.name;
      if(this.lastData)this.update(this.lastData);
    });
    container.append(this.root);
  }

  private bindLabels(){
    this.root.setAttribute('aria-label', tr("Race instruments","冲刺仪表"));
    this.root.innerHTML = HUD_MARKUP();
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-h]')) this.nodes[el.dataset.h!] = el;
    this.ticks = this.root.querySelectorAll<HTMLElement>('.ps-stage-ticks > i');
  }
  setMap(id:string):void{this.mapId=id;const s=station(id);this.put('stationCode','LINE / '+s.code);this.nodes.stationCode.title=s.name;this.noteText='';this.noteUntil=0;}
  private noteText='';private noteUntil=0;
  private put(key: string, text: string): void {
    const node = this.nodes[key];
    if (node.textContent !== text) node.textContent = text;
  }

  update(data: HudData): void {
    this.lastData=data;
    const speed = Number.isFinite(data.speed) ? Math.max(0, data.speed) : 0;
    const sector = Number.isFinite(data.sector) ? Math.max(1, Math.floor(data.sector)) : 1;
    const amber = data.phase === LAYER_AMBER, phase = amber ? 'amber' : 'indigo';
    if (this.root.dataset.phase !== phase) this.root.dataset.phase = phase;
    this.put('speed', speed.toFixed(1));
    this.put('time', formatRunTime(data.time));
    this.put('best', formatRunTime(data.bestTime));
    this.put('phase', amber ? tr("Amber","琥珀") : tr("Indigo","靛蓝"));
    this.put('phaseCode', amber ? 'A / 02' : 'I / 04');
    const sprinting = data.sprinting === true && data.state === 'grounded';
    const sprintMark = sprinting ? 'true' : 'false';
    if (this.root.dataset.sprinting !== sprintMark) this.root.dataset.sprinting = sprintMark;
    this.put('move', sprinting ? tr("Sprinting","冲刺中") : MOVE_LABEL[data.state]);
    const fraction = Math.round(Math.min(1, speed / MAX_HORIZONTAL_SPEED) * 400) / 400;
    if (this.lastBar !== fraction) { this.lastBar = fraction; this.nodes.bar.style.transform = 'scaleX(' + fraction + ')'; }
    if (this.lastSector !== sector) {
      this.lastSector = sector;
      this.put('sector', String(sector).padStart(2, '0'));
      this.ticks.forEach((tick, i) => {
        tick.classList.toggle('is-past', i + 1 < sector);
        tick.classList.toggle('is-current', i + 1 === sector);
      });
    }
    const count=data.sectorCount??6;this.put('sectorTotal','/ '+String(count).padStart(2,'0'));
    this.ticks.forEach((tick,i)=>{tick.hidden=i>=count;});
    const label = data.checkpointLabel.trim();
    if(label!==this.noteText){this.noteText=label;this.noteUntil=data.time+2.3;}
    this.put('checkpoint', label);
    this.nodes.checkpoint.hidden=!(label && data.time<this.noteUntil);
    if (this.nodes.debug.hidden === data.debug) this.nodes.debug.hidden = !data.debug;
    if (data.debug) {
      this.put('fps', (Number.isFinite(data.fps) ? Math.round(data.fps) : 0) + ' FPS');
      this.put('vel', [data.vel.x, data.vel.y, data.vel.z].map(n => Number.isFinite(n) ? n.toFixed(1) : '—').join(' / '));
      this.put('state', MOVE_LABEL[data.state]);
      this.put('coyote', Math.round(Math.max(0, data.coyoteTimer) * 1000) + ' ms');
      this.put('buffer', Math.round(Math.max(0, data.jumpBufferTimer) * 1000) + ' ms');
      this.put('dbgSector', String(sector).padStart(2, '0') + ' / '+String(count).padStart(2,'0'));
      this.put('trace', data.traceVisible ? tr("On / On","开启 / 开启") : tr("Off / Off","关闭 / 关闭"));
    }
  }

  setVisible(visible: boolean): void { this.root.hidden = !visible; }
  dispose(): void { this.offLanguage();this.root.remove(); }
}
