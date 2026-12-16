// Phone playtest: plays through the real UI by touch. Output: out/playtest/phone/NN.png + log.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
const dir = resolve('.');
const out = resolve('out/playtest/phone'); mkdirSync(out, { recursive: true });
function findPlaywright() {
  for (const r of [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))]) {
    const p = join(r, 'node_modules', 'playwright-core');
    if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core');
  }
  throw new Error('no playwright-core');
}
const { chromium } = findPlaywright();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.ts': 'text/plain', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  if (path === 'api/v1/time') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ serverTime: Date.now(), serverTimeIso: new Date().toISOString() })); return; }
  const parts = path.split('/');
  if (parts.some((p) => p.startsWith('.') || p === '..') || ['tests', 'tools', 'node_modules', 'out'].includes(parts[0])) { res.writeHead(404).end(); return; }
  const file = join(dir, path);
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const { launchChrome } = await import('/home/albert/games/tools/gpu-chrome.mjs');
const { browser, gpu, close } = await launchChrome(chromium);
const t0 = Date.now(); const lines = [];
const log = (s) => { const l = `[${Math.round((Date.now() - t0) / 1000)}s] ${s}`; console.log(l); lines.push(l); writeFileSync(join(out, 'log.txt'), lines.join('\n')); };
log(`chrome on ${gpu}`);
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
page.on('pageerror', (e) => log('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') log('console.error ' + m.text().slice(0, 150)); });
let n = 0;
const shot = async (tag = '') => { n++; try { await page.screenshot({ path: join(out, `${String(n).padStart(2, '0')}.png`), timeout: 60000 }); } catch {} log(`shot ${n} ${tag}`); };
const names = () => page.evaluate(() => [...document.querySelectorAll('button,[role=button]')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getAttribute('aria-label') || e.textContent.trim()));
const seen = async (tag) => { const b = await names(); const t = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300)); log(`${tag} buttons=${JSON.stringify(b)} text=${t}`); return b; };
const touchAt = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await page.waitForTimeout(90);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(200);
};
const find = (name) => page.getByRole('button', { name, exact: true }).first();
const tap = async (name, to = 60000) => {
  const el = find(name);
  try { await el.waitFor({ timeout: to }); } catch { log(`MISSING button ${name}`); return false; }
  const b = await el.boundingBox(); await touchAt(b.x + b.width / 2, b.y + b.height / 2); log(`tap ${name}`); return true;
};
const has = async (name) => find(name).isVisible().catch(() => false);
const waitAny = async (list, ms = 40000) => { const end = Date.now() + ms; while (Date.now() < end) { for (const x of list) if (await has(x)) return x; await page.waitForTimeout(1500); } return null; };

// Play a run: alternate jump / form taps until a results screen (Retry / Continue-type) shows.
async function playRun(label, maxMs = 240000) {
  const end = Date.now() + maxMs; let i = 0;
  while (Date.now() < end) {
    if (await has('Retry')) { log(`${label}: run ended`); return true; }
    if (await has('Jump (Space or right tap)')) {
      await tap('Jump (Space or right tap)', 2000);
      if (i % 3 === 2) await tap('Form (F or left tap)', 2000);
      i++;
      if (i % 6 === 0) await shot(label + ' play');
    }
    else if (i++ % 10 === 0) await seen(label + ' waiting');
    await page.waitForTimeout(1200);
  }
  log(`${label}: run did not end`); return false;
}
try {
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 120000 }).catch(() => log('startup timeout'));
  await page.waitForTimeout(5000);
  await shot('title'); await seen('title');
  await tap('▶ PLAY', 90000); await page.waitForTimeout(3000); await shot('modes'); await seen('modes');
  await tap('Play — Learn', 60000); await page.waitForTimeout(15000); if (await has('Play — Learn')) { log('learn tap did not navigate; retapping'); await tap('Play — Learn', 5000); await page.waitForTimeout(15000); } await shot('learn'); await seen('learn');
  for (let L = 0; L < 3; L++) {
    const ended = await playRun('learn' + L);
    await shot('learn results ' + L); const b = await seen('learn results ' + L);
    if (!ended) break;
    const next = b.find((x) => /next|continue|lesson/i.test(x));
    if (next) await tap(next, 5000); else await tap('Retry', 5000);
    await page.waitForTimeout(6000);
  }
  // back to menu
  for (const nm of ['Menu', 'Back', 'Home', 'Close']) if (await has(nm)) { await tap(nm, 3000); break; }
  await page.waitForTimeout(5000); await shot('after learn'); await seen('after learn');
  if (!(await has('Play — Journey'))) { await tap('▶ PLAY', 20000); await page.waitForTimeout(3000); }
  if (await tap('Play — Journey', 40000)) {
    await page.waitForTimeout(4000); await shot('journey'); const b = await seen('journey');
    const st = b.find((x) => /^Stage 1,/.test(x));
    if (st) { await tap(st, 5000); await page.waitForTimeout(5000); for (let k = 0; k < 3; k++) { await playRun('journey' + k); await shot('journey result ' + k); const r = await seen('journey result ' + k); const nx = r.find((x) => /next|continue/i.test(x)); if (nx) { await tap(nx, 5000); await page.waitForTimeout(5000); } else { await tap('Retry', 5000); await page.waitForTimeout(6000); } } }
  }
  // glance around
  for (const nm of ['Menu', 'Back', 'Home']) if (await has(nm)) { await tap(nm, 3000); await page.waitForTimeout(4000); }
  const b = await seen('menu');
  for (const nm of b.filter((x) => /look|drop|setting|daily|practice|challenge|shared|course/i.test(x)).slice(0, 6)) {
    if (await tap(nm, 5000)) { await page.waitForTimeout(6000); await shot(nm); await seen(nm); for (const bk of ['Back', 'Close', 'Menu']) if (await has(bk)) { await tap(bk, 3000); await page.waitForTimeout(4000); break; } }
  }
} catch (e) { log('FATAL ' + e.message); await shot('fatal'); }
await close(); server.close(); process.exit(0);
