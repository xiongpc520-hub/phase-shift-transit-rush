import assert from 'node:assert/strict';
import {
  BHOP_GRACE, CAPSULE_RADIUS as R, COYOTE_TIME, FIXED_DT as DT, GRAVITY, JUMP_VEL,
  LAYER_AMBER as A, LAYER_INDIGO as I, LAYER_STATIC as S, MAX_FRAME_DT, PITCH_LIMIT,
  RUN_SPEED, SPRINT_ACCEL, SPRINT_SPEED, GROUND_FRICTION, SLIDE_EYE_HEIGHT, SLIDE_HEIGHT, STAND_EYE_HEIGHT, STAND_HEIGHT, WALL_REATTACH_COOLDOWN,
} from '../src/config/constants';
import type { BoxCollider, Collider, InputSnapshot, PlayerState, RampCollider, Vec3 } from '../src/engine/types';
import { computeCapsuleOverlap, sampleGround, sampleRampSurface } from '../src/engine/collision';
import { createPlayer, stepPlayer } from '../src/engine/controller';
import { attemptTogglePhase } from '../src/engine/phase';
import { InputManager } from '../src/engine/input';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const box = (id: string, center: Vec3, halfExtents: Vec3, extra: Partial<BoxCollider> = {}): BoxCollider =>
  ({ kind: 'box', id, center, halfExtents, sector: 1, layer: S, yaw: 0, ...extra });
const floor = box('floor', v(0, -1, 0), v(500, 1, 500));
const mask = S | A;
const input = (a: Partial<InputSnapshot> = {}): InputSnapshot => ({
  forward: 0, right: 0, yaw: 0, pitch: 0, jumpPressed: false, jumpHeld: false, slideHeld: false, phasePressed: false, ...a,
});
const tick = (p: PlayerState, cs: readonly Collider[], i: Partial<InputSnapshot> = {}) => stepPlayer(p, input(i), cs, DT);
const near = (a: number, b: number, tol: number, label: string): void =>
  assert.ok(Math.abs(a - b) <= tol, label + ': got ' + a + ', expected ' + b + ' +/- ' + tol);
const out = (label: string, data?: string): void => { checks++; console.log('PASS ' + label + (data ? ' | ' + data : '')); };
let checks = 0;

{
  const p = createPlayer(v(0, 0, 0), A);
  for (let i = 0; i < 40; i++) tick(p, [floor], { forward: 1 });
  near(p.speed, RUN_SPEED, 1e-8, 'ground target');
  const takeoff = p.feetPos.z, idealTime = 2 * JUMP_VEL / GRAVITY;
  let peak = 0, time = 0, jumps = 0;
  for (let k = 0; k < 150; k++) {
    jumps += tick(p, [floor], { forward: 1, jumpPressed: k === 0, jumpHeld: true }).filter(e => e === 'jump').length;
    time += DT; peak = Math.max(peak, p.feetPos.y);
    if (p.onGround) break;
  }
  const distance = takeoff - p.feetPos.z;
  assert.equal(jumps, 1); assert.ok(p.onGround);
  near(peak, JUMP_VEL ** 2 / (2 * GRAVITY), 0.002, 'jump apex');
  near(time, idealTime, DT + 1e-6, 'flight time');
  near(distance, idealTime * RUN_SPEED, RUN_SPEED * DT + 1e-6, 'horizontal distance');
  out('flat launch, analytical arc, one jump only', 'apex=' + peak.toFixed(5) + 'm  range=' + distance.toFixed(5) + 'm  flight=' + time.toFixed(5) + 's');
}
{
  const p = createPlayer(v(0, 0, 0), A); tick(p, [floor]);
  let drift = 0, firstSpeed = 0, repeatSpeed = 0;
  for (let k = 0; k < 35; k++) {
    p.vel.z = -RUN_SPEED;
    const y = p.feetPos.y;
    assert.ok(tick(p, [floor], { slideHeld: true }).includes('slide_start'));
    drift = Math.max(drift, Math.abs(p.feetPos.y - y));
    if (k === 0) firstSpeed = p.speed; if (k === 1) repeatSpeed = p.speed;
    assert.equal(p.height, SLIDE_HEIGHT); assert.equal(p.eyeHeight, SLIDE_EYE_HEIGHT);
    tick(p, [floor]); drift = Math.max(drift, Math.abs(p.feetPos.y - y));
    assert.equal(p.height, STAND_HEIGHT); assert.equal(p.eyeHeight, STAND_EYE_HEIGHT);
  }
  assert.equal(drift, 0); assert.ok(firstSpeed > 14 && repeatSpeed < 11);
  p.vel.z = -RUN_SPEED; tick(p, [floor], { slideHeld: true });
  const ceiling = box('low ceiling', v(p.feetPos.x, 1.7, p.feetPos.z), v(10, 0.5, 10));
  tick(p, [floor, ceiling]); assert.equal(p.height, SLIDE_HEIGHT);
  tick(p, [floor]); assert.equal(p.height, STAND_HEIGHT); assert.equal(p.feetPos.y, 0);
  out('35 stand/slide cycles, boost cooldown and low ceiling', 'feet drift=0m');
}
const slopeAngle = 22 * Math.PI / 180;
const ramp: RampCollider = { id: '22deg', kind: 'ramp', layer: S, sector: 1,
  minX: -5, maxX: 5, minZ: -26, maxZ: 0, baseY: 0, topY: 26 * Math.tan(slopeAngle), highEdge: '+z' };
