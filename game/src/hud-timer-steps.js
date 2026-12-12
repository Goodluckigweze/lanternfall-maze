// hud-timer-steps.js — the counted run, always on screen: floor, time, steps,
// light with a percentage, key, tools, explored map percent, and the objective.

import { lightBandName } from "./lantern-light.js";
import { exploredPercent } from "./minimap-explored.js";
import { floorThemeName } from "./maze-generator.js";

export const LAYOUT = {
  width: 1280,
  height: 720,
  topBar: { x: 0, y: 0, w: 1280, h: 104 },
  mazePanel: { x: 24, y: 118, w: 824, h: 512 },
  sidePanel: { x: 864, y: 118, w: 392, h: 512 },
  minimap: { x: 884, y: 162, w: 352, h: 248 },
  bottomBar: { x: 24, y: 644, w: 1232, h: 60 },
};

export const TOOL_BUTTONS = [
  { id: "chalk", label: "C  CHALK MARK", x: 884, y: 512, w: 172, h: 40 },
  { id: "thread", label: "T  THREAD BACK", x: 1064, y: 512, w: 172, h: 40 },
  { id: "hammer", label: "H  BREAK WALL", x: 884, y: 560, w: 172, h: 40 },
  { id: "restart", label: "R  RESTART FLOOR", x: 1064, y: 560, w: 172, h: 40 },
];

