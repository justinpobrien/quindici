// Run: node --test src/
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeBoard, decodeBoard, isSolvable, solve, toSteps, applyMove, isSolved, SOLVED } from './solver-core.js';
import { initialEntry, entryReducer, entryStatus } from './board-entry.js';

// Sample board used throughout the designs. Optimal solution is 50 moves.
const SAMPLE = [1, 11, 2, 10, 13, 7, 15, 6, 12, 8, 4, 9, 14, 0, 3, 5];
const SAMPLE_SOLUTION = [8, 12, 13, 7, 15, 4, 3, 8, 12, 15, 11, 2, 4, 3, 9, 5, 8, 12, 15, 9, 5, 6, 10, 4, 3, 11, 9, 5, 6, 8, 12, 15, 14, 13, 5, 9, 7, 5, 9, 6, 11, 10, 8, 11, 10, 7, 6, 10, 11, 12];
// Same board with 14 and 15 swapped: the "can't be solved" design.
const UNSOLVABLE = [1, 11, 2, 10, 13, 7, 14, 6, 12, 8, 4, 9, 15, 0, 3, 5];

test('board codes round-trip', () => {
  assert.equal(encodeBoard(SAMPLE), '1b2ad7f6c849e035');
  assert.deepEqual(decodeBoard('1b2ad7f6c849e035'), SAMPLE);
  assert.equal(decodeBoard('1b2ad7f6c849e03'), null);
  assert.equal(decodeBoard('1b2ad7f6c849e011'), null);
});

test('parity check', () => {
  assert.equal(isSolvable(SOLVED), true);
  assert.equal(isSolvable(SAMPLE), true);
  assert.equal(isSolvable(UNSOLVABLE), false);
  assert.equal(isSolvable([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14, 0]), false);
});

test('known solution replays to solved', () => {
  let b = SAMPLE;
  for (const t of SAMPLE_SOLUTION) b = applyMove(b, t);
  assert.ok(isSolved(b));
  const steps = toSteps(SAMPLE, SAMPLE_SOLUTION);
  assert.equal(steps[19].tile, 9);
  assert.equal(steps[19].direction, 'left');
});

test('solver finds an optimal 50-move solution for the sample', () => {
  const { moves } = solve(SAMPLE);
  assert.equal(moves.length, 50);
  let b = SAMPLE;
  for (const t of moves) b = applyMove(b, t);
  assert.ok(isSolved(b));
});

test('solver refuses unsolvable boards', () => {
  assert.throws(() => solve(UNSOLVABLE), /not solvable/);
});

test('board entry: fill in reading order, gap, check, undo', () => {
  let s = initialEntry();
  for (const t of [1, 11, 2, 10, 13, 7, 15, 6, 12, 8, 4, 9, 14]) s = entryReducer(s, { type: 'place', tile: t });
  s = entryReducer(s, { type: 'place', tile: 0 }); // mark gap at cell 13
  for (const t of [3, 5]) s = entryReducer(s, { type: 'place', tile: t });
  let st = entryStatus(s);
  assert.equal(st.full, true);
  assert.deepEqual(st.board, SAMPLE);
  assert.equal(st.solvable, true);
  s = entryReducer(s, { type: 'undo' });
  st = entryStatus(s);
  assert.equal(st.full, false);
  assert.equal(s.cursor, 15);
});

test('board entry: leaving the gap unmarked still completes', () => {
  let s = initialEntry();
  for (const t of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14]) s = entryReducer(s, { type: 'place', tile: t });
  const st = entryStatus(s);
  assert.equal(st.full, true);
  assert.equal(st.board[15], 0);
  assert.equal(st.solvable, false); // Loyd's 14-15
});
