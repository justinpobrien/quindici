// entry.js: state for the solver's "copy your board" screen. Pure functions, no DOM.
// Adapted from docs/solver-redesign/src/board-entry.js.
// Browser: window.SolverEntry (needs js/puzzle.js first). Node (tests): module.exports.
//
// cells: 16 entries in reading order. null = not filled yet, 0 = gap marked, 1..15 = tile.
// cursor: the square the next tile lands on (NEXT when it is empty). Always 0..15.
(function (root) {
    'use strict';

    const P = typeof module === 'object' && module.exports ? require('../js/puzzle.js') : root.Puzzle;

    function initial() {
        return { cells: Array(16).fill(null), cursor: 0, history: [] };
    }

    // From a complete board (0 = gap), as when a code is pasted or opened from a link.
    function fromBoard(board) {
        return { cells: board.slice(), cursor: 0, history: [] };
    }

    // Next empty square after `from` in reading order, wrapping around; -1 when none is left.
    function nextOpen(cells, from) {
        for (let k = 1; k <= 16; k++) {
            const j = (from + k) % 16;
            if (cells[j] === null) return j;
        }
        return -1;
    }

    // Actions:
    //   { type: 'place', tile: 0..15, at? }  put a tile (0 = the gap) on a square, `at` defaults to the cursor.
    //                                         A tile already on the board moves; one already on that square goes back to the tray.
    //   { type: 'remove', at }               take a tile (or the gap mark) back; the cursor goes there
    //   { type: 'focus', at }                move the cursor
    //   { type: 'swap', a, b }               swap two squares (the can't-be-solved fix)
    //   { type: 'load', board }              replace everything with a complete board
    //   { type: 'undo' } | { type: 'clear' }
    function reduce(state, action) {
        const push = (cells, cursor) => ({
            cells, cursor, history: state.history.concat([{ cells: state.cells, cursor: state.cursor }]),
        });
        switch (action.type) {
            case 'place': {
                const at = action.at === undefined ? state.cursor : action.at;
                if (at < 0 || at > 15 || state.cells[at] === action.tile) return state;
                const cells = state.cells.slice();
                const old = cells.indexOf(action.tile);
                if (old !== -1) cells[old] = null;
                cells[at] = action.tile;
                const next = nextOpen(cells, at);
                return push(cells, next === -1 ? at : next);
            }
            case 'remove': {
                if (state.cells[action.at] === null) return { ...state, cursor: action.at };
                const cells = state.cells.slice();
                cells[action.at] = null;
                return push(cells, action.at);
            }
            case 'focus':
                return action.at >= 0 && action.at <= 15 ? { ...state, cursor: action.at } : state;
            case 'swap': {
                const cells = state.cells.slice();
                [cells[action.a], cells[action.b]] = [cells[action.b], cells[action.a]];
                return push(cells, state.cursor);
            }
            case 'load':
                return push(action.board.slice(), 0);
            case 'undo': {
                if (!state.history.length) return state;
                const prev = state.history[state.history.length - 1];
                return { cells: prev.cells, cursor: prev.cursor, history: state.history.slice(0, -1) };
            }
            case 'clear':
                if (state.cells.every(v => v === null)) return state;
                return push(Array(16).fill(null), 0);
            default:
                return state;
        }
    }

    // What the screen shows. Once 15 tiles are down, the one square left over is the gap.
    function status(state) {
        const placed = state.cells.filter(v => v > 0).length;
        const full = placed === 15;
        const board = full ? state.cells.map(v => (v === null ? 0 : v)) : null;
        return {
            placed,
            remaining: 15 - placed,
            full,
            board,
            solvable: full ? P.isSolvable(board) : null,
            used: new Set(state.cells.filter(v => v > 0)),
        };
    }

    // The board code while entering: 16 hex characters, '·' for squares not filled yet.
    function code(state) {
        const full = status(state).full;
        return state.cells.map(v => (v === null ? (full ? '0' : '·') : v.toString(16))).join('');
    }

    // A solution (tile numbers) as steps: { step, tile, direction, before, after }. Direction is the way the tile moves.
    function steps(board, moves) {
        const out = [];
        let b = board.slice();
        moves.forEach((tile, i) => {
            const direction = P.moveDirection(b, tile);
            if (!direction) throw new Error(`Move ${i + 1} (tile ${tile}) is not legal`);
            const after = P.applyMove(b, tile);
            out.push({ step: i + 1, tile, direction, before: b, after });
            b = after;
        });
        return out;
    }

    const api = { initial, fromBoard, nextOpen, reduce, status, code, steps };
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.SolverEntry = api;
})(typeof window !== 'undefined' ? window : globalThis);
