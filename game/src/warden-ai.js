// warden-ai.js — from floor 4 a Warden patrols the dark. It hunts by the same
// corridors you walk; breaking a cracked wall is loud and draws it closer.

import { findPath, openNeighbours, sameCell } from "./maze-generator.js";

export const WARDEN_FIRST_FLOOR = 4;
export const WARDEN_STEP_SECONDS = 0.9;

export function spawnWarden(floor) {
  if (floor.number < WARDEN_FIRST_FLOOR) return null;
  // Starts far from the entry stair, near the exit side of the floor.
  return { x: floor.cols - 1, y: floor.rows - 1, patrolSeed: floor.seedSalt };
}

export function wardenDistanceToPlayer(state) {
  if (!state.warden) return Infinity;
  const path = findPath(state.floor, state.warden, state.player, { hasKey: true });
  return path ? path.length - 1 : Infinity;
}

// One Warden step: chase along the shortest corridor when it can smell the
// lantern (within 6 cells), otherwise patrol a neighbouring corridor. It is
// slower than a running player, so breaking line of corridor shakes it off.
export function wardenNextStep(state, random) {
  const warden = state.warden;
  if (!warden) return null;
  const chase = findPath(state.floor, warden, state.player, { hasKey: true });
  if (chase && chase.length > 1 && chase.length - 1 <= 6) {
    warden.x = chase[1].x;
    warden.y = chase[1].y;
  } else {
    const options = openNeighbours(state.floor, warden.x, warden.y, { hasKey: true })
      .filter((cell) => !sameCell(cell, state.floor.exit));
    if (options.length > 0) {
      const pick = options[Math.floor(random() * options.length)];
      warden.x = pick.x;
      warden.y = pick.y;
    }
  }
  return warden;
}

// Hammer noise: the Warden abandons its patrol and comes straight for you,
// stepping twice at once. Shortcuts are never free.
export function wardenHearsHammer(state, random) {
  if (!state.warden) return false;
  wardenNextStep(state, random);
  wardenNextStep(state, random);
  return true;
}

export function wardenCaughtPlayer(state) {
  return Boolean(state.warden) && sameCell(state.warden, state.player);
}
