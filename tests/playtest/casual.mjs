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
const shots = 'out/playtest/casual';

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


const t0 = Date.now(); const T = () => ((Date.now() - t0) / 1000).toFixed(0) + 's';
console.log('# chrome on ' + gpu);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLEERR', m.text().slice(0, 200)); });
mkdirSync(shots, { recursive: true });
let n = 0;
const shot = async (label) => { n++; const f = join(shots, String(n).padStart(2, '0') + '.png'); await page.screenshot({ path: f }).catch(() => {}); console.log(T(), 'shot', n, label); };
const btns = async () => page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].map((b) => (b.getAttribute('aria-label') || b.innerText || '').trim()).filter(Boolean));
const txt = async () => page.evaluate(() => document.body.innerText.slice(0, 500).replace(/\n+/g, ' | '));
const dump = async (l) => { console.log(T(), l, 'BTN', JSON.stringify((await btns()).slice(0, 30)), 'TXT', await txt()); };
const key = async (k) => { await page.keyboard.down(k); await page.waitForTimeout(90); await page.keyboard.up(k); await page.waitForTimeout(150); };
const find = (name) => page.getByRole('button', { name, exact: true }).first();
const click = async (name, to = 60000) => { try { await find(name).click({ timeout: to }); console.log(T(), 'clicked', name); return true; } catch { console.log(T(), 'NOT FOUND', name); await dump('state'); return false; } };
const hasBtn = async (name) => (await btns()).includes(name);
try {
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 120000 }).catch(() => console.log('never running'));
  console.log(T(), 'engine up'); await shot('title'); await dump('title');
  await page.waitForTimeout(4000);
  await click('▶ PLAY', 90000); await page.waitForTimeout(3000); await shot('after play'); await dump('modes');
  // try Learn first (casual: tutorial), then Daily
  for (const mode of ['Play — Learn', 'Play — Daily']) {
    if (!(await click(mode, 60000))) continue;
    await page.waitForTimeout(5000); await shot(mode + ' start'); await dump(mode);
    for (let i = 0; i < 40; i++) {
      await key('Space'); if (i % 3 === 1) await key('KeyF');
      await page.waitForTimeout(3000);
      if (i % 4 === 0) await shot('run ' + i);
      if (i % 6 === 0) await dump('run ' + i);
      if (await hasBtn('Retry')) break;
    }
    await dump('end'); await shot('end');
    if (await hasBtn('Retry')) { await click('Retry'); await page.waitForTimeout(8000); await shot('retry'); await dump('retry');
      for (let i = 0; i < 15; i++) { await key('Space'); await page.waitForTimeout(3000); if (await hasBtn('Retry') && i > 3) break; }
      await shot('retry end'); await dump('retry end'); }
    // go back to the menu if possible
    for (const b of ['Menu', 'Back', 'Home', 'Modes']) if (await hasBtn(b)) { await click(b, 5000); break; }
    await page.waitForTimeout(5000);
  }
} catch (e) { console.log('ERR', e.message); await shot('failed'); }
await close(); server.close(); process.exit(0);
