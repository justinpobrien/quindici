// State for the "copy your board" screen. Pure reducer, framework-agnostic.
// cells: 16 entries, null = not filled yet, 0 = gap marked, 1..15 = tile.
import { isSolvable } from './solver-core.js';

export function initialEntry() {
  return { cells: Array(16).fill(null), cursor: 0, history: [] };
}

function nextOpen(cells, from) {
  for (let k = 1; k <= 16; k++) {
    const j = (from + k) % 16;
    if (cells[j] === null) return j;
  }
  return -1;
}

// Actions:
//  { type: 'place', tile: 1..15 | 0, at?: index }  // at defaults to cursor; 0 = mark gap
//  { type: 'remove', at }                            // take a tile back, cursor goes there
//  { type: 'focus', at }                             // move cursor to an empty square
//  { type: 'undo' } | { type: 'clear' }
export function entryReducer(state, action) {
  const push = (cells, cursor) => ({ cells, cursor, history: [...state.history, state.cells] });
  switch (action.type) {
    case 'place': {
      const at = action.at ?? state.cursor;
      if (at < 0) return state;
      const cells = state.cells.slice();
      const old = cells.indexOf(action.tile);
      if (old !== -1) cells[old] = null; // moving a tile, or re-marking the gap
      cells[at] = action.tile;
      return push(cells, cells[at] === null ? at : nextOpen(cells, at));
    }
    case 'remove': {
      const cells = state.cells.slice();
      cells[action.at] = null;
      return push(cells, action.at);
    }
    case 'focus':
      return state.cells[action.at] === null ? { ...state, cursor: action.at } : state;
    case 'undo': {
      if (!state.history.length) return state;
      const cells = state.history[state.history.length - 1];
      return { cells, cursor: nextOpen(cells, -1), history: state.history.slice(0, -1) };
    }
    case 'clear':
      return push(Array(16).fill(null), 0);
    default:
      return state;
  }
}

// Derived view: what the screen should show.
export function entryStatus(state) {
  const placed = state.cells.filter((v) => v > 0).length;
  const full = placed === 15;
  const board = full ? state.cells.map((v) => (v === null ? 0 : v)) : null;
  return {
    placed,
    remaining: 15 - placed,
    full,
    board, // complete board once full, else null
    solvable: full ? isSolvable(board) : null,
    trayUsed: new Set(state.cells.filter((v) => v > 0)),
  };
}
