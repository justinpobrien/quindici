// Solver page in headless Chrome: copying a board, checking it, the solution, the can't-be-solved path, and SEO markup.
// Run: cd tests && npm install && npm run test:solver   (no emulator needed)
const http = require('http');
const H = require('./helpers');
const { sleep, text, visible } = H;

const SAMPLE = '1b2ad7f6c849e035';      // the designs' board: 50 moves
const UNSOLVABLE = '1b2ad7e6c849f035';  // 14 and 15 swapped
const view = (p) => p.$eval('#solver', m => m.dataset.view);
const cells = (p) => p.evaluate(() => Array.from(document.querySelectorAll('#board [data-index]')).map(b => b.dataset.tile ? Number(b.dataset.tile) : (b.classList.contains('cell-gap') ? 0 : null)));
const events = (p) => p.evaluate(() => (window.dataLayer || []).filter(a => a[0] === 'event').map(a => a[1]));
const fetchText = (url) => new Promise((resolve, reject) => {
    http.get(url, (res) => { let body = ''; res.on('data', c => { body += c; }); res.on('end', () => resolve(body)); }).on('error', reject);
});
async function typeCode(p, code) {
    for (const k of code) await p.keyboard.press(k);
}
async function noSideScroll(p) {
    return p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

(async () => {
    const { server, base } = await H.serve();
    const browser = await H.launch();
    const t = H.runner();
    const open = await H.opener(browser, base, t.errors);
    const { check } = t;

    try {
        // --- SEO: everything a crawler needs is in the HTML as served, before any script runs
        const html = await fetchText(base + '/solver/');
        check('title', html.includes('<title>15 Puzzle Solver: Step-by-Step Optimal Solution | Quindici</title>'));
        check('meta description', /<meta name="description" content="Copy your sliding puzzle onto the board/.test(html));
        check('canonical', html.includes('<link rel="canonical" href="https://quindici.io/solver/">'));
        check('one h1', (html.match(/<h1[\s>]/g) || []).length === 1 && /<h1[^>]*>15 Puzzle Solver/.test(html));
        for (const h of ['How to use the 15 puzzle solver', 'Can every 15 puzzle be solved?', 'How to solve a 15 puzzle by hand', 'How many moves does it take?', 'Questions']) {
            check(`article heading in HTML: ${h}`, html.includes(`>${h}</h2>`));
        }
        const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
        const faq = ld['@graph'].find(g => g['@type'] === 'FAQPage');
        check('JSON-LD: app and 4 questions', ld['@graph'].some(g => g['@type'] === 'WebApplication') && faq.mainEntity.length === 4);
        const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        check('every marked-up answer is visible on the page', faq.mainEntity.every(q => {
            const first = q.acceptedAnswer.text.split('. ')[0].replace(/\.$/, '');
            return plain.includes(first);
        }));

        // --- Entry: keyboard, in reading order
        let p = await open('/solver/');
        check('starts on entry, Solve disabled', (await view(p)) === 'entry' && await p.$eval('#solveButton', b => b.disabled));
        check('15 tray tiles', (await p.$$eval('#tray .tray-tile', b => b.length)) === 15);
        check('first square is NEXT', await p.$eval('#board [data-index="0"]', b => b.classList.contains('cell-next')));
        await typeCode(p, '1b2ad7f6c');
        check('9 placed', (await text(p, '#placedLabel')) === '9 of 15 placed');
        check('code fills in live', (await p.$eval('#code', i => i.value)) === '1b2ad7f6c·······');
        check('tray ghosts placed tiles', (await p.$$eval('#tray .tray-used', d => d.length)) === 9 && (await p.$$eval('#tray > *', d => d.length)) === 15);
        check('remaining note', /Place 6 more tiles/.test(await text(p, '#solveNote')));
        check('live region announces', /12 placed, row 3, column 1\. 6 left\./.test(await text(p, '#announce')));
        check('events: board started', (await events(p)).includes('solver_board_started'));

        await p.keyboard.press('Backspace');
        check('Backspace takes the last tile back', (await cells(p))[8] === null && (await text(p, '#placedLabel')) === '8 of 15 placed');
        await p.keyboard.down('Control'); await p.keyboard.press('z'); await p.keyboard.up('Control');
        check('Ctrl+Z undoes', (await cells(p))[8] === 12);

        await typeCode(p, '849e');
        await p.keyboard.press('Space');          // gap
        await typeCode(p, '35');
        check('board full and checked', (await text(p, '#placedLabel')) === '15 of 15 placed' && await visible(p, '#checkOk') &&
            !(await p.$eval('#solveButton', b => b.disabled)));
        check('code complete', (await p.$eval('#code', i => i.value)) === SAMPLE);
        check('URL carries the board', (await p.evaluate(() => location.search)) === '?board=' + SAMPLE);
        check('events: board completed (solvable)', (await p.evaluate(() => window.dataLayer.some(a => a[0] === 'event' && a[1] === 'solver_board_completed' && a[2].solvable === true))));

        // --- Solve and follow
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => document.getElementById('solver').dataset.view === 'solution', { timeout: 30000 });
        check('50 moves', (await text(p, '#movesCount')) === '50 moves');
        check('h1 keeps its text on the solution', /^15 Puzzle Solver/.test(await text(p, '#title')));
        check('step 1: slide 8 down', (await text(p, '#stepCount')) === 'STEP 1 OF 50' && (await text(p, '#stepTitle')) === 'Slide 8 ↓' &&
            (await text(p, '#stepLine')) === 'Move tile 8 down into the gap.');
        check('lifted tile carries its arrow', (await p.$eval('#board .is-lifted', t => t.textContent)) === '8↓');
        check('50 move chips', (await p.$$eval('#moves .move-chip', b => b.length)) === 50);
        for (let i = 0; i < 19; i++) await p.keyboard.press('ArrowRight');
        check('→ advances: step 20 is 9 left', (await text(p, '#stepCount')) === 'STEP 20 OF 50' && (await text(p, '#stepTitle')) === 'Slide 9 ←');
        check('progress', (await text(p, '#scrubCount')) === '19 / 50 done');
        await p.keyboard.press('ArrowLeft');
        check('← goes back', (await text(p, '#stepCount')) === 'STEP 19 OF 50');
        await p.click('#moves li:nth-child(40) button');
        check('chip jumps to its step', (await text(p, '#stepCount')) === 'STEP 40 OF 50');
        await p.keyboard.press('End');
        check('end: Solved! card', await visible(p, '#doneCard') && !(await visible(p, '#stepCard')) && /all 50 moves/.test(await text(p, '#doneLine')));
        check('end: board solved', await p.$eval('#boardWrap', w => w.classList.contains('is-solved')));
        check('events: solution shown, finished', (await events(p)).includes('solver_solution_shown') && (await events(p)).includes('solver_finished_steps'));
        check('play link', (await p.$eval('#playLink', a => a.getAttribute('href'))) === '../?board=' + SAMPLE);
        check('gif.js is not loaded up front', await p.evaluate(() => typeof GIF === 'undefined' && !document.querySelector('script[src*="gif"]')));
        // Catch the download instead of letting the browser save the file.
        await p.evaluate(() => { HTMLAnchorElement.prototype.click = function () { if (this.download) window.__download = this.download; }; });
        await p.click('#gifButton');
        await p.waitForFunction(() => window.__download, { timeout: 30000 });
        check('Download GIF loads gif.js and builds the GIF', (await p.evaluate(() => window.__download)) === SAMPLE + '.gif' &&
            (await text(p, '#gifButton')) === 'Download GIF' && (await events(p)).includes('solver_gif_downloaded'));
        await p.keyboard.press('Home');
        await p.keyboard.press('p');
        await sleep(1600);
        const auto = await text(p, '#stepCount');
        check('P auto-plays', auto !== 'STEP 1 OF 50' && (await text(p, '#playButton')) === 'Pause', auto);
        await p.keyboard.press('p');

        // Back returns to the filled board; the solution is kept for that board
        await p.goBack();
        await sleep(100);
        check('Back returns to entry with the board', (await view(p)) === 'entry' && (await p.$eval('#code', i => i.value)) === SAMPLE);
        check('events: max step reported', (await p.evaluate(() => window.dataLayer.some(a => a[0] === 'event' && a[1] === 'solver_step_advanced' && a[2].max_step === 50))));
        await p.click('#solveButton');
        await p.waitForFunction(() => document.getElementById('solver').dataset.view === 'solution');
        await p.click('#editButton');
        await sleep(100);
        check('Edit board returns to entry', (await view(p)) === 'entry');

        // Editing: click a tile to take it back, then the tray and the cursor
        await p.click('#board [data-index="0"]');
        check('clicking a tile takes it back', (await cells(p))[0] === null && await p.$eval('#board [data-index="0"]', b => b.classList.contains('cell-next')));
        check('URL drops the unfinished board', (await p.evaluate(() => location.search)) === '');
        await p.click('#tray [data-tile="1"]');
        check('clicking a tray tile drops it on NEXT', (await cells(p))[0] === 1);
        await p.click('#clearButton');
        check('Clear empties the board', (await cells(p)).every(v => v === null));
        await p.click('#undoButton');
        check('Undo reverts Clear', (await p.$eval('#code', i => i.value)) === SAMPLE);
        await p.context.close();

        // --- Two quick digits make 10–15; hex keys too; arrows move the cursor
        p = await open('/solver/');
        await p.keyboard.press('1'); await p.keyboard.press('3');
        check('"1" then "3" places 13', (await cells(p))[0] === 13 && (await cells(p))[1] === null);
        await sleep(700);
        await p.keyboard.press('1'); await sleep(700); await p.keyboard.press('3');
        check('slow digits place 1 then 3', (await cells(p))[1] === 1 && (await cells(p))[2] === 3);
        await p.keyboard.press('e');
        check('hex key places 14', (await cells(p))[3] === 14);
        await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowRight');
        check('arrows move the cursor', (await p.$eval('#board [data-index="9"]', b => b.classList.contains('cell-next'))) &&
            (await p.evaluate(() => document.activeElement.dataset.index)) === '9');

        // --- Drag and drop with the mouse
        const drag = async (fromSel, toSel) => {
            const a = await (await p.$(fromSel)).boundingBox();
            const b = await (await p.$(toSel)).boundingBox();
            await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
            await p.mouse.down();
            await p.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 + 20, { steps: 4 });
            await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
            await p.mouse.up();
            await sleep(50);
        };
        await drag('#tray [data-tile="7"]', '#board [data-index="15"]');
        check('drag a tray tile onto any square', (await cells(p))[15] === 7);
        await drag('#board [data-index="15"]', '#board [data-index="12"]');
        check('drag a board tile to move it', (await cells(p))[12] === 7 && (await cells(p))[15] === null);
        await drag('#tray [data-tile="5"]', '#board [data-index="12"]');
        check('drop onto a tile replaces it', (await cells(p))[12] === 5 && (await p.$$eval('#tray [data-tile="7"]', b => b.length)) === 1);
        await drag('#board [data-index="12"]', '#tray');
        check('drag a tile off the board returns it', (await cells(p))[12] === null);
        await p.context.close();

        // --- Paste a code
        p = await open('/solver/');
        await p.click('#pasteToggle');
        check('paste makes the field editable', !(await p.$eval('#code', i => i.readOnly)));
        await p.type('#code', '1b2ad7f6c849e0zz');
        check('invalid code: inline error', await visible(p, '#codeError'));
        await p.$eval('#code', i => { i.value = ''; });
        await p.type('#code', SAMPLE);
        check('valid code fills the board at once', (await text(p, '#placedLabel')) === '15 of 15 placed' && await p.$eval('#code', i => i.readOnly) &&
            !(await p.$eval('#solveButton', b => b.disabled)));
        await p.context.close();

        // --- Can't be solved: typed in, then fixed with a swap
        p = await open('/solver/');
        await typeCode(p, UNSOLVABLE);
        check('unsolvable: card replaces Solve', await visible(p, '#badCard') && !(await visible(p, '#solveBlock')));
        check('announced', /can't be solved/.test(await text(p, '#announce')));
        await p.click('#whyButton');
        check('opens the explanation', (await view(p)) === 'unsolvable' && /can't be solved/.test(await text(p, '.panel-unsolvable h2')));
        await p.click('#swapButton');
        check('swap mode: tiles become buttons', (await p.$$eval('#board button.tile', b => b.length)) === 15 && await visible(p, '#swapHint'));
        await p.evaluate(() => Array.from(document.querySelectorAll('#board button.tile')).find(b => b.textContent === '14').click());
        await p.evaluate(() => Array.from(document.querySelectorAll('#board button.tile')).find(b => b.textContent === '15').click());
        check('one swap fixes it', (await view(p)) === 'entry' && await visible(p, '#checkOk') && (await p.$eval('#code', i => i.value)) === SAMPLE);
        check('events: swap used', (await events(p)).includes('solver_unsolvable_swap_used'));
        await p.context.close();

        // --- Links
        p = await open('/solver/?board=' + UNSOLVABLE);
        check('unsolvable link opens the explanation', (await view(p)) === 'unsolvable' && (await p.$eval('#codeStatic', i => i.value)) === UNSOLVABLE);
        await p.click('#unsolvableEdit');
        check('Edit board keeps every tile', (await view(p)) === 'entry' && (await text(p, '#placedLabel')) === '15 of 15 placed');
        await p.context.close();

        p = await open('/solver/?board=nonsense');
        check('bad link: entry with an error', (await view(p)) === 'entry' && /isn't valid/.test(await text(p, '#codeError')));
        await p.context.close();

        // --- Today's daily card under the solution
        const D = H.boards[30];
        const dailyUrl = `/solver/?board=${SAMPLE}&today=${D.date}`;
        const dailyReady = (p) => p.waitForFunction(() => !document.getElementById('dailyCard').hidden, { timeout: 30000 });
        p = await open(dailyUrl);
        await dailyReady(p);
        check('daily card: play today\'s daily', (await text(p, '#dailyTitle')) === `Daily No. ${D.n}` && new RegExp(`par is ${D.par} moves`).test(await text(p, '#dailyLine')) &&
            (await text(p, '#dailyGo')) === "Play today's daily" && (await p.$eval('#dailyGo', a => a.getAttribute('href'))) === '../');
        check('daily card: shown event', await p.evaluate((n) => window.dataLayer.some(a => a[0] === 'event' && a[1] === 'solver_daily_prompt_shown' && a[2].n === n && a[2].state === 'play'), D.n));
        await p.evaluate(() => document.getElementById('dailyGo').addEventListener('click', e => e.preventDefault()));
        await p.click('#dailyGo');
        check('daily card: click event', await p.evaluate(() => window.dataLayer.some(a => a[0] === 'event' && a[1] === 'solver_daily_prompt_clicked' && a[2].state === 'play')));

        await p.evaluate((n) => localStorage.setItem('quindici.v1', JSON.stringify({ results: {}, inProgress: { n, board: [], moves: 3 }, streak: { current: 0, best: 0, lastN: null } })), D.n);
        // Reopen the full URL: the page tidies it to ?board= only, which would drop the ?today= override.
        await p.goto(base + dailyUrl, { waitUntil: 'networkidle0' });
        await dailyReady(p);
        check('daily card: resume a started daily', (await text(p, '#dailyGo')) === 'Resume the daily');

        await p.evaluate((n) => localStorage.setItem('quindici.v1', JSON.stringify({ results: { [n]: { moves: 52, hints: 0, seconds: 90, score: 900 } }, inProgress: null, streak: { current: 4, best: 4, lastN: n } })), D.n);
        await p.goto(base + dailyUrl, { waitUntil: 'networkidle0' });
        await dailyReady(p);
        check('daily card: solved shows moves, par and streak', (await text(p, '#dailyTitle')) === `Daily No. ${D.n}: 52 moves` &&
            (await text(p, '#dailyLine')).startsWith(`Par was ${D.par}. Your streak is 4 days.`) &&
            (await p.$eval('#dailyGo', a => a.getAttribute('href'))) === '../leaderboard/');
        await p.context.close();

        p = await open(`/solver/?board=${SAMPLE}&today=2026-01-01`);
        await p.waitForFunction(() => document.getElementById('solver').dataset.view === 'solution', { timeout: 30000 });
        await sleep(300);
        check('daily card: hidden when there is no daily', await p.$eval('#dailyCard', c => c.hidden));
        await p.context.close();

        // --- Phones: tap to place, one column, next six moves only
        p = await open('/solver/', { w: 390, h: 844, phone: true });
        await p.tap('#tray [data-tile="1"]');
        check('phone: tap places on NEXT', (await cells(p))[0] === 1);
        check('phone: no sideways scroll on entry', await noSideScroll(p));
        await p.context.close();
        p = await open('/solver/?board=' + SAMPLE, { w: 390, h: 844, phone: true });
        await p.waitForFunction(() => document.getElementById('solver').dataset.view === 'solution', { timeout: 30000 });
        check('phone: next six moves, no full list', (await p.$$eval('#upcoming li', l => l.length)) === 6 && !(await visible(p, '.move-list')));
        check('phone: no sideways scroll on the solution', await noSideScroll(p));
        await p.context.close();
    } finally {
        t.finish();
        await browser.close();
        server.close();
    }
})();
