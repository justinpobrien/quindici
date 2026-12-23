// solver.js: the 15 puzzle solver page. Three views on one page (main[data-view]):
//   entry       copy your board (tray, drag and drop, keyboard), checked the moment the 15th tile lands
//   unsolvable  why, plus a two-tile swap that always fixes it
//   solution    the shortest solution, one slide at a time
// Board state for the entry screen lives in entry.js; the search runs in solverWorker.js.
(function () {
    'use strict';

    const P = window.Puzzle;
    const E = window.SolverEntry;
    const $ = (id) => document.getElementById(id);
    const SPEEDS = [1, 2, 4];
    const STEP_MS = 700;          // auto-play at 1×
    const SLOW_MS = 3000;         // when "still searching" appears
    const TWO_DIGIT_MS = 600;     // "1" then "3" within this places 13
    const GIF_SIZE = 360;
    const DIRECTION_WORD = { left: 'left', right: 'right', up: 'up', down: 'down' };

    const el = {
        main: $('solver'),
        board: $('board'),
        boardWrap: $('boardWrap'),
        placed: $('placedLabel'),
        tray: $('tray'),
        gap: $('gapButton'),
        undo: $('undoButton'),
        clear: $('clearButton'),
        codeForm: $('codeForm'),
        codeBlock: $('codeForm'),
        code: $('code'),
        codeError: $('codeError'),
        pasteToggle: $('pasteToggle'),
        copyLinks: document.querySelectorAll('.js-copy-link'),
        checkOk: $('checkOk'),
        solve: $('solveButton'),
        solveNote: $('solveNote'),
        solveBlock: $('solveBlock'),
        badCard: $('badCard'),
        why: $('whyButton'),
        unsolvableEdit: $('unsolvableEdit'),
        swap: $('swapButton'),
        swapHint: $('swapHint'),
        codeStatic: $('codeStatic'),
        edit: $('editButton'),
        movesCount: $('movesCount'),
        scrub: $('scrub'),
        scrubCount: $('scrubCount'),
        stepCard: $('stepCard'),
        stepChip: $('stepChip'),
        stepCount: $('stepCount'),
        stepTitle: $('stepTitle'),
        stepLine: $('stepLine'),
        doneCard: $('doneCard'),
        doneLine: $('doneLine'),
        prev: $('prevButton'),
        next: $('nextButton'),
        play: $('playButton'),
        speed: $('speedButton'),
        moves: $('moves'),
        upcomingWrap: $('upcomingWrap'),
        upcoming: $('upcoming'),
        gif: $('gifButton'),
        playLink: $('playLink'),
        dailyCard: $('dailyCard'),
        dailyEyebrow: $('dailyEyebrow'),
        dailyTitle: $('dailyTitle'),
        dailyLine: $('dailyLine'),
        dailyGo: $('dailyGo'),
        help: $('helpDialog'),
        announce: $('announce'),
        toast: $('toast'),
    };

    const state = {
        view: 'entry',
        entry: E.initial(),
        pasting: false,
        pending: null,         // { at, time, historyLength } after a "1", in case a second digit follows
        // solving
        worker: null,
        solvingHex: null,
        slowTimer: null,
        // solution
        start: null,           // board the solution is for
        solvedHex: null,
        solution: null,        // tile numbers, one per move
        steps: [],             // { tile, direction, before, after }
        step: 0,               // moves done so far
        playing: null,
        speed: 0,
        // can't be solved
        swapping: false,
        picked: -1,
        // misc
        lockedHex: null,       // today's daily, until it has been solved on this device
        daily: null,           // today's entry from daily/boards.json, for the "today's daily" card
        dailyShown: false,     // the card's analytics event, once per solution
        buildingGif: false,
        dragging: null,
        stats: { started: false, maxStep: 0, reported: true, finished: false },
    };

    function track(name, params) {
        if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    }

    // ---------- daily lock ----------

    // Today's daily stays locked here until it has been solved on this device. A courtesy, not security.
    function todayKey() {
        const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
        const override = local && new URLSearchParams(window.location.search).get('today');
        if (override && /^\d{4}-\d{2}-\d{2}$/.test(override)) return override;
        const d = new Date();
        const pad = (n) => (n < 10 ? '0' : '') + n;
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
    const today = todayKey();
    const lockReady = fetch('../daily/boards.json')
        .then(r => (r.ok ? r.json() : []))
        .then(list => {
            const daily = list.find(d => d.date === today);
            if (daily) state.daily = daily;
            if (daily && !(window.QStorage && window.QStorage.result(daily.n))) state.lockedHex = daily.hex;
        })
        .catch(() => {})
        .then(() => render());

    // ---------- entry ----------

    const status = () => E.status(state.entry);
    const posLabel = (i) => `row ${Math.floor(i / 4) + 1}, column ${(i % 4) + 1}`;

    function dispatch(action, { announce = true } = {}) {
        const before = status();
        const prevCells = state.entry.cells;
        const at = action.type === 'place' && action.at === undefined ? state.entry.cursor : action.at;
        const next = E.reduce(state.entry, action);
        if (next === state.entry) return false;
        state.entry = next;
        const changed = next.cells !== prevCells && next.cells.some((v, i) => v !== prevCells[i]);
        if (changed) {
            cancelSolve();
            state.pending = null;
            if (!state.stats.started && status().placed > 0) {
                state.stats.started = true;
                track('solver_board_started');
            }
        }
        const after = status();
        if (changed) syncUrl();
        if (changed && after.full && !before.full) {
            track('solver_board_completed', { solvable: after.solvable });
        }
        if (announce && changed) announceChange(action, at, after);
        render();
        return true;
    }

    function announceChange(action, at, after) {
        let msg = '';
        if (action.type === 'place') {
            const where = ', ' + posLabel(at);
            msg = action.tile === 0 ? `Gap marked${where}.` : `${action.tile} placed${where}.`;
            if (!after.full) msg += ` ${after.remaining} left.`;
        } else if (action.type === 'remove') {
            msg = `Tile taken back. ${after.remaining} left.`;
        } else if (action.type === 'undo') {
            msg = 'Undone.';
        } else if (action.type === 'clear') {
            msg = 'Board cleared.';
        } else if (action.type === 'load') {
            msg = 'Board filled in from the code.';
        }
        if (after.full) msg += after.solvable ? ' Board checked. This one can be solved.' : " Board checked. This board can't be solved.";
        say(msg);
    }

    function say(message) {
        // Clear first so the same message is announced again.
        el.announce.textContent = '';
        requestAnimationFrame(() => { el.announce.textContent = message; });
    }

    function syncUrl() {
        const st = status();
        const url = st.full ? '?board=' + P.toHex(st.board) : window.location.pathname;
        history.replaceState(history.state, '', url);
    }

    function placeTile(tile, at) {
        return dispatch(at === undefined ? { type: 'place', tile } : { type: 'place', tile, at });
    }

    // Typed digits: 1–9 place at once; "1" then 0–5 quickly turns that 1 into 10–15. a–f place 10–15.
    function typeKey(key) {
        const now = performance.now();
        const p = state.pending;
        if (p && now - p.time < TWO_DIGIT_MS && /^[0-5]$/.test(key)) {
            state.pending = null;
            if (state.entry.history.length === p.historyLength) dispatch({ type: 'undo' }, { announce: false });
            placeTile(10 + Number(key), p.at);
            return;
        }
        if (key === '0') { placeTile(0); return; }
        if (/^[1-9]$/.test(key)) {
            const at = state.entry.cursor;
            const placed = placeTile(Number(key));
            state.pending = placed && key === '1' ? { at, time: now, historyLength: state.entry.history.length } : null;
            return;
        }
        if (/^[a-f]$/i.test(key)) placeTile(parseInt(key, 16));
    }

    function moveCursor(delta) {
        const c = state.entry.cursor;
        let n = c + delta;
        if (delta === -1 && c % 4 === 0) n = c;
        if (delta === 1 && c % 4 === 3) n = c;
        if (n < 0 || n > 15) n = c;
        dispatch({ type: 'focus', at: n }, { announce: false });
        focusCursor();
    }

    function backspace() {
        const c = state.entry.cursor;
        if (state.entry.cells[c] !== null) dispatch({ type: 'remove', at: c });
        else if (c > 0) {
            if (state.entry.cells[c - 1] !== null) dispatch({ type: 'remove', at: c - 1 });
            else dispatch({ type: 'focus', at: c - 1 }, { announce: false });
        }
        focusCursor();
    }

    function focusCursor() {
        const cell = el.board.querySelector(`[data-index="${state.entry.cursor}"]`);
        if (cell) cell.focus({ preventScroll: false });
    }

    // ---------- board code ----------

    function setPasting(on) {
        state.pasting = on;
        el.codeBlock.classList.toggle('is-pasting', on);
        el.code.readOnly = !on;
        el.code.placeholder = on ? '1b2ad7f6c849e035' : '';
        el.pasteToggle.innerHTML = on ? 'Cancel' : '<span class="desktop-only">Paste a code instead</span><span class="phone-only">Paste a code</span>';
        setCodeError('');
        if (on) {
            el.code.value = '';
            el.code.focus();
        } else {
            el.code.value = E.code(state.entry);
        }
    }

    function setCodeError(message) {
        el.codeError.textContent = message;
        el.codeError.hidden = !message;
        el.code.setAttribute('aria-invalid', message ? 'true' : 'false');
    }

    function tryCode(text, { final }) {
        const value = text.trim();
        if (!value) { setCodeError(''); return; }
        let board;
        try {
            board = P.parseBoard(value);
        } catch (error) {
            const tooEarly = !final && /^[0-9a-f]{0,15}$/i.test(value);
            setCodeError(tooEarly ? '' : error.message);
            return;
        }
        setPasting(false);
        dispatch({ type: 'load', board });
        const st = status();
        track('solver_code_pasted', { solvable: st.solvable });
        if (!st.solvable) setView('unsolvable');
    }

    function boardLink() {
        const st = status();
        const hex = state.view === 'solution' && state.start ? P.toHex(state.start) : st.full ? P.toHex(st.board) : null;
        return hex ? new URL('?board=' + hex, window.location.href.split('?')[0]).href : null;
    }

    async function copyLink() {
        const url = boardLink();
        if (!url) return;
        try {
            await navigator.clipboard.writeText(url);
            toast('Link copied');
        } catch (e) {
            toast(url, 5000);
        }
        track('solver_link_copied', { view: state.view });
    }

    // ---------- views ----------

    function setView(view, { push = false } = {}) {
        if (state.view === 'solution' && view !== 'solution') {
            stop();
            reportSteps();
        }
        if (view !== 'unsolvable') setSwapping(false);
        state.view = view;
        el.main.dataset.view = view;
        if (push) history.pushState({ view }, '', window.location.search);
        render();
    }

    function editBoard() {
        // Back out of the solution in history when Solve put it there, so Back and Edit agree.
        if (history.state && history.state.view === 'solution') history.back();
        else setView('entry');
    }

    window.addEventListener('popstate', (e) => {
        const view = e.state && e.state.view;
        const st = status();
        if (view === 'solution' && state.solution && st.full && P.toHex(st.board) === state.solvedHex) setView('solution');
        else setView(st.full && st.solvable === false && view === 'unsolvable' ? 'unsolvable' : 'entry');
    });

    function setSwapping(on) {
        state.swapping = on;
        state.picked = -1;
        el.swap.setAttribute('aria-pressed', String(on));
        el.swap.textContent = on ? 'Cancel swap' : 'Swap two tiles';
        el.swapHint.hidden = !on;
    }

    function pickForSwap(i) {
        if (state.picked === -1) {
            state.picked = i;
            say(`Tile ${state.entry.cells[i]} picked. Now pick the tile to swap it with.`);
            render();
            return;
        }
        if (state.picked === i) { state.picked = -1; render(); return; }
        const a = state.picked;
        const ta = state.entry.cells[a], tb = state.entry.cells[i];
        setSwapping(false);
        dispatch({ type: 'swap', a, b: i }, { announce: false });
        track('solver_unsolvable_swap_used');
        const st = status();
        say(`Swapped ${ta} and ${tb}. ` + (st.solvable ? 'Board checked. This one can be solved.' : "This board still can't be solved."));
        setView(st.solvable ? 'entry' : 'unsolvable');
        if (st.solvable) el.solve.focus();
    }

    // ---------- solving ----------

    async function solve({ push = true } = {}) {
        const st = status();
        if (!st.full || !st.solvable || state.worker) return;
        const board = st.board;
        const hex = P.toHex(board);
        await lockReady;
        if (state.lockedHex === hex) { render(); return; }
        if (state.solvedHex === hex && state.solution) { showSolution(push); return; }

        track('solver_solve_clicked');
        const started = performance.now();
        const worker = new Worker('solverWorker.js');
        state.worker = worker;
        state.solvingHex = hex;
        state.bound = 0;
        state.slowTimer = setTimeout(() => { state.slow = true; render(); }, SLOW_MS);
        state.slow = false;
        render();
        say('Finding the shortest solution.');

        worker.onmessage = (e) => {
            const msg = e.data;
            if (msg.type === 'progress') {
                state.bound = msg.bound;
                if (state.slow) render();
                return;
            }
            finishSolve();
            if (msg.type === 'error') {
                toast(msg.message);
                return;
            }
            const ms = Math.round(performance.now() - started);
            setSolution(board, msg.solution);
            track('solver_solution_shown', { moves: msg.solution.length, solve_ms: ms });
            showSolution(push);
        };
        worker.onerror = (error) => {
            console.error('Solver worker error:', error);
            finishSolve();
            toast('Something went wrong while solving.');
        };
        worker.postMessage({ board });
    }

    function finishSolve() {
        if (state.worker) state.worker.terminate();
        state.worker = null;
        state.solvingHex = null;
        clearTimeout(state.slowTimer);
        state.slow = false;
        render();
    }

    function cancelSolve() {
        if (state.worker) finishSolve();
    }

    function setSolution(board, moves) {
        stop();
        state.start = board;
        state.solvedHex = P.toHex(board);
        state.solution = moves;
        state.steps = E.steps(board, moves);
        state.step = 0;
        state.stats.maxStep = 0;
        state.stats.reported = false;
        state.stats.finished = false;

        el.moves.textContent = '';
        state.steps.forEach((s, i) => {
            const li = document.createElement('li');
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'move-chip row-' + P.homeRow(s.tile);
            b.textContent = s.tile + P.ARROWS[s.direction];
            b.dataset.step = String(i);
            b.setAttribute('aria-label', `Step ${i + 1}: slide ${s.tile} ${s.direction}`);
            li.appendChild(b);
            el.moves.appendChild(li);
        });
        el.scrub.max = String(moves.length);
        el.playLink.href = '../#board=' + state.solvedHex;
    }

    function showSolution(push) {
        state.stats.reported = false;
        state.dailyShown = false;
        setView('solution', { push });
        say(`${state.solution.length} moves. ` + stepSentence());
        // Keep keyboard users on the main action after pressing Solve; a page opened from a link starts at the top.
        if (push) el.next.focus({ preventScroll: true });
        window.scrollTo({ top: 0 });
    }

    // ---------- playback ----------

    function go(step) {
        if (!state.solution) return;
        const total = state.solution.length;
        state.step = Math.max(0, Math.min(total, step));
        if (state.step > state.stats.maxStep) state.stats.maxStep = state.step;
        if (state.step === total && total > 0 && !state.stats.finished) {
            state.stats.finished = true;
            track('solver_finished_steps', { moves: total });
        }
        render();
    }

    function play() {
        if (!state.solution || state.solution.length === 0) return;
        if (state.playing) { stop(); return; }
        if (state.step >= state.solution.length) go(0);
        state.playing = setInterval(tick, STEP_MS / SPEEDS[state.speed]);
        render();
    }

    function tick() {
        if (state.step >= state.solution.length) { stop(); return; }
        go(state.step + 1);
        if (state.step >= state.solution.length) stop();
    }

    function stop() {
        if (!state.playing) return;
        clearInterval(state.playing);
        state.playing = null;
        render();
    }

    function cycleSpeed() {
        state.speed = (state.speed + 1) % SPEEDS.length;
        const label = SPEEDS[state.speed] + '×';
        el.speed.textContent = label;
        el.speed.setAttribute('aria-label', 'Auto-play speed, ' + label);
        if (state.playing) {
            clearInterval(state.playing);
            state.playing = setInterval(tick, STEP_MS / SPEEDS[state.speed]);
        }
    }

    // How far people get through their solution: once per solution, when they leave it.
    function reportSteps() {
        if (state.stats.reported || !state.solution) return;
        state.stats.reported = true;
        track('solver_step_advanced', { max_step: state.stats.maxStep, moves: state.solution.length });
    }
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden' && state.view === 'solution') reportSteps();
    });

    function stepSentence() {
        const s = state.steps[state.step];
        if (!s) return state.solution.length ? 'Solved! Your puzzle should now read 1 to 15.' : 'This board is already solved.';
        return `Step ${state.step + 1} of ${state.solution.length}: slide ${s.tile} ${DIRECTION_WORD[s.direction]}.`;
    }

    // ---------- rendering ----------

    function render() {
        if (state.view === 'solution') renderSolution();
        else if (state.view === 'unsolvable') renderUnsolvable();
        else renderEntry();
        const linkable = !!boardLink();
        el.copyLinks.forEach(b => { b.disabled = !linkable; });
    }

    function renderEntry() {
        const st = status();
        const cells = state.entry.cells;
        const cursor = state.entry.cursor;
        const hadFocus = el.board.contains(document.activeElement);
        const dragFrom = state.dragging && state.dragging.from;

        el.board.className = 'board board-entry';
        el.board.setAttribute('role', 'grid');
        el.board.setAttribute('aria-label', 'Your board, 4 by 4');
        el.boardWrap.classList.remove('is-solved');
        el.board.textContent = '';
        for (let r = 0; r < 4; r++) {
            const row = document.createElement('div');
            row.className = 'board-row';
            row.setAttribute('role', 'row');
            for (let c = 0; c < 4; c++) {
                const i = r * 4 + c;
                const v = cells[i];
                const slot = document.createElement('div');
                slot.className = 'cell-slot';
                slot.setAttribute('role', 'gridcell');
                const b = document.createElement('button');
                b.type = 'button';
                b.dataset.index = String(i);
                b.tabIndex = i === cursor ? 0 : -1;
                if (v > 0) {
                    const home = P.isHome(v, i);
                    b.className = 'cell tile row-' + P.homeRow(v) + (home ? ' is-home' : '') + (dragFrom === i ? ' is-dragging' : '');
                    b.textContent = v;
                    b.dataset.tile = String(v);
                    b.title = 'Click to take this tile back';
                    b.setAttribute('aria-label', `Tile ${v}, ${posLabel(i)}` + (home ? ', in place' : ''));
                } else if (v === 0 || (st.full && v === null)) {
                    b.className = 'cell cell-gap';
                    b.textContent = 'GAP';
                    b.setAttribute('aria-label', `Gap, ${posLabel(i)}`);
                } else if (i === cursor) {
                    b.className = 'cell cell-next';
                    b.innerHTML = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M11 4v14M4 11h14"></path></svg>NEXT';
                    b.setAttribute('aria-label', `Next square, ${posLabel(i)}`);
                } else {
                    b.className = 'cell cell-open';
                    b.setAttribute('aria-label', `Empty square, ${posLabel(i)}`);
                }
                slot.appendChild(b);
                row.appendChild(slot);
            }
            el.board.appendChild(row);
        }
        if (hadFocus) focusCursor();

        el.placed.textContent = `${st.placed} of 15 placed`;

        // Tray: placed tiles stay as ghosts so the tray never reflows.
        el.tray.textContent = '';
        for (let n = 1; n <= 15; n++) {
            if (st.used.has(n)) {
                const ghost = document.createElement('div');
                ghost.className = 'tray-used';
                ghost.textContent = n;
                ghost.setAttribute('aria-label', `Tile ${n}, placed`);
                el.tray.appendChild(ghost);
            } else {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'tile tray-tile row-' + P.homeRow(n);
                b.textContent = n;
                b.dataset.tile = String(n);
                b.setAttribute('aria-label', `Place tile ${n}`);
                el.tray.appendChild(b);
            }
        }

        el.undo.disabled = state.entry.history.length === 0;
        el.clear.disabled = cells.every(v => v === null);
        el.gap.disabled = cells[cursor] === 0;
        if (!state.pasting) el.code.value = E.code(state.entry);

        // Check + Solve
        const hex = st.full ? P.toHex(st.board) : null;
        const solving = !!state.worker;
        const locked = st.full && st.solvable && hex === state.lockedHex;
        el.badCard.hidden = !(st.full && st.solvable === false);
        el.solveBlock.hidden = !el.badCard.hidden;
        el.checkOk.hidden = !(st.full && st.solvable && !locked);
        el.solve.disabled = !(st.full && st.solvable) || locked || solving;
        el.solve.classList.toggle('is-solving', solving);
        el.solve.textContent = solving ? 'Finding the shortest solution…' : 'Solve';
        el.solve.setAttribute('aria-busy', String(solving));
        let note = '';
        if (!st.full) {
            note = `Place ${st.remaining} more tile${st.remaining === 1 ? '' : 's'}. We check the board the moment the last one lands.`;
        } else if (locked) {
            note = "This is today's daily. The solver unlocks once you've solved it yourself.";
        } else if (solving && state.slow) {
            note = 'Still searching, hard boards can take up to a minute.' + (state.bound ? ` No solution is shorter than ${state.bound} moves.` : '');
        }
        el.solveNote.textContent = note;
        el.solveNote.hidden = !note;
    }

    function renderUnsolvable() {
        const st = status();
        const board = st.board || state.entry.cells.map(v => v || 0);
        el.board.className = 'board' + (state.swapping ? ' is-swapping' : '');
        el.board.setAttribute('role', 'group');
        el.board.setAttribute('aria-label', state.swapping ? 'Your board: pick two tiles to swap' : 'Your board, all tiles placed');
        el.boardWrap.classList.remove('is-solved');
        el.board.textContent = '';
        board.forEach((v, i) => {
            if (v === 0) {
                const gap = document.createElement('div');
                gap.className = 'gap-cell';
                gap.textContent = 'GAP';
                gap.setAttribute('aria-label', `Gap, ${posLabel(i)}`);
                el.board.appendChild(gap);
                return;
            }
            const t = document.createElement(state.swapping ? 'button' : 'div');
            t.className = 'tile row-' + P.homeRow(v) + (P.isHome(v, i) ? ' is-home' : '') + (state.picked === i ? ' is-picked' : '');
            t.textContent = v;
            t.setAttribute('aria-label', `Tile ${v}, ${posLabel(i)}` + (state.picked === i ? ', picked' : ''));
            if (state.swapping) {
                t.type = 'button';
                t.dataset.index = String(i);
                t.setAttribute('aria-pressed', String(state.picked === i));
            }
            el.board.appendChild(t);
        });
        el.placed.textContent = `${st.placed} of 15 placed`;
        el.codeStatic.value = st.full ? P.toHex(st.board) : '';
    }

    // ---------- today's daily ----------

    // Solver visitors are the biggest pool of new players, so the solution ends with a nudge
    // toward today's daily: play it, resume it, or (once solved) how it went.
    function dailyPrompt() {
        const d = state.daily;
        const S = window.QStorage;
        if (!d) return null;
        const result = S && S.result(d.n);
        if (result) {
            const streak = S.streak();
            const days = streak && streak.lastN === d.n ? streak.current : 0;
            return {
                state: 'solved',
                eyebrow: "Today's daily · solved",
                title: `Daily No. ${d.n}: ${result.moves} ${result.moves === 1 ? 'move' : 'moves'}`,
                line: `Par was ${d.par}.` + (days > 1 ? ` Your streak is ${days} days.` : '') + ' A new board arrives at midnight.',
                go: 'See the leaderboard',
                href: '../leaderboard/',
            };
        }
        if (S && S.inProgress(d.n)) {
            return {
                state: 'resume',
                eyebrow: "Today's daily",
                title: `Daily No. ${d.n}`,
                line: `You've started today's board. Pick up where you left off and try to match par, ${d.par} moves.`,
                go: 'Resume the daily',
                href: '../',
            };
        }
        return {
            state: 'play',
            eyebrow: "Today's daily",
            title: `Daily No. ${d.n}`,
            line: `Everyone gets the same board today, scored against its shortest solution: par is ${d.par} moves. This one you solve yourself.`,
            go: "Play today's daily",
            href: '../',
        };
    }

    function renderDaily() {
        const prompt = dailyPrompt();
        el.dailyCard.hidden = !prompt;
        if (!prompt) return;
        el.dailyCard.dataset.state = prompt.state;
        el.dailyEyebrow.textContent = prompt.eyebrow;
        el.dailyTitle.textContent = prompt.title;
        el.dailyLine.textContent = prompt.line;
        el.dailyGo.textContent = prompt.go;
        el.dailyGo.href = prompt.href;
        if (!state.dailyShown) {
            state.dailyShown = true;
            track('solver_daily_prompt_shown', { n: state.daily.n, state: prompt.state });
        }
    }

    function renderSolution() {
        const total = state.solution.length;
        const step = state.step;
        const board = step < total ? state.steps[step].before : (total ? state.steps[total - 1].after : state.start);
        const next = state.steps[step];

        el.board.className = 'board';
        el.board.setAttribute('role', 'group');
        el.board.setAttribute('aria-label', `Board after ${step} of ${total} moves`);
        el.board.textContent = '';
        board.forEach((v, i) => {
            if (v === 0) {
                const empty = document.createElement('div');
                empty.className = 'cell-empty';
                empty.setAttribute('aria-hidden', 'true');
                el.board.appendChild(empty);
                return;
            }
            const home = P.isHome(v, i);
            const t = document.createElement('div');
            t.className = 'tile row-' + P.homeRow(v) + (home ? ' is-home' : '');
            t.textContent = v;
            let label = `Tile ${v}` + (home ? ', in place' : '');
            if (next && next.tile === v) {
                t.classList.add('is-lifted');
                const arrow = document.createElement('span');
                arrow.className = 'tile-arrow';
                arrow.setAttribute('aria-hidden', 'true');
                arrow.textContent = P.ARROWS[next.direction];
                t.appendChild(arrow);
                label += `, slide ${next.direction} next`;
            }
            t.setAttribute('aria-label', label);
            el.board.appendChild(t);
        });
        el.boardWrap.classList.toggle('is-solved', P.isGoal(board));

        el.movesCount.innerHTML = `<span class="n">${total}</span> ${total === 1 ? 'move' : 'moves'}`;

        el.stepCard.hidden = !next;
        el.doneCard.hidden = !!next;
        if (next) {
            el.stepChip.className = 'step-chip tile row-' + P.homeRow(next.tile);
            el.stepChip.textContent = next.tile;
            el.stepCount.textContent = `STEP ${step + 1} OF ${total}`;
            el.stepTitle.textContent = `Slide ${next.tile} ${P.ARROWS[next.direction]}`;
            el.stepTitle.setAttribute('aria-label', `Slide ${next.tile} ${next.direction}`);
            el.stepLine.textContent = `Move tile ${next.tile} ${DIRECTION_WORD[next.direction]} into the gap.`;
        } else {
            el.doneLine.textContent = total
                ? `That's all ${total} moves. Your puzzle should now read 1 to 15.`
                : 'This board is already solved: it reads 1 to 15.';
        }
        renderDaily();

        el.scrub.value = String(step);
        el.scrub.disabled = total === 0;
        el.scrubCount.textContent = `${step} / ${total} done`;
        el.prev.disabled = step === 0;
        el.next.disabled = step >= total;
        el.play.disabled = total === 0;
        el.play.textContent = state.playing ? 'Pause' : 'Auto-play';
        el.gif.disabled = total === 0 || state.buildingGif;

        Array.from(el.moves.children).forEach((li, i) => {
            const b = li.firstChild;
            b.classList.toggle('is-done', i < step);
            b.classList.toggle('is-current', i === step);
            if (i === step) b.setAttribute('aria-current', 'step');
            else b.removeAttribute('aria-current');
        });

        el.upcoming.textContent = '';
        const upcoming = state.steps.slice(step + 1, step + 7);
        upcoming.forEach((s) => {
            const li = document.createElement('li');
            li.className = 'row-' + P.homeRow(s.tile);
            li.textContent = s.tile + P.ARROWS[s.direction];
            li.setAttribute('aria-label', `Slide ${s.tile} ${s.direction}`);
            el.upcoming.appendChild(li);
        });
        el.upcomingWrap.hidden = upcoming.length === 0;
    }

    function toast(message, ms = 2400) {
        el.toast.textContent = message;
        el.toast.classList.add('is-visible');
        clearTimeout(toast.timer);
        toast.timer = setTimeout(() => el.toast.classList.remove('is-visible'), ms);
    }

    // ---------- drag and drop (pointer events, so pen and touch work too) ----------

    const DRAG_START_PX = 6;
    let suppressClick = false;

    function onPointerDown(e) {
        if (state.view !== 'entry' || e.button !== 0) return;
        const src = e.target.closest('[data-tile]');
        if (!src) return;
        // Phones place by tapping; dragging there would fight page scrolling.
        if (e.pointerType === 'touch' && window.matchMedia('(max-width: 640px)').matches) return;
        const from = src.dataset.index === undefined ? -1 : Number(src.dataset.index);
        state.dragging = { tile: Number(src.dataset.tile), from, x: e.clientX, y: e.clientY, src, active: false, ghost: null, pointerId: e.pointerId, target: null };
    }

    function onPointerMove(e) {
        const d = state.dragging;
        if (!d || e.pointerId !== d.pointerId) return;
        if (!d.active) {
            if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_START_PX) return;
            d.active = true;
            const rect = d.src.getBoundingClientRect();
            const ghost = document.createElement('div');
            ghost.className = 'drag-ghost row-' + P.homeRow(d.tile);
            ghost.style.background = getComputedStyle(d.src).backgroundColor;
            ghost.style.width = rect.width + 'px';
            ghost.style.height = rect.height + 'px';
            ghost.textContent = d.tile;
            document.body.appendChild(ghost);
            d.ghost = ghost;
            d.src.classList.add('is-dragging');
        }
        e.preventDefault();
        d.ghost.style.left = e.clientX + 'px';
        d.ghost.style.top = e.clientY + 'px';
        const over = document.elementFromPoint(e.clientX, e.clientY);
        const cell = over && over.closest('#board [data-index]');
        if (d.target && d.target !== cell) d.target.classList.remove('is-drop-target');
        d.target = cell;
        if (cell) cell.classList.add('is-drop-target');
    }

    function onPointerUp(e) {
        const d = state.dragging;
        if (!d || e.pointerId !== d.pointerId) return;
        state.dragging = null;
        if (!d.active) return;
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        d.ghost.remove();
        d.src.classList.remove('is-dragging');
        if (d.target) d.target.classList.remove('is-drop-target');
        if (e.type === 'pointercancel') { render(); return; }
        if (d.target) {
            const at = Number(d.target.dataset.index);
            if (at !== d.from) placeTile(d.tile, at);
            else render();
        } else if (d.from !== -1) {
            // A board tile dropped off the board goes back to the tray.
            dispatch({ type: 'remove', at: d.from });
        } else {
            render();
        }
    }

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove, { passive: false });
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerUp);
    // Stop the browser's own drag of the button text.
    document.addEventListener('dragstart', (e) => { if (e.target.closest && e.target.closest('#board, #tray')) e.preventDefault(); });

    // ---------- events ----------

    el.board.addEventListener('click', (e) => {
        if (suppressClick) return;
        const cell = e.target.closest('[data-index]');
        if (!cell) return;
        const i = Number(cell.dataset.index);
        if (state.view === 'unsolvable') {
            if (state.swapping) pickForSwap(i);
            return;
        }
        if (state.view !== 'entry') return;
        const v = state.entry.cells[i];
        if (v === null) dispatch({ type: 'focus', at: i }, { announce: false });
        else dispatch({ type: 'remove', at: i });
        focusCursor();
    });

    el.tray.addEventListener('click', (e) => {
        if (suppressClick) return;
        const b = e.target.closest('[data-tile]');
        if (b) placeTile(Number(b.dataset.tile));
    });

    el.gap.addEventListener('click', () => placeTile(0));
    el.undo.addEventListener('click', () => dispatch({ type: 'undo' }));
    el.clear.addEventListener('click', () => dispatch({ type: 'clear' }));
    el.solve.addEventListener('click', () => solve());
    el.why.addEventListener('click', () => setView('unsolvable'));
    el.unsolvableEdit.addEventListener('click', () => setView('entry'));
    el.swap.addEventListener('click', () => { setSwapping(!state.swapping); render(); });
    el.edit.addEventListener('click', editBoard);

    el.pasteToggle.addEventListener('click', () => setPasting(!state.pasting));
    el.code.addEventListener('input', () => { if (state.pasting) tryCode(el.code.value, { final: false }); });
    el.code.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.pasting) { setPasting(false); el.pasteToggle.focus(); } });
    el.codeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (state.pasting) tryCode(el.code.value, { final: true });
    });
    el.copyLinks.forEach(b => b.addEventListener('click', copyLink));

    el.scrub.addEventListener('input', () => { stop(); go(Number(el.scrub.value)); });
    el.prev.addEventListener('click', () => { stop(); go(state.step - 1); });
    el.next.addEventListener('click', () => { stop(); go(state.step + 1); });
    el.play.addEventListener('click', play);
    el.speed.addEventListener('click', cycleSpeed);
    el.gif.addEventListener('click', downloadGif);
    el.dailyGo.addEventListener('click', () => {
        if (state.daily) track('solver_daily_prompt_clicked', { n: state.daily.n, state: el.dailyCard.dataset.state });
    });
    ['pointerenter', 'focus', 'touchstart'].forEach(type =>
        el.gif.addEventListener(type, () => loadGifLib().catch(() => {}), { passive: true, once: true }));
    el.moves.addEventListener('click', (e) => {
        const b = e.target.closest('[data-step]');
        if (b) { stop(); go(Number(b.dataset.step)); }
    });

    $('helpButton').addEventListener('click', () => el.help.showModal());
    el.help.addEventListener('click', (e) => {
        if (e.target === el.help || e.target.closest('[data-close]')) el.help.close();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target.closest && e.target.closest('input'))) {
            if (el.help.open) el.help.close(); else el.help.showModal();
            e.preventDefault();
            return;
        }
        if (el.help.open) return;
        const t = e.target;
        if (t && t.closest && t.closest('input, textarea, select')) return;
        const inBoard = !!(t && t.closest && t.closest('#board'));
        // Space and Enter on a focused control outside the board activate it, as usual.
        const onControl = !inBoard && !!(t && t.closest && t.closest('button, a, summary'));

        if (state.view === 'entry') {
            if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
                dispatch({ type: 'undo' });
                e.preventDefault();
                return;
            }
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            switch (e.key) {
                case 'ArrowLeft': moveCursor(-1); break;
                case 'ArrowRight': moveCursor(1); break;
                case 'ArrowUp': moveCursor(-4); break;
                case 'ArrowDown': moveCursor(4); break;
                case 'Backspace': case 'Delete': backspace(); break;
                case ' ':
                    if (onControl) return;
                    placeTile(0);
                    break;
                case 'Enter':
                    if (onControl) return;
                    if (!el.solve.disabled) solve();
                    break;
                default:
                    if (/^[0-9a-f]$/i.test(e.key)) { typeKey(e.key.toLowerCase()); break; }
                    return;
            }
            e.preventDefault();
            return;
        }

        if (e.ctrlKey || e.metaKey || e.altKey) return;

        if (state.view === 'unsolvable') {
            if (e.key === 'Escape' && state.swapping) { setSwapping(false); render(); e.preventDefault(); }
            return;
        }

        if (state.view === 'solution') {
            switch (e.key) {
                case ' ':
                    if (onControl) return;
                    stop(); go(state.step + 1);
                    break;
                case 'ArrowRight': stop(); go(state.step + 1); break;
                case 'ArrowLeft': stop(); go(state.step - 1); break;
                case 'p': case 'P': play(); break;
                case 'Home': stop(); go(0); break;
                case 'End': stop(); go(Infinity); break;
                default: return;
            }
            e.preventDefault();
        }
    });

    // ---------- GIF ----------

    const COLORS = {
        bg: '#1D1A3A', panel: '#2A2654', solved: '#245C47', ink: '#120F26', line: '#4A4585', text: '#FFF6E5',
        rows: ['#FF9EC7', '#FFE27A', '#8DE8EC', '#C9B3FF'], home: '#8EF0A8',
    };

    function drawFrame(ctx, board, lifted) {
        const s = GIF_SIZE;
        const solved = P.isGoal(board);
        ctx.fillStyle = COLORS.bg;
        ctx.fillRect(0, 0, s, s);

        // Board tray with its hard shadow
        const m = 12, shadow = 6, tray = s - 2 * m - shadow;
        roundRect(ctx, m + shadow, m + shadow, tray, tray, 18, COLORS.ink);
        roundRect(ctx, m, m, tray, tray, 18, solved ? COLORS.solved : COLORS.panel, COLORS.ink, 3);

        const pad = 12, gap = 9;
        const cell = (tray - 2 * pad - 3 * gap) / 4;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `400 ${Math.round(cell * 0.42)}px Bungee, "Arial Black", sans-serif`;

        board.forEach((v, i) => {
            let x = m + pad + (i % 4) * (cell + gap);
            let y = m + pad + Math.floor(i / 4) * (cell + gap);
            if (v === 0) {
                ctx.setLineDash([6, 4]);
                roundRect(ctx, x + 1.5, y + 1.5, cell - 3, cell - 3, 9, COLORS.bg, COLORS.line, 3);
                ctx.setLineDash([]);
                return;
            }
            const isLifted = v === lifted;
            const fill = solved || P.isHome(v, i) ? COLORS.home : COLORS.rows[P.homeRow(v) - 1];
            if (isLifted) {
                x -= 3; y -= 3;
                roundRect(ctx, x + 6, y + 6, cell, cell, 9, COLORS.ink);
                roundRect(ctx, x - 3, y - 3, cell + 6, cell + 6, 11, COLORS.ink);
                roundRect(ctx, x, y, cell, cell, 9, fill, COLORS.text, 3);
            } else {
                roundRect(ctx, x + 3, y + 3, cell, cell, 9, COLORS.ink);
                roundRect(ctx, x, y, cell, cell, 9, fill, COLORS.ink, 3);
            }
            ctx.fillStyle = COLORS.ink;
            ctx.fillText(String(v), x + cell / 2, y + cell / 2 + 2);
        });
    }

    function roundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
    }

    // gif.js is only needed for the Download GIF button, so it loads on demand rather than
    // blocking the first paint. Hovering or focusing the button starts the download early.
    let gifLib = null;
    function loadGifLib() {
        if (typeof GIF !== 'undefined') return Promise.resolve();
        if (!gifLib) {
            gifLib = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'gif.js';
                script.onload = () => resolve();
                script.onerror = () => { gifLib = null; script.remove(); reject(new Error('gif.js failed to load')); };
                document.head.appendChild(script);
            });
        }
        return gifLib;
    }

    async function downloadGif() {
        if (!state.solution || state.buildingGif) return;
        state.buildingGif = true;
        render();
        el.gif.textContent = 'Building GIF…';

        try {
            await loadGifLib();
        } catch (error) {
            state.buildingGif = false;
            el.gif.textContent = 'Download GIF';
            render();
            toast('The GIF library did not load.');
            return;
        }

        try {
            await document.fonts.load('400 30px Bungee');
        } catch (e) { /* fall back to Arial Black */ }

        const canvas = $('gifCanvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const gif = new GIF({ workers: 2, quality: 10, workerScript: 'gif.worker.js', width: GIF_SIZE, height: GIF_SIZE });
        const boards = [state.start].concat(state.steps.map(s => s.after));
        const last = boards.length - 1;
        boards.forEach((board, k) => {
            drawFrame(ctx, board, k < last ? state.solution[k] : null);
            gif.addFrame(ctx, { copy: true, delay: k === 0 ? 1000 : k === last ? 2500 : 450 });
        });

        const done = () => {
            state.buildingGif = false;
            el.gif.textContent = 'Download GIF';
            render();
        };
        gif.on('progress', (p) => { el.gif.textContent = `Building GIF… ${Math.round(p * 100)}%`; });
        gif.on('finished', (blob) => {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = P.toHex(state.start) + '.gif';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            done();
            track('solver_gif_downloaded', { moves: state.solution.length });
        });
        try {
            gif.render();
        } catch (error) {
            console.error('GIF error:', error);
            toast('Could not build the GIF.');
            done();
        }
    }

    // ---------- start ----------

    // /solver/?board=<code> opens the board filled in and checked, then goes straight to its solution
    // (the game's "Watch the solution" and F key link here). Unsolvable boards open the explanation.
    // Links on the site use /solver/#board=<code>, so search engines see one solver page; the address is tidied to ?board=.
    const linked = new URLSearchParams(window.location.search).get('board') ||
        new URLSearchParams(window.location.hash.slice(1)).get('board');
    if (linked) {
        let board = null;
        try {
            board = P.parseBoard(linked);
        } catch (error) {
            setCodeError("That link's board code isn't valid. " + error.message);
        }
        if (board) {
            state.entry = E.fromBoard(board);
            history.replaceState(null, '', '?board=' + P.toHex(board));
            const st = status();
            if (!st.solvable) setView('unsolvable');
            else { render(); solve({ push: false }); }
        } else {
            render();
        }
    } else {
        render();
    }
})();
