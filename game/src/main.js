// main.js — LANTERNFALL boot, game loop, movement, maze rendering and the
// deterministic ?shot= staging used for the entry screenshots. The rules live
// in the sibling modules: generator, lantern, minimap, warden, tools, HUD.

import {
  DIRECTIONS, cellIndex, findPath, floorThemeName, generateFloor, isDeadEnd,
  makeSeededRandom, openNeighbours, sameCell,
} from "./maze-generator.js";
import {
  FLOOR_CLEAR_LIGHT_GAIN, WARDEN_CATCH_LIGHT_COST, drawLanternDarkness,
  drainLightOverTime, lanternRadiusCells, refillLight, shrinkLightOnDeadEnd,
} from "./lantern-light.js";
import { drawExploredMinimap, fillExploredMap } from "./minimap-explored.js";
import {
  WARDEN_STEP_SECONDS, spawnWarden, wardenCaughtPlayer, wardenDistanceToPlayer,
  wardenHearsHammer, wardenNextStep,
} from "./warden-ai.js";
import { breakCrackedWall, collectPickupAt, dropChalkMark, useThread } from "./tools-chalk-thread-hammer.js";
import { LAYOUT, TOOL_BUTTONS, drawBottomBar, drawSidePanel, drawTopHud } from "./hud-timer-steps.js";
import {
  AGAIN_BUTTON, START_BUTTON, drawGameOverScreen, drawTitleScreen, drawWinScreen,
} from "./screens-title-win.js";
import { SoundSynth } from "./sound-synth.js";
import { attachInput, pointInRect } from "./input-keys-mouse.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const sound = new SoundSynth();
const TOTAL_FLOORS = 12;

const state = {
  screen: "title",
  runSeed: 20261212,
  runCount: 0,
  floor: null,
  player: { x: 0, y: 0 },
  renderX: 0,
  renderY: 0,
  facing: "east",
  hasKey: false,
  hasHammer: false,
  chalk: 6,
  threadOn: false,
  light: 100,
  elapsed: 0,
  steps: 0,
  deadEnds: 0,
  wallsBroken: 0,
  warden: null,
  wardenTimer: 0,
  wardenStun: 0,
  wardenRandom: makeSeededRandom(99),
  pathHistory: [],
  autoQueue: [],
  stepCooldown: 0,
  bumpAt: 0,
  bumpDirection: null,
  flicker: 0,
  toast: "",
  toastKind: "info",
  toastUntil: 0,
  particles: [],
  soundOn: true,
  audioUnlocked: false,
  frozen: false,
  heldDirections: new Set(),
};

function playSound(method) {
  if (state.soundOn && state.audioUnlocked) sound[method]();
}

function setToast(message, kind = "info", seconds = 3.2) {
  state.toast = message;
  state.toastKind = kind;
  state.toastUntil = performance.now() + seconds * 1000;
}

function mazeView() {
  const panel = LAYOUT.mazePanel;
  const cell = Math.min((panel.w - 28) / state.floor.cols, (panel.h - 28) / state.floor.rows);
  const w = cell * state.floor.cols;
  const h = cell * state.floor.rows;
  return {
    x: panel.x, y: panel.y, w: panel.w, h: panel.h,
    cell, ox: panel.x + (panel.w - w) / 2, oy: panel.y + (panel.h - h) / 2,
  };
}

function setupFloor(floorNumber) {
  state.floor = generateFloor(floorNumber, state.runSeed);
  state.player = { ...state.floor.start };
  state.renderX = state.player.x;
  state.renderY = state.player.y;
  state.facing = "east";
  state.hasKey = false;
  state.threadOn = false;
  state.pathHistory = [{ ...state.player }];
  state.autoQueue = [];
  state.warden = spawnWarden(state.floor);
  state.wardenTimer = 0;
  state.wardenStun = 0;
  state.wardenRandom = makeSeededRandom(state.runSeed + floorNumber * 31337);
  fillExploredMap(state);
}

function startRun() {
  state.runCount += 1;
  state.runSeed = 20261212 + (state.runCount - 1) * 101;
  state.screen = "playing";
  state.light = 100;
  state.elapsed = 0;
  state.steps = 0;
  state.deadEnds = 0;
  state.wallsBroken = 0;
  state.chalk = 6;
  state.hasHammer = false;
  state.particles = [];
  setupFloor(1);
  setToast("Floor 1: find the BRASS KEY. Dead ends eat your light.", "info", 4);
}

function restartFloor() {
  if (state.screen !== "playing") return;
  const number = state.floor.number;
  state.light = Math.max(state.light, 45);
  setupFloor(number);
  setToast(`Floor ${number} restarted. The map is blank again, light held at ${Math.ceil(state.light)}%.`);
  playSound("buttonClick");
}

function spawnParticles(cell, colour, count = 16) {
  const view = mazeView();
  const cx = view.ox + (cell.x + 0.5) * view.cell;
  const cy = view.oy + (cell.y + 0.5) * view.cell;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 24 + Math.random() * 85;
    state.particles.push({
      x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 34,
      life: 0.75 + Math.random() * 0.5, colour, size: 2 + Math.random() * 3.4,
    });
  }
}

function cellHasReward(cell) {
  const floor = state.floor;
  return sameCell(cell, floor.key) || sameCell(cell, floor.exit) ||
    floor.braziers.some((c) => sameCell(c, cell)) ||
    floor.oils.some((c) => sameCell(c, cell)) ||
    floor.chalkPiles.some((c) => sameCell(c, cell)) ||
    (floor.hammer && sameCell(floor.hammer, cell));
}

function checkWardenCatch() {
  if (!wardenCaughtPlayer(state)) return false;
  state.light = Math.max(0, state.light - WARDEN_CATCH_LIGHT_COST);
  state.flicker = 1;
  playSound("wardenCatch");
  spawnParticles(state.player, "#ff4d6d", 26);
  setToast(`THE WARDEN CAUGHT YOU: light -${WARDEN_CATCH_LIGHT_COST}%, back to the entry stair.`, "danger", 4);
  state.player = { ...state.floor.start };
  state.renderX = state.player.x;
  state.renderY = state.player.y;
  state.pathHistory = [{ ...state.player }];
  state.autoQueue = [];
  state.warden = spawnWarden(state.floor);
  fillExploredMap(state);
  return true;
}