export function formatTime(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function objectiveLine(state) {
  if (state.screen === "title") return "Press ENTER or click START THE DESCENT.";
  if (state.screen === "win") return "You reached the dawn. Press ENTER to descend again.";
  if (state.screen === "gameover") return "The lantern died. Press ENTER to try the descent again.";
  if (!state.hasKey && !state.floor.gateOpen) return "Find the BRASS KEY, then unlock the orange gate.";
  if (!state.floor.gateOpen) return "Key in hand: unlock the orange GATE.";
  return "Gate open: reach the teal EXIT STAIR before the light dies.";
}

function statChip(ctx, x, y, w, label, value, accent) {
  ctx.save();
  ctx.fillStyle = "#171a42";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 58, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#aab0e8";
  ctx.font = "bold 15px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(label, x + w / 2, y + 21);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 27px Georgia, serif";
  ctx.fillText(value, x + w / 2, y + 50);
  ctx.restore();
}

// Top bar: the title and its mechanic at the largest size on the gameplay
// screen, with the counted HUD chips beside it.
export function drawTopHud(ctx, state) {
  ctx.save();
  ctx.fillStyle = "#0d0f30";
  ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.topBar.h);
  ctx.fillStyle = "#ffb042";
  ctx.fillRect(0, LAYOUT.topBar.h - 3, LAYOUT.width, 3);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffd682";
  ctx.font = "bold 47px Georgia, serif";
  ctx.fillText("LANTERNFALL", 26, 52);
  ctx.fillStyle = "#f4f1e6";
  ctx.font = "bold 21px Georgia, serif";
  ctx.fillText("12 floors down — every wrong turn eats your light", 28, 84);

  statChip(ctx, 560, 22, 118, "FLOOR", `${state.floor.number}/12`, "#ffb042");
  statChip(ctx, 688, 22, 118, "TIME", formatTime(state.elapsed), "#8fd8ff");
  statChip(ctx, 816, 22, 118, "STEPS", String(state.steps), "#c9a45c");

  // Light bar with percentage: the resource the whole game is about.
  const barX = 946;
  const barW = 306;
  ctx.fillStyle = "#171a42";
  ctx.strokeStyle = state.light > 25 ? "#ffb042" : "#ff4d6d";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(barX, 22, barW, 58, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#aab0e8";
  ctx.font = "bold 15px Georgia, serif";
  ctx.textAlign = "left";
  ctx.fillText(`LIGHT ${lightBandName(state.light)}`, barX + 12, 43);
  ctx.textAlign = "right";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px Georgia, serif";
  ctx.fillText(`${Math.ceil(state.light)}%`, barX + barW - 12, 45);
  ctx.fillStyle = "#2a2e63";
  ctx.beginPath();
  ctx.roundRect(barX + 12, 54, barW - 24, 15, 7);
  ctx.fill();
  const fillW = Math.max(0, (barW - 24) * (state.light / 100));
  const gradient = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  gradient.addColorStop(0, "#ff7a2f");
  gradient.addColorStop(1, "#ffd682");
  ctx.fillStyle = state.light > 25 ? gradient : "#ff4d6d";
  if (fillW > 4) {
    ctx.beginPath();
    ctx.roundRect(barX + 12, 54, fillW, 15, 7);
    ctx.fill();
  }
  ctx.restore();
}

// Right column under the minimap: what you carry, what this floor is, and the
// clickable tool buttons (the same actions as the C / T / H / R keys).
export function drawSidePanel(ctx, state) {
  const panel = LAYOUT.sidePanel;
  ctx.save();
  ctx.fillStyle = "#111336";
  ctx.strokeStyle = "#3a3f7d";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(panel.x, panel.y, panel.w, panel.h, 14);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#ffd682";
  ctx.font = "bold 24px Georgia, serif";
  ctx.fillText(`MAP — ${exploredPercent(state)}% EXPLORED`, 884, 148);

  let carryY = 438;
  if (state.warden) {
    ctx.fillStyle = "#ff8fa5";
    ctx.font = "bold 20px Georgia, serif";
    ctx.fillText("THE WARDEN WALKS THIS FLOOR", 884, carryY);
    carryY += 28;
  }
  ctx.font = "bold 21px Georgia, serif";
  ctx.fillStyle = "#f4f1e6";
  ctx.fillText(state.hasKey ? "KEY: BRASS KEY HELD" : "KEY: not found yet", 884, carryY);
  ctx.fillStyle = state.hasKey ? "#ffcf4d" : "#aab0e8";
  ctx.fillRect(884, carryY + 8, state.hasKey ? 300 : 120, 4);
  ctx.fillStyle = "#f4f1e6";
  ctx.font = "bold 17px Georgia, serif";
  ctx.fillText(
    `CHALK ${state.chalk}  THREAD ${state.threadOn ? "OUT" : state.floor.threadUsed ? "SPENT" : "READY"}  HAMMER ${state.hasHammer ? "HELD" : "NONE"}`,
    884,
    carryY + 36,
  );
  if (!state.warden) {
    ctx.fillStyle = "#aab0e8";
    ctx.font = "italic 18px Georgia, serif";
    ctx.fillText(`Floor ${state.floor.number}: ${floorThemeName(state.floor.number)}`, 884, carryY + 62);
  }

  for (const button of TOOL_BUTTONS) {
    const disabled =
      (button.id === "chalk" && state.chalk <= 0) ||
      (button.id === "thread" && (state.threadOn || state.floor.threadUsed)) ||
      (button.id === "hammer" && !state.hasHammer);
    ctx.fillStyle = disabled ? "#1b1e45" : "#262a66";
    ctx.strokeStyle = disabled ? "#34386e" : "#ffb042";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(button.x, button.y, button.w, button.h, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = disabled ? "#6d73b8" : "#ffffff";
    ctx.font = "bold 17px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(button.label, button.x + button.w / 2, button.y + 26);
    ctx.textAlign = "left";
  }
  ctx.restore();
}

export function drawBottomBar(ctx, state) {
  const bar = LAYOUT.bottomBar;
  ctx.save();
  ctx.fillStyle = "#0d0f30";
  ctx.strokeStyle = "#3a3f7d";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bar.x, bar.y, bar.w, bar.h, 12);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.fillStyle = state.toastKind === "danger" ? "#ff8fa5" : "#2ee6c8";
  ctx.font = "bold 23px Georgia, serif";
  ctx.fillText(state.toast || objectiveLine(state), bar.x + 18, bar.y + 27);
  ctx.fillStyle = "#aab0e8";
  ctx.font = "18px Georgia, serif";
  ctx.fillText(
    "Arrows / WASD move · click an explored cell to walk there · C chalk · T thread · H break cracked wall · R restart floor · M sound",
    bar.x + 18,
    bar.y + 51,
  );
  ctx.restore();
}
