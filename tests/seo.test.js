// Every page in the sitemap names itself as canonical, so Google doesn't pick its own
// canonical among the many addresses that serve the same HTML (/daily/N, ?board=, /index.html…).
// Run: node --test tests/seo.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const locs = [...fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);

test('sitemap lists pages', () => assert.ok(locs.length >= 3));

for (const loc of locs) {
    test(`${loc} is its own canonical`, () => {
        const file = path.join(ROOT, new URL(loc).pathname, 'index.html');
        const html = fs.readFileSync(file, 'utf8');
        const canon = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map(m => m[1]);
        assert.deepStrictEqual(canon, [loc]);
        const og = html.match(/<meta property="og:url" content="([^"]+)"/);
        if (og) assert.strictEqual(og[1], loc, 'og:url');
    });
}
