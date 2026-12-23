import { MIN_COLLIDER_THICKNESS } from '../config/constants';
import type { BoxCollider, Collider, OverlapResult, RampCollider, Vec3 } from './types';

const EPS = 1e-8;
export const WALKABLE_Y = 0.62;
const zero = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export interface Contact { collider: Collider; normal: Vec3; depth: number }
export interface GroundHit { collider: Collider; normal: Vec3; feetY: number; gap: number }
export interface WallHit { collider: BoxCollider; normal: Vec3; distance: number }
export interface SideWallHit extends WallHit { side: 'left' | 'right' }

/** A vertical capsule is a sphere swept by a vertical line segment. Dilating the
 * solid by that segment first reduces EVERY query to sphere versus convex solid.
 * For yawed boxes this only lengthens Y; for ramps it raises their inclined
 * face and lowers their bottom, leaving a trapezoid extruded across the track. */
function boxContact(f: Vec3, h: number, r: number, b: BoxCollider): Contact | null {
  const dx = f.x - b.center.x, dz = f.z - b.center.z;
  const ex = b.halfExtents.x, ez = b.halfExtents.z, ey = b.halfExtents.y + Math.max(0, h / 2 - r);
  const y = f.y + h / 2 - b.center.y;
  if (Math.abs(y) >= ey + r || Math.abs(dx) > ex + ez + r || Math.abs(dz) > ex + ez + r) return null;
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  const x = c * dx - s * dz, z = s * dx + c * dz;
  const ox = x - clamp(x, -ex, ex), oy = y - clamp(y, -ey, ey), oz = z - clamp(z, -ez, ez);
  const d2 = ox * ox + oy * oy + oz * oz;
  if (d2 >= r * r) return null;
  let nx = 0, ny = 0, nz = 0, depth: number;
  if (d2 > EPS * EPS) {
    const d = Math.sqrt(d2);
    nx = ox / d; ny = oy / d; nz = oz / d; depth = r - d;
  } else {
    // Interior: the nearest supporting plane, not a zero vector from clamp().
    const ax = ex - Math.abs(x), ay = ey - Math.abs(y), az = ez - Math.abs(z);
    if (ay <= ax && ay <= az) { ny = y >= 0 ? 1 : -1; depth = r + ay; }
    else if (ax <= az) { nx = x >= 0 ? 1 : -1; depth = r + ax; }
    else { nz = z >= 0 ? 1 : -1; depth = r + az; }
  }
  return depth > EPS ? { collider: b, depth, normal: { x: c * nx + s * nz, y: ny, z: -s * nx + c * nz } } : null;
}

interface RampSpace {
  alongX: boolean; sign: number; u: number; v: number;
  span: number; vMin: number; vMax: number; slope: number;
}
/** Local u increases from the low lip to the high lip; v is the unrotated cross-axis. */
function rampSpace(ramp: RampCollider, x: number, z: number): RampSpace {
  const alongX = ramp.highEdge.endsWith('x'), positive = ramp.highEdge.startsWith('+');
  const lo = alongX ? ramp.minX : ramp.minZ, hi = alongX ? ramp.maxX : ramp.maxZ;
  const sign = positive ? 1 : -1, span = hi - lo;
  return { alongX, sign, span, u: sign * ((alongX ? x : z) - (positive ? lo : hi)),
    v: alongX ? z : x, vMin: alongX ? ramp.minZ : ramp.minX, vMax: alongX ? ramp.maxZ : ramp.maxX,
    slope: span > EPS ? (ramp.topY - ramp.baseY) / span : 0 };
}
function rampNormal(q: RampSpace, u: number, y: number, v: number): Vec3 {
  return q.alongX ? { x: q.sign * u, y, z: v } : { x: v, y, z: q.sign * u };
}
export function sampleRampSurface(ramp: RampCollider, x: number, z: number): { height: number; normal: Vec3 } {
  const q = rampSpace(ramp, x, z), inv = 1 / Math.hypot(1, q.slope);
  return { height: ramp.baseY + q.slope * clamp(q.u, 0, q.span), normal: rampNormal(q, -q.slope * inv, inv, 0) };
}