function enterCellEvents() {
  const floor = state.floor;
  for (const event of collectPickupAt(state)) {
    setToast(event.message, event.kind === "key" || event.kind === "gate" ? "good" : "info", 3.6);
    spawnParticles(state.player, event.kind === "key" ? "#ffcf4d" : "#ffb042", 18);
    if (event.kind === "key") playSound("keyFanfare");
    else if (event.kind === "gate") playSound("gateUnlock");
    else playSound("pickupChime");
  }

  const here = state.player;
  const deadKey = `${here.x},${here.y}`;
  if (isDeadEnd(floor, here.x, here.y) && !sameCell(here, floor.start) &&
      !cellHasReward(here) && !floor.visitedDeadEnds.has(deadKey)) {
    floor.visitedDeadEnds.add(deadKey);
    const cost = shrinkLightOnDeadEnd(state);
    setToast(`DEAD END — light -${cost}%. Chalk the junction next time.`, "danger", 3.4);
    playSound("deadEndSting");
    spawnParticles(here, "#8f96e8", 10);
  }

  if (sameCell(here, floor.exit)) {
    if (floor.number >= TOTAL_FLOORS) {
      state.screen = "win";
      playSound("winChord");
      spawnParticles(here, "#2ee6c8", 60);
      setToast("The dawn stair. Lantern still burning.", "good", 6);
    } else {
      const gained = refillLight(state, FLOOR_CLEAR_LIGHT_GAIN);
      state.chalk = Math.min(12, state.chalk + 1);
      playSound("floorClear");
      setupFloor(floor.number + 1);
      setToast(
        `Floor ${floor.number} cleared: light +${gained}%, +1 chalk. Floor ${state.floor.number}, ${floorThemeName(state.floor.number)}.`,
        "good", 4.2,
      );
    }
  }
  if (state.light <= 0 && state.screen === "playing") {
    state.screen = "gameover";
    playSound("lightDied");
  }
}

// One logical step. Returns true when the player actually moved.
function tryStep(directionName) {
  if (state.screen !== "playing") return false;
  const dir = DIRECTIONS.find((d) => d.name === directionName);
  state.facing = directionName;
  const target = { x: state.player.x + dir.dx, y: state.player.y + dir.dy };
  const open = openNeighbours(state.floor, state.player.x, state.player.y, { hasKey: state.hasKey });
  if (!open.some((cell) => sameCell(cell, target))) {
    state.bumpAt = performance.now();
    state.bumpDirection = dir;
    playSound("wallBump");
    if (sameCell(target, state.floor.gate) && !state.hasKey) {
      setToast("LOCKED GATE. The brass key is somewhere behind you.", "danger");
    } else {
      const crack = [...state.floor.cracked.values()].find(
        (r) => !r.broken && ((r.x === state.player.x && r.y === state.player.y) ||
          (r.nx === state.player.x && r.ny === state.player.y)),
      );
      if (crack) setToast("Cracked wall. Face the orange cracks and press H with a hammer.", "info");
    }
    return false;
  }
  // Slipping past the Warden in a corridor is possible but never free: it
  // rakes the lantern for 6% light and stands stunned while you get clear.
  // A full catch (light -18%, back to the stair) only happens when the
  // Warden itself steps onto you.
  const brushedWarden = state.warden && sameCell(target, state.warden);
  state.player = target;
  state.steps += 1;
  state.light = Math.max(0, state.light - 0.08);
  state.pathHistory.push({ ...target });
  playSound("stepTick");
  fillExploredMap(state);
  enterCellEvents();
  if (brushedWarden && state.screen === "playing") {
    state.light = Math.max(0, state.light - 6);
    state.wardenStun = 3;
    state.flicker = 0.8;
    setToast("BRUSHED PAST THE WARDEN: light -6%, it stands stunned. Run.", "danger", 3.6);
    playSound("deadEndSting");
    spawnParticles(target, "#ff4d6d", 16);
  }
  if (state.light <= 0 && state.screen === "playing") {
    state.screen = "gameover";
    playSound("lightDied");
  }
  return true;
}

function directionBetween(from, to) {
  return DIRECTIONS.find((d) => from.x + d.dx === to.x && from.y + d.dy === to.y)?.name;
}

// Click-to-walk: only along corridors the map has already explored, so the
// mouse never reveals what the lantern has not earned.
function queueWalkTo(target) {
  const floor = state.floor;
  const queue = [{ ...state.player }];
  const cameFrom = new Map([[cellIndex(floor, state.player.x, state.player.y), null]]);
  while (queue.length > 0) {
    const cell = queue.shift();
    if (sameCell(cell, target)) break;
    for (const next of openNeighbours(floor, cell.x, cell.y, { hasKey: state.hasKey })) {
      const key = cellIndex(floor, next.x, next.y);
      if (cameFrom.has(key)) continue;
      if (!floor.explored.has(key) && !sameCell(next, target)) continue;
      cameFrom.set(key, cell);
      queue.push({ x: next.x, y: next.y });
    }
  }
  if (!cameFrom.has(cellIndex(floor, target.x, target.y))) {
    setToast("No explored route there yet. Walk the lantern closer first.");
    return;
  }
  const path = [];
  let cursor = target;
  while (cursor && !sameCell(cursor, state.player)) {
    path.unshift(cursor);
    cursor = cameFrom.get(cellIndex(floor, cursor.x, cursor.y));
  }
  state.autoQueue = [];
  let from = state.player;
  for (const cell of path) {
    state.autoQueue.push(directionBetween(from, cell));
    from = cell;
  }
  if (state.autoQueue.length > 0) setToast(`Walking ${state.autoQueue.length} explored steps. Any key takes over.`);
}

function useChalkTool() {
  if (state.screen !== "playing") return;
  const result = dropChalkMark(state);
  setToast(result.message, result.ok ? "good" : "danger");
  if (result.ok) playSound("chalkScratch");
}

