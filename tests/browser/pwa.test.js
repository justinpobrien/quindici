// Installable app: manifest, icons, service worker, and the game and solver working offline.
// Run: cd tests && npm install && npm run test:pwa   (no emulator needed)
const H = require('./helpers');
const { text, boards } = H;

const SAMPLE = '1b2ad7f6c849e035';  // 50 moves

(async () => {
    const { server, base } = await H.serve();
    const browser = await H.launch();
    const t = H.runner();
    const open = await H.opener(browser, base, t.errors);
    const { check } = t;

    try {
        let p = await open('/');
        const head = await p.evaluate(() => ({
            manifest: document.querySelector('link[rel="manifest"]')?.getAttribute('href'),
            apple: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href'),
        }));
        check('game links the manifest and Apple icon', head.manifest === '/manifest.webmanifest' && head.apple === '/assets/icons/apple-touch-icon.png');
        for (const page of ['/solver/', '/leaderboard/', '/404.html']) {
            const res = await fetch(base + page).then(r => r.text());
            check(`${page} links the manifest and pwa.js`, res.includes('rel="manifest"') && res.includes('/js/pwa.js'));
        }

        const manifest = await fetch(base + '/manifest.webmanifest').then(r => r.json());
        check('manifest: name, standalone, start URL', manifest.short_name === 'Quindici' && manifest.display === 'standalone' && manifest.start_url === '/');
        check('manifest: 192, 512 and maskable icons', ['192x192', '512x512'].every(s => manifest.icons.some(i => i.sizes === s && i.purpose === 'any')) &&
            manifest.icons.some(i => i.purpose === 'maskable'));
        const icons = manifest.icons.map(i => i.src).concat(head.apple);
        const statuses = await Promise.all(icons.map(src => fetch(base + src).then(r => r.status)));
        check('every icon is served', statuses.every(s => s === 200), statuses.join(','));

        // The worker installs, caches the shell, and takes control after a reload.
        await p.evaluate(() => navigator.serviceWorker.ready);
        await p.reload({ waitUntil: 'networkidle0' });
        check('service worker controls the page', await p.evaluate(() => !!navigator.serviceWorker.controller));
        const missing = await p.evaluate(async () => {
            const cache = await caches.open((await caches.keys()).find(k => k.startsWith('quindici-v')));
            const want = ['/', '/solver/', '/leaderboard/', '/js/game.js', '/solver/solverWorker.js', '/solver/gif.js', '/daily/boards.json'];
            const have = await Promise.all(want.map(u => cache.match(u)));
            return want.filter((u, i) => !have[i]);
        });
        check('shell is precached', missing.length === 0, missing.join(', '));
        const cdp = await p.createCDPSession();
        // The test's isolated contexts count as incognito, where Chrome never offers install.
        const installabilityErrors = (await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.filter(e => e.errorId !== 'in-incognito');
        check('Chrome considers the site installable', installabilityErrors.length === 0, JSON.stringify(installabilityErrors));

        // --- Online, requests still go to the network first (a new deploy shows up at once)
        const fromNetwork = await p.evaluate(async () => {
            const res = await fetch('/daily/boards.json', { cache: 'no-store' });
            return res.ok && (await res.json()).length;
        });
        check('online: requests still reach the network', fromNetwork === boards.length);

        // --- Offline: shut the server down. (Puppeteer's offline mode doesn't reach the service worker.)
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));

        await p.goto(base + '/solver/?board=' + SAMPLE, { waitUntil: 'load' });
        await p.waitForFunction(() => document.getElementById('solver').dataset.view === 'solution', { timeout: 30000 });
        check('offline: solver solves a linked board', (await text(p, '#movesCount')) === '50 moves');

        await p.goto(base + '/daily/2', { waitUntil: 'load' });
        await p.waitForSelector('#board .tile');
        check('offline: /daily/2 opens the game on Daily No. 2', /^Daily 15 puzzle\s*No\. 2/.test(await text(p, '#title')), await text(p, '#title'));

        await p.goto(base + '/?mode=free', { waitUntil: 'load' });
        await p.waitForSelector('#board .tile');
        check('offline: free play loads', (await p.$$eval('#board .tile', b => b.length)) === 15);

        await p.goto(base + '/never-visited/', { waitUntil: 'load' });
        check('offline: an uncached page falls back to the game', !!(await p.$('#board')));

        await p.context.close();
    } catch (error) {
        check('no exception', false, error.stack);
    } finally {
        t.finish();
        await browser.close();
        server.close();
    }
})();
