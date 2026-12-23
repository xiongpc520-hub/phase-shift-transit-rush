import { CAPSULE_RADIUS, LAYER_AMBER, LAYER_INDIGO, LAYER_STATIC, PHASE_MAX_PENETRATION } from '../config/constants';
import type { Collider, PlayerState } from './types';
import { computeCapsuleOverlap } from './collision';

export interface PhaseToggleResult { changed: boolean; collapsed: boolean }

/** Transactional: the live position and phase are unchanged on cooldown/collapse.
 * The host owns the cooldown clock, reset, effects, and checkpoint policy. */
export function attemptTogglePhase(player: PlayerState, colliders: readonly Collider[], cooldown: number): PhaseToggleResult {
  if (cooldown > 1e-9) return { changed: false, collapsed: false };
  const next = player.activePhase === LAYER_AMBER ? LAYER_INDIGO : LAYER_AMBER;
  const mask = LAYER_STATIC | next;
  const overlap = computeCapsuleOverlap(player.feetPos, player.height, CAPSULE_RADIUS, colliders, mask);
  if (overlap.maxDepth > PHASE_MAX_PENETRATION + 1e-8) return { changed: false, collapsed: true };
  const target = { x: player.feetPos.x + overlap.pushVec.x, y: player.feetPos.y + overlap.pushVec.y, z: player.feetPos.z + overlap.pushVec.z };
  // Opposed constraints in a too-narrow solid pocket have no local escape.
  // Never commit a speculative push that fails to separate from EVERY new solid.
  if (overlap.collided && computeCapsuleOverlap(target, player.height, CAPSULE_RADIUS, colliders, mask).collided)
    return { changed: false, collapsed: true };
  Object.assign(player.feetPos, target);
  player.activePhase = next;
  return { changed: true, collapsed: false };
}