function useThreadTool() {
  if (state.screen !== "playing") return;
  const result = useThread(state);
  setToast(result.message, result.ok ? "good" : "danger");
  if (result.ok) playSound("pickupChime");
}

function useHammerTool() {
  if (state.screen !== "playing") return;
  const result = breakCrackedWall(state);
  setToast(result.message, result.ok ? "good" : "danger", 4);
  if (result.ok) {
    playSound("hammerBreak");
    state.flicker = 0.7;
    spawnParticles(state.player, "#ff8a5c", 24);
    state.wardenStun = 0;
    if (wardenHearsHammer(state, state.wardenRandom)) {
      setToast("Wall broken — and the Warden heard it. It is coming.", "danger", 4);
      checkWardenCatch();
    }
    fillExploredMap(state);
  }
}

function handleCanvasClick(x, y) {
  state.audioUnlocked = true;
  sound.ensureAudio();
  if (state.screen === "title") {
    if (pointInRect(x, y, START_BUTTON)) { playSound("buttonClick"); startRun(); }
    return;
  }
  if (state.screen === "win" || state.screen === "gameover") {
    if (pointInRect(x, y, AGAIN_BUTTON)) { playSound("buttonClick"); startRun(); }
    return;
  }
  for (const button of TOOL_BUTTONS) {
    if (!pointInRect(x, y, button)) continue;
    if (button.id === "chalk") useChalkTool();
    else if (button.id === "thread") useThreadTool();
    else if (button.id === "hammer") useHammerTool();
    else restartFloor();
    return;
  }
  const view = mazeView();
  const cellX = Math.floor((x - view.ox) / view.cell);
  const cellY = Math.floor((y - view.oy) / view.cell);
  if (cellX >= 0 && cellY >= 0 && cellX < state.floor.cols && cellY < state.floor.rows) {
    queueWalkTo({ x: cellX, y: cellY });
  }
}

attachInput(canvas, {
  onDirectionPressed(direction) {
    state.audioUnlocked = true;
    sound.ensureAudio();
    state.autoQueue = [];
    if (state.screen === "playing" && state.stepCooldown <= 0) {
      if (tryStep(direction)) state.stepCooldown = 0.13;
    }
  },
  onConfirm() {
    state.audioUnlocked = true;
    sound.ensureAudio();
    if (state.screen !== "playing") startRun();
  },
  onChalk: useChalkTool,
  onThread: useThreadTool,
  onHammer: useHammerTool,
  onRestartFloor: restartFloor,
  onToggleSound() {
    state.soundOn = !state.soundOn;
    setToast(state.soundOn ? "Sound on." : "Sound off.");
  },
  onCanvasClick: handleCanvasClick,
});

// ---------- rendering ----------

function cellCentre(view, cell) {
  return { x: view.ox + (cell.x + 0.5) * view.cell, y: view.oy + (cell.y + 0.5) * view.cell };
}

// Keep a label pill fully inside the maze panel, even on edge cells.
function clampLabelX(view, centreX, width) {
  return Math.max(view.x + width / 2 + 4, Math.min(view.x + view.w - width / 2 - 4, centreX));
}

function isSeen(cell) {
  const dx = cell.x - state.player.x;
  const dy = cell.y - state.player.y;
  return state.floor.explored.has(cellIndex(state.floor, cell.x, cell.y)) ||
    Math.hypot(dx, dy) <= lanternRadiusCells(state) + 0.4;
}

function drawItemGlyphs(ctx2, view, nowMs) {
  const floor = state.floor;
  const s = view.cell;
  ctx2.save();
  ctx2.textAlign = "center";

  for (const brazier of floor.braziers) {
    if (!isSeen(brazier)) continue;
    const p = cellCentre(view, brazier);
    const lit = floor.litBraziers.has(`${brazier.x},${brazier.y}`);
    ctx2.fillStyle = "#4a2c14";
    ctx2.beginPath();
    ctx2.moveTo(p.x - s * 0.3, p.y + s * 0.28);
    ctx2.lineTo(p.x + s * 0.3, p.y + s * 0.28);
    ctx2.lineTo(p.x + s * 0.16, p.y + s * 0.02);
    ctx2.lineTo(p.x - s * 0.16, p.y + s * 0.02);
    ctx2.closePath();
    ctx2.fill();
    const flame = lit ? 0.16 : 0.3 + Math.sin(nowMs * 0.012 + brazier.x) * 0.05;
    ctx2.fillStyle = lit ? "#8a5a2a" : "#ffb042";
    ctx2.beginPath();
    ctx2.ellipse(p.x, p.y - s * flame * 0.6, s * 0.17, s * flame, 0, 0, Math.PI * 2);
    ctx2.fill();
  }

  const drawPickup = (cell, colour) => {
    if (!isSeen(cell)) return;
    const p = cellCentre(view, cell);
    ctx2.fillStyle = colour;
    ctx2.beginPath();
    ctx2.arc(p.x, p.y - s * 0.08, s * 0.28, 0, Math.PI * 2);
    ctx2.fill();
    ctx2.strokeStyle = "#ffffff";
    ctx2.lineWidth = 2.5;
    ctx2.stroke();
  };
  for (const oil of floor.oils) {
    if (!floor.takenItems.has(`oil:${oil.x},${oil.y}`)) drawPickup(oil, "#ff9d3c");
  }
  for (const pile of floor.chalkPiles) {
    if (!floor.takenItems.has(`chalk:${pile.x},${pile.y}`)) drawPickup(pile, "#e8e4d8");
  }
  if (floor.hammer && !floor.takenItems.has(`hammer:${floor.hammer.x},${floor.hammer.y}`)) {
    drawPickup(floor.hammer, "#b8c4e8");
  }

  if (!state.hasKey && !floor.gateOpen && isSeen(floor.key)) {
    const p = cellCentre(view, floor.key);
    const bob = Math.sin(nowMs * 0.006) * s * 0.06;
    ctx2.strokeStyle = "#ffcf4d";
    ctx2.lineWidth = Math.max(3, s * 0.11);
    ctx2.beginPath();
    ctx2.arc(p.x - s * 0.14, p.y - s * 0.12 + bob, s * 0.17, 0, Math.PI * 2);
    ctx2.stroke();
    ctx2.beginPath();
    ctx2.moveTo(p.x, p.y + bob);
    ctx2.lineTo(p.x + s * 0.34, p.y + s * 0.3 + bob);
    ctx2.moveTo(p.x + s * 0.2, p.y + s * 0.16 + bob);
    ctx2.lineTo(p.x + s * 0.34, p.y + s * 0.08 + bob);
    ctx2.stroke();
  }

  if (!floor.gateOpen && isSeen(floor.gate)) {
    const p = cellCentre(view, floor.gate);
    ctx2.fillStyle = "rgba(255, 122, 47, 0.2)";
    ctx2.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    ctx2.strokeStyle = "#ff8a5c";
    ctx2.lineWidth = Math.max(3, s * 0.1);
    for (let i = -1; i <= 1; i++) {
      ctx2.beginPath();
      ctx2.moveTo(p.x + i * s * 0.26, p.y - s * 0.42);
      ctx2.lineTo(p.x + i * s * 0.26, p.y + s * 0.42);
      ctx2.stroke();
    }
  }
  ctx2.restore();
}

