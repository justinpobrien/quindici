// The /mcp server that puts the daily inside AI chats: both protocol eras, and what it must not leak.
// Run: node --test tests/mcp.test.js
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const load = () => import(path.join(ROOT, 'netlify', 'edge-functions', 'mcp.js'));
const MODERN = '2026-07-28';
const APP_URI = 'ui://quindici/daily.html';

async function post(body, headers = {}) {
    const { default: handler } = await load();
    const res = await handler(new Request('https://quindici.io/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
    }));
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}
const legacy = (method, params = {}) => post({ jsonrpc: '2.0', id: 1, method, params });
const modern = (method, params = {}, headers = {}) => post(
    { jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': MODERN } } },
    { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': method, ...(params.name || params.uri ? { 'Mcp-Name': params.name || params.uri } : {}), ...headers });

test('netlify/mcp-app.js matches its sources (run node scripts/make-mcp-app.js if not)', () => {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-mcp-app.js'), '--check'], { stdio: 'pipe' });
});

test('initialize agrees on a version and advertises MCP Apps', async () => {
    const { body } = await legacy('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.strictEqual(body.result.protocolVersion, '2025-06-18');
    assert.strictEqual(body.result.serverInfo.name, 'quindici');
    assert.ok(body.result.capabilities.extensions['io.modelcontextprotocol/ui']);
    assert.strictEqual((await legacy('initialize', { protocolVersion: '1999-01-01' })).body.result.protocolVersion, '2025-11-25');
});

test('notifications get 202 with no body', async () => {
    const res = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    assert.strictEqual(res.status, 202);
    assert.strictEqual(res.body, null);
});

test('the tool points at a UI resource that can be read', async () => {
    const [tool] = (await legacy('tools/list')).body.result.tools;
    assert.strictEqual(tool.name, 'play_daily');
    assert.match(tool._meta.ui.resourceUri, /^ui:\/\/quindici\/daily-[0-9a-f]{10}\.html$/);
    const [page] = (await legacy('resources/read', { uri: tool._meta.ui.resourceUri })).body.result.contents;
    assert.strictEqual(page.mimeType, 'text/html;profile=mcp-app');
    assert.match(page.text, /^<!DOCTYPE html>/);
    assert.ok(!/\{\{[\w./-]+\}\}/.test(page.text), 'every source is inlined');
    assert.ok(!/<script[^>]+src=/.test(page.text), 'no external scripts');
});

test('play_daily sends only dailies that are out somewhere, without solutions', async () => {
    const { dailiesAt } = await load();
    assert.deepStrictEqual(dailiesAt(Date.parse('2026-12-17T06:00:00Z')).map(d => d.date), ['2026-12-16', '2026-12-17']);
    assert.deepStrictEqual(dailiesAt(Date.parse('2026-12-17T11:00:00Z')).map(d => d.date), ['2026-12-16', '2026-12-17', '2026-12-18']);
    assert.deepStrictEqual(dailiesAt(Date.parse('2026-12-17T13:00:00Z')).map(d => d.date), ['2026-12-17', '2026-12-18']);
    const { body } = await legacy('tools/call', { name: 'play_daily', arguments: {} });
    assert.strictEqual(body.result.content[0].type, 'text');
    assert.ok(!JSON.stringify(body).includes('solution"'));
});

test('2026-07-28: discover, caching hints and the same tool', async () => {
    const found = await modern('server/discover');
    assert.ok(found.body.result.supportedVersions.includes(MODERN));
    const list = (await modern('tools/list')).body.result;
    assert.strictEqual(list.resultType, 'complete');
    assert.ok(list.ttlMs > 0 && list.cacheScope === 'public');
    assert.strictEqual((await modern('tools/call', { name: 'play_daily' })).body.result.resultType, 'complete');
    assert.strictEqual((await modern('resources/read', { uri: APP_URI })).body.result.contents.length, 1);
});

test('2026-07-28: bad headers, versions and methods are refused as specified', async () => {
    const mismatch = await modern('tools/call', { name: 'play_daily' }, { 'Mcp-Name': 'other' });
    assert.deepStrictEqual([mismatch.status, mismatch.body.error.code], [400, -32020]);
    const old = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } } }, { 'MCP-Protocol-Version': '1900-01-01' });
    assert.deepStrictEqual([old.status, old.body.error.code], [400, -32022]);
    const missing = await modern('prompts/list');
    assert.deepStrictEqual([missing.status, missing.body.error.code], [404, -32601]);
});

test('errors: unknown tool, unknown resource, bad JSON, GET', async () => {
    assert.strictEqual((await legacy('tools/call', { name: 'nope' })).body.error.code, -32602);
    assert.strictEqual((await legacy('resources/read', { uri: 'ui://nope' })).body.error.code, -32602);
    assert.strictEqual((await legacy('nope')).body.error.code, -32601);
    assert.strictEqual((await post('{')).status, 400);
    const { default: handler } = await load();
    assert.strictEqual((await handler(new Request('https://quindici.io/mcp'))).status, 405);
});

test('an app address from an older version still opens the game', async () => {
    const { body } = await legacy('resources/read', { uri: APP_URI });
    assert.strictEqual(body.result.contents[0].uri, APP_URI);
});

test('hints: shortest when there is time, and always a working solution', () => {
    const P = require('../js/puzzle.js');
    const H = require('../netlify/mcp-hints.js');
    const boards = require('../daily/boards.json');
    const play = (board, tiles) => tiles.reduce((b, t) => P.applyMove(b, t), board);
    for (const d of boards.slice(0, 10)) {
        const start = P.fromHex(d.hex);
        const near = play(start, d.solution.slice(0, -25));
        assert.strictEqual(H.solve(near, [{ weight: 1, ms: 10000 }]).length, 25, `No. ${d.n}`);
        const quick = H.solve(start, [{ weight: 2, ms: 10000 }]);
        assert.ok(P.isGoal(play(start, quick)));
        assert.ok(quick.length >= d.par);
    }
});
