// Builds the Markdown versions of the site's pages in markdown/, which the edge function
// (netlify/edge-functions/markdown.js) serves to agents that send `Accept: text/markdown`.
//
// The pages are mostly interactive UI, so each one is reduced to the parts that carry real content
// (the solver's article, the game's How to play, the score explainer), read straight from the HTML.
// Run after changing page copy:   node scripts/make-markdown.js
// CI runs it with --check, which fails if markdown/ is out of date.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'markdown');
const SITE = 'https://quindici.io';

const NAV = [
    ['Daily puzzle', '/'],
    ['Free play', '/?mode=free'],
    ['15 puzzle solver', '/solver/'],
    ['Leaderboard', '/leaderboard/'],
];

const PAGES = [
    {
        file: 'index.html', out: 'index.md', url: '/',
        intro: 'An interactive game: the board is played in the browser. This page describes it.',
        sections: ['#helpDialog'],
    },
    {
        file: 'solver/index.html', out: 'solver.md', url: '/solver/',
        intro: 'An interactive tool: boards are entered and solved in the browser. A board can also be opened directly with `/solver/?board=<code>`, where the code is 16 hex digits in reading order and 0 is the gap (for example `/solver/?board=1b2ad7f6c849e035`).',
        sections: ['.solver-hero .lede', '.solver-article'],
    },
    {
        file: 'leaderboard/index.html', out: 'leaderboard.md', url: '/leaderboard/',
        intro: "Today's scores and this week's totals load live in the browser. This page explains how scores are calculated.",
        sections: ['#explainer'],
        drop: ['#halfLife'],
        fix: (md) => md.replace(/ \(\s*today\)/, ''),
    },
];

// ---------- a small HTML parser (enough for this site's own markup) ----------

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);

function decode(s) {
    return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
        if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
        return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', times: '×', middot: '·', rarr: '→', larr: '←' }[e.toLowerCase()] ?? m;
    });
}

function parse(html) {
    const root = { tag: '#root', attrs: {}, children: [] };
    const stack = [root];
    const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-z0-9-]+)\s*>|<([a-z0-9-]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/gi;
    let m;
    while ((m = re.exec(html))) {
        const top = stack[stack.length - 1];
        if (m[5] !== undefined) { top.children.push({ text: decode(m[5]) }); continue; }
        if (m[1]) {
            const tag = m[1].toLowerCase();
            const i = stack.map(n => n.tag).lastIndexOf(tag);
            if (i > 0) stack.length = i;
            continue;
        }
        if (!m[2]) continue;
        const tag = m[2].toLowerCase();
        const attrs = {};
        for (const a of (m[3] || '').matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
            attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
        }
        const node = { tag, attrs, children: [] };
        top.children.push(node);
        if (RAW.has(tag)) {
            const end = html.indexOf(`</${tag}`, re.lastIndex);
            re.lastIndex = end < 0 ? html.length : html.indexOf('>', end) + 1;
            continue;
        }
        if (!VOID.has(tag) && !m[4]) stack.push(node);
    }
    return root;
}

// Selectors: "#id", ".class", "tag", and descendant chains of those ("main .lede").
function matches(node, simple) {
    if (!node.tag || node.tag[0] === '#') return false;
    if (simple[0] === '#') return node.attrs.id === simple.slice(1);
    if (simple[0] === '.') return (node.attrs.class || '').split(/\s+/).includes(simple.slice(1));
    return node.tag === simple;
}
function select(node, selector, found = []) {
    const [first, ...rest] = selector.trim().split(/\s+/);
    for (const child of node.children || []) {
        if (matches(child, first)) {
            if (rest.length) select(child, rest.join(' '), found); else found.push(child);
        }
        select(child, selector, found);
    }
    return [...new Set(found)];
}

// ---------- HTML to Markdown ----------

const SKIP_TAGS = new Set(['script', 'style', 'svg', 'button', 'input', 'select', 'textarea', 'form', 'img', 'canvas', 'template', 'noscript']);
// Duplicate phone copy, decorative boards and visually hidden helpers never reach the Markdown.
const SKIP_CLASSES = ['phone-only', 'phase-board', 'dialog-head-close', 'sheet-handle'];

function skip(node, drop) {
    if (SKIP_TAGS.has(node.tag)) return true;
    if (node.attrs['aria-hidden'] === 'true') return true;
    const cls = (node.attrs.class || '').split(/\s+/);
    if (SKIP_CLASSES.some(c => cls.includes(c))) return true;
    return drop.some(sel => matches(node, sel));
}

function absolute(href, base) {
    try { return new URL(href, SITE + base).href; } catch (e) { return href; }
}

function inline(node, ctx) {
    if (node.text !== undefined) return node.text.replace(/\s+/g, ' ');
    if (skip(node, ctx.drop)) return '';
    const inner = () => node.children.map(c => inline(c, ctx)).join('');
    switch (node.tag) {
        case 'strong': case 'b': { const t = inner().trim(); return t ? `**${t}**` : ''; }
        case 'em': case 'i': { const t = inner().trim(); return t ? `*${t}*` : ''; }
        case 'code': case 'kbd': { const t = inner().trim(); return t ? '`' + t + '`' : ''; }
        case 'sup': return '^(' + inner().trim() + ')';
        case 'br': return '\n';
        case 'a': {
            const t = inner().trim();
            const href = node.attrs.href;
            return href && t ? `[${t}](${absolute(href, ctx.base)})` : t;
        }
        default: return inner();
    }
}

