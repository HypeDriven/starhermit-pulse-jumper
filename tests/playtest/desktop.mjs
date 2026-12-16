import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
const dir = resolve('.');
const out = resolve('out/playtest/desktop'); mkdirSync(out, { recursive: true });
function findPW() { const roots = [dir, resolve(dir, '..'), ...readdirSync(resolve(dir, '..')).map((d) => resolve(dir, '..', d))];
  for (const r of roots) { const p = join(r, 'node_modules', 'playwright-core'); if (existsSync(p)) return createRequire(join(r, 'package.json'))('playwright-core'); } throw new Error('no pw'); }
const { chromium } = findPW();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.ts': 'text/plain', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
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
const { browser, close } = await launchChrome(chromium);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
let n = 0;
const shot = async (l) => { n++; const f = `${out}/${String(n).padStart(2, '0')}.png`; await page.screenshot({ path: f }).catch(() => {}); console.log('shot', n, l); };
const log = async (l) => { const t = await page.evaluate(() => document.body.innerText).catch(() => ''); const b = await page.getByRole('button').allInnerTexts().catch(() => []); const a = await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).slice(0, 60)).catch(() => []);
  console.log(`--- ${l}\nTEXT: ${t.replace(/\s+/g, ' ').slice(0, 600)}\nBTN: ${JSON.stringify(b).slice(0, 600)}\nARIA: ${JSON.stringify(a).slice(0, 900)}`); };
const key = async (k) => { await page.keyboard.down(k); await page.waitForTimeout(120); await page.keyboard.up(k); await page.waitForTimeout(400); };
const find = (name) => page.getByRole('button', { name, exact: true }).first();
const click = async (name, t = 40000) => { try { await find(name).click({ timeout: t }); console.log('clicked', name); return true; } catch { console.log('MISSING', name); return false; } };
const has = async (name, t = 30000) => find(name).waitFor({ timeout: t }).then(() => true, () => false);
async function run(label, seq) { // play a run: jumps & form changes
  for (let i = 0; i < seq; i++) { await key(i % 3 === 2 ? 'KeyF' : 'Space'); await page.waitForTimeout(1500); if (await find('Retry').isVisible().catch(() => false)) break; }
  await shot(label);
}
try {
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => ['running', 'error'].includes(document.documentElement.dataset.starhermit), null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(6000); await shot('title'); await log('title');
  for (let i = 0; i < 5 && !(await find('Play — Journey').isVisible().catch(() => false)); i++) { await key('Enter'); await page.waitForTimeout(15000); }
  await shot('modes'); await log('modes');
  await click('Play — Journey', 60000); await page.waitForTimeout(5000); await shot('stages'); await log('stages');
  await click('Stage 1, Not cleared yet', 60000); await page.waitForTimeout(8000); await shot('countdown'); await log('countdown');
  await page.waitForTimeout(8000);
  await run('run1', 12); await log('run1');
  // try practice mark mid-run on next attempt
  if (await has('Retry', 60000)) {
    await shot('results'); await log('results');
    await click('Retry'); await page.waitForTimeout(12000);
    await run('run2-win-try', 25); await log('run2');
  }
  if (await has('Retry', 90000)) { await shot('results2'); await log('results2'); }
  // explore remaining UI
  for (const name of ['Next stage', 'Heats', 'Menu', 'Back', 'Home']) { if (await find(name).isVisible().catch(() => false)) { await click(name); await page.waitForTimeout(8000); await shot('after-' + name); await log('after ' + name); } }
  await key('Escape'); await page.waitForTimeout(8000); await shot('esc'); await log('esc');
  if (await click('Play — Practice', 15000)) { await page.waitForTimeout(8000); await shot('practice-stages'); await log('practice');
    await click('Stage 1, Not cleared yet', 30000); await page.waitForTimeout(16000);
    for (let i = 0; i < 10; i++) { await key(i % 4 === 3 ? 'KeyM' : 'Space'); await page.waitForTimeout(1500); }
    await shot('practice-run'); await log('practice-run'); await key('Escape'); await page.waitForTimeout(6000); await shot('practice-pause'); await log('practice-pause'); }
  for (const name of ['Play — Practice', 'Practice', 'Play — Daily', 'New drops', 'Settings', 'Runner looks']) {
    if (await click(name, 15000)) { await page.waitForTimeout(8000); await shot('m-' + name); await log(name); await key('Escape'); await page.waitForTimeout(6000); }
  }
} catch (e) { console.log('ERR', e.message); await shot('fail'); }
await close(); server.close(); process.exit(0);
