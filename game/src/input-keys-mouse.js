// input-keys-mouse.js — keyboard (arrows/WASD + tool keys) and mouse
// (click an explored cell to walk there, click the tool buttons).

export const KEY_DIRECTIONS = {
  ArrowUp: "north",
  KeyW: "north",
  ArrowDown: "south",
  KeyS: "south",
  ArrowLeft: "west",
  KeyA: "west",
  ArrowRight: "east",
  KeyD: "east",
};

export function directionForKey(code) {
  return KEY_DIRECTIONS[code] ?? null;
}

// Wire DOM input to game handlers. Held movement keys repeat through the
// handlers.heldDirections set, which the main loop polls each frame.
export function attachInput(canvas, handlers) {
  const heldDirections = new Set();
  handlers.heldDirections = heldDirections;

  window.addEventListener("keydown", (event) => {
    const direction = directionForKey(event.code);
    if (direction) {
      event.preventDefault();
      if (!heldDirections.has(direction)) handlers.onDirectionPressed(direction);
      heldDirections.add(direction);
      return;
    }
    if (["Space", "Enter"].includes(event.code)) {
      event.preventDefault();
      handlers.onConfirm();
    } else if (event.code === "KeyC") handlers.onChalk();
    else if (event.code === "KeyT") handlers.onThread();
    else if (event.code === "KeyH" || event.code === "KeyF") handlers.onHammer();
    else if (event.code === "KeyR") handlers.onRestartFloor();
    else if (event.code === "KeyM") handlers.onToggleSound();
  });

  window.addEventListener("keyup", (event) => {
    const direction = directionForKey(event.code);
    if (direction) heldDirections.delete(direction);
  });

  canvas.addEventListener("pointerdown", (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    handlers.onCanvasClick(x, y);
  });

  return heldDirections;
}

export function pointInRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}
