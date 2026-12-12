// maze-generator.js — seeded floors: every one of the 12 floors is generated
// deterministically from the run seed, so a floor is the same maze every visit.

export const DIRECTIONS = [
  { name: "north", dx: 0, dy: -1, bit: 1, opposite: 4 },
  { name: "east", dx: 1, dy: 0, bit: 2, opposite: 8 },
  { name: "south", dx: 0, dy: 1, bit: 4, opposite: 1 },
  { name: "west", dx: -1, dy: 0, bit: 8, opposite: 2 },
];

export function makeSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export function cellIndex(floor, x, y) {
  return y * floor.cols + x;
}

export function sameCell(a, b) {
  return a && b && a.x === b.x && a.y === b.y;
}

export function crackedKey(x, y, dirName) {
  return `${x},${y},${dirName}`;
}

function oppositeName(name) {
  return { north: "south", south: "north", east: "west", west: "east" }[name];
}

// Open neighbours of a cell: carved passages plus cracked walls already broken.
// The locked gate cell is only enterable when options.hasKey is true.
export function openNeighbours(floor, x, y, options = {}) {
  const result = [];
  const walls = floor.walls[cellIndex(floor, x, y)];
  for (const dir of DIRECTIONS) {
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= floor.cols || ny >= floor.rows) continue;
    const carved = (walls & dir.bit) === 0;
    const crack = floor.cracked.get(crackedKey(x, y, dir.name));
    const brokenThrough = crack && crack.broken;
    if (!carved && !brokenThrough) continue;
    if (sameCell({ x: nx, y: ny }, floor.gate) && !options.hasKey && !floor.gateOpen) continue;
    result.push({ x: nx, y: ny, dir });
  }
  return result;
}

export function passageCount(floor, x, y) {
  return openNeighbours(floor, x, y, { hasKey: true }).length;
}

export function isDeadEnd(floor, x, y) {
  return passageCount(floor, x, y) === 1;
}

// Breadth-first route between two cells. Returns the cell list including both
// ends, or null when the locked gate (or solid stone) bars the way.
export function findPath(floor, from, to, options = {}) {
  if (sameCell(from, to)) return [{ x: from.x, y: from.y }];
  const cameFrom = new Map();
  const queue = [{ x: from.x, y: from.y }];
  cameFrom.set(cellIndex(floor, from.x, from.y), null);
  while (queue.length > 0) {
    const cell = queue.shift();
    for (const next of openNeighbours(floor, cell.x, cell.y, options)) {
      const key = cellIndex(floor, next.x, next.y);
      if (cameFrom.has(key)) continue;
      cameFrom.set(key, cell);
      if (sameCell(next, to)) {
        const path = [{ x: to.x, y: to.y }];
        let cursor = cell;
        while (cursor) {
          path.unshift({ x: cursor.x, y: cursor.y });
          cursor = cameFrom.get(cellIndex(floor, cursor.x, cursor.y));
        }
        return path;
      }
      queue.push({ x: next.x, y: next.y });
    }
  }
  return null;
}

export function distanceMap(floor, from, options = {}) {
  const distances = new Map();
  const queue = [{ x: from.x, y: from.y }];
  distances.set(cellIndex(floor, from.x, from.y), 0);
  while (queue.length > 0) {
    const cell = queue.shift();
    const d = distances.get(cellIndex(floor, cell.x, cell.y));
    for (const next of openNeighbours(floor, cell.x, cell.y, options)) {
      const key = cellIndex(floor, next.x, next.y);
      if (distances.has(key)) continue;
      distances.set(key, d + 1);
      queue.push({ x: next.x, y: next.y });
    }
  }
  return distances;
}

function carveMaze(cols, rows, random) {
  const walls = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: 0, y: rows - 1 }];
  visited[(rows - 1) * cols] = 1;
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const options = DIRECTIONS.filter((dir) => {
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited[ny * cols + nx];
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(random() * options.length)];
    const nx = cell.x + dir.dx;
    const ny = cell.y + dir.dy;
    walls[cell.y * cols + cell.x] &= ~dir.bit;
    walls[ny * cols + nx] &= ~dir.opposite;
    visited[ny * cols + nx] = 1;
    stack.push({ x: nx, y: ny });
  }
  return walls;
}

function pickSpreadCells(floor, candidates, count, taken) {
  const picks = [];
  const pool = candidates.filter((c) => !taken.has(cellIndex(floor, c.x, c.y)));
  while (picks.length < count && pool.length > 0) {
    let best = null;
    let bestScore = -1;
    for (const cell of pool) {
      let nearest = 999;
      for (const other of [...picks, floor.start]) {
        nearest = Math.min(nearest, Math.abs(cell.x - other.x) + Math.abs(cell.y - other.y));
      }
      const score = nearest * 10 + cell.rank;
      if (score > bestScore) {
        bestScore = score;
        best = cell;
      }
    }
    picks.push({ x: best.x, y: best.y });
    taken.add(cellIndex(floor, best.x, best.y));
    pool.splice(pool.indexOf(best), 1);
  }
  return picks;
}