// Item labels on dark pills, drawn over the lantern darkness and clamped
// inside the panel, so OIL / CHALK / HAMMER / +LIGHT never clip at an
// edge or hide under a wall.
function drawItemLabels(view) {
  const floor = state.floor;
  const s = view.cell;
  ctx.save();
  ctx.textAlign = "center";
  const itemLabel = (cell, text, colour) => {
    const p = cellCentre(view, cell);
    ctx.font = `bold ${Math.max(12, s * 0.38)}px Georgia, serif`;
    const w = ctx.measureText(text).width + 12;
    const cx = clampLabelX(view, p.x, w);
    const ly = p.y + s * 0.52;
    ctx.fillStyle = "rgba(8, 9, 32, 0.88)";
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, ly - s * 0.34, w, s * 0.46, 6);
    ctx.fill();
    ctx.fillStyle = colour;
    ctx.fillText(text, cx, ly);
  };
  for (const brazier of floor.braziers) {
    if (!isSeen(brazier)) continue;
    const lit = floor.litBraziers.has(`${brazier.x},${brazier.y}`);
    itemLabel(brazier, lit ? "LIT" : "+LIGHT", "#ffe3ae");
  }
  for (const oil of floor.oils) {
    if (isSeen(oil) && !floor.takenItems.has(`oil:${oil.x},${oil.y}`)) itemLabel(oil, "OIL", "#ffffff");
  }
  for (const pile of floor.chalkPiles) {
    if (isSeen(pile) && !floor.takenItems.has(`chalk:${pile.x},${pile.y}`)) itemLabel(pile, "CHALK", "#ffffff");
  }
  if (floor.hammer && isSeen(floor.hammer) &&
      !floor.takenItems.has(`hammer:${floor.hammer.x},${floor.hammer.y}`)) {
    itemLabel(floor.hammer, "HAMMER", "#ffffff");
  }
  ctx.restore();
}

