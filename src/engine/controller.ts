import {
  AIR_ACCEL, AIR_WISH_CAP, BHOP_GRACE, CAPSULE_RADIUS, COYOTE_TIME, FIXED_DT,
  GRAVITY, GROUND_ACCEL, GROUND_FRICTION, JUMP_BUFFER, JUMP_VEL, LAYER_STATIC,
  MAX_FRAME_DT, MAX_HORIZONTAL_SPEED, MAX_STEP_DISTANCE, RUN_SPEED, SPRINT_ACCEL, SPRINT_SPEED, SLIDE_BOOST,
  SLIDE_BOOST_COOLDOWN, SLIDE_DAMPING, SLIDE_EYE_HEIGHT, SLIDE_HEIGHT, SLIDE_MIN_SPEED,
  SLIDE_SLOPE_DRAG, SLIDE_SLOPE_MAX_SPEED, SLIDE_SLOPE_MIN_DEG, SLIDE_SLOPE_MULTIPLIER,
  STAND_EYE_HEIGHT, STAND_HEIGHT, WALL_ATTACH_DIST, WALL_GRAVITY, WALL_JUMP_NORMAL,
  WALL_JUMP_TANGENT, WALL_JUMP_Y, WALL_MAX_TIME, WALL_MIN_SPEED, WALL_MIN_TANGENT_SPEED,
  WALL_REATTACH_COOLDOWN, WALL_RELEASE_DIST, WALL_ROLL_DEG,
} from '../config/constants';
import { castWallRay, computeCapsuleOverlap, detectSideWall, resolveCapsule, sampleGround, WALKABLE_Y } from './collision';
import type { GroundHit, SideWallHit } from './collision';
import type { ActivePhase, Collider, GameEventType, InputSnapshot, PlayerState, Vec3 } from './types';

const EPS = 1e-8;
const up = (): Vec3 => ({ x: 0, y: 1, z: 0 });
const zero = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const speed = (v: Vec3): number => Math.hypot(v.x, v.z);
const dotXZ = (a: Vec3, b: Vec3): number => a.x * b.x + a.z * b.z;
const slopeVy = (n: Vec3, v: Vec3): number => -dotXZ(n, v) / Math.max(WALKABLE_Y, n.y);
const positive = (t: number, dt: number): number => { const v = t - dt; return v > EPS ? v : 0; };
const slopeMinSin = Math.sin(SLIDE_SLOPE_MIN_DEG * Math.PI / 180);
// Two walls at a corner can have independent cooldowns. Simulation time only;
// weak keys release all extra history when a player is replaced on restart.
const wallHistory = new WeakMap<PlayerState, Map<string, number>>();

export function createPlayer(feetPos: Vec3, phase: ActivePhase): PlayerState {
  const player: PlayerState = {
    feetPos: { ...feetPos }, vel: zero(), height: STAND_HEIGHT, eyeHeight: STAND_EYE_HEIGHT,
    state: 'airborne', activePhase: phase, onGround: false, coyoteTimer: 0, jumpBufferTimer: 0,
    bhopTimer: 0, slideBoostCooldown: 0, wallRunTimer: 0, wallNormal: zero(), wallRollDeg: 0,
    sector: 1, speed: 0, wallColliderId: null, wallReattachId: null, wallReattachTimer: 0,
    groundNormal: up(), phaseCooldown: 0,
  };
  wallHistory.set(player, new Map());
  return player;
}

function tickWallCooldowns(p: PlayerState, dt: number): Map<string, number> {
  let history = wallHistory.get(p);
  if (!history) { history = new Map(); wallHistory.set(p, history); }
  if (p.wallReattachId && !history.has(p.wallReattachId) && p.wallReattachTimer > 0)
    history.set(p.wallReattachId, p.wallReattachTimer);
  for (const [id, t] of history) {
    const next = positive(t, dt);
    if (next) history.set(id, next); else history.delete(id);
  }
  p.wallReattachTimer = p.wallReattachId ? history.get(p.wallReattachId) ?? 0 : 0;
  if (!p.wallReattachTimer) p.wallReattachId = null;
  return history;
}
function detach(p: PlayerState, history: Map<string, number>): void {
  if (!p.wallColliderId) return;
  history.set(p.wallColliderId, WALL_REATTACH_COOLDOWN);
  p.wallReattachId = p.wallColliderId;
  p.wallReattachTimer = WALL_REATTACH_COOLDOWN;
  p.wallColliderId = null;
  p.wallRunTimer = 0;
  p.wallNormal = zero();
  p.state = p.onGround ? (p.height < STAND_HEIGHT ? 'slide' : 'grounded') : 'airborne';
}

