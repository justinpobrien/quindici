// Markdown for agents: a request that prefers `Accept: text/markdown` gets the page as Markdown
// (Content-Type: text/markdown, with an x-markdown-tokens estimate). Browsers, which never ask
// for Markdown, get the usual HTML, unchanged apart from `Vary: Accept`.
//
// Every response also carries RFC 8288 Link headers so agents can find the machine-readable
// copies without parsing HTML (see linksFor).
//
// The Markdown is built from each page's HTML by scripts/make-markdown.js (see markdown/).
import { PAGES } from '../markdown-pages.js';

// Which Markdown page answers each path. /daily/N is the game, like the HTML rewrite in _redirects.
export function pageFor(pathname) {
    if (pathname === '/' || pathname === '/index.html' || /^\/daily(\/|$)/.test(pathname)) return 'index';
    if (/^\/solver(\/(index\.html)?)?$/.test(pathname)) return 'solver';
    if (/^\/leaderboard(\/(index\.html)?)?$/.test(pathname)) return 'leaderboard';
    return null;
}

// True when the Accept header ranks text/markdown at least as high as HTML.
export function wantsMarkdown(accept) {
    if (!accept) return false;
    const q = {};
    for (const part of accept.toLowerCase().split(',')) {
        const [type, ...params] = part.trim().split(';').map(s => s.trim());
        const qp = params.find(p => p.startsWith('q='));
        const value = qp ? Number(qp.slice(2)) : 1;
        if (type) q[type] = Math.max(q[type] ?? 0, Number.isFinite(value) ? value : 0);
    }
    const md = q['text/markdown'] ?? 0;
    const html = Math.max(q['text/html'] ?? 0, q['application/xhtml+xml'] ?? 0);
    return md > 0 && md >= html;
}

// A rough count (about 4 characters a token), which is what x-markdown-tokens conventionally carries.
export const estimateTokens = (text) => Math.ceil(text.length / 4);

// Where each page's HTML lives, for the Markdown response's links back.
const HTML_PATHS = { index: '/', solver: '/solver/', leaderboard: '/leaderboard/' };

// RFC 8288 Link header value. describedby and alternate point at the page's Markdown copy; the
// Markdown response points back at the HTML as canonical. The API catalog, manifest and sitemap
// help any client.
export function linksFor(page, markdown) {
    const md = `/markdown/${page}.md`;
    const links = markdown
        ? [`<${HTML_PATHS[page]}>; rel="canonical"; type="text/html"`]
        : [`<${md}>; rel="describedby"; type="text/markdown"`, `<${md}>; rel="alternate"; type="text/markdown"`];
    links.push('</.well-known/api-catalog>; rel="api-catalog"', '</manifest.webmanifest>; rel="manifest"', '</sitemap.xml>; rel="sitemap"; type="application/xml"');
    return links.join(', ');
}

export function markdownResponse(request, page) {
    const body = PAGES[page];
    const headers = {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Vary': 'Accept',
        'x-markdown-tokens': String(estimateTokens(body)),
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'Link': linksFor(page, true),
    };
    return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
}

export default async function handler(request, context) {
    const page = pageFor(new URL(request.url).pathname);
    if (page && (request.method === 'GET' || request.method === 'HEAD') && wantsMarkdown(request.headers.get('accept'))) {
        return markdownResponse(request, page);
    }
    const res = await context.next();
    const out = new Response(res.body, res);
    out.headers.append('Vary', 'Accept');
    if (page && res.ok) out.headers.append('Link', linksFor(page, false));
    return out;
}

export const config = {
    path: ['/', '/index.html', '/daily', '/daily/*', '/solver', '/solver/', '/solver/index.html', '/leaderboard', '/leaderboard/', '/leaderboard/index.html'],
};
