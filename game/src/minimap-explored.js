// minimap-explored.js — fog of war: the map fills only where the lantern has
// actually carried you, and explored corridors stay drawn for the whole floor.

import { cellIndex, openNeighbours, sameCell } from "./maze-generator.js";
import { lanternRadiusCells } from "./lantern-light.js";

// Mark every cell the lantern can reach through open passages within its
// radius. Walls block the light, so the map grows corridor by corridor.
export function fillExploredMap(state) {
  const floor = state.floor;
  const reach = Math.ceil(lanternRadiusCells(state));
  const queue = [{ x: state.player.x, y: state.player.y, d: 0 }];
  const seen = new Set([cellIndex(floor, state.player.x, state.player.y)]);
  floor.explored.add(cellIndex(floor, state.player.x, state.player.y));
  while (queue.length > 0) {
    const cell = queue.shift();
    if (cell.d >= reach) continue;
    for (const next of openNeighbours(floor, cell.x, cell.y, { hasKey: true })) {
      const key = cellIndex(floor, next.x, next.y);
      if (seen.has(key)) continue;
      seen.add(key);
      floor.explored.add(key);
      queue.push({ x: next.x, y: next.y, d: cell.d + 1 });
    }
  }
}

export function exploredPercent(state) {
  const total = state.floor.cols * state.floor.rows;
  return Math.round((state.floor.explored.size / total) * 100);
}

function mapDot(ctx, floor, rect, cell, colour, radius) {
  const cw = rect.w / floor.cols;
  const ch = rect.h / floor.rows;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(rect.x + (cell.x + 0.5) * cw, rect.y + (cell.y + 0.5) * ch, radius, 0, Math.PI * 2);
  ctx.fill();
}

// The parchment map: explored corridors in warm ink, chalk marks, the brass
// key and gate once seen, the teal exit always beaconed, you as a gold dot.
export function drawExploredMinimap(ctx, state, rect) {
  const floor = state.floor;
  const cw = rect.w / floor.cols;
  const ch = rect.h / floor.rows;
  ctx.save();
  // Deliberately dimmer than the main maze: the lantern panel is the
  // brightest object on screen, the map is a quiet reference beside it.
  ctx.fillStyle = "#12142f";
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = "#353a7d";
  ctx.lineWidth = 2;
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

  for (let y = 0; y < floor.rows; y++) {
    for (let x = 0; x < floor.cols; x++) {
      if (!floor.explored.has(cellIndex(floor, x, y))) continue;
      const px = rect.x + x * cw;
      const py = rect.y + y * ch;
      ctx.fillStyle = sameCell({ x, y }, state.player) ? "#e8c476" : "#66552f";
      ctx.fillRect(px + 1, py + 1, cw - 2, ch - 2);
      // Corridor joins so the map reads as passages, not confetti.
      ctx.fillStyle = "#8a713f";
      for (const next of openNeighbours(floor, x, y, { hasKey: true })) {
        if (!floor.explored.has(cellIndex(floor, next.x, next.y))) continue;
        const mx = rect.x + ((x + next.x) / 2 + 0.5) * cw;
        const my = rect.y + ((y + next.y) / 2 + 0.5) * ch;
        ctx.fillRect(mx - cw * 0.22, my - ch * 0.22, cw * 0.44, ch * 0.44);
      }
    }
  }

  for (const mark of floor.chalkMarks) {
    const [mx, my] = mark.split(",").map(Number);
    mapDot(ctx, floor, rect, { x: mx, y: my }, "#f4f1e6", Math.max(2.4, cw * 0.2));
  }
  if (floor.explored.has(cellIndex(floor, floor.key.x, floor.key.y)) && !state.hasKey) {
    mapDot(ctx, floor, rect, floor.key, "#ffcf4d", Math.max(3.4, cw * 0.3));
  }
  if (floor.explored.has(cellIndex(floor, floor.gate.x, floor.gate.y)) && !floor.gateOpen) {
    mapDot(ctx, floor, rect, floor.gate, "#ff8a5c", Math.max(3.4, cw * 0.3));
  }
  for (const brazier of floor.braziers) {
    if (floor.explored.has(cellIndex(floor, brazier.x, brazier.y))) {
      mapDot(ctx, floor, rect, brazier, "#ff9d3c", Math.max(2.6, cw * 0.22));
    }
  }
  // Exit beacon: teal, always findable, even before the corridor is explored.
  mapDot(ctx, floor, rect, floor.exit, "#2ee6c8", Math.max(4.2, cw * 0.38));
  ctx.strokeStyle = "#bafff2";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(rect.x + (floor.exit.x + 0.5) * cw, rect.y + (floor.exit.y + 0.5) * ch, Math.max(6, cw * 0.55), 0, Math.PI * 2);
  ctx.stroke();
  if (state.warden) mapDot(ctx, floor, rect, state.warden, "#ff4d6d", Math.max(3.2, cw * 0.28));
  mapDot(ctx, floor, rect, state.player, "#ffffff", Math.max(3.6, cw * 0.32));
  ctx.restore();
}
