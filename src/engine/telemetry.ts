import { TELEMETRY_CAPACITY, TRAIL_CAPACITY } from '../config/constants.js';
import type { TelemetryEvent, Vec3 } from './types.js';
import { downloadTelemetryFile } from '../ui/overlay.js';

type TrailPoint = { pos: Vec3; speed: number };
const DEATH_CAPACITY = 1024;
const COLUMN_HEADER = ['time_s', 'event', 'sector', 'phase', 'state', 'x_m', 'y_m', 'z_m', 'vx_m_s', 'vy_m_s', 'vz_m_s', 'speed_m_s', 'detail'];

class Ring<T> {
  private slots: Array<T | undefined>;
  private head = 0;
  private used = 0;
  private ordered: T[] | null = null;
  overwritten = 0;
  constructor(private readonly capacity: number) { this.slots = new Array<T | undefined>(capacity); }
  push(item: T): void {
    if (this.used === this.capacity) this.overwritten++; else this.used++;
    this.slots[this.head] = item;
    this.head = (this.head + 1) % this.capacity;
    this.ordered = null;
  }
  last(): T | undefined { return this.used ? this.slots[(this.head + this.capacity - 1) % this.capacity] : undefined; }
  values(): T[] {
    if (this.ordered) return this.ordered;
    const values: T[] = [];
    const start = (this.head - this.used + this.capacity) % this.capacity;
    for (let i = 0; i < this.used; i++) values.push(this.slots[(start + i) % this.capacity]!);
    this.ordered = values;
    return values;
  }
  clear(): void {
    this.slots.fill(undefined);
    this.head = this.used = this.overwritten = 0;
    this.ordered = null;
  }
}
function validVector(p: Vec3): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}
function samePlace(a: Vec3, b: Vec3, threshold: number): boolean {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 <= threshold * threshold;
}
function field(value: string | number): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  // Quote *every* text cell and double embedded quotes, preserving valid multiline details.
  // Quoting alone does not neutralize formulas in Excel, LibreOffice, or Google Sheets.
  const danger = /^[\s\u0000-\u001f\u007f-\u009f\ufeff]*[=+\-@＝＋－＠]/u.test(value) || /^[\t\r\n]/u.test(value);
  const safe = danger ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}
function stem(): string { return 'phase-shift-telemetry-' + new Date().toISOString().replace(/[:.]/g, '-'); }

export class Telemetry {
  private readonly events = new Ring<TelemetryEvent>(TELEMETRY_CAPACITY);
  private readonly samples = new Ring<TrailPoint>(TRAIL_CAPACITY);
  private readonly markers = new Ring<Vec3>(DEATH_CAPACITY);

  record(event: TelemetryEvent): void {
    if (!Number.isFinite(event.time) || event.time < 0 || !Number.isFinite(event.speed) ||
        !validVector(event.pos) || !validVector(event.vel)) return;
    // Physics reuses and mutates vectors. Log immutable-in-practice values, never its objects.
    this.events.push({ ...event, pos: { ...event.pos }, vel: { ...event.vel } });
    if (event.type === 'fall' || event.type === 'collapse') this.markDeath(event.pos);
  }

  sample(pos: Vec3, speed: number): void {
    if (!validVector(pos) || !Number.isFinite(speed)) return;
    const last = this.samples.last();
    if (last && samePlace(last.pos, pos, 0.24)) return;
    this.samples.push({ pos: { ...pos }, speed: Math.max(0, speed) });
  }

  markDeath(pos: Vec3): void {
    if (!validVector(pos)) return;
    // record(fall/collapse) already calls this. Rendering duplicate coincident dots adds no info.
    const last = this.markers.last();
    if (!last || !samePlace(last, pos, 0.001)) this.markers.push({ ...pos });
  }

  reset(keepDeaths = true): void {
    this.events.clear();
    this.samples.clear();
    if (!keepDeaths) this.markers.clear();
  }

  // Cached chronological views for the renderer. Treat entries as read-only.
  get trail(): TrailPoint[] { return this.samples.values(); }
  get deaths(): Vec3[] { return this.markers.values(); }

  // The return strings also allow a DOM-free audit. Only the UI adapter touches the document.
  exportJSON(): string {
    const body = JSON.stringify({
      schema: 'phase-shift.telemetry.v1', units: { time: 'seconds', position: 'metres', speed: 'm/s' },
      capacity: TELEMETRY_CAPACITY, overwrittenEvents: this.events.overwritten,
      events: this.events.values(), trail: this.trail, deaths: this.deaths
    }, null, 2);
    downloadTelemetryFile(stem() + '.json', body, 'application/json;charset=utf-8');
    return body;
  }

  exportCSV(): string {
    const lines: string[] = [COLUMN_HEADER.join(',')];
    for (const e of this.events.values()) {
      const p = e.pos, v = e.vel;
      lines.push([e.time, e.type, e.sector, e.phase, e.state, p.x, p.y, p.z, v.x, v.y, v.z, e.speed, e.detail ?? ''].map(field).join(','));
    }
    const body = lines.join('\r\n') + '\r\n';
    // UTF-8 BOM for Chinese detail text in desktop Excel. JSON does not receive a BOM.
    downloadTelemetryFile(stem() + '.csv', '\ufeff' + body, 'text/csv;charset=utf-8');
    return body;
  }
}