function ground(p: PlayerState, hit: GroundHit, history: Map<string, number>): void {
  const landed = !p.onGround;
  p.onGround = true;
  if (p.wallColliderId) detach(p, history);
  p.feetPos.y = hit.feetY;
  p.groundNormal = { ...hit.normal };
  p.vel.y = slopeVy(hit.normal, p.vel);
  p.coyoteTimer = COYOTE_TIME;
  if (landed) p.bhopTimer = BHOP_GRACE;
  p.state = p.height < STAND_HEIGHT ? 'slide' : 'grounded';
}
function jump(p: PlayerState, events: GameEventType[]): void {
  p.vel.y = JUMP_VEL;
  p.onGround = false; p.coyoteTimer = p.jumpBufferTimer = p.bhopTimer = 0;
  p.groundNormal = up(); p.state = 'airborne';
  events.push('jump');
}
function movementAxes(input: InputSnapshot): { forward: Vec3; wish: Vec3; amount: number } {
  const c = Math.cos(input.yaw), s = Math.sin(input.yaw);
  const length = Math.hypot(input.right, input.forward);
  const amount = Math.min(1, length);
  return {
    forward: { x: -s, y: 0, z: -c }, amount,
    wish: length > EPS ? { x: (c * input.right - s * input.forward) / length, y: 0,
                           z: (-s * input.right - c * input.forward) / length } : zero(),
  };
}
function scaleXZ(v: Vec3, factor: number): void { v.x *= factor; v.z *= factor; }

function walk(p: PlayerState, wish: Vec3, amount: number, dt: number, sprint: boolean): void {
  const v = p.vel, friction = p.bhopTimer > 0 ? 1 : Math.exp(-GROUND_FRICTION * dt);
  if (amount <= EPS) { scaleXZ(v, p.bhopTimer > 0 ? 1 : Math.exp(-GROUND_FRICTION * .65 * dt)); return; }
  // Friction damps excess and lateral drift, not the intent to reach the target.
  // Applying ten per second to forward acceleration from rest would stall below 11.
  const along = dotXZ(v, wish), target = (sprint ? SPRINT_SPEED : RUN_SPEED) * amount;
  const accel = sprint ? SPRINT_ACCEL : GROUND_ACCEL;
  // Acute course corrections stay precise. A sharp ground turn keeps a little
  // transverse momentum instead of snapping immediately onto the new axis.
  const sharp = speed(v) > 5 && along < speed(v) * .43;
  const sideways = sharp && p.bhopTimer <= 0 ? Math.exp(-GROUND_FRICTION * .80 * dt) : friction;
  const sx = (v.x - wish.x * along) * sideways, sz = (v.z - wish.z * along) * sideways;
  const next = along < target ? Math.min(target, along + accel * dt) : target + (along - target) * friction;
  v.x = sx + next * wish.x; v.z = sz + next * wish.z;
}
function air(p: PlayerState, wish: Vec3, amount: number, dt: number): void {
  // Source-style: cap acceleration along the wish vector, not existing horizontal momentum.
  if (amount <= EPS) return;
  const wishSpeed = amount * RUN_SPEED, add = Math.min(AIR_WISH_CAP, wishSpeed) - dotXZ(p.vel, wish);
  if (add <= 0) return;
  const gain = Math.min(add, AIR_ACCEL * wishSpeed * dt);
  p.vel.x += gain * wish.x; p.vel.z += gain * wish.z;
}
function slide(p: PlayerState, dt: number): void {
  const n = p.groundNormal, sin = Math.hypot(n.x, n.z);
  if (sin > slopeMinSin && dotXZ(n, p.vel) > EPS) {
    // HUD and limits use horizontal speed: on 22 degrees the along-track gain is
    // 28*sin(22deg)*1.4 - 1.5 = 13.18 m/s². Drag here is constant, not exponential.
    p.vel.x += n.x * GRAVITY * SLIDE_SLOPE_MULTIPLIER * dt;
    p.vel.z += n.z * GRAVITY * SLIDE_SLOPE_MULTIPLIER * dt;
    const s = speed(p.vel);
    if (s > EPS) scaleXZ(p.vel, Math.min(SLIDE_SLOPE_MAX_SPEED, Math.max(0, s - SLIDE_SLOPE_DRAG * dt)) / s);
  } else scaleXZ(p.vel, Math.exp(-SLIDE_DAMPING * dt));
}
function limitHorizontal(v: Vec3, before: number, dt: number): void {
  const s = speed(v), cap = MAX_HORIZONTAL_SPEED, knee = cap * 0.90;
  if (s <= knee) return;
  if (s > before && before < cap) {
    const base = Math.max(knee, before);
    scaleXZ(v, (cap - (cap - base) * Math.exp(-(s - base) / (cap - knee))) / s);
  } else if (s > cap) {
    // Also recover gracefully from an externally supplied overspeed, rather than teleporting velocity.
    scaleXZ(v, Math.min(s, cap + Math.max(0, before - cap) * Math.exp(-9 * dt)) / s);
  }
}
function wallTangent(p: PlayerState, n: Vec3, forward: Vec3): Vec3 {
  let x = n.z, z = -n.x;
  const along = p.vel.x * x + p.vel.z * z;
  if (along < -EPS || (Math.abs(along) <= EPS && forward.x * x + forward.z * z < 0)) { x = -x; z = -z; }
  return { x, y: 0, z };
}
function findWall(p: PlayerState, input: InputSnapshot, colliders: readonly Collider[], mask: number,
                  history: Map<string, number>, events: GameEventType[]): SideWallHit | null {
  if (p.onGround || speed(p.vel) < WALL_MIN_SPEED) { detach(p, history); return null; }
  if (p.wallColliderId) {
    const n = p.wallNormal;
    const retained = p.wallRunTimer < WALL_MAX_TIME - EPS
      ? castWallRay(p.feetPos, p.height, { x: -n.x, y: 0, z: -n.z }, WALL_RELEASE_DIST, colliders, mask, id => id === p.wallColliderId)
      : null;
    if (retained) return { ...retained, side: p.state === 'wallrun_left' ? 'left' : 'right' };
    detach(p, history);
  }
  const found = detectSideWall(p.feetPos, p.height, input.yaw, WALL_ATTACH_DIST, colliders, mask, id => !history.has(id));
  if (found) {
    p.wallColliderId = found.collider.id; p.wallNormal = { ...found.normal }; p.wallRunTimer = 0;
    p.state = found.side === 'left' ? 'wallrun_left' : 'wallrun_right';
    p.coyoteTimer = 0;
    events.push('wall_attach');
  }
  return found;
}

