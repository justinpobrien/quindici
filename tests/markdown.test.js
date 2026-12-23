// Markdown for agents: the generated pages are current, and the edge function negotiates on Accept.
// Run: node --test tests/markdown.test.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const load = () => import(path.join(ROOT, 'netlify', 'edge-functions', 'markdown.js'));

// Stands in for Netlify's context.next(): the static HTML response.
const context = { next: async () => new Response('<!DOCTYPE html><title>x</title>', { headers: { 'Content-Type': 'text/html; charset=UTF-8' } }) };
const call = async (url, accept, method = 'GET') => {
    const { default: handler } = await load();
    return handler(new Request('https://quindici.io' + url, { method, headers: accept ? { Accept: accept } : {} }), context);
};

test('markdown/ matches the HTML (run node scripts/make-markdown.js if not)', () => {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-markdown.js'), '--check'], { stdio: 'pipe' });
});

test('Accept: text/markdown gets Markdown', async () => {
    const res = await call('/solver/', 'text/markdown');
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/markdown/);
    assert.match(res.headers.get('vary'), /Accept/);
    const body = await res.text();
    assert.match(body, /^# 15 Puzzle Solver/);
    assert.match(body, /## Can every 15 puzzle be solved\?/);
    assert.strictEqual(Number(res.headers.get('x-markdown-tokens')), Math.ceil(body.length / 4));
});

test('each page and alias maps to its Markdown', async () => {
    const cases = { '/': /^# Daily 15 Puzzle/, '/daily/31': /^# Daily 15 Puzzle/, '/solver/?board=1b2ad7f6c849e035': /^# 15 Puzzle Solver/, '/leaderboard/': /^# Leaderboard/ };
    for (const [url, re] of Object.entries(cases)) {
        assert.match(await (await call(url, 'text/markdown')).text(), re, url);
    }
});

test('browsers and plain clients still get HTML', async () => {
    const browser = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
    for (const accept of [browser, '*/*', null, 'text/html, text/markdown;q=0.5', 'text/markdown;q=0']) {
        const res = await call('/solver/', accept);
        assert.match(res.headers.get('content-type'), /^text\/html/, String(accept));
        assert.match(res.headers.get('vary'), /Accept/);
    }
});

test('Markdown preferred over HTML, or equal, wins', async () => {
    const { wantsMarkdown } = await load();
    assert.ok(wantsMarkdown('text/markdown, text/html;q=0.9'));
    assert.ok(wantsMarkdown('text/markdown, text/html'));
    assert.ok(wantsMarkdown('text/markdown;q=0.8, */*;q=0.1'));
    assert.ok(!wantsMarkdown('text/html, text/markdown;q=0.9'));
});

test('HEAD gets the headers without a body', async () => {
    const res = await call('/leaderboard/', 'text/markdown', 'HEAD');
    assert.match(res.headers.get('content-type'), /^text\/markdown/);
    assert.strictEqual(await res.text(), '');
});

test('paths without a Markdown page pass through', async () => {
    const { pageFor } = await load();
    assert.strictEqual(pageFor('/solver/solver.js'), null);
    assert.strictEqual(pageFor('/sitemap.xml'), null);
    assert.strictEqual(pageFor('/leaderboards/'), null);
});

test('pages advertise their Markdown in Link headers (RFC 8288)', async () => {
    for (const [url, page] of [['/', 'index'], ['/daily/31', 'index'], ['/solver/', 'solver'], ['/leaderboard/', 'leaderboard']]) {
        const link = (await call(url, null)).headers.get('link');
        assert.ok(link.includes(`</markdown/${page}.md>; rel="describedby"; type="text/markdown"`), url);
        assert.ok(link.includes(`</markdown/${page}.md>; rel="alternate"; type="text/markdown"`), url);
        assert.ok(link.includes('</manifest.webmanifest>; rel="manifest"'), url);
        assert.ok(link.includes('</.well-known/api-catalog>; rel="api-catalog"'), url);
    }
    const md = (await call('/solver/', 'text/markdown')).headers.get('link');
    assert.ok(md.includes('</solver/>; rel="canonical"'));
    assert.ok(!md.includes('describedby'));
});

test('API catalog (RFC 9727) points at an OpenAPI description that exists', () => {
    const fs = require('fs');
    const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, '.well-known', 'api-catalog'), 'utf8'));
    assert.ok(Array.isArray(catalog.linkset) && catalog.linkset.length > 0);
    for (const entry of catalog.linkset) {
        assert.match(entry.anchor, /^https:\/\//);
        for (const rel of ['service-desc', 'service-doc']) {
            const href = entry[rel][0].href;
            assert.match(href, /^https:\/\/quindici\.io\//, rel);
            assert.ok(fs.existsSync(path.join(ROOT, new URL(href).pathname)), href);
        }
    }
    const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'api', 'openapi.json'), 'utf8'));
    assert.match(spec.openapi, /^3\./);
    for (const ops of Object.values(spec.paths)) assert.deepStrictEqual(Object.keys(ops), ['get'], 'read-only');
    assert.strictEqual(spec.servers[0].url, catalog.linkset[0].anchor);
});