function rampContact(f: Vec3, h: number, r: number, b: RampCollider): Contact | null {
  const bottom = b.baseY - MIN_COLLIDER_THICKNESS;
  if (f.x <= b.minX - r || f.x >= b.maxX + r || f.z <= b.minZ - r || f.z >= b.maxZ + r ||
      f.y >= b.topY + r || f.y + h <= bottom) return null;
  const q = rampSpace(b, f.x, f.z), { u, v, span, slope, vMin, vMax } = q;
  const line = Math.max(0, h / 2 - r), y = f.y + h / 2;
  const low = bottom - line, leftTop = b.baseY + line, rightTop = b.topY + line;
  const onTop = leftTop + u * slope;
  const inv = 1 / Math.hypot(1, slope);
  // Treat distances within machine tolerance of a face as inside. Otherwise an
  // almost-zero closest vector would lose an entire radius of penetration.
  const inside2 = u >= -EPS && u <= span + EPS && y >= low - EPS && (y - onTop) * inv <= EPS;
  const clampedV = clamp(v, vMin, vMax);
  if (inside2 && Math.abs(v - clampedV) <= EPS) {
    let nearest = (onTop - y) * inv, nu = -slope * inv, ny = inv, nv = 0;
    if (y - low < nearest) { nearest = y - low; nu = nv = 0; ny = -1; }
    if (u < nearest) { nearest = u; nu = -1; ny = nv = 0; }
    if (span - u < nearest) { nearest = span - u; nu = 1; ny = nv = 0; }
    if (v - vMin < nearest) { nearest = v - vMin; nv = -1; nu = ny = 0; }
    if (vMax - v < nearest) { nearest = vMax - v; nv = 1; nu = ny = 0; }
    return { collider: b, normal: rampNormal(q, nu, ny, nv), depth: r + nearest };
  }
  let closestU = u, closestY = y;
  if (!inside2) {
    let best = Infinity;
    const consider = (x: number, w: number): void => {
      const d = (u - x) ** 2 + (y - w) ** 2;
      if (d < best) { best = d; closestU = x; closestY = w; }
    };
    // Closest point in the solid cross-section lies on one of these four line segments.
    const uc = clamp((u + slope * (y - leftTop)) / (1 + slope * slope), 0, span);
    consider(uc, leftTop + slope * uc);
    consider(clamp(u, 0, span), low);
    consider(0, clamp(y, low, leftTop));
    consider(span, clamp(y, low, rightTop));
  }
  const du = u - closestU, dy = y - closestY, dv = v - clampedV;
  const d = Math.hypot(du, dy, dv), depth = r - d;
  if (depth <= EPS || d <= EPS) return null;
  return { collider: b, depth, normal: rampNormal(q, du / d, dy / d, dv / d) };
}

function deepestContact(f: Vec3, height: number, radius: number, colliders: readonly Collider[], mask: number): Contact | null {
  let deepest: Contact | null = null;
  for (const b of colliders) {
    if (!(b.layer & mask)) continue;
    const hit = b.kind === 'box' ? boxContact(f, height, radius, b) : rampContact(f, height, radius, b);
    if (hit && (!deepest || hit.depth > deepest.depth + EPS)) deepest = hit;
  }
  return deepest;
}
/** Apply exact separating vectors, alternating colliders at simultaneous contacts.
 * Tangency isn't overlap. The stable geometry order resolves ties consistently. */
export function resolveCapsule(f: Vec3, height: number, radius: number, colliders: readonly Collider[], mask: number): Contact[] {
  const hits: Contact[] = [];
  for (let i = 0; i < 16; i++) {
    const hit = deepestContact(f, height, radius, colliders, mask);
    if (!hit) break;
    hits.push(hit);
    const { normal: n, depth: d } = hit;
    f.x += n.x * d; f.y += n.y * d; f.z += n.z * d;
  }
  return hits;
}
export function computeCapsuleOverlap(feetPos: Vec3, height: number, radius: number,
                                      colliders: readonly Collider[], mask: number): OverlapResult {
  const p = { ...feetPos };
  const hits = resolveCapsule(p, height, radius, colliders, mask);
  if (!hits.length) return { collided: false, maxDepth: 0, pushVec: zero(), colliderId: null };
  return { collided: true, maxDepth: hits[0].depth, colliderId: hits[0].collider.id,
    pushVec: { x: p.x - feetPos.x, y: p.y - feetPos.y, z: p.z - feetPos.z } };
}

/** Highest reachable bottom-cap support, including the real rounded contact at
 * lips/corners. For ramps, maximize planeHeight + hemisphereHeight analytically
 * over the wedge footprint; this avoids seams from an approximate triangle mesh. */
