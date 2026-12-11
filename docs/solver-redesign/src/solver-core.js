// Quindici solver core: pure functions, no DOM. ES module.
// Board = array of 16 numbers, row-major, 0 = the gap. Solved = [1..15, 0].

export const SOLVED = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0]);

/* ---------- board codes ---------- */

// 16 hex chars, one per cell, 0 = gap. e.g. "1b2ad7f6c849e035".
// NOTE: matches the code shown in the design. If quindici.io already has a
// different code format, keep yours and adapt encode/decode here.
export function encodeBoard(board) {
  return board.map((v) => (v == null ? '·' : v.toString(16))).join('');
}

export function decodeBoard(code) {
  const s = String(code).trim().toLowerCase();
  if (!/^[0-9a-f]{16}$/.test(s)) return null;
  const b = [...s].map((c) => parseInt(c, 16));
  return isComplete(b) ? b : null;
}

/* ---------- validity ---------- */

// Exactly the numbers 0..15, each once.
export function isComplete(board) {
  if (!Array.isArray(board) || board.length !== 16) return false;
  const seen = new Set(board);
  if (seen.size !== 16) return false;
  for (let n = 0; n <= 15; n++) if (!seen.has(n)) return false;
  return true;
}

// Standard 4x4 parity rule: count inversions among tiles 1..15 (read row by
// row, gap skipped). Solvable iff inversions + the gap's row counted from the
// bottom (0-based) is even. Exactly half of all arrangements pass.
export function isSolvable(board) {
  if (!isComplete(board)) return false;
  const tiles = board.filter((v) => v !== 0);
  let inv = 0;
  for (let i = 0; i < tiles.length; i++)
    for (let j = i + 1; j < tiles.length; j++) if (tiles[i] > tiles[j]) inv++;
  const gapRowFromTop = Math.floor(board.indexOf(0) / 4);
  return (inv + (3 - gapRowFromTop)) % 2 === 0;
}

export function isSolved(board) {
  return board.every((v, i) => v === SOLVED[i]);
}

/* ---------- moves ---------- */

// A move is the number of the tile that slides into the gap.
// Direction is the way that tile travels: 'left' | 'right' | 'up' | 'down'.
export function moveDirection(board, tile) {
  const t = board.indexOf(tile), g = board.indexOf(0);
  const d = g - t;
  if (d === -1 && g % 4 !== 3) return 'left';
  if (d === 1 && t % 4 !== 3) return 'right';
  if (d === -4) return 'up';
  if (d === 4) return 'down';
  return null; // not adjacent to the gap
}

export function applyMove(board, tile) {
  if (!moveDirection(board, tile)) throw new Error(`Tile ${tile} is not next to the gap`);
  const b = board.slice();
  const t = b.indexOf(tile), g = b.indexOf(0);
  b[g] = tile; b[t] = 0;
  return b;
}

// Expand a solution into steps for the UI:
// [{ step: 1, tile: 8, direction: 'down', before: [...], after: [...] }, ...]
export function toSteps(board, moves) {
  const steps = [];
  let b = board.slice();
  moves.forEach((tile, i) => {
    const direction = moveDirection(b, tile);
    if (!direction) throw new Error(`Move ${i + 1} (tile ${tile}) is not legal`);
    const after = applyMove(b, tile);
    steps.push({ step: i + 1, tile, direction, before: b, after });
    b = after;
  });
  return steps;
}

export const ARROWS = { left: '←', right: '→', up: '↑', down: '↓' };

/* ---------- optimal solver: IDA* with Manhattan + linear conflict ---------- */

function heuristic(b) {
  let h = 0;
  for (let i = 0; i < 16; i++) {
    const v = b[i];
    if (!v) continue;
    const g = v - 1;
    h += Math.abs((i >> 2) - (g >> 2)) + Math.abs((i & 3) - (g & 3));
  }
  // linear conflicts in rows
  for (let r = 0; r < 4; r++) {
    for (let a = 0; a < 4; a++) {
      const va = b[r * 4 + a];
      if (!va || ((va - 1) >> 2) !== r) continue;
      for (let c = a + 1; c < 4; c++) {
        const vc = b[r * 4 + c];
        if (vc && ((vc - 1) >> 2) === r && ((va - 1) & 3) > ((vc - 1) & 3)) h += 2;
      }
    }
  }
  // linear conflicts in columns
  for (let col = 0; col < 4; col++) {
    for (let a = 0; a < 4; a++) {
      const va = b[a * 4 + col];
      if (!va || ((va - 1) & 3) !== col) continue;
      for (let c = a + 1; c < 4; c++) {
        const vc = b[c * 4 + col];
        if (vc && ((vc - 1) & 3) === col && ((va - 1) >> 2) > ((vc - 1) >> 2)) h += 2;
      }
    }
  }
  return h;
}

const NEIGHBORS = Array.from({ length: 16 }, (_, z) => {
  const out = [];
  if (z >= 4) out.push(z - 4);
  if (z < 12) out.push(z + 4);
  if (z % 4) out.push(z - 1);
  if (z % 4 !== 3) out.push(z + 1);
  return out;
});

// Returns { moves: number[], length } or throws.
// options.maxMs: give up after this long (default 60 s). Run it in a Web
// Worker in the browser so the page stays responsive on hard boards.
export function solve(board, { maxMs = 60000 } = {}) {
  if (!isComplete(board)) throw new Error('Board is incomplete');
  if (!isSolvable(board)) throw new Error('Board is not solvable');
  const b = board.slice();
  const path = [];
  const deadline = Date.now() + maxMs;
  let nodes = 0;
  const FOUND = -1;

  function dfs(z, g, bound, prev) {
    const h = heuristic(b);
    const f = g + h;
    if (f > bound) return f;
    if (h === 0) return FOUND;
    if ((++nodes & 0xffff) === 0 && Date.now() > deadline) throw new Error('Solver timed out');
    let min = Infinity;
    for (const n of NEIGHBORS[z]) {
      if (n === prev) continue;
      const tile = b[n];
      b[z] = tile; b[n] = 0; path.push(tile);
      const r = dfs(n, g + 1, bound, z);
      if (r === FOUND) return FOUND;
      if (r < min) min = r;
      path.pop(); b[n] = tile; b[z] = 0;
    }
    return min;
  }

  let bound = heuristic(b);
  for (;;) {
    const r = dfs(b.indexOf(0), 0, bound, -1);
    if (r === FOUND) return { moves: path.slice(), length: path.length };
    bound = r;
  }
}
