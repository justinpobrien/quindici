// mcp-hints.js: finds the next move for a hint in the in-chat game (netlify/mcp-app.html).
// The site solves in a Web Worker, which chat apps' security policy blocks, so this has to answer
// quickly on the page's own thread. It looks for a shortest solution for a moment, then settles for
// a near-shortest one. Same search as solver/solverWorker.js: IDA* with Manhattan distance + linear conflict.
// Browser: window.Hints. Node (tests): module.exports.
(function (global) {
    'use strict';

    // Weight 1 finds a shortest solution. Higher weights are much faster and a little longer:
    // 1.5 averages a few moves over, and 2 practically always answers within milliseconds.
    const PASSES = [{ weight: 1, ms: 300 }, { weight: 1.5, ms: 500 }, { weight: 2, ms: 2000 }];
    const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const TIMED_OUT = {};

    function heuristic(b) {
        let d = 0;
        for (let i = 0; i < 16; i++) {
            if (!b[i]) continue;
            const g = b[i] - 1;
            d += Math.abs((i >> 2) - (g >> 2)) + Math.abs((i & 3) - (g & 3));
        }
        // Two tiles in their own row (or column) in the wrong order cost two extra moves.
        for (let line = 0; line < 4; line++) {
            for (let a = 0; a < 3; a++) {
                const ra = b[line * 4 + a], ca = b[a * 4 + line];
                for (let c = a + 1; c < 4; c++) {
                    const rc = b[line * 4 + c], cc = b[c * 4 + line];
                    if (ra && rc && rc < ra && ((ra - 1) >> 2) === line && ((rc - 1) >> 2) === line) d += 2;
                    if (ca && cc && cc < ca && ((ca - 1) & 3) === line && ((cc - 1) & 3) === line) d += 2;
                }
            }
        }
        return d;
    }

    function search(start, weight, ms) {
        const b = start.slice(), path = [], end = performance.now() + ms;
        let bound = weight * heuristic(b), nodes = 0;

        function dfs(z, g, prev) {
            const h = heuristic(b), f = g + weight * h;
            if (f > bound) return f;
            if (h === 0) return -1;
            if ((++nodes & 1023) === 0 && performance.now() > end) throw TIMED_OUT;
            let min = Infinity;
            for (const [dr, dc] of DIRS) {
                const r = (z >> 2) + dr, c = (z & 3) + dc, n = r * 4 + c;
                if (r < 0 || r > 3 || c < 0 || c > 3 || n === prev) continue;
                const tile = b[n];
                b[z] = tile; b[n] = 0; path.push(tile);
                const res = dfs(n, g + 1, z);
                if (res === -1) return -1;
                b[n] = tile; b[z] = 0; path.pop();
                if (res < min) min = res;
            }
            return min;
        }

        try {
            for (;;) {
                const r = dfs(b.indexOf(0), 0, -1);
                if (r === -1) return path;
                bound = r;
            }
        } catch (e) {
            if (e === TIMED_OUT) return null;
            throw e;
        }
    }

    // The tiles to slide, in order, to solve a solvable board; null if no pass finishes in time.
    function solve(board, passes = PASSES) {
        for (const { weight, ms } of passes) {
            const path = search(board, weight, ms);
            if (path) return path;
        }
        return null;
    }

    const api = { solve, heuristic, PASSES };
    if (typeof module === 'object' && module.exports) module.exports = api;
    else global.Hints = api;
})(typeof window !== 'undefined' ? window : globalThis);