function drawMazeFloor(nowMs) {
  const floor = state.floor;
  const view = mazeView();
  const panel = LAYOUT.mazePanel;
  ctx.save();
  ctx.fillStyle = "#1d204f";
  ctx.strokeStyle = "#4a50a3";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(panel.x, panel.y, panel.w, panel.h, 14);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(panel.x, panel.y, panel.w, panel.h, 14);
  ctx.clip();

  // Stone floor tiles: deep indigo everywhere, warmer and lighter where
  // explored, so the maze reads as a place and not a black void.
  for (let y = 0; y < floor.rows; y++) {
    for (let x = 0; x < floor.cols; x++) {
      const explored = floor.explored.has(cellIndex(floor, x, y));
      const shade = (x * 7 + y * 13 + floor.seedSalt) % 3;
      ctx.fillStyle = explored
        ? ["#3f3b73", "#47417e", "#3a366a"][shade]
        : ["#282c61", "#2d3169", "#252959"][shade];
      ctx.fillRect(view.ox + x * view.cell, view.oy + y * view.cell, view.cell + 1, view.cell + 1);
    }
  }

  // Thread: the gold line back along everywhere you have walked this floor.
  if (state.threadOn && state.pathHistory.length > 1) {
    ctx.strokeStyle = "rgba(255, 207, 77, 0.95)";
    ctx.lineWidth = Math.max(3.5, view.cell * 0.15);
    ctx.lineJoin = "round";
    ctx.beginPath();
    state.pathHistory.forEach((cell, i) => {
      const p = cellCentre(view, cell);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }

  // Chalk marks.
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(3.5, view.cell * 0.13);
  ctx.lineCap = "round";
  for (const mark of floor.chalkMarks) {
    const [mx, my] = mark.split(",").map(Number);
    const p = cellCentre(view, { x: mx, y: my });
    const r = view.cell * 0.3;
    ctx.beginPath();
    ctx.moveTo(p.x - r, p.y - r);
    ctx.lineTo(p.x + r, p.y + r);
    ctx.moveTo(p.x + r, p.y - r);
    ctx.lineTo(p.x - r, p.y + r);
    ctx.stroke();
  }

  drawItemGlyphs(ctx, view, nowMs);

  // Walls: thick indigo stone, cracked walls in rust with visible fractures.
  const wallPass = (colour, widthScale) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(3, view.cell * widthScale);
    ctx.lineCap = "round";
    for (let y = 0; y < floor.rows; y++) {
      for (let x = 0; x < floor.cols; x++) {
        const walls = floor.walls[cellIndex(floor, x, y)];
        const x0 = view.ox + x * view.cell;
        const y0 = view.oy + y * view.cell;
        const x1 = x0 + view.cell;
        const y1 = y0 + view.cell;
        ctx.beginPath();
        if (walls & 1) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
        if (walls & 4) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
        if (walls & 8) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
        if (walls & 2) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
        ctx.stroke();
      }
    }
  };
  wallPass("#454b9e", 0.36);
  wallPass("#a3abff", 0.23);

  const drawnCracks = new Set();
  for (const record of floor.cracked.values()) {
    const id = `${record.x},${record.y}-${record.nx},${record.ny}`;
    if (drawnCracks.has(id)) continue;
    drawnCracks.add(id);
    const a = cellCentre(view, record);
    const b = cellCentre(view, { x: record.nx, y: record.ny });
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (record.broken) {
      ctx.fillStyle = "#c97a4a";
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(mx + (i - 2) * view.cell * 0.13, my + ((i % 2) - 0.5) * view.cell * 0.2, view.cell * 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (isSeen(record) || isSeen({ x: record.nx, y: record.ny })) {
      const vertical = record.nx !== record.x;
      ctx.strokeStyle = "#ff8a5c";
      ctx.lineWidth = Math.max(3, view.cell * 0.13);
      ctx.beginPath();
      if (vertical) {
        ctx.moveTo(mx, my - view.cell * 0.5);
        ctx.lineTo(mx + view.cell * 0.12, my - view.cell * 0.16);
        ctx.lineTo(mx - view.cell * 0.12, my + view.cell * 0.16);
        ctx.lineTo(mx, my + view.cell * 0.5);
      } else {
        ctx.moveTo(mx - view.cell * 0.5, my);
        ctx.lineTo(mx - view.cell * 0.16, my + view.cell * 0.12);
        ctx.lineTo(mx + view.cell * 0.16, my - view.cell * 0.12);
        ctx.lineTo(mx + view.cell * 0.5, my);
      }
      ctx.stroke();
    }
  }

  drawLanternDarkness(ctx, state, view, nowMs);

  // Exit stair beacon, drawn over the darkness so it is always findable.
  const exitP = cellCentre(view, floor.exit);
  const pulse = 0.75 + Math.sin(nowMs * 0.005) * 0.25;
  const glow = ctx.createRadialGradient(exitP.x, exitP.y, 2, exitP.x, exitP.y, view.cell * 1.5);
  glow.addColorStop(0, `rgba(46, 230, 200, ${0.55 * pulse})`);
  glow.addColorStop(1, "rgba(46, 230, 200, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(exitP.x, exitP.y, view.cell * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2ee6c8";
  for (let i = 0; i < 3; i++) {
    const w = view.cell * (0.72 - i * 0.18);
    ctx.fillRect(exitP.x - w / 2, exitP.y + view.cell * 0.3 - i * view.cell * 0.24, w, view.cell * 0.15);
  }
  ctx.fillStyle = "#bafff2";
  ctx.font = `bold ${Math.max(13, view.cell * 0.42)}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.fillText("EXIT", exitP.x, exitP.y + view.cell * 0.72);

  // Entry stair marker.
  const startP = cellCentre(view, floor.start);
  ctx.fillStyle = "rgba(170, 176, 232, 0.85)";
  ctx.font = `bold ${Math.max(11, view.cell * 0.34)}px Georgia, serif`;
  ctx.fillText("ENTRY", startP.x, startP.y - view.cell * 0.58);

  // Gate and key labels over the darkness, on dark pills, so the two things
  // the player is hunting never hide in the gloom.
  const brightLabel = (cell, text, colour) => {
    const p = cellCentre(view, cell);
    ctx.font = `bold ${Math.max(14, view.cell * 0.44)}px Georgia, serif`;
    const w = ctx.measureText(text).width + 16;
    // Above the glyph normally, below it on the top row so it never clips.
    const top = cell.y === 0 ? p.y + view.cell * 0.42 : p.y - view.cell * 0.98;
    const cx = clampLabelX(view, p.x, w);
    ctx.fillStyle = "rgba(8, 9, 32, 0.88)";
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, top, w, view.cell * 0.54, 7);
    ctx.fill();
    ctx.fillStyle = colour;
    ctx.textAlign = "center";
    ctx.fillText(text, cx, top + view.cell * 0.4);
  };
  if (!floor.gateOpen && isSeen(floor.gate)) brightLabel(floor.gate, "GATE", "#ffb59a");
  if (!state.hasKey && !floor.gateOpen && isSeen(floor.key)) brightLabel(floor.key, "KEY", "#ffcf4d");
  drawItemLabels(view);

  // The Warden: tall, dark, red-eyed, big enough to threaten at a glance.
  if (state.warden && isSeen(state.warden)) {
    const p = cellCentre(view, state.warden);
    const s = view.cell;
    ctx.fillStyle = "#47164f";
    ctx.strokeStyle = "#ff4d6d";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s * 0.64);
    ctx.lineTo(p.x + s * 0.46, p.y + s * 0.52);
    ctx.lineTo(p.x - s * 0.46, p.y + s * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ff4d6d";
    ctx.beginPath();
    ctx.arc(p.x - s * 0.14, p.y - s * 0.26, Math.max(3.2, s * 0.095), 0, Math.PI * 2);
    ctx.arc(p.x + s * 0.14, p.y - s * 0.26, Math.max(3.2, s * 0.095), 0, Math.PI * 2);
    ctx.fill();
    // Label pill below the figure, clamped inside the panel.
    ctx.font = `bold ${Math.max(13, s * 0.4)}px Georgia, serif`;
    const w = ctx.measureText("WARDEN").width + 14;
    const top = p.y + s * 0.58;
    const cx = clampLabelX(view, p.x, w);
    ctx.fillStyle = "rgba(40, 6, 20, 0.9)";
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, top, w, s * 0.5, 7);
    ctx.fill();
    ctx.fillStyle = "#ff8fa5";
    ctx.fillText("WARDEN", cx, top + s * 0.37);
  }

  drawPlayerFigure(view, nowMs);

  // Particles over everything in the maze.
  for (const particle of state.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, particle.life));
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Danger toast pill inside the maze so it cannot be missed.
  if (state.toast && state.toastKind === "danger" && performance.now() < state.toastUntil) {
    ctx.font = "bold 25px Georgia, serif";
    const w = Math.min(panel.w - 40, ctx.measureText(state.toast).width + 44);
    ctx.fillStyle = "rgba(60, 8, 24, 0.92)";
    ctx.strokeStyle = "#ff4d6d";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(panel.x + (panel.w - w) / 2, panel.y + 14, w, 46, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffd7df";
    ctx.textAlign = "center";
    ctx.fillText(state.toast, panel.x + panel.w / 2, panel.y + 45, w - 24);
  }
  ctx.restore();
}

function drawPlayerFigure(view, nowMs) {
  const bumpAge = (nowMs - state.bumpAt) / 1000;
  let bumpX = 0;
  let bumpY = 0;
  if (bumpAge < 0.18 && state.bumpDirection) {
    const amount = Math.sin(bumpAge * Math.PI * 5) * view.cell * 0.09 * (1 - bumpAge / 0.18);
    bumpX = state.bumpDirection.dx * amount;
    bumpY = state.bumpDirection.dy * amount;
  }
  const px = view.ox + (state.renderX + 0.5) * view.cell + bumpX;
  const py = view.oy + (state.renderY + 0.5) * view.cell + bumpY;
  const s = view.cell;
  ctx.save();
  // Cloak: the hero figure, roughly a full cell wide so it reads at
  // thumbnail size inside its own lantern glow.
  ctx.fillStyle = "#25a38e";
  ctx.strokeStyle = "#d9fff7";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(px, py - s * 0.62);
  ctx.lineTo(px + s * 0.48, py + s * 0.54);
  ctx.lineTo(px - s * 0.48, py + s * 0.54);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Hooded head.
  ctx.fillStyle = "#f2c99a";
  ctx.strokeStyle = "#7a4a21";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py - s * 0.32, s * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Lantern held toward the facing direction: a big warm lamp with its own
  // halo, the brightest single object in the maze.
  const dir = DIRECTIONS.find((d) => d.name === state.facing);
  const lx = px + dir.dx * s * 0.56;
  const ly = py + dir.dy * s * 0.56 + s * 0.06;
  const flicker = 0.85 + Math.sin(nowMs * 0.02) * 0.15;
  const halo = ctx.createRadialGradient(lx, ly, 2, lx, ly, s * 0.85);
  halo.addColorStop(0, `rgba(255, 226, 160, ${0.75 * flicker})`);
  halo.addColorStop(0.5, "rgba(255, 176, 66, 0.35)");
  halo.addColorStop(1, "rgba(255, 140, 47, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(lx, ly, s * 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffb042";
  ctx.strokeStyle = "#fff3d6";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(lx - s * 0.2, ly - s * 0.25, s * 0.4, s * 0.5, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = `rgba(255, 248, 220, ${flicker})`;
  ctx.beginPath();
  ctx.arc(lx, ly, s * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#7a4a21";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(lx - s * 0.2, ly - s * 0.25);
  ctx.lineTo(lx + s * 0.2, ly - s * 0.25);
  ctx.moveTo(lx, ly - s * 0.25);
  ctx.lineTo(lx, ly - s * 0.38);
  ctx.stroke();
  // YOU label on a dark pill below the figure, clamped inside the panel.
  ctx.font = `bold ${Math.max(13, s * 0.4)}px Georgia, serif`;
  const w = ctx.measureText("YOU").width + 14;
  const top = py + s * 0.6;
  const cx = clampLabelX(view, px, w);
  ctx.fillStyle = "rgba(8, 9, 32, 0.9)";
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, top, w, s * 0.5, 7);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.fillText("YOU", cx, top + s * 0.37);
  ctx.restore();
}

function draw(nowMs) {
  ctx.fillStyle = "#0b0c26";
  ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.height);
  drawTopHud(ctx, state);
  drawMazeFloor(nowMs);
  drawSidePanel(ctx, state);
  drawExploredMinimap(ctx, state, LAYOUT.minimap);
  drawBottomBar(ctx, state);
  if (state.screen === "title") drawTitleScreen(ctx, state, nowMs);
  else if (state.screen === "win") drawWinScreen(ctx, state);
  else if (state.screen === "gameover") drawGameOverScreen(ctx, state);
}

// ---------- update loop ----------

let lastFrameAt = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - lastFrameAt) / 1000);
  lastFrameAt = nowMs;

  if (state.screen === "playing" && !state.frozen) {
    state.elapsed += dt;
    drainLightOverTime(state, dt);
    if (state.light <= 0) {
      state.screen = "gameover";
      playSound("lightDied");
    }
    state.stepCooldown -= dt;
    if (state.stepCooldown <= 0) {
      const held = [...state.heldDirections][0];
      if (held) {
        state.autoQueue = [];
        if (tryStep(held)) state.stepCooldown = 0.13;
        else state.stepCooldown = 0.2;
      } else if (state.autoQueue.length > 0) {
        const next = state.autoQueue.shift();
        if (tryStep(next)) state.stepCooldown = 0.12;
        else state.autoQueue = [];
      }
    }
    if (state.warden && state.screen === "playing") {
      state.wardenTimer += dt;
      if (state.wardenTimer >= WARDEN_STEP_SECONDS) {
        state.wardenTimer = 0;
        if (state.wardenStun > 0) state.wardenStun -= 1;
        else {
          wardenNextStep(state, state.wardenRandom);
          checkWardenCatch();
        }
      }
    }
  }

  // Smooth glide toward the logical cell: movement answers at once, the
  // figure catches up in a few frames.
  const glide = Math.min(1, dt * 11);
  state.renderX += (state.player.x - state.renderX) * glide;
  state.renderY += (state.player.y - state.renderY) * glide;
  state.flicker = Math.max(0, state.flicker - dt * 1.6);
  if (state.toast && performance.now() > state.toastUntil) state.toast = "";
  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 130 * dt;
    particle.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  draw(nowMs);
  requestAnimationFrame(frame);
}

// ---------- deterministic screenshot staging ----------
// ?shot=cover|warden|title|win drives the real game logic along real routes
// (key first, then gate, then exit) so every number on screen was earned by
// the same steps, light costs and pickups a player would meet.

let stagedStepCount = 0;
function stagedStep(direction) {
  // One staged step stands for about 0.45 seconds of real play (movement
  // plus map-checking): the clock, the lantern burn and the Warden all
  // advance with it, so staged numbers match a real run's numbers.
  state.elapsed += 0.45;
  drainLightOverTime(state, 0.45);
  const moved = tryStep(direction);
  stagedStepCount += 1;
  if (moved && state.screen === "playing" && state.warden && stagedStepCount % 6 === 0) {
    if (state.wardenStun > 0) state.wardenStun -= 1;
    else {
      wardenNextStep(state, state.wardenRandom);
      checkWardenCatch();
    }
  }
  return moved;
}

// A genuine wrong turn: walk into the nearest rewardless dead end and back,
// paying the same light a player would pay for the mistake.
function stagedDeadEndDetour() {
  const floor = state.floor;
  let best = null;
  for (let y = 0; y < floor.rows; y++) {
    for (let x = 0; x < floor.cols; x++) {
      const cell = { x, y };
      if (!isDeadEnd(floor, x, y) || cellHasReward(cell) || sameCell(cell, floor.start)) continue;
      if (floor.visitedDeadEnds.has(`${x},${y}`)) continue;
      const path = findPath(floor, state.player, cell, { hasKey: state.hasKey });
      if (path && path.length >= 2 && path.length <= 40 && (!best || path.length < best.length)) best = path;
    }
  }
  if (!best) return;
  const junction = { ...state.player };
  stagedWalk(best);
  stagedWalk(findPath(state.floor, state.player, junction, { hasKey: state.hasKey }));
}

// Walk a staged route step by step, re-routing each step. Meeting the
// Warden head-on uses the same brush-past rule a player would pay for.
// With chalkEvery set, the staged player drops real chalk marks along the
// way through the same tool a player uses, consuming real chalk.
function stagedWalk(path, stopShortBy = 0, options = {}) {
  if (!path || path.length === 0) return;
  const target = path[Math.max(0, path.length - 1 - stopShortBy)];
  let guard = 0;
  let sinceChalk = options.chalkEvery ? Math.floor(options.chalkEvery / 2) : 0;
  while (state.screen === "playing" && !sameCell(state.player, target) && guard < 500) {
    guard += 1;
    const route = findPath(state.floor, state.player, target, { hasKey: state.hasKey });
    if (!route || route.length < 2) break;
    if (!stagedStep(directionBetween(state.player, route[1]))) break;
    if (options.chalkEvery) {
      sinceChalk += 1;
      if (sinceChalk >= options.chalkEvery && state.chalk > 0 &&
          !state.floor.chalkMarks.has(`${state.player.x},${state.player.y}`)) {
        useChalkTool();
        sinceChalk = 0;
      }
    }
  }
  state.renderX = state.player.x;
  state.renderY = state.player.y;
}

function stagedRefillIfLow(below = 48) {
  if (state.light >= below) return;
  const floor = state.floor;
  const targets = [
    ...floor.braziers.filter((c) => !floor.litBraziers.has(`${c.x},${c.y}`)),
    ...floor.oils.filter((c) => !floor.takenItems.has(`oil:${c.x},${c.y}`)),
  ];
  let best = null;
  for (const target of targets) {
    const path = findPath(floor, state.player, target, { hasKey: state.hasKey });
    if (path && (!best || path.length < best.length)) best = path;
  }
  if (best) stagedWalk(best);
}

// Genuinely break a cracked wall: fetch the hammer if needed, walk to the
// nearest reachable cracked wall, face it (a real bump), and swing. The
// light cost, the noise and the Warden's reaction are the game's own.
function stagedBreakCrackedWall() {
  if (state.screen !== "playing") return null;
  if (!state.hasHammer && state.floor.hammer) {
    stagedWalk(findPath(state.floor, state.player, state.floor.hammer, { hasKey: state.hasKey }));
  }
  if (!state.hasHammer) return null;
  let best = null;
  const seen = new Set();
  for (const record of state.floor.cracked.values()) {
    const id = `${record.x},${record.y}-${record.nx},${record.ny}`;
    if (seen.has(id) || record.broken) continue;
    seen.add(id);
    for (const side of [{ x: record.x, y: record.y }, { x: record.nx, y: record.ny }]) {
      const path = findPath(state.floor, state.player, side, { hasKey: state.hasKey });
      const crossesExit = path && path.some((cell) => sameCell(cell, state.floor.exit));
      if (path && !crossesExit && (!best || path.length < best.path.length)) {
        const other = side.x === record.x && side.y === record.y
          ? { x: record.nx, y: record.ny }
          : { x: record.x, y: record.y };
        best = { path, side, other };
      }
    }
  }
  if (!best) return null;
  stagedWalk(best.path);
  if (!sameCell(state.player, best.side)) return null;
  tryStep(directionBetween(best.side, best.other));
  const before = state.wallsBroken;
  useHammerTool();
  return state.wallsBroken > before ? best : null;
}

// Walk the corridors toward where the Warden is hunting, one real step at
// a time (it keeps moving on its own timer), stopping a few corridor steps
// short: the moment a player rounds a corner and finds it in the glow.
function stagedApproachWarden(targetDistance = 3, maxSteps = 90) {
  let steps = 0;
  while (state.screen === "playing" && state.warden && steps < maxSteps &&
         wardenDistanceToPlayer(state) > targetDistance) {
    const route = findPath(state.floor, state.player, state.warden, { hasKey: state.hasKey });
    if (!route || route.length < 2) break;
    if (!stagedStep(directionBetween(state.player, route[1]))) break;
    steps += 1;
    if (sameCell(state.player, state.floor.start) && steps > 1) break;
  }
  state.renderX = state.player.x;
  state.renderY = state.player.y;
  return steps;
}

// Wait in place while the Warden hunts: the clock runs, the lantern burns
// and the Warden steps on its own timer, exactly as in live play, until it
// is inside the lantern glow (close, but not a catch).
function stagedWaitForWarden(maxWaits = 12) {
  let waits = 0;
  const euclid = () => Math.hypot(state.warden.x - state.player.x, state.warden.y - state.player.y);
  while (state.screen === "playing" && state.warden && waits < maxWaits &&
         euclid() > 3.2 && wardenDistanceToPlayer(state) > 2) {
    waits += 1;
    state.elapsed += WARDEN_STEP_SECONDS;
    drainLightOverTime(state, WARDEN_STEP_SECONDS);
    if (state.wardenStun > 0) state.wardenStun -= 1;
    else {
      wardenNextStep(state, state.wardenRandom);
      if (checkWardenCatch()) break;
    }
    if (state.light <= 0) state.screen = "gameover";
  }
  state.renderX = state.player.x;
  state.renderY = state.player.y;
  return waits;
}

// Wrong turns until the lantern is honestly in the target band: each detour
// pays the real dead-end cost plus the walk there and back.
function stagedDetourUntilLightAtMost(ceiling, maxDetours = 5) {
  let detours = 0;
  while (state.screen === "playing" && state.light > ceiling && detours < maxDetours) {
    const before = state.deadEnds;
    stagedDeadEndDetour();
    detours += 1;
    if (state.deadEnds === before) break;
  }
  return detours;
}

function stagedSolveFloor(options = {}) {
  const { detours = 0, refillBelow = 48, breakWall = false } = options;
  const floorNumber = state.floor.number;
  let guard = 0;
  let detoured = false;
  let brokeWall = false;
  while (state.screen === "playing" && state.floor.number === floorNumber && guard < 16) {
    guard += 1;
    if (!detoured) {
      detoured = true;
      for (let i = 0; i < detours; i++) stagedDeadEndDetour();
    }
    stagedRefillIfLow(refillBelow);
    if (!state.hasKey && !state.floor.gateOpen) {
      stagedWalk(findPath(state.floor, state.player, state.floor.key, { hasKey: false }));
    }
    if (breakWall && !brokeWall && state.floor.number === floorNumber) {
      brokeWall = true;
      stagedBreakCrackedWall();
    }
    stagedRefillIfLow(refillBelow);
    if (state.floor.number !== floorNumber) break;
    stagedWalk(findPath(state.floor, state.player, state.floor.exit, { hasKey: true }));
  }
}

// Each screenshot is a named descent played through the real logic: the
// cover and Warden shots are two moments of the fourth descent (floor 7
// with the gate still locked, then floor 8 before the key), the win is
// the sixth descent taken all the way down.
function stagedStartRun(descent) {
  state.runCount = descent - 1;
  startRun();
}

function stageShot(kind) {
  state.frozen = true;
  if (kind === "title") {
    // A fresh run behind the title: floor 1, full light, starting chalk.
    stagedStartRun(2);
    state.screen = "title";
    state.toast = "";
    return;
  }
  if (kind === "cover") {
    stagedStartRun(4);
    // Descend to floor 7 the honest way, wrong turns included.
    while (state.screen === "playing" && state.floor.number < 7) {
      stagedSolveFloor({
        detours: [2, 5].includes(state.floor.number) ? 1 : 0,
        refillBelow: 58,
      });
    }
    // Floor 7: top up at a brazier, chalk dropped along the key run, stop
    // short of the still-locked gate with the thread out, wrong turns
    // until the light is honestly threatened, then round the corner into
    // the Warden inside the lantern glow.
    stagedRefillIfLow(70);
    stagedWalk(
      findPath(state.floor, state.player, state.floor.key, { hasKey: false }),
      0,
      { chalkEvery: 24 },
    );
    stagedRefillIfLow(70);
    stagedWalk(
      findPath(state.floor, state.player, state.floor.gate, { hasKey: true }),
      3,
      { chalkEvery: 24 },
    );
    useThreadTool();
    stagedDetourUntilLightAtMost(66, 3);
    stagedApproachWarden(5);
    stagedWaitForWarden();
    state.toast = "";
    state.renderX = state.player.x;
    state.renderY = state.player.y;
  } else if (kind === "warden") {
    stagedStartRun(4);
    while (state.screen === "playing" && state.floor.number < 8) {
      stagedSolveFloor({
        detours: [1, 2, 3, 5].includes(state.floor.number) ? 1 : 0,
        refillBelow: 40,
      });
    }
    // Floor 8, key not yet taken: wrong turns until the light is low,
    // chalk spent marking junctions, thread still saved. Stop short of
    // the key, break through a cracked wall with the hammer, and meet
    // the Warden in the glow on the other side.
    stagedDetourUntilLightAtMost(58, 5);
    const toKey = findPath(state.floor, state.player, state.floor.key, { hasKey: false });
    if (toKey) {
      stagedWalk(toKey, 4, { chalkEvery: 13 });
    }
    stagedBreakCrackedWall();
    stagedApproachWarden(3);
    stagedWaitForWarden();
    setToast("THE WARDEN IS CLOSE — caught costs light -18%.", "danger", 999);
    state.renderX = state.player.x;
    state.renderY = state.player.y;
  } else if (kind === "win") {
    stagedStartRun(6);
    // The full descent, with a real wrong turn and two genuine hammer
    // breaks through cracked walls (floor 3 before the Warden walks, and
    // floor 9 where the noise draws it in).
    while (state.screen === "playing" && state.floor.number < 12) {
      stagedSolveFloor({
        detours: state.floor.number === 5 ? 1 : 0,
        refillBelow: 34,
        breakWall: [3, 9].includes(state.floor.number),
      });
    }
    stagedDetourUntilLightAtMost(80, 5);
    stagedWalk(findPath(state.floor, state.player, state.floor.key, { hasKey: false }));
    stagedWalk(findPath(state.floor, state.player, state.floor.exit, { hasKey: true }));
    state.toast = "";
  }
  state.particles = [];
}

// Boot: the title over the fresh floor 1 the first descent will start on
// (full light, starting chalk, nothing explored beyond the entry stair),
// or a staged screenshot scene.
state.runCount = 1;
state.runSeed = 20261212 + 101;
setupFloor(1);
state.screen = "title";
state.toast = "";
const shotKind = new URLSearchParams(window.location.search).get("shot");
if (shotKind) stageShot(shotKind);
window.__lanternfall = { state, tryStep, startRun, setupFloor };
requestAnimationFrame(frame);
