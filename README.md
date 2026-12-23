# Quindici

The daily 15-puzzle, crafted by AI with a little human touch. Play at **[quindici.io](https://quindici.io/)**.

![Quindici](assets/preview-image.jpg)

# **Introduction**

The **15-puzzle**, also known as the **Game of Fifteen**, is a classic sliding puzzle that has intrigued enthusiasts since the late 19th century. Consisting of a 4x4 grid with 15 numbered square tiles and one empty space, the objective is to rearrange the tiles into sequential order, from 1 to 15, using the empty space to slide tiles into position.

![15-Puzzle](assets/board.png)

Invented by Noyes Palmer Chapman in 1874, the puzzle gained immense popularity and sparked a global craze due to its deceptively simple design and challenging nature. It has since become a staple in the world of puzzles and continues to be a benchmark for problem-solving and algorithmic research.

Quindici brings it to the web with a daily challenge scored against the shortest possible solution, a leaderboard, free play, hints, keyboard controls, and an optimal solver.

**Colors show where each tile belongs.** Tiles 1–4 are pink, 5–8 yellow, 9–12 cyan and 13–15 lavender: each color is a row. A tile turns green once it is home, and a solved board is all green.

![Free play](assets/game.png)

## **Daily Challenge**

Everyone gets the same board each day, chosen by the player's local date. The board stays hidden until you press **Start**, and the clock starts when it appears. Each board's **par** (its shortest solution) is precomputed, and your score runs from 0 to 1000:

```
score     = round(1000 × precision × pace)
precision = (par / moves)²                  moves = tiles moved + 3 × hints
pace      = ½ + ½ × 2^(−seconds / (3 × par))
```

- **Moves matter most.** Precision is squared: 41% over par halves your score.
- **Time can only halve it.** Pace loses half of its remaining bonus every 3 seconds per par move, and never drops below 50%.
- **Every tile counts.** Sliding a whole row with Shift moves several tiles, and each one counts as a move.
- **Your first finished attempt is the one that counts.** Playing again afterwards, or playing a past daily, is practice.

![Daily solved](assets/daily.png)

Share your result as spoiler-free text or as an image card:

```
quindici #1 · 817
precision ▰▰▰▰▰▰▰▰▰▱ 55/53
pace      ▰▰▰▰▰▰▰▰▰▱ 1:03
https://quindici.io/daily/1
```

![Share card](assets/share-card.png)

## **Leaderboard**

Finished dailies go to the [leaderboard](https://quindici.io/leaderboard/), with **Today** and **This week** (the total of your scores over the last seven dailies). You get an automatic name like `neon_otter_22`, which you can change from the leaderboard page. Before a result counts, the server replays your moves to check they solve the board and that the time is possible.

## **Free Play and Shared Boards**

[Free play](https://quindici.io/?mode=free) deals a random board and finds its par in the background, so it gets a live score too. Any board can be shared as a 16-character hex code. For example, the array `[7,5,8,6,10,12,3,15,0,11,1,2,9,4,14,13]` is `7586ac3f0b1294ed`, and `https://quindici.io/?board=7586ac3f0b1294ed` opens it:

![Shared board on a phone](assets/board-state.png)

## **Slide Multiple Tiles**

Multiple tiles can slide at once when the empty square is in the same row or column, just like the physical puzzle.

- **Keyboard**: **Shift + Arrow Key** slides the whole row or column.
- **Mouse or touch**: tap any tile in line with the empty square to slide it along with the tiles between.

## **Hints**

Stuck? A **hint** (**S**) plays the next move of a shortest solution from wherever you are. Each hint adds 3 moves to your score.

## **Keyboard Shortcuts**

- **Arrow keys (↑ ↓ ← →)**: slide the tile next to the empty square into it.
- **Shift + Arrow key**: slide the whole row or column.
- **Enter**: start the daily.
- **S**: hint.
- **X**: pause or resume (pausing hides the board).
- **A**: new game (free play).
- **F**: open the solver for the current board (after you have solved the daily).
- **?**: help.

## **15-Puzzle Solver**

The [solver](https://quindici.io/solver/) is built for people holding a real sliding puzzle they can't finish: copy the board in, find out at once whether it can be solved, then follow the shortest solution one slide at a time. It finds the optimal solution with **IDA\*** search (Manhattan distance plus linear conflict).

![15-Puzzle Solver](assets/solver-screenshot.png)

- **Copy your board**: tap or click a tray tile to drop it on the highlighted square (it moves on in reading order), drag tiles anywhere, or type them: **1**–**9**, two quick digits or **a**–**f** for 10–15, **0** or **Space** for the gap, **Backspace**, **Ctrl/⌘ Z**. The board code fills in as you go, and you can paste one instead.
- **Checked at once**: the moment the 15th tile lands, the board is checked. Half of all arrangements can't be solved; for those the page explains why and offers a two-tile swap, which always fixes it.
- **Step by step**: each step names the tile and the way it slides ("Slide 9 ←"), with Previous / Next / Auto-play (or **← →**, **Space**, **P**, **Home**, **End**), a progress slider, and the full move list to jump around in.
- **Share**: every full board has a link, `/solver/?board=<code>`, which opens straight to its solution. Download the solution as an animated GIF, or play the board yourself in free play.

Today's daily stays locked in the solver until you have solved it.

The page carries a short article (how to use it, parity, solving by hand, move counts, FAQ) as plain HTML with FAQ structured data, for search.

Here is the GIF for board `7586ac3f0b1294ed` (48 moves):

![15-Puzzle Solution Path Animation](assets/7586ac3f0b1294ed.gif)

# **Technology**

- **Site**: static HTML, CSS and vanilla JavaScript with no build step, hosted on Netlify. Fonts: Bungee, Inter and JetBrains Mono.
- **Solver**: IDA\* in a Web Worker (`solver/solverWorker.js`), shared by the solver page, hints and free-play par. The solver page's board entry state is `solver/entry.js`.
- **Daily boards**: precomputed in `daily/boards.json`, each with its par and an optimal solution.
- **Leaderboard**: a Firebase Cloud Function with Firestore (`functions/`, see `functions/README.md`).
- **Markdown for agents**: a request with `Accept: text/markdown` for `/`, `/daily/N`, `/solver/` or `/leaderboard/` gets a Markdown version of the page (`Content-Type: text/markdown`, plus an `x-markdown-tokens` estimate) from a Netlify Edge Function (`netlify/edge-functions/markdown.js`); browsers get HTML as usual. The Markdown is built from the pages' HTML into `markdown/` by `node scripts/make-markdown.js`; rerun it after changing page copy (CI fails if it's out of date). The same function adds RFC 8288 `Link` headers to those pages, pointing agents at the Markdown copy (`rel="describedby"` and `rel="alternate"`), the API catalog, the manifest and the sitemap.
- **Play inside AI chats (prototype)**: `/mcp` is a small MCP server (`netlify/edge-functions/mcp.js`) whose one tool, `play_daily`, shows today's board as an [MCP App](https://modelcontextprotocol.io/extensions/apps/overview) in chat apps that support it. The game is `netlify/mcp-app.html`, with the site's tokens, puzzle and scoring code and its own quick hint search (`netlify/mcp-hints.js`) inlined by `node scripts/make-mcp-app.js`; rerun it after changing any of those or `daily/boards.json` (CI fails if it's out of date). Scores stay in the chat: nothing is sent to the leaderboard.
- **API catalog**: `/.well-known/api-catalog` (RFC 9727) lists the leaderboard API's read-only part, described in `api/openapi.json` and `api/leaderboard.md`. Only `GET /daily/{n}/leaderboard` is documented; the write endpoints the game uses are deliberately left out.
- **Installable app (PWA)**: `manifest.webmanifest` plus a service worker (`sw.js`, registered by `js/pwa.js`). Pages and files come from the network first and fall back to the last cached copy offline, so the daily, free play and the solver all work without a connection; the leaderboard needs one. Add a new page's files to `SHELL` in `sw.js` and bump `VERSION`. The icons in `assets/icons/` are drawn by `scripts/make-icons.js`.

# **Running Locally**

```bash
git clone https://github.com/justinpobrien/quindici.git
cd quindici
python3 -m http.server 8000
```

Then open http://localhost:8000. A local server is required, because the daily boards are loaded with `fetch`.

- `?today=YYYY-MM-DD` previews any day's daily (local servers only).
- Locally, the leaderboard talks to the Firebase emulators (`cd functions && npm run serve`); add `?api=prod` to use the live API.
- URLs: `/` today's daily, `/daily/N` a specific daily (past ones are practice), `/?mode=free` free play, `/?board=<hex>` free play on a given board. Links between the game and the solver use `#board=<hex>` instead, which each page tidies to `?board=`, so search engines see one address per page. `/daily/N` is a Netlify rewrite (`_redirects`), so on a plain local server use `/?daily=N` instead; older `?daily=N` links still work everywhere.
- Local results, streaks and the in-progress daily are stored in `localStorage` under `quindici.v1`.
- Tests (all run on every pull request by `.github/workflows/test.yml`):
  - `node --test tests/scoring.test.js tests/solver.test.js tests/markdown.test.js tests/seo.test.js tests/mcp.test.js`
  - in `functions/`: `npm test` (unit) and `npm run test:emulator` (API against the emulators)
  - in `tests/`: `npm install`, then `npm run test:daily`, `npm run test:solver`, `npm run test:pwa` and `npm run test:leaderboard` (headless Chrome; the leaderboard suite starts the emulators)
- Local emulators use the `demo-quindici` project, which needs no login and never touches production. They read `functions/.secret.local` (`TOKEN_SECRET=anything`) and `functions/.env.local` (`QUINDICI_RELEASE_OFFSET_MS=34560000000`, so every daily counts as released).

## Upkeep: the daily boards

`daily/boards.json` covers **2026-11-11 to 2027-11-10** (Daily No. 1–365). Before it runs out, append the next year (takes about 15 minutes); dates and numbering continue automatically:

```
node scripts/extend-daily.js --days 365
```

Then redeploy the Cloud Function so the server knows the new boards: `firebase deploy --only functions`.

A weekly GitHub Action (`.github/workflows/daily-runway.yml`) opens an issue when fewer than 60 days of boards are left. Check by hand with `node scripts/check-daily-runway.js`.

The committed `daily/boards.json` is the source of truth. The generator is seeded by date, but it skips any candidate board that takes more than 4 seconds to solve, so a rerun on a different machine can occasionally pick a different (equally valid) board for a date. Never regenerate dates that are already live. (Boards No. 1–365 were generated for a 2026-12-01 start and moved 20 days earlier when launch moved to 2026-11-11, so regenerating those dates would not reproduce them.)

# **License**

This project is open source under the [MIT License](LICENSE.txt).
