// lantern-light.js — the light economy: wrong turns eat the flame, braziers
// and oil feed it, and the visible radius shrinks as the flame dies down.

export const DEAD_END_LIGHT_COST = 6;
export const BRAZIER_LIGHT_GAIN = 26;
export const OIL_LIGHT_GAIN = 20;
export const FLOOR_CLEAR_LIGHT_GAIN = 16;
export const WARDEN_CATCH_LIGHT_COST = 18;
export const HAMMER_LIGHT_COST = 4;

// Radius in cells. Deeper floors start a little darker, and a dying lantern
// pulls the circle in so the player can feel the end coming.
export function lanternRadiusCells(state) {
  const depthPenalty = Math.min(1.1, (state.floor.number - 1) * 0.09);
  const flame = 2.1 + (state.light / 100) * 2.6;
  return Math.max(1.7, flame - depthPenalty);
}

export function shrinkLightOnDeadEnd(state) {
  state.light = Math.max(0, state.light - DEAD_END_LIGHT_COST);
  state.flicker = 1;
  state.deadEnds += 1;
  return DEAD_END_LIGHT_COST;
}

export function refillLight(state, amount) {
  const before = state.light;
  state.light = Math.min(100, state.light + amount);
  return Math.round(state.light - before);
}

export function drainLightOverTime(state, seconds) {
  // A steady burn plus a whisper per step: decisive movement is cheap,
  // dithering in the dark is not. Dead ends are the real tax.
  state.light = Math.max(0, state.light - seconds * 0.3);
}

export function lightBandName(light) {
  if (light > 62) return "BRIGHT";
  if (light > 38) return "STEADY";
  if (light > 18) return "LOW";
  return "DYING";
}

// The lantern is the hero of the frame: a warm pool of light about three
// cells across around the player, deep indigo gloom beyond it. The pool
// shrinks as the flame dies, so a threatened lantern reads at a glance.
// The exit beacon and labels are drawn after this, so the way out and the
// things being hunted stay findable in the dark.
export function drawLanternDarkness(ctx, state, view, nowMs) {
  const px = view.ox + (state.renderX + 0.5) * view.cell;
  const py = view.oy + (state.renderY + 0.5) * view.cell;
  const flickerDip = state.flicker > 0 ? Math.sin(nowMs * 0.09) * 0.3 * state.flicker : 0;
  // Glow radius in cells: about 3 at a healthy flame, pulling in as light falls.
  const glowCells = Math.max(1.9, 2.15 + (state.light / 100) * 1.45 + flickerDip);
  const glowRadius = glowCells * view.cell;
  const darkRadius = Math.max(glowRadius * 1.7, (lanternRadiusCells(state) + 1.6) * view.cell);
  ctx.save();
  // Gloom beyond the lantern: deep indigo, never near-black, so unexplored
  // stone still reads as a maze.
  const gloom = ctx.createRadialGradient(px, py, glowRadius * 0.55, px, py, darkRadius);
  gloom.addColorStop(0, "rgba(16, 14, 52, 0)");
  gloom.addColorStop(0.55, "rgba(12, 11, 44, 0.22)");
  gloom.addColorStop(1, "rgba(7, 7, 34, 0.58)");
  ctx.fillStyle = gloom;
  ctx.fillRect(view.x, view.y, view.w, view.h);
  // Warm pool: additive amber so walls, thread and chalk inside it glow.
  ctx.globalCompositeOperation = "lighter";
  const pool = ctx.createRadialGradient(px, py, 2, px, py, glowRadius);
  pool.addColorStop(0, "rgba(255, 196, 92, 0.62)");
  pool.addColorStop(0.32, "rgba(255, 176, 66, 0.40)");
  pool.addColorStop(0.66, "rgba(255, 140, 47, 0.18)");
  pool.addColorStop(1, "rgba(255, 122, 47, 0)");
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.arc(px, py, glowRadius, 0, Math.PI * 2);
  ctx.fill();
  // Lantern core: the brightest point on the screen.
  const core = ctx.createRadialGradient(px, py, 2, px, py, view.cell * 1.25);
  core.addColorStop(0, "rgba(255, 238, 190, 0.85)");
  core.addColorStop(0.45, "rgba(255, 206, 110, 0.45)");
  core.addColorStop(1, "rgba(255, 176, 66, 0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(px, py, view.cell * 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
