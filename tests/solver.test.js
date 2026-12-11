// Run: node --test tests/solver.test.js
// Board helpers, the solver's entry screen state, and the solver itself on the hand-off's sample boards
// (docs/solver-redesign/src/solver-core.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const P = require('../js/puzzle.js');
const E = require('../solver/entry.js');

// The sample board used throughout the designs. Its optimal solution is 50 moves.
const SAMPLE = [1, 11, 2, 10, 13, 7, 15, 6, 12, 8, 4, 9, 14, 0, 3, 5];
const SAMPLE_SOLUTION = [8, 12, 13, 7, 15, 4, 3, 8, 12, 15, 11, 2, 4, 3, 9, 5, 8, 12, 15, 9, 5, 6, 10, 4, 3, 11, 9, 5, 6, 8, 12, 15, 14, 13, 5, 9, 7, 5, 9, 6, 11, 10, 8, 11, 10, 7, 6, 10, 11, 12];
// The same board with 14 and 15 swapped: the "can't be solved" design.
const UNSOLVABLE = [1, 11, 2, 10, 13, 7, 14, 6, 12, 8, 4, 9, 15, 0, 3, 5];

// Runs solver/solverWorker.js in a sandbox and returns its final message.
function solveInWorker(board) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'solver', 'solverWorker.js'), 'utf8');
    let result;
    const ctx = { postMessage: (m) => { if (m.type !== 'progress') result = m; } };
    vm.runInNewContext(src, ctx);
    ctx.onmessage({ data: { board } });
    return result;
}

test('board codes round-trip', () => {
    assert.equal(P.toHex(SAMPLE), '1b2ad7f6c849e035');
    assert.deepEqual(P.fromHex('1b2ad7f6c849e035'), SAMPLE);
    assert.throws(() => P.fromHex('1b2ad7f6c849e03'));
    assert.throws(() => P.fromHex('1b2ad7f6c849e011'));
});

test('parity check', () => {
    assert.equal(P.isSolvable(P.GOAL), true);
    assert.equal(P.isSolvable(SAMPLE), true);
    assert.equal(P.isSolvable(UNSOLVABLE), false);
    assert.equal(P.isSolvable([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14, 0]), false);
});

test('known solution replays to solved, with directions', () => {
    const steps = E.steps(SAMPLE, SAMPLE_SOLUTION);
    assert.ok(P.isGoal(steps[steps.length - 1].after));
    assert.equal(steps[0].tile, 8);
    assert.equal(steps[0].direction, 'down');
    assert.equal(steps[19].tile, 9);
    assert.equal(steps[19].direction, 'left');
    assert.throws(() => E.steps(SAMPLE, [1]), /not legal/);
});

test('moveDirection never wraps across rows', () => {
    // Gap at index 4 (row 2, column 1); tile 4 sits at index 3, the end of row 1: not adjacent.
    const b = [1, 2, 3, 4, 0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
    assert.equal(P.moveDirection(b, 4), null);
    assert.equal(P.moveDirection(b, 5), 'left');
    assert.equal(P.moveDirection(b, 1), 'down');
    assert.equal(P.moveDirection(b, 8), 'up');
});

test('solver finds the optimal 50-move solution for the sample', () => {
    const msg = solveInWorker(SAMPLE);
    assert.equal(msg.type, 'done');
    assert.equal(msg.solution.length, 50);
    assert.ok(P.isGoal(E.steps(SAMPLE, msg.solution).pop().after));
});

test('solver refuses unsolvable boards', () => {
    const msg = solveInWorker(UNSOLVABLE);
    assert.equal(msg.type, 'error');
    assert.match(msg.message, /cannot be solved/);
});

test('entry: fill in reading order, mark the gap, check, undo', () => {
    let s = E.initial();
    for (const t of [1, 11, 2, 10, 13, 7, 15, 6, 12, 8, 4, 9, 14]) s = E.reduce(s, { type: 'place', tile: t });
    assert.equal(E.code(s), '1b2ad7f6c849e···');
    s = E.reduce(s, { type: 'place', tile: 0 });
    for (const t of [3, 5]) s = E.reduce(s, { type: 'place', tile: t });
    let st = E.status(s);
    assert.equal(st.full, true);
    assert.deepEqual(st.board, SAMPLE);
    assert.equal(st.solvable, true);
    assert.equal(E.code(s), '1b2ad7f6c849e035');
    s = E.reduce(s, { type: 'undo' });
    st = E.status(s);
    assert.equal(st.full, false);
    assert.equal(s.cursor, 15);
});

test('entry: leaving the gap unmarked still completes', () => {
    let s = E.initial();
    for (const t of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14]) s = E.reduce(s, { type: 'place', tile: t });
    const st = E.status(s);
    assert.equal(st.full, true);
    assert.equal(st.board[15], 0);
    assert.equal(st.solvable, false); // Loyd's 14–15
    assert.equal(E.code(s), '123456789abcdfe0');
});

test('entry: moving, replacing and removing tiles', () => {
    let s = E.initial();
    s = E.reduce(s, { type: 'place', tile: 5, at: 3 });
    assert.equal(s.cells[3], 5);
    assert.equal(s.cursor, 4);                                   // next open square after 3
    s = E.reduce(s, { type: 'place', tile: 5, at: 9 });         // drag it elsewhere
    assert.equal(s.cells[3], null);
    assert.equal(s.cells[9], 5);
    s = E.reduce(s, { type: 'place', tile: 7, at: 9 });         // drop onto an occupied square
    assert.equal(s.cells[9], 7);
    assert.equal(E.status(s).used.has(5), false);               // 5 went back to the tray
    s = E.reduce(s, { type: 'remove', at: 9 });
    assert.equal(s.cells[9], null);
    assert.equal(s.cursor, 9);
    s = E.reduce(s, { type: 'place', tile: 2, at: 0 });
    s = E.reduce(s, { type: 'clear' });
    assert.ok(s.cells.every(v => v === null));
    assert.equal(s.cursor, 0);
    s = E.reduce(s, { type: 'undo' });                          // undo reverts Clear too
    assert.equal(s.cells[0], 2);
    assert.equal(E.reduce(E.initial(), { type: 'clear' }).history.length, 0); // clearing an empty board is not an undo step
});

test('entry: one swap makes an unsolvable board solvable', () => {
    let s = E.fromBoard(UNSOLVABLE);
    assert.equal(E.status(s).solvable, false);
    s = E.reduce(s, { type: 'swap', a: 6, b: 12 });
    assert.equal(E.status(s).solvable, true);
    assert.deepEqual(E.status(s).board, SAMPLE);
});
