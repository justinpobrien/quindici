// The daily as an MCP App, inside a stand-in chat app: a sandboxed frame with the default content
// security policy, talking JSON-RPC over postMessage. Run: node tests/browser/mcp-app.test.js
const http = require('http');
const path = require('path');
const { launch, runner, sleep, boards, Scoring, ROOT } = require('./helpers');

const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://fonts.gstatic.com; font-src https://fonts.googleapis.com https://fonts.gstatic.com; img-src 'self' data:; connect-src 'none'";
// The stand-in: answers ui/initialize, sends the tool result, and records everything the app says.
const HOST = `<!DOCTYPE html><body style="margin:0"><iframe id="f" sandbox="allow-scripts" style="border:0;width:100%;height:300px"></iframe><script>
window.log = []; window.viewState = JSON.parse(new URLSearchParams(location.search).get('saved') || 'null');
const f = document.getElementById('f');
const send = (m) => f.contentWindow.postMessage(Object.assign({ jsonrpc: '2.0' }, m), '*');
addEventListener('message', async (e) => {
    const m = e.data; log.push(m);
    if (m.method === 'ui/initialize') send({ id: m.id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'test', version: '1' }, hostCapabilities: { viewState: { maxBytes: 10000 } }, hostContext: { viewState } } });
    else if (m.method === 'ui/notifications/initialized') {
        send({ method: 'ui/notifications/tool-input', params: { arguments: {} } });
        send({ method: 'ui/notifications/tool-result', params: await (await fetch('/result')).json() });
    } else if (m.method === 'ui/notifications/size-changed') f.style.height = m.params.height + 'px';
    else if (m.id !== undefined) { if (m.method === 'ui/set-view-state') viewState = m.params.state; send({ id: m.id, result: {} }); }
});
f.src = '/app';
</script>`;

