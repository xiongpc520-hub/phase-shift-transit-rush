import { GHOST_HZ, LAYER_AMBER, LAYER_INDIGO } from '../config/constants.js';
import type { ActivePhase, GhostFrame, SplitTime } from './types.js';

export const GHOST_STORAGE_KEY = 'phase-shift:course-01:pb:v1';
// Over an hour at 30 Hz is atypical for this short course. Keep the result as a time-only PB
// instead of retaining unbounded data if a run or a stored record is unexpectedly large.
const FRAME_LIMIT = GHOST_HZ * 3600 + 2;
const EPS = 1e-8;
type Packed = [number, number, number, number, number, number, ActivePhase, number, number];
type Saved = { v: 1; time: number; frames: Packed[] | null; splits?: SplitTime[] };
export type RunCategory = 'practice'|'standard';
// V4 has a single unclassified PB. It is neither deleted nor admitted into V5 races.
export function recordKey(levelId:string, mode:RunCategory):string {
 return 'phase-shift:'+levelId+':'+mode+':rules-v5:pb';
}
function validSplits(raw:unknown,time:number):SplitTime[]{
 if(!Array.isArray(raw)||raw.length>100)return [];
 const out:SplitTime[]=[];let last=0,total=0;
 for(const s of raw){if(!s||!Number.isInteger(s.sector)||s.sector<=last||typeof s.time!=='number'||!Number.isFinite(s.time)||s.time<0)return [];
 out.push({sector:s.sector,time:s.time});last=s.sector;total+=s.time;}
 return Math.abs(total-time)<.15?out:[];
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
function validPose(f: GhostFrame): boolean {
  return finite(f.time) && f.time >= 0 && finite(f.pos.x) && finite(f.pos.y) && finite(f.pos.z) &&
    finite(f.yaw) && finite(f.pitch) && finite(f.height) && f.height > 0 && finite(f.speed) && f.speed >= 0 &&
    (f.phase === LAYER_AMBER || f.phase === LAYER_INDIGO);
}
function copy(f: GhostFrame, time = f.time): GhostFrame {
  return { time, pos: { ...f.pos }, yaw: f.yaw, pitch: f.pitch, phase: f.phase, height: f.height, speed: f.speed };
}
function arc(a: number, b: number, u: number): number {
  const angle = a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
function mixFrame(a: GhostFrame, b: GhostFrame, t: number): GhostFrame {
  if (t <= a.time) return copy(a, t);
  if (t >= b.time) return copy(b, t);
  const dt = b.time - a.time;
  if (dt < EPS) return copy(b, t);
  const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, dz = b.pos.z - a.pos.z;
  // Respawns are discontinuities, not movement. A ghost must not fly back across the map.
  if (dt < 0.20 && dx * dx + dy * dy + dz * dz > (3.25 + Math.max(75, a.speed, b.speed) * dt) ** 2) return copy(a, t);
  const u = (t - a.time) / dt;
  return {
    time: t, pos: { x: a.pos.x + u * dx, y: a.pos.y + u * dy, z: a.pos.z + u * dz },
    yaw: arc(a.yaw, b.yaw, u), pitch: arc(a.pitch, b.pitch, u),
    phase: a.phase, height: a.height + u * (b.height - a.height), speed: a.speed + u * (b.speed - a.speed)
  };
}
function pack(f: GhostFrame): Packed {
  const mm = (n: number) => Math.round(n * 1000) / 1000;
  const rad = (n: number) => Math.round(n * 100000) / 100000;
  // The actual time is preserved to distinguish a finish just after the last sampling tick.
  return [f.time, mm(f.pos.x), mm(f.pos.y), mm(f.pos.z), rad(f.yaw), rad(f.pitch), f.phase, mm(f.height), mm(f.speed)];
}
function unpack(raw: unknown): GhostFrame | null {
  if (!Array.isArray(raw) || raw.length !== 9 || !raw.every(finite)) return null;
  const [time, x, y, z, yaw, pitch, phase, height, speed] = raw as number[];
  if (phase !== LAYER_AMBER && phase !== LAYER_INDIGO) return null;
  const frame = { time, pos: { x, y, z }, yaw, pitch, phase: phase as ActivePhase, height, speed };
  return validPose(frame) ? frame : null;
}
function getStorage(): Storage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export class GhostRecorder {
  private previous: GhostFrame | null = null;
  private frames: GhostFrame[] = [];
  private nextTick = 1;
  private overflow = false;
  private pb: number | null = null;
  private best: GhostFrame[] = [];
  private splitPB:SplitTime[]=[];
  get bestSplits():SplitTime[]{return this.splitPB.map(s=>({...s}));}

  constructor(private readonly storageKey=GHOST_STORAGE_KEY) { this.readBest(); }

  get bestTime(): number | null { return this.pb; }

  // Only the active attempt is reset. A PB, including an in-memory-only PB, survives restarts.
  reset(): void {
    this.previous = null;
    this.frames = [];
    this.nextTick = 1;
    this.overflow = false;
  }

  record(frame: GhostFrame): void {
    if (this.overflow || !validPose(frame)) return;
    const f = copy(frame);
    if (this.previous && f.time < this.previous.time - EPS) return;
    const tick = Math.floor((f.time + EPS) * GHOST_HZ);
    if (tick + 2 > FRAME_LIMIT) {
      this.overflow = true;
      this.frames = [];
      this.previous = null;
      return;
    }
    if (!this.previous) {
      // Usually called once with t=0; a first render a few ms late has the same starting pose.
      this.frames.push(copy(f, 0));
      this.previous = copy(f, 0);
    }
    const before = this.previous;
    if (Math.abs(f.time - before.time) <= EPS && this.frames.length) {
      const i = this.frames.length - 1;
      if (Math.abs(this.frames[i].time - f.time) <= EPS) this.frames[i] = copy(f, this.frames[i].time);
    }
    // Integer tick indices avoid a drift-dependent sample rate at 60/120/144/240 Hz.
    while (this.nextTick <= tick) {
      const time = this.nextTick++ / GHOST_HZ;
      this.frames.push(mixFrame(before, f, time));
    }
    this.previous = f;
  }

  sampleBest(t: number): GhostFrame | null {
    const frames = this.best, end = this.pb;
    if (!frames.length || end === null || !finite(t) || t < 0 || t > end + EPS) return null;
    if (t <= frames[0].time) return copy(frames[0], t);
    if (t >= frames[frames.length - 1].time) return copy(frames[frames.length - 1], t);
    let left = 0, right = frames.length - 1;
    while (right - left > 1) {
      const mid = (left + right) >>> 1;
      if (frames[mid].time <= t) left = mid; else right = mid;
    }
    return mixFrame(frames[left], frames[right], t);
  }

  saveIfBest(time: number,splits:readonly SplitTime[]=[]): boolean {
    if (!finite(time) || time <= 0 || (this.pb !== null && time >= this.pb)) return false;
    if (!this.previous && !this.overflow) return false; // A just-reset recorder cannot manufacture a new PB.
    const frames = this.frames.filter(f => f.time < time - EPS);
    if (this.previous) {
      const last = frames[frames.length - 1];
      const terminal = last && this.previous.time > time ? mixFrame(last, this.previous, time) : copy(this.previous, time);
      frames.push(terminal);
    }
    this.pb = time;
    this.best = frames;this.splitPB=validSplits(splits,time);
    const storage = getStorage();
    if (!storage) return true;
    try {
      const payload: Saved = { v: 1, time, frames: frames.length ? frames.map(pack) : null, splits:this.splitPB };
      storage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Quota / disabled storage: retain the full ghost in memory; write a tiny time-only
      // record if possible. Never clear other localStorage keys to make room.
      try { storage.setItem(this.storageKey, JSON.stringify({ v: 1, time, frames: null, splits:this.splitPB })); } catch { /* Session-only PB. */ }
    }
    return true;
  }

  private readBest(): void {
    try {
      const raw = getStorage()?.getItem(this.storageKey);
      if (!raw || raw.length > 12 * 1024 * 1024) return;
      const data: unknown = JSON.parse(raw);
      if (!data || typeof data !== 'object') return;
      const value = data as Record<string, unknown>;
      if (value.v !== 1 || !finite(value.time) || value.time <= 0) return;
      const splits=validSplits(value.splits,value.time);
      if (value.frames === null) { this.pb = value.time; this.splitPB=splits; return; }
      if (!Array.isArray(value.frames) || !value.frames.length || value.frames.length > FRAME_LIMIT) return;
      const frames: GhostFrame[] = [];
      let last = -1;
      for (const packed of value.frames) {
        const f = unpack(packed);
        if (!f || f.time <= last || f.time > value.time + EPS) return;
        frames.push(f);
        last = f.time;
      }
      if (Math.abs(frames[0].time) > EPS || Math.abs(last - value.time) > EPS) return;
      // Assign only after validating the whole document, so a corrupt tail cannot leak into play.
      this.pb = value.time;this.splitPB=splits;
      this.best = frames;
    } catch { /* SecurityError, removed storage, corrupt JSON, or unsupported format: start clean. */ }
  }
}
