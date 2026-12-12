// screens-title-win.js — title, win and game-over screens. The title carries
// the mechanic and the counted depth at the largest sizes in the game.

import { formatTime } from "./hud-timer-steps.js";

export const START_BUTTON = { x: 440, y: 556, w: 400, h: 72 };
export const AGAIN_BUTTON = { x: 440, y: 566, w: 400, h: 72 };

function bigButton(ctx, rect, label) {
  ctx.save();
  const gradient = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h);
  gradient.addColorStop(0, "#ffb042");
  gradient.addColorStop(1, "#ff7a2f");
  ctx.fillStyle = gradient;
  ctx.strokeStyle = "#ffe3ae";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#2a1503";
  ctx.font = "bold 32px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + 47);
  ctx.restore();
}

function depthChip(ctx, x, big, small, accent) {
  ctx.save();
  ctx.fillStyle = "rgba(17, 19, 54, 0.92)";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(x, 330, 300, 104, 16);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 46px Georgia, serif";
  ctx.fillText(big, x + 150, 382);
  ctx.fillStyle = "#aab0e8";
  ctx.font = "bold 19px Georgia, serif";
  ctx.fillText(small, x + 150, 414);
  ctx.restore();
}

export function drawTitleScreen(ctx, state, nowMs) {
  ctx.save();
  // Near-opaque: the title is its own screen, no ghost HUD behind it.
  ctx.fillStyle = "rgba(6, 7, 28, 0.94)";
  ctx.fillRect(0, 0, 1280, 720);
  const glow = ctx.createRadialGradient(640, 210, 40, 640, 210, 520);
  glow.addColorStop(0, "rgba(255, 176, 66, 0.34)");
  glow.addColorStop(1, "rgba(255, 176, 66, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1280, 720);

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd682";
  ctx.font = "bold 104px Georgia, serif";
  ctx.fillText("LANTERNFALL", 640, 168);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 38px Georgia, serif";
  ctx.fillText("12 floors down — every wrong turn eats your light", 640, 224);
  ctx.fillStyle = "#2ee6c8";
  ctx.font = "bold 27px Georgia, serif";
  ctx.fillText("Find each brass key. Unlock the gate. Reach the teal exit stair before the lantern dies.", 640, 272);

  depthChip(ctx, 150, "12 FLOORS", "DEEPER, DARKER, WIDER", "#ffb042");
  depthChip(ctx, 490, "3 TOOLS", "CHALK · THREAD · HAMMER", "#8fd8ff");
  depthChip(ctx, 830, "1 WARDEN", "IT HUNTS FROM FLOOR 4", "#ff4d6d");

  ctx.fillStyle = "#f4f1e6";
  ctx.font = "bold 25px Georgia, serif";
  ctx.fillText("Dead end = light -6%   ·   Brazier = light +26%   ·   Cracked wall + hammer = shortcut", 640, 486);
  ctx.fillStyle = "#aab0e8";
  ctx.font = "22px Georgia, serif";
  ctx.fillText("Arrows / WASD move · click explored cells to walk · C chalk · T thread · H hammer · R restart floor", 640, 524);

  const pulse = 1 + Math.sin(nowMs * 0.004) * 0.015;
  ctx.translate(640, START_BUTTON.y + START_BUTTON.h / 2);
  ctx.scale(pulse, pulse);
  ctx.translate(-640, -(START_BUTTON.y + START_BUTTON.h / 2));
  bigButton(ctx, START_BUTTON, "START THE DESCENT");
  ctx.restore();
}

export function gradeForRun(state) {
  // Generous, genuinely reachable bands: a steady first descent lands B,
  // a clean fast one A, and S asks for speed with few wrong turns.
  const score = state.elapsed + state.deadEnds * 25 - state.light * 0.5;
  if (score < 540) return "S";
  if (score < 680) return "A";
  if (score < 900) return "B";
  return "C";
}

function statLine(ctx, y, label, value) {
  ctx.textAlign = "left";
  ctx.fillStyle = "#aab0e8";
  ctx.font = "bold 28px Georgia, serif";
  ctx.fillText(label, 430, y);
  ctx.textAlign = "right";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 34px Georgia, serif";
  ctx.fillText(value, 850, y);
}

export function drawWinScreen(ctx, state) {
  ctx.save();
  ctx.fillStyle = "rgba(6, 24, 30, 0.94)";
  ctx.fillRect(0, 0, 1280, 720);
  const glow = ctx.createRadialGradient(640, 190, 30, 640, 190, 560);
  glow.addColorStop(0, "rgba(46, 230, 200, 0.36)");
  glow.addColorStop(1, "rgba(46, 230, 200, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = "center";
  ctx.fillStyle = "#bafff2";
  ctx.font = "bold 84px Georgia, serif";
  ctx.fillText("YOU REACHED THE DAWN", 640, 150);
  ctx.fillStyle = "#ffd682";
  ctx.font = "bold 34px Georgia, serif";
  ctx.fillText("12 floors down, lantern still burning", 640, 202);

  ctx.fillStyle = "#111336";
  ctx.strokeStyle = "#2ee6c8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(390, 236, 500, 300, 18);
  ctx.fill();
  ctx.stroke();
  statLine(ctx, 292, "TOTAL TIME", formatTime(state.elapsed));
  statLine(ctx, 346, "TOTAL STEPS", String(state.steps));
  statLine(ctx, 400, "DEAD ENDS", String(state.deadEnds));
  statLine(ctx, 454, "WALLS BROKEN", String(state.wallsBroken));
  statLine(ctx, 508, "LIGHT LEFT", `${Math.ceil(state.light)}%`);

  ctx.fillStyle = "#ffb042";
  ctx.beginPath();
  ctx.arc(1010, 386, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a1503";
  ctx.textAlign = "center";
  ctx.font = "bold 26px Georgia, serif";
  ctx.fillText("GRADE", 1010, 352);
  ctx.font = "bold 104px Georgia, serif";
  ctx.fillText(gradeForRun(state), 1010, 448);

  bigButton(ctx, AGAIN_BUTTON, "DESCEND AGAIN");
  ctx.restore();
}

export function drawGameOverScreen(ctx, state) {
  ctx.save();
  ctx.fillStyle = "rgba(10, 4, 18, 0.94)";
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ff8fa5";
  ctx.font = "bold 88px Georgia, serif";
  ctx.fillText("THE LANTERN DIED", 640, 210);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 34px Georgia, serif";
  ctx.fillText(`Floor ${state.floor.number} of 12 claimed the light`, 640, 272);
  ctx.fillStyle = "#aab0e8";
  ctx.font = "26px Georgia, serif";
  ctx.fillText(
    `${formatTime(state.elapsed)} survived · ${state.steps} steps · ${state.deadEnds} dead ends ate the flame`,
    640,
    336,
  );
  ctx.fillText("Chalk the junctions. Thread back early. Braziers are worth the detour.", 640, 392);
  bigButton(ctx, AGAIN_BUTTON, "LIGHT IT AGAIN");
  ctx.restore();
}
