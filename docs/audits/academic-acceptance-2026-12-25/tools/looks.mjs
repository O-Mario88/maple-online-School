// Opens every academic page as its owner and measures it: axe (WCAG 2.0 to 2.2, A and AA) at 1440 and 390, and at each
// width whether the page scrolls sideways, text is cut without an ellipsis, a control is under 24 px or sits outside
// the screen. 720 is a 1440 laptop at 200% zoom. Reads only; nothing is pressed. Writes one line per page and width.
// ACC=<audit folder> WEB=<app> API=<server> PW=<playwright> AXE=<axe.min.js> node looks.mjs <part>of<parts> [actor,actor]
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { people } from './people.mjs';

const { ACC, WEB = 'http://localhost:8172', API = 'http://localhost:8171', PW, AXE } = process.env;
const { chromium } = createRequire(import.meta.url)(PW);
const [part, parts] = process.argv[2].split('of').map(Number); const only = process.argv[3]?.split(',');
const LAPTOP = [[1440, 900], [1280, 800], [1024, 768], [720, 450]]; const TOUCH = [[390, 844], [360, 740], [320, 640], [768, 1024], [1180, 820]];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']; const CAP = 20_000;
const out = path.join(ACC, process.env.OUT ?? 'results/looks'); fs.mkdirSync(path.join(out, 'shots'), { recursive: true });
const file = path.join(out, `looks.${only ? only.join('-') : 'seed'}.${part}of${parts}.jsonl`); fs.writeFileSync(file, '');
const pages = JSON.parse(fs.readFileSync(path.join(ACC, process.env.PAGES ?? 'pages.json'), 'utf8'));
const jobs = Object.entries(pages).filter(([a]) => !only || only.includes(a)).flatMap(([actor, list]) => list.map((url) => ({ actor, url }))).filter((_, i) => i % parts === part);
const token = people(API); const browser = await chromium.launch({ channel: 'chrome' });

const settle = async (page) => { const t = Date.now(); let last = -1, same = 0, still = 0; while (Date.now() - t < CAP && same < 2 && still < 10) { const s = await page.evaluate(() => ({ n: document.body?.innerText.length ?? 0, busy: [...document.querySelectorAll('[role=progressbar],[aria-busy=true]')].filter((e) => e.getBoundingClientRect().width > 0 && !e.hasAttribute('aria-valuenow')).length + (/(^|\n)(Bundling|Loading)[^\n]{0,60}(\n|$)/.test(document.body?.innerText ?? '') ? 1 : 0) })).catch(() => ({ n: 0, busy: 1 })); same = s.n >= 40 && !s.busy && s.n === last ? same + 1 : 0; still = s.n >= 40 && s.n === last ? still + 1 : 0; last = s.n; await page.waitForTimeout(300); } };

const measure = () => {
  const W = innerWidth; const seen = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.opacity !== '0'; };
  const name = (e) => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const scrolls = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p); if (/(auto|scroll)/.test(c.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const texts = [...document.querySelectorAll('[dir=auto],h1,h2,h3,p,span')].filter((e) => e.children.length === 0 && e.textContent.trim() && seen(e));
  const cut = texts.filter((e) => { const c = getComputedStyle(e); return c.overflowX === 'hidden' && c.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 1; }).map(name);
  const dots = texts.filter((e) => { const c = getComputedStyle(e); return c.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 2; }).map(name);
  const thin = texts.filter((e) => { const r = e.getBoundingClientRect(); return r.width < 30 && r.height > 150; }).map(name);
  const off = [...texts, ...document.querySelectorAll('button,a,[role=button],[role=tab],[role=link],input,textarea')].filter((e) => { const r = e.getBoundingClientRect(); return seen(e) && (r.right > W + 2 || r.left < -2) && r.right > 0 && !scrolls(e); }).map(name);
  const small = [...document.querySelectorAll('button,[role=button],[role=tab],[role=checkbox],[role=radio],[role=switch],input')].filter((e) => { const r = e.getBoundingClientRect(); return seen(e) && (r.width < 24 || r.height < 24); }).map(name);
  return { wide: document.documentElement.scrollWidth > W + 1 ? document.documentElement.scrollWidth : 0, cut: [...new Set(cut)].slice(0, 12), dots: [...new Set(dots)].length, dotted: [...new Set(dots)].slice(0, 8), thin: thin.slice(0, 5), off: [...new Set(off)].slice(0, 12), small: [...new Set(small)].slice(0, 12), h1: [...document.querySelectorAll('h1,[role=heading][aria-level="1"]')].filter(seen).length, title: document.title, words: document.body.innerText.length };
};
const axe = async (page) => { await page.addScriptTag({ path: AXE }); return page.evaluate(async (tags) => (await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] })).violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, at: v.nodes.slice(0, 4).map((x) => `${x.target.join(' ').slice(-80)} :: ${x.html.replace(/class="[^"]*"/g, '').slice(0, 130)}`) })), TAGS); };

for (const [kind, sizes] of [['laptop', LAPTOP], ['touch', TOUCH]]) {
  let ctx, page, who;
  for (const { actor, url } of jobs) {
    try {
      if (who !== actor) { await ctx?.close(); who = actor; const [width, height] = sizes[0]; ctx = await browser.newContext({ viewport: { width, height }, ...(kind === 'touch' ? { isMobile: true, hasTouch: true } : {}) }); await ctx.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort()); page = await ctx.newPage(); await page.goto(`${WEB}/sign-in`); await settle(page); const t = await token.refresh(actor); await page.evaluate((x) => sessionStorage.setItem('maple.refresh', x), t); }
      await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] }); await page.goto(WEB + url); await settle(page);
      const found = await axe(page); const words = await page.evaluate(() => document.body.innerText);
      const state = /This page couldn.t load/.test(words) ? 'crash' : /Page not found|Unmatched Route/.test(words) ? 'not found' : /isn.t part of your account/i.test(words) ? 'refused' : /couldn.t load|could not load/i.test(words) ? 'failed' : 'ok';
      for (const [width, height] of sizes) { if (width !== sizes[0][0]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(700); } const m = await page.evaluate(measure); fs.appendFileSync(file, `${JSON.stringify({ actor, url, kind, width, state, went: new URL(page.url()).pathname, ...m, ...(width === sizes[0][0] ? { axe: found } : {}) })}\n`); if (width === 1440 || width === 390 || m.wide || m.off.length) await page.screenshot({ path: path.join(out, 'shots', `${actor}${url.replace(/[^a-z0-9]+/gi, '_')}.${width}.jpg`), type: 'jpeg', quality: 60 }); }
    } catch (e) { fs.appendFileSync(file, `${JSON.stringify({ actor, url, kind, state: 'could not measure', error: String(e).slice(0, 160) })}\n`); who = null; }
  }
  await ctx?.close();
}
await browser.close(); console.log('done', file);
