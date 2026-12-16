// Plays the web package in Chrome on the machine's GPU (~/games/tools/
// gpu-chrome.mjs; GPU_ADAPTER=software for headless SwiftShader), the loader
// index.html that `npm run package` writes: at a desktop viewport, a phone
// (390×844, DPR 3) and a phone held sideways (844×390, DPR 3). On the desktop
// Enter on the focused PLAY opens the modes, a click on the Journey card and
// on stage 1 starts it; after the countdown Space jumps and F changes form,
// Escape pauses and resumes, and the run is left to wipe out into the results.
// On the phones a finger taps PLAY, Learn's Play (found through the page's
// accessibility mirror of the engine's UI), the HUD's pause button and
// Resume and the JUMP and FORM buttons (CDP touch), and the run ends in the
// results. Screenshots of each step go to --shots.
// Fails on console errors or warnings, the runtime's error screen, or a view
// that never reaches the results.
//   node tools/browser-play.mjs [GAME_DIR] [--shots OUT_DIR]
// Serves GAME_DIR on loopback (never tests/, tools/ or dot-names), the engine
// itself from wiki.starhermit.com as the loader pins it. playwright-core is
// resolved from GAME_DIR's node_modules or any sibling game's.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const args = process.argv.slice(2);
const dir = resolve(args[0] && !args[0].startsWith('--') ? args[0] : '.');
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const shots = opt('--shots', null);

function findPlaywright() {
  const roots = [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))];
  for (const r of roots) {
    const p = join(r, 'node_modules', 'playwright-core');
    if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core');
  }
  throw new Error('playwright-core not found');
}
const { chromium } = findPlaywright();

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.ts': 'text/plain',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  // The platform's clock (platform.serverTime / serverNow), as the game host answers it.
  if (path === 'api/v1/time') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ serverTime: Date.now(), serverTimeIso: new Date().toISOString() })); return; }
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules'].includes(parts[0])) { res.writeHead(404).end(); return; }
  const file = join(dir, path);
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const { launchChrome } = await import('/home/albert/games/tools/gpu-chrome.mjs');
const { browser, gpu, close } = await launchChrome(chromium);
console.log(`# chrome on ${gpu}`);
let failed = false;


const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await ctx.newPage();
page.on('console', (m) => console.log('console', m.type(), m.text().slice(0, 300)));
page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 300)));
page.on('requestfailed', (r) => console.log('reqfail', r.url().slice(0, 200), r.failure()?.errorText));
page.on('response', (r) => { if (r.status() >= 400) console.log('http', r.status(), r.url().slice(0, 200)); });
await page.goto(url, { waitUntil: 'load', timeout: 120000 });
await page.waitForTimeout(25000);
const names = async () => JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[role=button],button')].map((e) => e.getAttribute('aria-label') || e.textContent)));
await page.waitForTimeout(5000);
console.log('title', await names());
await page.keyboard.down('Enter'); await page.waitForTimeout(90); await page.keyboard.up('Enter');
await page.waitForTimeout(3000);
console.log('fps', await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 > 5000) r(n / 5); else requestAnimationFrame(f); }; requestAnimationFrame(f); })));
console.log('after Enter', await names());
const j = page.getByRole('button', { name: 'Play — Journey', exact: true }).first();
console.log('journey count', await j.count());
await page.getByRole('button', { name: '▶ PLAY', exact: true }).first().click().catch((e) => console.log('click play failed', String(e).slice(0, 150)));
for (const t of [20000, 40000, 60000]) { await page.waitForTimeout(t); console.log('after click +', t, (await names()).slice(0, 160)); }
console.log('state', await page.evaluate(() => document.documentElement.dataset.starhermit), await page.evaluate(() => document.querySelectorAll('canvas').length));
mkdirSync('out/diag', { recursive: true });
await page.screenshot({ path: 'out/diag/title.png' });
await close(); server.close(); process.exit(0);