// One floor of the descent. Later floors are wider, taller, darker (handled by
// the lantern), carry more cracked shortcuts, and from floor 4 the Warden walks.
export function generateFloor(floorNumber, runSeed) {
  const random = makeSeededRandom(runSeed * 7919 + floorNumber * 104729 + 17);
  const cols = Math.min(25, 14 + floorNumber);
  const rows = Math.min(15, 9 + Math.ceil(floorNumber / 2));
  const floor = {
    number: floorNumber,
    cols,
    rows,
    walls: carveMaze(cols, rows, random),
    start: { x: 0, y: rows - 1 },
    exit: { x: cols - 1, y: 0 },
    gate: null,
    gateOpen: false,
    key: null,
    braziers: [],
    oils: [],
    chalkPiles: [],
    hammer: null,
    cracked: new Map(),
    explored: new Set(),
    chalkMarks: new Set(),
    visitedDeadEnds: new Set(),
    takenItems: new Set(),
    litBraziers: new Set(),
    threadUsed: false,
    seedSalt: Math.floor(random() * 100000),
  };

  // The brass gate sits on the one true route, about three quarters along it,
  // so the key hunt always matters and the exit is never a free walk.
  const solution = findPath(floor, floor.start, floor.exit, { hasKey: true });
  const gateAt = Math.max(2, Math.min(solution.length - 2, Math.floor(solution.length * 0.76)));
  floor.gate = { ...solution[gateAt] };

  const fromStart = distanceMap(floor, floor.start, { hasKey: false });
  const deadEnds = [];
  const allCells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const cell = { x, y, rank: fromStart.get(cellIndex(floor, x, y)) ?? -1 };
      allCells.push(cell);
      if (isDeadEnd(floor, x, y) && cell.rank > 3) deadEnds.push(cell);
    }
  }
  const reachable = allCells.filter((c) => c.rank >= 0 && !sameCell(c, floor.start));
  const reachableDeadEnds = deadEnds.filter((c) => c.rank >= 0);

  // Key: the deepest reachable dead end, so finding it is a real detour.
  const taken = new Set([
    cellIndex(floor, floor.start.x, floor.start.y),
    cellIndex(floor, floor.exit.x, floor.exit.y),
    cellIndex(floor, floor.gate.x, floor.gate.y),
  ]);
  const keyPool = (reachableDeadEnds.length ? reachableDeadEnds : reachable)
    .slice()
    .sort((a, b) => b.rank - a.rank);
  floor.key = { x: keyPool[0].x, y: keyPool[0].y };
  taken.add(cellIndex(floor, floor.key.x, floor.key.y));

  // Refills and tools spread over the reachable side of the gate.
  const spreadPool = reachableDeadEnds.concat(reachable).filter((c) => c.rank > 4);
  floor.braziers = pickSpreadCells(floor, spreadPool, 2, taken);
  floor.oils = pickSpreadCells(floor, spreadPool, 2, taken);
  floor.chalkPiles = pickSpreadCells(floor, spreadPool, 1, taken);
  if (floorNumber >= 2) {
    const hammerPicks = pickSpreadCells(floor, spreadPool, 1, taken);
    floor.hammer = hammerPicks[0] ?? null;
  }

  // Cracked walls: solid stone where the walk around is long, so breaking one
  // is a genuine shortcut that changes the route.
  const withKey = distanceMap(floor, floor.start, { hasKey: true });
  const crackCandidates = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      for (const dir of DIRECTIONS) {
        if (dir.name !== "east" && dir.name !== "south") continue;
        const nx = x + dir.dx;
        const ny = y + dir.dy;
        if (nx >= cols || ny >= rows) continue;
        if ((floor.walls[cellIndex(floor, x, y)] & dir.bit) === 0) continue;
        const here = withKey.get(cellIndex(floor, x, y)) ?? 0;
        const there = withKey.get(cellIndex(floor, nx, ny)) ?? 0;
        const saving = Math.abs(here - there);
        if (saving >= 7) crackCandidates.push({ x, y, nx, ny, dir, saving });
      }
    }
  }
  crackCandidates.sort((a, b) => b.saving - a.saving);
  const crackCount = Math.min(crackCandidates.length, 2 + Math.floor(floorNumber / 3));
  for (let i = 0; i < crackCount; i++) {
    const c = crackCandidates[i * 2] ?? crackCandidates[i];
    if (!c) break;
    const record = { x: c.x, y: c.y, nx: c.nx, ny: c.ny, dir: c.dir.name, broken: false };
    floor.cracked.set(crackedKey(c.x, c.y, c.dir.name), record);
    floor.cracked.set(crackedKey(c.nx, c.ny, oppositeName(c.dir.name)), record);
  }
  return floor;
}

export function floorThemeName(floorNumber) {
  const names = [
    "the Entry Vault", "the Drowned Steps", "the Chalk Galleries", "the Warden's Round",
    "the Ember Archive", "the Narrow Dark", "the Bell Shaft", "the Oil Cellars",
    "the Cracked Deep", "the Listening Halls", "the Last Braziers", "the Dawn Stair",
  ];
  return names[Math.min(11, Math.max(0, floorNumber - 1))];
}
