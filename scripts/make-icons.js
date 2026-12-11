// Renders the app icons in assets/icons/ (the favicon's pink "15" tile) with headless Chrome.
// Run from the repo root: node scripts/make-icons.js   (uses tests/node_modules/puppeteer-core)
const fs = require('fs');
const path = require('path');
const { launch } = require('../tests/browser/helpers');

const OUT = path.join(__dirname, '..', 'assets', 'icons');
const BG = '#1D1A3A', INK = '#120F26', PINK = '#FF9EC7';

// tile: the tile's share of the canvas. ground: whether the dark page color fills the canvas
// (maskable and Apple icons must be opaque; maskable keeps the tile inside the central safe circle).
const ICONS = [
    { file: 'icon-192.png', size: 192, tile: 0.94, ground: false },
    { file: 'icon-512.png', size: 512, tile: 0.94, ground: false },
    { file: 'icon-maskable-512.png', size: 512, tile: 0.56, ground: true },
    { file: 'apple-touch-icon.png', size: 180, tile: 0.72, ground: true },
];

function page({ size, tile, ground }) {
    const t = Math.round(size * tile);
    const border = Math.max(4, Math.round(t * 0.07));
    const shadow = ground ? Math.round(t * 0.06) : 0;
    return `<!DOCTYPE html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bungee&display=block">
<style>
html,body{margin:0;width:${size}px;height:${size}px;background:${ground ? BG : 'transparent'}}
body{display:grid;place-items:center}
.tile{box-sizing:border-box;width:${t - shadow}px;height:${t - shadow}px;margin:0 ${shadow}px ${shadow}px 0;
  background:${PINK};border:${border}px solid ${INK};border-radius:${Math.round(t * 0.2)}px;
  box-shadow:${shadow}px ${shadow}px 0 ${INK};display:grid;place-items:center;
  font:400 ${Math.round(t * 0.46)}px Bungee,'Arial Black',sans-serif;color:${INK};letter-spacing:-0.02em;line-height:1}
</style></head><body><div class="tile">15</div></body></html>`;
}

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await launch();
    const p = await browser.newPage();
    for (const icon of ICONS) {
        await p.setViewport({ width: icon.size, height: icon.size });
        await p.setContent(page(icon), { waitUntil: 'load' });
        await p.evaluate(() => document.fonts.load('400 40px Bungee'));
        await p.screenshot({ path: path.join(OUT, icon.file), omitBackground: !icon.ground });
        console.log('wrote assets/icons/' + icon.file);
    }
    await browser.close();
})();
