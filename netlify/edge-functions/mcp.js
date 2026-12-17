// /mcp: a small MCP server that puts today's daily inside AI chats as an MCP App.
// Add https://quindici.io/mcp as a custom connector, then ask to play today's Quindici.
//
// Stateless Streamable HTTP with plain JSON answers. It speaks both protocol eras: the `initialize`
// handshake (2025-11-25 and earlier) and per-request metadata (2026-07-28). Everything it serves is
// public and read-only, so there is no sign-in and any Origin may call it.
//
// The game itself is netlify/mcp-app.html, built into netlify/mcp-app.js by scripts/make-mcp-app.js.
import { APP_HTML, APP_URI, DAILIES } from '../mcp-app.js';

const MODERN = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const ANY_APP_URI = /^ui:\/\/quindici\/daily(-[0-9a-f]+)?\.html$/;   // chats started on an older version get the current one
const APP_MIME = 'text/html;profile=mcp-app';
const HOUR = 3600 * 1000;
const META = 'io.modelcontextprotocol/';

const SERVER_INFO = {
    name: 'quindici',
    title: 'Quindici',
    version: '1.1.0',
    websiteUrl: 'https://quindici.io/',
    icons: [{ src: 'https://quindici.io/assets/icons/icon-192.png', mimeType: 'image/png', sizes: ['192x192'] }],
};
const CAPABILITIES = {
    tools: {},
    resources: {},
    extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [APP_MIME] } },
};
const INSTRUCTIONS = 'Quindici is a daily 15-puzzle: slide the tiles into order, 1 to 15. Use play_daily when the user wants to play it.';

const TOOL = {
    name: 'play_daily',
    title: "Play today's Quindici",
    description: "Shows today's Quindici board, a daily 15-puzzle (sliding tiles), for the user to play in the chat. Use it when the user asks to play Quindici, a 15-puzzle, a sliding puzzle or a daily puzzle.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: APP_URI } },
};
const RESOURCE = {
    uri: APP_URI,
    name: 'quindici-daily',
    title: 'Quindici daily board',
    description: 'The playable daily board.',
    mimeType: APP_MIME,
};
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

class RpcError extends Error {
    constructor(code, message, status = 200, data) {
        super(message);
        Object.assign(this, { code, status, data });
    }
}

// Every daily that is "today" somewhere on Earth (UTC−12 to UTC+14). The app picks by the player's clock.
export function dailiesAt(now) {
    const day = (ms) => new Date(ms).toISOString().slice(0, 10);
    const first = day(now - 12 * HOUR), last = day(now + 14 * HOUR);
    return DAILIES.filter(d => d.date >= first && d.date <= last);
}

function playDaily() {
    return {
        content: [{
            type: 'text',
            text: "Today's Quindici board is ready. In apps that show interactive tools, the user now sees it and plays it there; it keeps its own moves, clock and score, so don't describe the board or suggest moves unless asked. "
                + 'If this app shows no board, the user can play at https://quindici.io/.',
        }],
        structuredContent: { dailies: dailiesAt(Date.now()) },
    };
}

// Method → result. `cache` marks the ones the modern protocol wants caching hints on.
const METHODS = {
    'tools/list': { cache: HOUR, run: () => ({ tools: [TOOL] }) },
    'resources/list': { cache: HOUR, run: () => ({ resources: [RESOURCE] }) },
    'resources/templates/list': { cache: HOUR, run: () => ({ resourceTemplates: [] }) },
    'resources/read': {
        cache: HOUR,
        run: (params) => {
            if (!ANY_APP_URI.test(params.uri)) throw new RpcError(-32602, 'Unknown resource: ' + params.uri);
            return {
                contents: [{
                    uri: params.uri,
                    mimeType: APP_MIME,
                    text: APP_HTML,
                    _meta: { ui: { csp: { resourceDomains: FONTS }, prefersBorder: true } },
                }],
            };
        },
    },
    'tools/call': {
        run: (params) => {
            if (params.name !== TOOL.name) throw new RpcError(-32602, 'Unknown tool: ' + params.name);
            return playDaily();
        },
    },
};

function legacyResult(method, params) {
    if (method === 'initialize') {
        return {
            protocolVersion: LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0],
            capabilities: CAPABILITIES,
            serverInfo: SERVER_INFO,
            instructions: INSTRUCTIONS,
        };
    }
    if (method === 'ping') return {};
    if (!METHODS[method]) throw new RpcError(-32601, 'Method not found: ' + method);
    return METHODS[method].run(params);
}

function modernResult(method, params, version, headers) {
    const mismatch = (name, value) => {
        if (headers.get(name) !== value) throw new RpcError(-32020, `Header mismatch: ${name} should be '${value}'`, 400);
    };
    mismatch('MCP-Protocol-Version', version);
    if (version !== MODERN) {
        throw new RpcError(-32022, 'Unsupported protocol version', 400, { supported: [MODERN, ...LEGACY], requested: version });
    }
    mismatch('Mcp-Method', method);
    if (method === 'tools/call') mismatch('Mcp-Name', params.name);
    if (method === 'resources/read') mismatch('Mcp-Name', params.uri);

    const spec = method === 'server/discover'
        ? { cache: HOUR, run: () => ({ supportedVersions: [MODERN, ...LEGACY], capabilities: CAPABILITIES, instructions: INSTRUCTIONS }) }
        : METHODS[method];
    if (!spec) throw new RpcError(-32601, 'Method not found: ' + method, 404);
    return {
        resultType: 'complete',
        ...spec.run(params),
        ...(spec.cache ? { ttlMs: spec.cache, cacheScope: 'public' } : {}),
        _meta: { [META + 'serverInfo']: SERVER_INFO },
    };
}

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID',
};

function json(body, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

export default async function handler(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'POST') {
        return new Response('This is the Quindici MCP server. Add this address to an AI app as a custom connector, or play at https://quindici.io/\n',
            { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS', 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    let message;
    try {
        message = await request.json();
    } catch (error) {
        return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
    }
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
        return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }, 400);
    }
    const { id, method } = message;
    if (id === undefined) return new Response(null, { status: 202, headers: CORS });   // a notification

    try {
        const params = message.params && typeof message.params === 'object' ? message.params : {};
        const version = params._meta && params._meta[META + 'protocolVersion'];
        const result = version ? modernResult(method, params, version, request.headers) : legacyResult(method, params);
        return json({ jsonrpc: '2.0', id, result });
    } catch (error) {
        if (!(error instanceof RpcError)) {
            console.error(error);
            return json({ jsonrpc: '2.0', id, error: { code: -32603, message: 'Internal error' } }, 500);
        }
        return json({ jsonrpc: '2.0', id, error: { code: error.code, message: error.message, ...(error.data ? { data: error.data } : {}) } }, error.status);
    }
}

export const config = { path: '/mcp' };