export function sampleGround(f: Vec3, radius: number, colliders: readonly Collider[], mask: number, maxDrop = 0.035): GroundHit | null {
  let best: GroundHit | null = null;
  for (const b of colliders) {
    if (!(b.layer & mask)) continue;
    let feetY: number, normal: Vec3;
    if (b.kind === 'box') {
      const top = b.center.y + b.halfExtents.y;
      if (f.y - top > maxDrop + EPS || top - f.y > radius + 0.04) continue;
      const dx = f.x - b.center.x, dz = f.z - b.center.z;
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      const x = c * dx - s * dz, z = s * dx + c * dz;
      const ox = x - clamp(x, -b.halfExtents.x, b.halfExtents.x);
      const oz = z - clamp(z, -b.halfExtents.z, b.halfExtents.z);
      const dy2 = radius * radius - ox * ox - oz * oz;
      if (dy2 <= EPS) continue;
      const dy = Math.sqrt(dy2);
      feetY = top + (dy - radius);
      normal = { x: (c * ox + s * oz) / radius, y: dy / radius, z: (-s * ox + c * oz) / radius };
    } else {
      if (f.x < b.minX - radius || f.x > b.maxX + radius || f.z < b.minZ - radius || f.z > b.maxZ + radius ||
          f.y > b.topY + maxDrop + radius || f.y < b.baseY - radius - 0.04) continue;
      const q = rampSpace(b, f.x, f.z);
      const dv = q.v - clamp(q.v, q.vMin, q.vMax), rr = radius * radius - dv * dv;
      if (rr <= EPS) continue;
      const contactU = clamp(q.u + q.slope * Math.sqrt(rr / (1 + q.slope * q.slope)), 0, q.span);
      const du = q.u - contactU, dy2 = rr - du * du;
      if (dy2 <= EPS) continue;
      const dy = Math.sqrt(dy2);
      feetY = b.baseY + q.slope * contactU + (dy - radius);
      normal = rampNormal(q, du / radius, dy / radius, dv / radius);
    }
    const gap = f.y - feetY;
    if (normal.y < WALKABLE_Y || gap < -0.04 || gap > maxDrop + EPS) continue;
    if (!best || gap < best.gap - EPS || (Math.abs(gap - best.gap) <= EPS && normal.y > best.normal.y)) {
      best = { collider: b, normal, feetY, gap };
    }
  }
  return best;
}

export function castWallRay(f: Vec3, height: number, direction: Vec3, distance: number, colliders: readonly Collider[],
                            mask: number, accept: (id: string) => boolean = () => true): WallHit | null {
  const length = Math.hypot(direction.x, direction.z);
  if (length < EPS) return null;
  const wx = direction.x / length, wz = direction.z / length, y = f.y + height * 0.5;
  let best: WallHit | null = null;
  for (const b of colliders) {
    if (b.kind !== 'box' || !b.wallRunnable || !(b.layer & mask) || !accept(b.id) ||
        Math.abs(y - b.center.y) > b.halfExtents.y + EPS) continue;
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), px = f.x - b.center.x, pz = f.z - b.center.z;
    const x = c * px - s * pz, z = s * px + c * pz;
    const dx = c * wx - s * wz, dz = s * wx + c * wz;
    let lo = -Infinity, hi = Infinity, nx = 0, nz = 0;
    const slab = (p: number, d: number, half: number, axisX: boolean): boolean => {
      if (Math.abs(d) < EPS) return Math.abs(p) <= half + EPS;
      const a = (-half - p) / d, e = (half - p) / d;
      const enter = Math.min(a, e), exit = Math.max(a, e);
      if (enter > lo) {
        lo = enter;
        nx = axisX ? -Math.sign(d) : 0;
        nz = axisX ? 0 : -Math.sign(d);
      }
      hi = Math.min(hi, exit);
      return lo <= hi + EPS;
    };
    if (!slab(x, dx, b.halfExtents.x, true) || !slab(z, dz, b.halfExtents.z, false) ||
        lo < -EPS || hi < 0 || lo > distance + EPS || (best && lo >= best.distance - EPS)) continue;
    best = { collider: b, distance: Math.max(0, lo), normal: { x: c * nx + s * nz, y: 0, z: -s * nx + c * nz } };
  }
  return best;
}
export function detectSideWall(f: Vec3, height: number, yaw: number, distance: number,
                               colliders: readonly Collider[], mask: number, accept?: (id: string) => boolean): SideWallHit | null {
  const x = Math.cos(yaw), z = -Math.sin(yaw);
  const left = castWallRay(f, height, { x: -x, y: 0, z: -z }, distance, colliders, mask, accept);
  const right = castWallRay(f, height, { x, y: 0, z }, distance, colliders, mask, accept);
  if (left && (!right || left.distance <= right.distance + EPS)) return { ...left, side: 'left' };
  return right ? { ...right, side: 'right' } : null;
}

