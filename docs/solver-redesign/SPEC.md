# Solver page spec

**Why this page exists:** much of quindici.io's traffic comes from "15 puzzle solver" searches. Many of those visitors are holding a physical puzzle they can't finish. The page has to let them (1) copy their real board fast, (2) find out right away if it's impossible, and (3) follow the shortest solution on the real puzzle, one slide at a time.

The page has three states: **Entry → Can't be solved | Solution.** It also carries an article below the tool, for SEO and for people who'd rather learn to solve it themselves.

---

## 1. Entry ("copy your board")

Design: `design/artboards/Solver-Desktop-Setup.dc.html`, `Solver-Mobile-Setup.dc.html`
Logic: `src/board-entry.js` (`entryReducer`, `entryStatus`)

### Layout
- **Desktop:** the board is on the left, about 440px wide. The right column holds the tray, actions, board code and Solve, in that order. The article runs underneath, max-width 760px.
- **Mobile:** everything is in one column: heading, the "x of 15 placed" counter, the board (full width), the tray, actions, board code, Solve, then the article. The tab bar is fixed at the bottom (the full-scroll design leaves it out).

### Board cells
Each cell is a `<button>` in one of four states:

| State | Look | Click / tap |
|---|---|---|
| Tile | Solid tile, colored by its home row. Green (`--q-home`) if it's already in its solved spot. | Takes the tile back to the tray; the cursor moves here |
| Gap (marked, or the leftover cell once 15 tiles are placed) | Dark well with a "GAP" label | Un-marks it; the cursor moves here |
| NEXT (cursor) | Yellow dashed outline, plus icon, "NEXT" | Nothing (it's already the cursor) |
| Empty | Dark well with a muted dashed outline | Moves the cursor here |

### Tray
- 15 tiles in a 5-column grid. Placed tiles stay in their slot as faded dashed ghosts, so the tray never reflows.
- Click or tap an available tile: it lands on NEXT, and the cursor jumps to the next empty cell in reading order (wrapping around).
- **Drag and drop (desktop):** drag a tray tile onto any cell. Dragging a board tile to another cell moves it, and dropping onto an occupied cell replaces that tile (the old one returns to the tray). Use pointer events, not HTML5 drag and drop, so it works on touch screens too. Mobile relies on tap-to-place.
- **Gap goes here:** marks the NEXT cell as the gap (moving it if it was marked elsewhere). This is optional: once 15 tiles are placed, the last empty cell becomes the gap.
- **Undo:** reverts the last change, including Clear. **Clear board:** empties every cell; the cursor goes to the first cell.

### Keyboard (the site is already fully keyboard-playable, so this matters)
- Arrow keys move the cursor between cells.
- `1`–`9` place those tiles. For 10–15, either type two digits within about 600ms (`1` then `3` places 13) or use the hex keys `a`–`f`, matching the board code.
- `0` or `Space` marks the gap. `Backspace` removes the tile under the cursor and steps back one cell. `Cmd/Ctrl+Z` undoes. `Enter` presses Solve when it's enabled.
- Announce each placement through a polite live region, e.g. "13 placed, row 2 column 1. 6 left."

The interactive design doesn't include keyboard support, because design artboards can't take global keyboard handlers. It's needed in the real build.

### Board code
- 16 hex characters, row-major, `0` = gap, e.g. `1b2ad7f6c849e035`. Unfilled cells show as `·` while entering.
- The field is **read-only** with a lock icon and a Copy-link button beside it. It fills in live as tiles are placed.
- **Paste a code instead** (text button) turns it into an editable field. A valid code fills the board at once; an invalid one shows an inline error. If quindici.io already has a code format, use that one and adapt `encodeBoard`/`decodeBoard`.
- Keep the URL in sync with `history.replaceState`: `?board=<code>` once the board is full. Loading `/solver?board=…` should open the board pre-filled and already checked.

### Check + Solve (one step)
There's no separate Check button. The board is checked (`isSolvable`) the moment the 15th tile lands:
- **Not full:** Solve is disabled (dark, muted). Below it: "Place N more tiles. We check the board the moment the last one lands."
- **Full and solvable:** a green check with "Board checked. This one can be solved." Solve turns green and is enabled.
- **Full and unsolvable:** the Solve button is replaced by the cream alert card (desktop) or a tappable alert that opens the can't-be-solved state (mobile).

Pressing Solve runs the solver in a Web Worker (`src/solver-worker.js`). While it works, show "Finding the shortest solution…" in the button, and add "Still searching, hard boards can take up to a minute" after 3 seconds. Typical boards solve in under a second, while the hardest random ones can take close to a minute with the reference solver (see README).

---

## 2. Can't be solved

Design: `Solver-Desktop-Unsolvable.dc.html`, `Solver-Mobile-Unsolvable.dc.html`

- The full board stays visible with the gap labeled, along with a cream card with `role="alert"`:
  - Heading: "This board can't be solved".
  - Body: "We checked every tile. From this arrangement, no sequence of slides ever reaches 1 to 15. It's not you: exactly half of all possible boards are like this."
  - "What usually happened": a tile was copied into the wrong square; or the puzzle was taken apart and put back together, so swap any two tiles on the real puzzle, update the board, and it will solve.
- Actions:
  - **Edit board** returns to entry with all tiles still placed.
  - **Swap two tiles** enters a mode where you tap two board tiles to swap them, after which the board is re-checked. Any single swap makes an unsolvable board solvable, so this always resolves it.
- Below the card is a link to the "Can every 15 puzzle be solved?" section of the article.

---

## 3. Solution

Design: `Solver-Desktop-Solution.dc.html`, `Solver-Mobile-Solution.dc.html`
Logic: `toSteps(board, moves)` gives `{ step, tile, direction, before, after }`. The direction is the way the tile travels.

- **Header:** "15 PUZZLE SOLVER · SHORTEST SOLUTION" (mono eyebrow) above "**50** moves" in large type, with the note "No shorter solution exists for this board." Plus an "Edit board" back link.
- **Board** shows the position before the current step. The tile to move is lifted (`.q-tile--next`) with a small direction arrow in its corner. Tiles already in their solved spot are green.
- **Step card** (cream, `aria-live="polite"`): a large tile chip, "STEP 20 OF 50", "Slide 9 ←", and "Move tile 9 left into the gap." When the last step is done it becomes the green "Solved!" card.
- **Controls:**
  - Previous (icon button), **Next** (big yellow, the main action) and Auto-play/Pause (700ms per step).
  - A progress slider from 0 to N.
  - Keyboard: `→`/`Space` = next, `←` = previous, `P` = play/pause.
- **Move list (desktop):** a 10-column grid of `9←`-style chips. Done chips are dimmed, the current one is cream, and upcoming ones are colored by row. Click a chip to jump to that step.
- **Mobile** shows only the next six moves ("Then: 5← 6↓ 10↓ …") in place of the full grid.
- **Secondary actions:** Copy link, Download GIF (exists today) and Play it yourself (opens the board in free play).
- The steps are meant for someone copying them onto a physical puzzle, so arrows always mean "the way this tile moves". Never describe the move as the gap moving.

---

## Visual rules (from the wider redesign)
- 80s retro style: dark grid background, thick ink outlines, hard offset shadows, Bungee for display text.
- Each tile is colored by the row it belongs in (pink, yellow, cyan, lilac). A tile in its solved spot is green, and a solved board reads fully green.
- Tokens are in `design/tokens.css`.

## Accessibility checklist
- Every interactive cell and tile is a real `<button>` with a label like "Tile 13, row 2, column 1", "Next square, row 3, column 2" or "Gap, row 4, column 2".
- The board is `role="grid"` with arrow-key navigation (roving tabindex).
- Live regions announce placements, check results and the current step.
- Touch targets are at least 44px. Text contrast is at least 4.5:1 (the muted label color `#C2BCE8` on `#1D1A3A` passes).
- Respect `prefers-reduced-motion` for the lift animation and auto-play transitions.

## Analytics worth adding
- `solver_board_started` (first tile placed) and `solver_board_completed` (with `solvable`).
- `solver_solve_clicked`, plus `solver_solution_shown` with move count and solve time.
- `solver_step_advanced` (log the maximum step reached, not every click) and `solver_finished_steps`.
- `solver_unsolvable_swap_used`.
- Together these show whether people coming from search actually finish their real puzzle.
