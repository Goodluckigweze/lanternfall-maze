// tools-chalk-thread-hammer.js — the three route-changing tools: chalk marks
// you drop, a thread that draws your way back once per floor, and a hammer
// that breaks cracked walls into shortcuts at a cost in light and noise.

import { DIRECTIONS, crackedKey, sameCell } from "./maze-generator.js";
import { BRAZIER_LIGHT_GAIN, HAMMER_LIGHT_COST, OIL_LIGHT_GAIN, refillLight } from "./lantern-light.js";

export function dropChalkMark(state) {
  const key = `${state.player.x},${state.player.y}`;
  if (state.chalk <= 0) return { ok: false, message: "No chalk left. Find a chalk pile." };
  if (state.floor.chalkMarks.has(key)) return { ok: false, message: "Already chalked here." };
  state.floor.chalkMarks.add(key);
  state.chalk -= 1;
  return { ok: true, message: `Chalk mark dropped. ${state.chalk} chalk left.` };
}

export function useThread(state) {
  if (state.threadOn) return { ok: false, message: "The thread is already out." };
  if (state.floor.threadUsed) return { ok: false, message: "Thread spent on this floor. One per floor." };
  state.floor.threadUsed = true;
  state.threadOn = true;
  return { ok: true, message: "Thread out: your path back to the stair is drawn in gold." };
}

// Break the cracked wall you are facing. Returns what happened so the caller
// can play the sound, shake the screen and wake the Warden.
export function breakCrackedWall(state) {
  if (!state.hasHammer) return { ok: false, message: "No hammer. Find one on this floor or below." };
  const dir = DIRECTIONS.find((d) => d.name === state.facing);
  const record = state.floor.cracked.get(crackedKey(state.player.x, state.player.y, dir.name));
  if (!record) return { ok: false, message: "No cracked wall that way. Face orange cracks, press H." };
  if (record.broken) return { ok: false, message: "That wall is already broken through." };
  record.broken = true;
  state.light = Math.max(0, state.light - HAMMER_LIGHT_COST);
  state.wallsBroken += 1;
  return {
    ok: true,
    message: `Cracked wall broken: shortcut open, light -${HAMMER_LIGHT_COST}%. The noise carries...`,
  };
}

function takeOnce(state, kind, cell) {
  const key = `${kind}:${cell.x},${cell.y}`;
  if (state.floor.takenItems.has(key)) return false;
  state.floor.takenItems.add(key);
  return true;
}

// Everything that happens when you step onto a cell: key, gate, braziers,
// oil, chalk, hammer. Returns events for sound, particles and toasts.
export function collectPickupAt(state) {
  const events = [];
  const floor = state.floor;
  const here = state.player;

  if (sameCell(here, floor.key) && !state.hasKey && takeOnce(state, "key", here)) {
    state.hasKey = true;
    events.push({ kind: "key", message: "BRASS KEY taken. Now unlock the orange gate." });
  }
  if (sameCell(here, floor.gate) && !floor.gateOpen) {
    floor.gateOpen = true;
    events.push({ kind: "gate", message: "Gate unlocked. The teal exit stair is beyond." });
  }
  for (const brazier of floor.braziers) {
    if (!sameCell(here, brazier)) continue;
    const key = `${brazier.x},${brazier.y}`;
    if (floor.litBraziers.has(key)) continue;
    floor.litBraziers.add(key);
    const gained = refillLight(state, BRAZIER_LIGHT_GAIN);
    events.push({ kind: "brazier", message: `Brazier lit: light +${gained}%.` });
  }
  for (const oil of floor.oils) {
    if (sameCell(here, oil) && takeOnce(state, "oil", oil)) {
      const gained = refillLight(state, OIL_LIGHT_GAIN);
      events.push({ kind: "oil", message: `Oil flask: light +${gained}%.` });
    }
  }
  for (const pile of floor.chalkPiles) {
    if (sameCell(here, pile) && takeOnce(state, "chalk", pile)) {
      state.chalk = Math.min(12, state.chalk + 3);
      events.push({ kind: "chalk", message: `Chalk pile: chalk now ${state.chalk} (max 12). Press C to mark.` });
    }
  }
  if (floor.hammer && sameCell(here, floor.hammer) && takeOnce(state, "hammer", floor.hammer)) {
    state.hasHammer = true;
    events.push({ kind: "hammer", message: "HAMMER taken. Face a cracked wall, press H to break it." });
  }
  return events;
}