function slopeStart(): PlayerState {
  const z = -1, y = sampleRampSurface(ramp, 0, z).height + R * (1 / Math.cos(slopeAngle) - 1);
  const p = createPlayer(v(0, y, z), A);
  tick(p, [ramp]); assert.ok(p.onGround);
  p.vel.z = -RUN_SPEED; p.slideBoostCooldown = 3; // Isolate slope gravity from the first press impulse.
  return p;
}
{
  const p = slopeStart(); let at24 = Infinity, at26 = Infinity, max = 0;
  const gain = GRAVITY * Math.sin(slopeAngle) * 1.4 - 1.5;
  for (let k = 1; k <= 140; k++) {
    tick(p, [ramp], { forward: 1, slideHeld: true }); max = Math.max(max, p.speed);
    if (k === 60) near(p.speed, RUN_SPEED + gain * 0.5, 1e-5, 'slope acceleration');
    if (p.speed >= 24) at24 = Math.min(at24, k * DT);
    if (p.speed >= 26 - 1e-7) at26 = Math.min(at26, k * DT);
    assert.ok(p.onGround && p.state === 'slide', 'must follow the downhill throughout the acceleration');
  }
  near(at24, (24 - RUN_SPEED) / gain, DT + 1e-6, 'time to 24');
  near(at26, (26 - RUN_SPEED) / gain, DT + 1e-6, 'time to cap');
  near(max, 26, 1e-7, 'slope limit');
  out('22deg downhill acceleration without entry boost', 'a=' + gain.toFixed(3) + 'm/s²  t24=' + at24.toFixed(3) + 's  t26=' + at26.toFixed(3) + 's');
}
{
  const p = slopeStart(), wall = box('thin wall below ramp', v(0, 5, -19), v(9, 14, 0.4));
  let max = 0, closest = Infinity;
  for (let k = 0; k < 200; k++) {
    tick(p, [ramp, wall], { slideHeld: true }); max = Math.max(max, p.speed);
    closest = Math.min(closest, p.feetPos.z + 19);
    assert.ok(p.feetPos.z >= -19 + 0.4 + R - 2e-7, 'no crossing thin wall');
    assert.equal(computeCapsuleOverlap(p.feetPos, p.height, R, [wall], mask).collided, false);
  }
  assert.ok(max > 23); near(closest, 0.4 + R, 1e-6, 'downhill touching wall');
  out('downhill at speed into 0.8m wall', 'peak=' + max.toFixed(3) + 'm/s  penetration=0');
}
{
  const yaw = 0.47, n = v(Math.sin(yaw), 0, Math.cos(yaw));
  const wall = box('yawed thin wall', v(0, 0, 0), v(25, 12, 0.4), { yaw });
  const p = createPlayer(v(6 * n.x, 2, 6 * n.z), A);
  p.vel = v(-180 * n.x, 0, -180 * n.z);
  for (let k = 0; k < 4; k++) {
    stepPlayer(p, input(), [wall], MAX_FRAME_DT);
    assert.ok(p.feetPos.x * n.x + p.feetPos.z * n.z >= 0.8 - 2e-7);
  }
  near(p.feetPos.x * n.x + p.feetPos.z * n.z, 0.8, 1e-6, 'rotated OBB stop');
  near(p.speed, 0, 1e-6, 'normal velocity removed');
  out('overspeed 180m/s vs yawed 0.8m wall, 50ms input frames');
}
{
  const p = createPlayer(v(0, 0, 0), A);
  const deep = box('indigo solid', v(0, 0.9, 0), v(0.4, 2, 3), { layer: I });
  const original = JSON.stringify(p);
  assert.deepEqual(attemptTogglePhase(p, [deep], 0.02), { changed: false, collapsed: false });
  assert.deepEqual(attemptTogglePhase(p, [deep], 0), { changed: false, collapsed: true });
  assert.equal(JSON.stringify(p), original);
  const east = box('corner-x', v(0.4, 0.9, 0), v(0.4, 2, 3), { layer: I });
  const north = box('corner-z', v(0, 0.9, 0.4), v(3, 2, 0.4), { layer: I });
  p.feetPos = v(-0.2, 0, -0.2);
  const overlap = computeCapsuleOverlap(p.feetPos, p.height, R, [east, north], S | I);
  near(overlap.maxDepth, 0.2, 1e-8, 'shallow max depth');
  assert.deepEqual(attemptTogglePhase(p, [east, north], 0), { changed: true, collapsed: false });
  near(p.feetPos.x, -R, 1e-7, 'corner x'); near(p.feetPos.z, -R, 1e-7, 'corner z');
  assert.equal(computeCapsuleOverlap(p.feetPos, p.height, R, [east, north], S | I).collided, false);
  const limit = createPlayer(v(-0.05, 0, 0), A), beyond = createPlayer(v(-0.0499, 0, 0), A);
  assert.equal(attemptTogglePhase(limit, [east], 0).changed, true);
  assert.equal(attemptTogglePhase(beyond, [east], 0).collapsed, true);
  const noImplicit = createPlayer(v(0, 0, 0), A); noImplicit.phaseCooldown = 0.14;
  tick(noImplicit, [floor], { phasePressed: true }); assert.equal(noImplicit.activePhase, A); assert.equal(noImplicit.phaseCooldown, 0.14);
  out('transactional phase switch, 0.35m boundary, simultaneous walls and cooldown');
}
{
  const p = createPlayer(v(0, 3, 0), A);
  const left = box('A', v(-1, 0, -8), v(0.4, 30, 60), { wallRunnable: true });
  p.vel.z = -11;
  assert.ok(tick(p, [left], { forward: 1 }).includes('wall_attach')); assert.equal(p.state, 'wallrun_left');
  assert.ok(-p.vel.z >= 13.5); assert.ok(p.wallRollDeg < 0);
  p.feetPos.x = 0.33;
  assert.ok(!tick(p, [left], { forward: 1 }).includes('wall_attach')); assert.equal(p.wallColliderId, 'A');
  p.feetPos.x = 0.48; tick(p, [left], { forward: 1 });
  assert.equal(p.wallColliderId, null); near(p.wallReattachTimer, WALL_REATTACH_COOLDOWN, 1e-9, 'release cooldown');
  p.feetPos.x = 0;
  let reattached = 0;
  for (let k = 1; k <= 60; k++) if (tick(p, [left], { forward: 1 }).includes('wall_attach')) { reattached = k; break; }
  near(reattached * DT, 0.35, 1e-8, 'reattach window');
  const kicked = tick(p, [left], { forward: 1, jumpPressed: true });
  assert.ok(kicked.includes('wall_jump')); near(p.vel.x, 10.5, 1e-7, 'wall kick normal');
  near(-p.vel.z, 17.5, 1e-6, 'wall kick tangent');
  near(p.vel.y + GRAVITY * DT, 10.5, 1e-7, 'wall kick vertical');
  out('wall hysteresis 0.85/1.00, tangent/roll and wall kick', 'reattached after ' + reattached + ' ticks / ' + (reattached * DT).toFixed(3) + 's');
}
{
  const left = box('A', v(-1, 0, -8), v(0.4, 100, 100), { wallRunnable: true });
  const right = box('B', v(1, 0, -8), v(0.4, 100, 100), { wallRunnable: true });
  const p = createPlayer(v(0, 3, 0), A); p.vel.z = -11;
  assert.ok(tick(p, [left]).includes('wall_attach'));
  assert.ok(tick(p, [right]).includes('wall_attach')); assert.equal(p.wallColliderId, 'B');
  assert.ok(!tick(p, [left]).includes('wall_attach')); assert.equal(p.wallColliderId, null);
  for (let k = 0; k < 35; k++) assert.ok(!tick(p, [left, right]).includes('wall_attach'));
  const long = createPlayer(v(0, 5, 0), A); long.vel.z = -13.5;
  let leftAt = 0;
  for (let k = 1; k < 260; k++) { tick(long, [left]); if (!long.wallColliderId) { leftAt = k; break; } }
  near((leftAt - 1) * DT, 2, DT + 1e-6, 'wall-run time cap');
  out('per-wall cooldown survives A→B→A and the 2s wallrun limit');
}
{
  const setup = (): PlayerState => { const p = createPlayer(v(0, 0, 0), A); tick(p, [floor]); return p; };
  const coyote = setup(); for (let i = 0; i < 9; i++) tick(coyote, []);
  assert.ok(!coyote.onGround && coyote.coyoteTimer > 0 && coyote.coyoteTimer < COYOTE_TIME);
  assert.ok(tick(coyote, [], { jumpPressed: true }).includes('jump'));
  const late = setup(); for (let i = 0; i < 20; i++) tick(late, []);
  assert.equal(late.coyoteTimer, 0); assert.ok(!tick(late, [], { jumpPressed: true }).includes('jump'));
  const buffered = createPlayer(v(0, 0.32, 0), A); buffered.vel.y = -7;
  let jumped = 0;
  for (let k = 0; k < 18; k++) jumped += tick(buffered, [floor], { jumpPressed: k === 0 }).filter(e => e === 'jump').length;
  assert.equal(jumped, 1); assert.ok(!buffered.onGround && buffered.vel.y > 0);
  const expired = createPlayer(v(0, 4, 0), A);
  let oldJumps = 0;
  for (let k = 0; k < 100; k++) oldJumps += tick(expired, [floor], { jumpPressed: k === 0 }).filter(e => e === 'jump').length;
  assert.equal(oldJumps, 0); assert.ok(expired.onGround);
  out('coyote and buffered jump active briefly, then expire');
}
{
  const p = createPlayer(v(0, 0.05, 0), A); p.vel = v(0, -2, -22);
  for (let i = 0; i < 20 && !p.onGround; i++) tick(p, [floor]);
  assert.ok(p.onGround && p.bhopTimer > 0); near(p.bhopTimer, BHOP_GRACE, 1e-8, 'BHOP window');
  for (let i = 0; i < 6; i++) tick(p, [floor]);
  near(p.speed, 22, 1e-8, 'BHOP preserves overspeed');
  tick(p, [floor], { jumpPressed: true }); near(p.speed, 22, 1e-8, 'buffered takeoff momentum');
  const q = createPlayer(v(0, 2, 0), A);
  for (let i = 0; i < 12; i++) tick(q, [], { forward: 1 });
  near(-q.vel.z, 3, 1e-8, 'capped air wish projection');
  for (let i = 0; i < 12; i++) tick(q, [], { right: 1 });
  near(q.vel.x, 3, 1e-8, 'perpendicular air strafe'); near(-q.vel.z, 3, 1e-8, 'existing momentum');
  out('B-hop friction grace and Source-style perpendicular air control');
}
{
  const slope: RampCollider = { ...ramp, minX: -4, maxX: 4, minZ: -4, maxZ: 4, baseY: 1, topY: 5 };
  for (const edge of ['+x', '-x', '+z', '-z'] as const) {
    const b = { ...slope, highEdge: edge };
    const o = sampleRampSurface(b, 0, 0); near(o.height, 3, 1e-9, 'wedge center height');
    const f = v(0, o.height + R * (1 / o.normal.y - 1), 0);
    const g = sampleGround(f, R, [b], mask, 0.01); assert.ok(g); near(g.gap, 0, 1e-9, 'actual cap tangent');
    near(g.normal.x, o.normal.x, 1e-9, 'normal.x'); near(g.normal.z, o.normal.z, 1e-9, 'normal.z');
    const below = v(0, 0.2 - STAND_HEIGHT + 0.2, 0);
    const underside = computeCapsuleOverlap(below, STAND_HEIGHT, R, [b], mask);
    near(underside.pushVec.y, -0.2, 1e-8, 'closed wedge bottom');
    const beside = edge.endsWith('z') ? v(-4.2, 1.2, 0) : v(0, 1.2, -4.2);
    const side = computeCapsuleOverlap(beside, STAND_HEIGHT, R, [b], mask);
    near(side.maxDepth, 0.2, 1e-8, 'closed wedge side');
  }
  out('all four wedge orientations: top, normals, sides, bottom');
}
{
  function run(hz: number): { ticks: number; p: PlayerState } {
    const p = createPlayer(v(0, 0, 0), A); let carry = 0, ticks = 0;
    for (let f = 0; f < hz * 4; f++) {
      carry += Math.min(1 / hz, MAX_FRAME_DT);
      while (carry + 1e-10 >= DT) {
        tick(p, [floor], { forward: 1, right: ticks >= 260 && ticks < 300 ? 1 : 0,
          slideHeld: ticks >= 120 && ticks < 180, jumpPressed: ticks === 30 || ticks === 250 });
        carry -= DT; ticks++;
      }
    }
    return { ticks, p };
  }
  const baseline = run(60); assert.equal(baseline.ticks, 480);
  assert.deepEqual(run(144), baseline); assert.deepEqual(run(240), baseline);
  out('60/144/240Hz synthetic fixed-step loops', '480 ticks / 4s, identical full PlayerState');
}
{
  // Browser-independent event contract check; not a substitute for real mouse-lock interaction.
  class FakeDoc extends EventTarget {
    pointerLockElement: object | null = null; defaultView = new EventTarget(); hidden = false;
    exitPointerLock(): void { this.pointerLockElement = null; this.dispatchEvent(new Event('pointerlockchange')); }
  }
  const doc = new FakeDoc();
  class FakeCanvas extends EventTarget {
    ownerDocument = doc; deny = false;
    requestPointerLock(): void {
      if (this.deny) { doc.dispatchEvent(new Event('pointerlockerror')); return; }
      doc.pointerLockElement = this; doc.dispatchEvent(new Event('pointerlockchange'));
    }
  }
  const canvas = new FakeCanvas(), im = new InputManager(canvas as unknown as HTMLElement);
  const lock: boolean[] = [], actions: string[] = [];
  im.onLockChange = b => lock.push(b); im.onAction = a => actions.push(a);
  const emit = (target: EventTarget, type: string, attrs: object): Event => {
    const ev = Object.assign(new Event(type, { cancelable: true }), attrs); target.dispatchEvent(ev); return ev;
  };
  im.requestLock(); assert.equal(im.isLocked, true);
  for (const key of ['KeyW', 'KeyD', 'Space', 'ControlLeft', 'ShiftRight', 'F3', 'KeyM', 'KeyR'])
    emit(doc, 'keydown', { code: key, repeat: false });
  emit(doc, 'keydown', { code: 'F3', repeat: true });
  emit(doc, 'mousemove', { movementX: 25, movementY: 1e6 });
  const f = im.consumeFrameSnapshot(); assert.equal(f.forward, 1); assert.equal(f.right, 1);
  assert.ok(f.jumpPressed && f.jumpHeld && !f.phasePressed && f.slideHeld && f.sprintHeld);
  assert.ok(f.yaw < 0); assert.equal(f.pitch, -PITCH_LIMIT);
  const next = im.consumeFrameSnapshot(); assert.ok(!next.jumpPressed && !next.phasePressed && next.jumpHeld);
  assert.equal(next.sprintHeld, true);
  emit(doc, 'keydown', { code: 'ShiftLeft', repeat: false });
  emit(doc, 'keyup', { code: 'ShiftRight' });
  const left = im.consumeFrameSnapshot(); assert.ok(left.sprintHeld && !left.phasePressed);
  emit(doc, 'keydown', { code: 'ShiftLeft', repeat: true }); assert.equal(im.consumeFrameSnapshot().phasePressed, false);
  emit(doc, 'keyup', { code: 'ShiftLeft' }); assert.equal(im.consumeFrameSnapshot().sprintHeld, false);
  emit(doc, 'keydown', { code: 'KeyE' });
  const unused = im.consumeFrameSnapshot(); assert.ok(!unused.sprintHeld && !unused.phasePressed);
  emit(doc, 'keydown', { code: 'ShiftRight' });
  assert.deepEqual(actions, ['debug', 'mute', 'restart']); // Shift+R from above
  emit(doc, 'keyup', {code:'ShiftRight'}); emit(doc,'keyup',{code:'KeyR'});
  emit(doc,'keydown',{code:'KeyR',repeat:false}); emit(doc,'keyup',{code:'KeyR'});
  emit(doc,'keydown',{code:'KeyV',repeat:false}); emit(doc,'keyup',{code:'KeyV'});
  assert.deepEqual(actions,['debug','mute','restart','checkpoint','inspect']);
  emit(doc,'keydown',{code:'ShiftRight'});
  emit(doc, 'mousedown', { button: 0 }); assert.equal(im.consumeFrameSnapshot().phasePressed, false);
  emit(doc, 'mousedown', { button: 2 }); const mouse = im.consumeFrameSnapshot(); assert.ok(mouse.phasePressed && mouse.sprintHeld);
  assert.equal(im.consumeFrameSnapshot().phasePressed, false);
  assert.equal(emit(canvas, 'contextmenu', {}).defaultPrevented, true);
  doc.defaultView.dispatchEvent(new Event('blur')); assert.equal(im.isLocked, false);
  assert.equal(im.consumeFrameSnapshot().forward, 0); assert.equal(im.consumeFrameSnapshot().jumpHeld, false);
  assert.equal(im.consumeFrameSnapshot().sprintHeld, false);
  canvas.deny = true; im.requestLock(); assert.deepEqual(lock, [true, false, false]);
  im.dispose(); emit(doc, 'keydown', { code: 'KeyW' }); assert.equal(im.consumeFrameSnapshot().forward, 0);
  out('independent left/right Shift sprint, RMB-only phase edge, pitch/lock/blur/dispose (mock DOM)');
}
{
  const p = createPlayer(v(0, 0, 0), A);
  for (let k = 0; k < 30; k++) tick(p, [floor], { sprintHeld: true });
  assert.equal(p.speed, 0); assert.deepEqual(p.feetPos, v(0, 0, 0));
  let reached = 0;
  for (let k = 1; k <= 36; k++) {
    tick(p, [floor], { forward: 1, sprintHeld: true });
    if (k === 1) near(p.speed, SPRINT_ACCEL * DT, 1e-8, 'sprint acceleration');
    if (!reached && Math.abs(p.speed - SPRINT_SPEED) <= 1e-8) reached = k;
  }
  assert.equal(reached, Math.ceil(SPRINT_SPEED / (SPRINT_ACCEL * DT)));
  near(p.speed, SPRINT_SPEED, 1e-7, 'sprint target');
  tick(p, [floor], { forward: 1, sprintHeld: false });
  assert.ok(p.speed < SPRINT_SPEED && p.speed > RUN_SPEED, 'release should slow smoothly');
  near(p.speed, RUN_SPEED + (SPRINT_SPEED - RUN_SPEED) * Math.exp(-GROUND_FRICTION * DT), 1e-8, 'release decay');
  for (let k = 1; k < 120; k++) tick(p, [floor], { forward: 1 });
  const released = p.speed; near(released, RUN_SPEED, 0.001, 'back at normal running speed');
  for (const [forward, right, cap] of [[1,1,SPRINT_SPEED],[1,-1,SPRINT_SPEED],[0,1,RUN_SPEED],[-1,0,RUN_SPEED]]) {
    const direction = createPlayer(v(0, 0, 0), A);
    for (let k = 0; k < 40; k++) tick(direction, [floor], {forward, right, sprintHeld: true});
    near(direction.speed, cap, 1e-8, 'sprint only on forward input, with normalized diagonals');
  }
  out('Shift sprint acceleration, diagonal normalization, release and idle',
      'target=' + SPRINT_SPEED + 'm/s in ' + reached + ' ticks, after 1s release=' + released.toFixed(5) + 'm/s');
}
{
  const plain = createPlayer(v(0, 0, 0), A);
  for (let k = 0; k < 40; k++) tick(plain, [floor], { forward: 1, sprintHeld: true });
  const compare = (seed: PlayerState, cs: readonly Collider[], instruction: Partial<InputSnapshot>, steps: number): void => {
    const on = structuredClone(seed), off = structuredClone(seed);
    for (let i = 0; i < steps; i++) {
      const inp = {...instruction, jumpPressed: i === 0 && !!instruction.jumpPressed};
      assert.deepEqual(tick(on, cs, {...inp, sprintHeld: true}), tick(off, cs, {...inp, sprintHeld: false}));
    }
    assert.deepEqual(on, off);
  };
  compare(plain, [floor], {forward: 1, slideHeld: true}, 20);
  compare(plain, [floor], {forward: 1, jumpPressed: true}, 20);
  const airborne = structuredClone(plain);
  tick(airborne, [floor], {forward: 1, jumpPressed: true});
  near(airborne.speed, SPRINT_SPEED, 1e-8, 'airborne keeps sprint takeoff momentum');
  const wall = box('sprint-wallrun', v(-1, 0, -8), v(0.4, 30, 60), {wallRunnable: true});
  const rider = createPlayer(v(0, 3, 0), A); rider.vel.z = -13.5;
  compare(rider, [wall], {forward: 1}, 30);
  out('sprint key does not override slides, jumps, airborne momentum or wall-running');
}
{
  const wall = box('sprint wall', v(0, 2, -8), v(4, 5, 0.4));
  const p = createPlayer(v(0, 0, 0), A); let fastest = 0;
  for (let k = 0; k < 160; k++) {
    tick(p, [floor, wall], {forward: 1, sprintHeld: true}); fastest = Math.max(fastest, p.speed);
    assert.ok(p.feetPos.z >= -8 + 0.4 + R - 1e-7);
    assert.equal(computeCapsuleOverlap(p.feetPos, p.height, R, [wall], mask).collided, false);
  }
  near(fastest, SPRINT_SPEED, 1e-8, 'hit full sprint before wall');
  near(p.feetPos.z, -8 + 0.4 + R, 1e-7, 'sprint wall contact');
  near(p.speed, 0, 1e-7, 'no sprinting through a blocker');
  out('full sprint against a 0.8m wall with Shift+W held', 'peak=' + fastest + 'm/s, penetration=0');
}
{
  // Released controls coast farther than the old 10/s brake, without modifying
  // air wish-speed, the actual sprint cap, or explicit braking into a wall.
  const p=createPlayer(v(0,0,0),A);
  for(let k=0;k<60;k++)tick(p,[floor],{forward:1});
  const take=p.feetPos.z;
  for(let k=0;k<60;k++)tick(p,[floor]);
  const coast=take-p.feetPos.z;
  assert(coast>1.4&&coast<1.9,'perceptible but controllable hands-off glide: '+coast);
  assert(p.speed<.7,'idle glide should settle, not skate indefinitely');
  const turn=createPlayer(v(0,0,0),A);
  for(let k=0;k<60;k++)tick(turn,[floor],{forward:1});
  tick(turn,[floor],{right:1});
  assert(-turn.vel.z>RUN_SPEED*Math.exp(-GROUND_FRICTION*DT)&&turn.vel.x>0,'quick turn retains momentum and starts steering immediately');
  for(let k=0;k<120;k++)tick(turn,[floor],{right:1});
  assert(Math.abs(turn.vel.z)<.01&&turn.vel.x>RUN_SPEED-.01);
  out('gentle release inertia and controllable sharp turn','coast in 0.5s = '+coast.toFixed(3)+'m');
}
console.log('Physics/input checks passed: ' + checks);

