# Quindici: Solver page handoff

The design for a dedicated, search-friendly 15 puzzle solver page, ready to build in the quindici repo.

The design lives on the "Solver" page of the Quindici redesign canvas: https://claude.ai/code/artifact/cd1e15f0-93ac-4e26-bb6e-767a59fbc453#page-solver

## What's in here

| Path | What it is |
|---|---|
| `SPEC.md` | **Start here.** Screens, states, interactions, keyboard, a11y, analytics. |
| `content/seo.md` | Final page copy, title/meta, URL + canonical rules, JSON-LD (WebApplication + FAQPage). |
| `design/tokens.css` | Colors, fonts, borders, shadows from the designs as CSS custom properties. |
| `design/artboards/*.dc.html` | The six design artboards (desktop + mobile × entry / can't be solved / solution). Reference markup with exact styles; they need the Claude Design runtime to render, so read them as source, don't serve them. `index.json` lists sizes and titles. |
| `src/solver-core.js` | Pure logic: board codes, `isSolvable` (parity), `applyMove`, `toSteps` (tile + direction per step), and an optimal IDA* solver. |
| `src/board-entry.js` | Framework-agnostic reducer for the entry screen: tray, cursor in reading order, mark gap, remove, undo, clear, and derived status (full / solvable). |
| `src/solver-worker.js` | Web Worker wrapper so solving never blocks the UI. |
| `src/solver-core.test.js` | 7 tests (Node's built-in runner). |

## Suggested placement in the repo

```
docs/solver/            ← SPEC.md, content/, design/
src/solver/             ← src/*.js (swap in your existing solver if it's faster; keep the same signatures)
```

Run the tests from wherever `src/` lands: `node --test src/solver/solver-core.test.js` (Node 18+). The files are ES modules; `src/package.json` just sets `"type": "module"`. Drop it if your repo already does.

## Things to decide while building

1. **Board code format.** The designs use 16 hex chars with `0` as the gap (`1b2ad7f6c849e035`). If quindici.io already shares boards another way, keep yours and change `encodeBoard`/`decodeBoard`.
2. **Which solver.** quindici.io already has an optimal solver. The reference `solve()` here is IDA* with Manhattan distance plus linear conflict. Benchmarked in Node: typical boards take 0.1 to 0.6 s, but the hardest random boards took 4 to 58 s. If your current solver is faster (for example one using pattern databases), keep it behind the same `solve(board) → { moves }` contract. Either way, run it in the worker.
3. **URL.** Reuse the existing solver URL if it already ranks; otherwise `/solver` with a 301 from the old path. Board links use `?board=` with a canonical pointing at the bare URL.
4. **Existing solver screens.** The older Solver artboards on the canvas's "Game" page use a placeholder move list that doesn't actually solve their board. Treat the new Solver page as the source of truth.

## Sample data (used in designs and tests)

- Solvable: `1b2ad7f6c849e035`, which has an optimal solution of 50 moves (listed in the test file).
- Unsolvable: `1b2ad7e6c849f035` (the same board with 14 and 15 swapped).

## Prompt for Claude Code

> Read docs/solver/SPEC.md and docs/solver/content/seo.md. Build the solver page in this repo's existing stack, reusing src/solver/ for logic and design/tokens.css for styling. Match the artboards in docs/solver/design/artboards for layout. Server-render the article copy. Add keyboard support and the analytics events from the spec. Run node --test on src/solver when done.