(async () => {
    const { check, finish, errors } = runner();
    const { default: handler } = await import(path.join(ROOT, 'netlify', 'edge-functions', 'mcp.js'));
    const rpc = async (method, params) => (await (await handler(new Request('http://x/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }))).json()).result;
    const { APP_HTML } = await import(path.join(ROOT, 'netlify', 'mcp-app.js'));

    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const daily = boards.find(b => b.date === today) || boards[0];
    // The real tool result, plus a fixed board if today is outside the year of dailies.
    const result = await rpc('tools/call', { name: 'play_daily', arguments: {} });
    if (!result.structuredContent.dailies.length) result.structuredContent.dailies = [daily];

    const server = http.createServer((req, res) => {
        const url = req.url.split('?')[0];
        if (url === '/app') { res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': CSP }); res.end(APP_HTML); }
        else if (url === '/result') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(result)); }
        else { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(HOST); }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}/`;

    const browser = await launch();
    const open = async (width, saved, reduced = true) => {
        const p = await browser.newPage();
        p.on('pageerror', e => errors.push(e.message));
        p.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
        await p.setViewport({ width, height: 900 });
        if (reduced) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await p.goto(base + (saved ? '?saved=' + encodeURIComponent(JSON.stringify(saved)) : ''), { waitUntil: 'networkidle0' });
        const f = p.frames().find(x => x.url().endsWith('/app'));
        await f.waitForFunction(() => document.getElementById('coverTitle').textContent !== 'Loading…' || !document.getElementById('solved').hidden);
        return { p, f };
    };
    const text = (f, id) => f.$eval('#' + id, e => e.textContent.trim());
    const shown = (f, id) => f.$eval('#' + id, e => !e.hidden);
    const tap = (f, n) => f.evaluate((n) => Array.from(document.querySelectorAll('#board button.tile')).find(b => Number(b.textContent) === n).click(), n);
    const sent = (p, method) => p.evaluate((m) => log.filter(x => x.method === m), method);
    const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, name + '.png') }); };

    let { p, f } = await open(700);
    check("shows today's daily", await text(f, 'title') === `Daily No. ${daily.n}`, await text(f, 'title'));
    check('board is hidden until Start', await f.$eval('#board', e => e.classList.contains('is-covered') && e.inert));
    check('no storage errors in a sandboxed frame', errors.length === 0, errors.join('; '));
    await shot(p, 'ready');
    const size = await sent(p, 'ui/notifications/size-changed');
    const overflow = () => f.evaluate(() => [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth]);
    await sleep(100);
    check('the frame fits the game with no scrolling', size.length > 0 && (await overflow()).every(v => v <= 0), String(await overflow()));

    await f.click('#coverButton');
    check('Start reveals the board', !(await f.$eval('#board', e => e.classList.contains('is-covered'))));
    await shot(p, 'playing');
    await tap(f, daily.solution[0]);
    check('a tap moves a tile', await text(f, 'moves') === '1');
    await f.click('#pause');
    check('Pause hides the board', await text(f, 'coverTitle') === 'Paused' && await shown(f, 'cover'));
    const saved = await p.evaluate(() => viewState);
    check('progress is saved with the chat app', saved && saved.moves === 1 && saved.n === daily.n);

    ({ p, f } = await open(700, saved));
    check('a reopened chat resumes the game', await text(f, 'coverTitle') === 'Paused' && await text(f, 'moves') === '1');
    await f.click('#coverButton');
    for (const tile of daily.solution.slice(1)) await tap(f, tile);
    check('solving shows the score', await shown(f, 'solved') && /you matched par/.test(await text(f, 'scoreNote')), await text(f, 'score'));
    const score = Number(await text(f, 'score'));
    const final = await p.evaluate(() => viewState);
    check('the score uses the site’s formula', score === Scoring.score({ par: daily.par, moves: daily.par, seconds: final.seconds }).score);
    const context = await sent(p, 'ui/update-model-context');
    check('the assistant is told the result', context.length === 1 && context[0].params.content[0].text.includes(`scoring ${score}`));
    await sleep(100);   // the frame resizes to the solved screen before the button is where it will stay
    await f.click('#watch');
    await sleep(100);
    const link = (await sent(p, 'ui/open-link'))[0];
    check('links open through the chat app', link.params.url.startsWith(`https://quindici.io/solver/?board=${daily.hex}&`), link.params.url);
    await sleep(100);
    check('the solved screen fits too', (await overflow()).every(v => v <= 0), String(await overflow()));
    await shot(p, 'solved');

    ({ p, f } = await open(320));
    await f.click('#coverButton');
    check('320px: no sideways scrolling, tiles at least 44px', (await overflow())[1] <= 0 && await f.$eval('button.tile', e => e.getBoundingClientRect().width >= 44));
    await shot(p, 'phone');

    // Hints: on the known route, then off it, through to a finish.
    ({ p, f } = await open(700));
    await f.click('#coverButton');
    await f.click('#hint');
    await sleep(100);
    check('a hint plays the first move of the shortest solution', await text(f, 'moves') === '1' && (await p.evaluate(() => viewState)).hints === 1);
    check('the +3 shows beside Moves', await text(f, 'movesLabel') === 'Moves +3');
    await shot(p, 'hint');
    const astray = await f.evaluate((next) => {   // a legal move that is neither the next step nor an undo
        const cells = Array.from(document.querySelectorAll('#board > *')), z = cells.findIndex(c => c.classList.contains('cell-empty'));
        const near = cells.filter((c, i) => i !== z && Math.abs((i >> 2) - (z >> 2)) + Math.abs((i & 3) - (z & 3)) === 1).map(c => Number(c.textContent));
        return near.find(t => !next.includes(t));
    }, [daily.solution[0], daily.solution[1]]);
    if (astray) await tap(f, astray);
    let used = 1, slowest = 0;
    while (!(await shown(f, 'solved')) && used < 120) {
        const t = Date.now();
        await f.click('#hint');
        await f.waitForFunction(() => !document.getElementById('hint').disabled);
        slowest = Math.max(slowest, Date.now() - t);
        used++;
    }
    await sleep(100);
    check('hints alone lead to a solved board', await shown(f, 'solved'), `${used} hints, slowest ${slowest} ms`);
    check('the finish counts the hints', (await text(f, 'scoreNote')).includes(`plus ${used} hints (+${3 * used})`), await text(f, 'scoreNote'));
    check('the assistant is told about the hints', (await sent(p, 'ui/update-model-context'))[0].params.content[0].text.includes(`plus ${used} hints`));

    // With animation, and a whole line by keyboard.
    ({ p, f } = await open(700, null, false));
    await f.click('#coverButton');
    const before = await f.$$eval('#board > *', c => c.findIndex(e => e.classList.contains('cell-empty')));
    const keyName = before % 4 < 3 ? 'ArrowLeft' : 'ArrowRight';
    const line = before % 4 < 3 ? 3 - before % 4 : 3;
    await f.focus('#board');
    await p.keyboard.down('Shift'); await p.keyboard.press(keyName); await p.keyboard.up('Shift');
    await sleep(250);
    check('Shift+arrow slides the whole row, each tile a move', await text(f, 'moves') === String(line), await text(f, 'moves'));

    await browser.close();
    server.close();
    finish();
})().catch((error) => { console.error(error); process.exit(1); });
