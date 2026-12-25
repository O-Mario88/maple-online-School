// Opens the real web app as a seeded person and records what each page shows: text, screenshot,
// failed requests and console errors. The refresh token is read from a file and never printed.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const [,, tokenFile, label, width, ...routes] = process.argv;
const token = readFileSync(tokenFile, 'utf8').trim();
const base = 'http://localhost:8152';
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: Number(width), height: Number(width) < 600 ? 844 : 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const out = [];
await page.goto(base + '/sign-in', { waitUntil: 'domcontentloaded', timeout: 180000 });
await page.waitForTimeout(4000);
await page.evaluate((t) => sessionStorage.setItem('maple.refresh', t), token);
for (const route of routes) {
  const failed = []; const errors = [];
  const onResp = (r) => { if (r.status() >= 400 && r.url().includes('/api/')) failed.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^.*\/api\/v1\//, '').slice(0, 90)); };
  const onCons = (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); };
  page.on('response', onResp); page.on('console', onCons);
  try { await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 120000 }); } catch (e) { errors.push('goto: ' + String(e).slice(0, 120)); }
  try { await page.waitForLoadState('networkidle', { timeout: 25000 }); } catch {}
  await page.waitForTimeout(1500);
  const text = await page.evaluate(() => document.body.innerText);
  const name = label + '_' + route.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') + '_' + width;
  await page.screenshot({ path: 'shots/' + name + '.png', fullPage: true });
  writeFileSync('shots/' + name + '.txt', text);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  out.push({ route, url: page.url().replace(base, ''), chars: text.length, overflow, failed, errors: errors.slice(0, 4) });
  page.off('response', onResp); page.off('console', onCons);
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
