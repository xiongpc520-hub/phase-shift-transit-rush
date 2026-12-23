import { MOUSE_SENSITIVITY, PITCH_LIMIT } from '../config/constants';
import type { InputSnapshot } from './types';

export type InputAction = 'restart' | 'debug' | 'mute' | 'weapon' | 'ability' | 'checkpoint' | 'inspect';
const actions: Readonly<Record<string, InputAction>> = {
  KeyR: 'checkpoint', F3: 'debug', KeyM: 'mute', KeyQ: 'weapon', KeyF: 'ability', KeyV: 'inspect',
};
const gameKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ControlLeft', 'ControlRight',
  'ShiftLeft', 'ShiftRight', 'KeyR', 'F3', 'KeyM','KeyQ','KeyF','KeyV',
]);

/** Edge flags survive render-only frames; one consumer drains them on the next physics tick. */
export class InputManager {
  public isLocked = false;
  public onLockChange?: (locked: boolean) => void;
  public onAction?: (action: InputAction) => void;
  private readonly doc: Document;
  private readonly win: Window | null;
  private readonly keys = new Set<string>();
  private jumpEdge = false;
  private phaseEdge = false; private fireEdge=false; private fireHeld=false;
  private yaw = 0;
  private pitch = 0;
  private invertY=false;
  public setInvertY(enabled:boolean):void{this.invertY=enabled;}
  private sensitivity = 1;
  public setSensitivity(value:number):void { this.sensitivity=Number.isFinite(value)?Math.max(.25,Math.min(3,value)):1; }
  private disposed = false;
  private pendingLock = false;

  constructor(private readonly canvas: HTMLElement) {
    this.doc = canvas.ownerDocument;
    this.win = this.doc.defaultView;
    this.isLocked = this.doc.pointerLockElement === canvas;
    this.doc.addEventListener('keydown', this.keyDown);
    this.doc.addEventListener('keyup', this.keyUp);
    this.doc.addEventListener('mousemove', this.mouseMove);
    this.doc.addEventListener('mousedown', this.mouseDown); this.doc.addEventListener('mouseup', this.mouseUp);
    this.doc.addEventListener('pointerlockchange', this.lockChanged);
    this.doc.addEventListener('pointerlockerror', this.lockError);
    this.doc.addEventListener('visibilitychange', this.visibilityChanged);
    this.win?.addEventListener('blur', this.loseFocus);
    canvas.addEventListener('contextmenu', this.context);
  }

  public setLook(yaw: number, pitch: number): void {
    this.yaw = Number.isFinite(yaw) ? Math.atan2(Math.sin(yaw), Math.cos(yaw)) : 0;
    this.pitch = Number.isFinite(pitch) ? Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch)) : 0;
  }

  public requestLock(): void {
    if (this.disposed || this.isLocked || this.pendingLock) return;
    this.pendingLock = true;
    try {
      if (typeof this.canvas.requestPointerLock !== 'function') { this.lockError(); return; }
      // Older Pointer Lock implementations return void and notify by DOM events only.
      const result: void | Promise<void> = this.canvas.requestPointerLock();
      if (result && typeof result.catch === 'function') void result.catch(this.lockError);
    } catch { this.lockError(); }
  }

  public consumeFrameSnapshot(): InputSnapshot {
    const held = (k: string): number => Number(this.keys.has(k));
    const snapshot: InputSnapshot = {
      forward: held('KeyW') - held('KeyS'), right: held('KeyD') - held('KeyA'),
      yaw: this.yaw, pitch: this.pitch, jumpHeld: this.keys.has('Space'),
      jumpPressed: this.jumpEdge, phasePressed: this.phaseEdge,fireHeld:this.fireHeld,firePressed:this.fireEdge,
      sprintHeld: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      slideHeld: this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.keys.has('ControlRight'),
    };
    this.jumpEdge = this.phaseEdge = this.fireEdge = false;
    return snapshot;
  }

  public resetTransient(): void {
    this.keys.clear(); this.fireHeld=false;
    this.jumpEdge = this.phaseEdge = this.fireEdge = false;
  }

  private readonly keyDown = (event: KeyboardEvent): void => {
    if (!this.isLocked || !gameKeys.has(event.code)) return;
    event.preventDefault();
    if (event.repeat || this.keys.has(event.code)) return;
    this.keys.add(event.code);
    if (event.code === 'Space') this.jumpEdge = true;
    const action = event.code==='KeyR'&&(event.shiftKey||this.keys.has('ShiftLeft')||this.keys.has('ShiftRight'))?'restart':actions[event.code];
    if (action) this.onAction?.(action);
  };
  private readonly keyUp = (event: KeyboardEvent): void => {
    if (this.isLocked && gameKeys.has(event.code)) event.preventDefault();
    this.keys.delete(event.code);
  };
  private readonly mouseMove = (event: MouseEvent): void => {
    if (this.isLocked) {
      // Three.js YXZ: +yaw looks left, +pitch looks up.
      this.setLook(this.yaw - event.movementX * MOUSE_SENSITIVITY * this.sensitivity,
                   this.pitch - event.movementY * MOUSE_SENSITIVITY * this.sensitivity * (this.invertY?-1:1));
    }
  };
  // Shift is a held sprint modifier. Only the right mouse button queues a phase change.
  private readonly mouseDown = (event: MouseEvent): void => {
    if (this.isLocked && event.button === 2) { event.preventDefault(); this.phaseEdge = true; }
    if(this.isLocked && event.button===0){event.preventDefault();this.fireHeld=true;this.fireEdge=true;}
  };
  private readonly mouseUp=(event:MouseEvent):void=>{if(event.button===0)this.fireHeld=false;}; private readonly context = (event: Event): void => { event.preventDefault(); };

  private readonly lockChanged = (): void => {
    if (this.disposed) return;
    this.pendingLock = false;
    const locked = this.doc.pointerLockElement === this.canvas;
    // A late lock after focus loss must not start the simulation in a hidden tab.
    if (locked && this.doc.hidden) { this.loseFocus(); return; }
    this.resetTransient();
    if (this.isLocked !== locked) { this.isLocked = locked; this.onLockChange?.(locked); }
  };
  private readonly lockError = (): void => {
    if (this.disposed) return;
    const notify = this.pendingLock || this.isLocked;
    this.pendingLock = false;
    this.resetTransient();
    this.isLocked = false;
    if (notify) this.onLockChange?.(false);
  };
  private readonly visibilityChanged = (): void => { if (this.doc.hidden) this.loseFocus(); };
  private readonly loseFocus = (): void => {
    if (this.disposed) return;
    this.lockError();
    if (this.doc.pointerLockElement === this.canvas) {
      try { this.doc.exitPointerLock(); } catch { /* Pause already propagated above. */ }
    }
  };

  public dispose(): void {
    if (this.disposed) return;
    this.loseFocus();
    this.disposed = true;
    this.doc.removeEventListener('keydown', this.keyDown);
    this.doc.removeEventListener('keyup', this.keyUp);
    this.doc.removeEventListener('mousemove', this.mouseMove);
    this.doc.removeEventListener('mousedown', this.mouseDown);this.doc.removeEventListener('mouseup',this.mouseUp);
    this.doc.removeEventListener('pointerlockchange', this.lockChanged);
    this.doc.removeEventListener('pointerlockerror', this.lockError);
    this.doc.removeEventListener('visibilitychange', this.visibilityChanged);
    this.win?.removeEventListener('blur', this.loseFocus);
    this.canvas.removeEventListener('contextmenu', this.context);
    this.onAction = undefined;
    this.onLockChange = undefined;
  }
}