function stepTick(p: PlayerState, input: InputSnapshot, colliders: readonly Collider[], dt: number, events: GameEventType[]): void {
  const mask = LAYER_STATIC | p.activePhase;
  const history = tickWallCooldowns(p, dt);
  p.slideBoostCooldown = positive(p.slideBoostCooldown, dt);
  const wasGround = p.onGround, before = speed(p.vel);
  let justLanded = false, leftGround = false;
  // Do not vacuum airborne players to floors: they must actually meet the surface.
  const startSupport = sampleGround(p.feetPos, CAPSULE_RADIUS, colliders, mask, wasGround ? 0.055 : 1e-6);
  if (startSupport && (wasGround || p.vel.y <= slopeVy(startSupport.normal, p.vel) + EPS)) {
    ground(p, startSupport, history); justLanded = !wasGround;
  } else if (wasGround) {
    p.onGround = false; p.groundNormal = up(); p.state = 'airborne'; leftGround = true;
  }

  const { forward, wish, amount } = movementAxes(input);
  if (input.slideHeld && p.onGround && p.height >= STAND_HEIGHT && speed(p.vel) >= SLIDE_MIN_SPEED) {
    // Heights are measured above feet; neither transition changes feet or shifts a center.
    p.height = SLIDE_HEIGHT; p.eyeHeight = SLIDE_EYE_HEIGHT; p.state = 'slide';
    if (!p.slideBoostCooldown) {
      p.vel.x += forward.x * SLIDE_BOOST; p.vel.z += forward.z * SLIDE_BOOST;
      p.slideBoostCooldown = SLIDE_BOOST_COOLDOWN;
    }
    events.push('slide_start');
  } else if (!input.slideHeld && p.height < STAND_HEIGHT) {
    const stand = computeCapsuleOverlap(p.feetPos, STAND_HEIGHT, CAPSULE_RADIUS, colliders, mask);
    if (!stand.collided) {
      p.height = STAND_HEIGHT; p.eyeHeight = STAND_EYE_HEIGHT;
      if (p.onGround) p.state = 'grounded';
    }
  }

  let wall = findWall(p, input, colliders, mask, history, events);
  let wallJumped = false;
  if (p.jumpBufferTimer > 0) {
    if (wall) {
      const tangent = wallTangent(p, wall.normal, forward);
      const vT = Math.max(WALL_MIN_TANGENT_SPEED, dotXZ(p.vel, tangent));
      p.vel.x = (vT + WALL_JUMP_TANGENT) * tangent.x + WALL_JUMP_NORMAL * wall.normal.x;
      p.vel.z = (vT + WALL_JUMP_TANGENT) * tangent.z + WALL_JUMP_NORMAL * wall.normal.z;
      p.vel.y = WALL_JUMP_Y;
      p.jumpBufferTimer = p.coyoteTimer = p.bhopTimer = 0;
      detach(p, history); wall = null; wallJumped = true;
      events.push('wall_jump');
    } else if (p.onGround || p.coyoteTimer > 0) jump(p, events);
  }
  if (p.onGround) {
    if (p.height < STAND_HEIGHT) slide(p, dt); else walk(p, wish, amount, dt, input.sprintHeld === true && input.forward > EPS);
    p.vel.y = slopeVy(p.groundNormal, p.vel);
  } else if (wall) {
    const n = wall.normal, tangent = wallTangent(p, n, forward);
    const vT = Math.max(WALL_MIN_TANGENT_SPEED, dotXZ(p.vel, tangent));
    // Smoothed magnetic pull to the face; deliberate outward strafe releases via hysteresis.
    const away = amount * dotXZ(wish, n);
    const vN = away > 0.35 ? away * 6 : Math.max(-4, Math.min(1, (CAPSULE_RADIUS + 0.012 - wall.distance) * 12));
    p.vel.x = tangent.x * vT + n.x * vN; p.vel.z = tangent.z * vT + n.z * vN;
    p.wallRunTimer += dt;
  } else {
    p.state = 'airborne'; if (!wallJumped) air(p, wish, amount, dt);
  }
  limitHorizontal(p.vel, before, dt);

  // Bound the path length, including gravity and slope-induced vertical motion.
  // Midpoint vertical integration makes a free jump follow the actual parabola.
  const vBound = Math.hypot(p.vel.x, Math.abs(p.vel.y) + GRAVITY * dt, p.vel.z);
  const slices = Math.max(1, Math.ceil(vBound * dt / MAX_STEP_DISTANCE));
  const h = dt / slices;
  for (let j = 0; j < slices; j++) {
    const wasOn = p.onGround;
    const g = wasOn ? 0 : p.wallColliderId ? WALL_GRAVITY : GRAVITY;
    if (wasOn) p.vel.y = slopeVy(p.groundNormal, p.vel);
    p.feetPos.x += p.vel.x * h; p.feetPos.z += p.vel.z * h;
    p.feetPos.y += p.vel.y * h - g * h * h / 2;
    p.vel.y -= g * h;
    const hits = resolveCapsule(p.feetPos, p.height, CAPSULE_RADIUS, colliders, mask);
    let metFloor = false;
    for (const { normal: n } of hits) {
      const into = p.vel.x * n.x + p.vel.y * n.y + p.vel.z * n.z;
      if (into > EPS) continue;
      if (n.y >= WALKABLE_Y) {
        metFloor = true;
        p.vel.y = Math.max(p.vel.y, slopeVy(n, p.vel));
      } else if (into < 0) {
        p.vel.x -= n.x * into; p.vel.y -= n.y * into; p.vel.z -= n.z * into;
      }
    }
    const hit = sampleGround(p.feetPos, CAPSULE_RADIUS, colliders, mask, wasOn ? 0.055 : 1e-6);
    if (hit && (wasOn || metFloor || p.vel.y <= slopeVy(hit.normal, p.vel) + EPS)) {
      ground(p, hit, history);
      if (!wasOn) {
        justLanded = true;
        if (p.jumpBufferTimer > 0) jump(p, events);
      }
    } else if (wasOn) {
      leftGround = true; p.onGround = false; p.coyoteTimer = COYOTE_TIME;
      p.groundNormal = up(); p.state = 'airborne';
    }
  }
  if (!p.onGround && !leftGround) p.coyoteTimer = positive(p.coyoteTimer, dt);
  if (!justLanded) p.bhopTimer = positive(p.bhopTimer, dt);
  p.jumpBufferTimer = positive(p.jumpBufferTimer, dt);
  const targetRoll = p.state === 'wallrun_left' ? -WALL_ROLL_DEG : p.state === 'wallrun_right' ? WALL_ROLL_DEG : 0;
  p.wallRollDeg += (targetRoll - p.wallRollDeg) * (1 - Math.exp(-12 * dt));
  p.speed = speed(p.vel);
}

/** Fixed-step entry point. Mutates only this runner, and emits ordered one-shot
 * events. The host alone consumes phasePressed and manages the phase cooldown. */
export function stepPlayer(player: PlayerState, input: InputSnapshot, colliders: readonly Collider[], dt: number): GameEventType[] {
  if (!Number.isFinite(dt) || dt <= 0) return [];
  const duration = Math.min(dt, MAX_FRAME_DT);
  const ticks = Math.max(1, Math.ceil(duration / FIXED_DT - 1e-10)), h = duration / ticks;
  const events: GameEventType[] = [];
  if (input.jumpPressed) player.jumpBufferTimer = JUMP_BUFFER;
  for (let i = 0; i < ticks; i++) stepTick(player, input, colliders, h, events);
  return events;
}