const BLOCK = new Set(['p', 'div', 'section', 'article', 'aside', 'main', 'header', 'footer', 'nav', 'dialog', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'table', 'details', 'summary', 'figure', 'figcaption']);
const isBlock = (n) => n.tag && BLOCK.has(n.tag);
const clean = (s) => s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();

// Returns a list of Markdown blocks.
function blocks(node, ctx) {
    if (node.text !== undefined || skip(node, ctx.drop)) return [];
    const tag = node.tag;
    if (/^h[1-6]$/.test(tag)) {
        const t = clean(inline(node, ctx));
        return t ? ['#'.repeat(Math.min(6, Number(tag[1]) + ctx.shift)) + ' ' + t] : [];
    }
    if (tag === 'ul' || tag === 'ol') {
        const items = node.children.filter(c => c.tag === 'li' && !skip(c, ctx.drop));
        const lines = items.map((li, i) => (tag === 'ol' ? `${i + 1}. ` : '- ') + clean(inline(li, ctx)).replace(/\n/g, '\n   '));
        return lines.length ? [lines.join('\n')] : [];
    }
    if (tag === 'dl') {
        const out = [];
        let term = null;
        for (const c of node.children) {
            if (c.tag === 'dt') term = clean(inline(c, ctx));
            if (c.tag === 'dd') { out.push(`- ${term ? term + ': ' : ''}${clean(inline(c, ctx))}`); term = null; }
        }
        return out.length ? [out.join('\n')] : [];
    }
    if (tag === 'pre') {
        const t = inline(node, ctx).trim();
        return t ? ['```\n' + t + '\n```'] : [];
    }
    // A container of blocks recurses; anything else is one paragraph of inline content.
    if (!node.children.some(isBlock) && tag !== '#root') {
        const t = clean(inline(node, ctx));
        return t ? [t] : [];
    }
    const out = [];
    let run = '';
    const flush = () => { const t = clean(run); if (t) out.push(t); run = ''; };
    for (const c of node.children) {
        if (isBlock(c)) { flush(); out.push(...blocks(c, ctx)); } else run += inline(c, ctx);
    }
    flush();
    return out;
}

// ---------- pages ----------

function meta(doc, name, attr = 'name') {
    const m = select(doc, 'meta').find(n => n.attrs[attr] === name);
    return m ? m.attrs.content : '';
}

function build(page) {
    const html = fs.readFileSync(path.join(ROOT, page.file), 'utf8');
    const doc = parse(html);
    const title = select(doc, 'title')[0].children.map(c => c.text || '').join('').trim();
    const ctx = { base: page.url, drop: page.drop || [], shift: 0 };

    const parts = [`# ${title}`, meta(doc, 'description'), `URL: ${SITE}${page.url}`, page.intro];
    for (const selector of page.sections) {
        const nodes = select(doc, selector);
        if (!nodes.length) throw new Error(`${page.file}: nothing matches ${selector}`);
        // Headings start at level 2 under the page title.
        for (const n of nodes) {
            const top = Math.min(...select(n, 'h1').length ? [1] : select(n, 'h2').length ? [2] : [3]);
            parts.push(...blocks(n, { ...ctx, shift: 2 - top }));
        }
    }
    parts.push('## Pages\n\n' + NAV.map(([name, url]) => `- [${name}](${SITE}${url})`).join('\n'));
    let md = parts.filter(Boolean).join('\n\n') + '\n';
    if (page.fix) md = page.fix(md);
    return md;
}

// The edge function imports the same Markdown as a module, so it never fetches it.
const MODULE = path.join(ROOT, 'netlify', 'markdown-pages.js');
function moduleSource(built) {
    const entries = built.map(({ page, md }) => `    ${JSON.stringify(page.out.replace(/\.md$/, ''))}: ${JSON.stringify(md)},`);
    return '// Generated by scripts/make-markdown.js from the pages\' HTML. Do not edit by hand.\n' +
        'export const PAGES = {\n' + entries.join('\n') + '\n};\n';
}

if (require.main === module) {
    const check = process.argv.includes('--check');
    const built = PAGES.map(page => ({ page, md: build(page) }));
    const outputs = built.map(({ page, md }) => [path.join(OUT, page.out), md]).concat([[MODULE, moduleSource(built)]]);
    let stale = 0;
    for (const [file, content] of outputs) {
        const rel = path.relative(ROOT, file);
        const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
        if (check) {
            if (current !== content) { stale++; console.error(`${rel} is out of date: run node scripts/make-markdown.js`); }
        } else {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, content);
            console.log(`wrote ${rel} (${content.length} chars)`);
        }
    }
    if (check && !stale) console.log('markdown/ is up to date');
    if (stale) process.exitCode = 1;
}

module.exports = { parse, select, build, PAGES };
