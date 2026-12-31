// The acceptance audit's sweep of every control. Each control on each page, as the page's owner, is one case:
// role, device, page, nearest heading, kind, label and its place among equals, so two "View All" links are two cases.
// Presses go to a copy of the audit database, so writes really happen and the server's real answer is kept.
// What appears after a press (a menu, a tab, a box) is pressed too, one level down.
//   node sweep.mjs <actor> <desktop|phone> <api port> <out.jsonl> [list]
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW);
const [, , actor, device, port, out, mode] = process.argv;
const ACC = process.env.ACC, WEB = 'http://localhost:8172';
const SIZE = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } }[device];
const pages = JSON.parse(fs.readFileSync(process.env.PAGES, 'utf8'))[actor];
const env = Object.fromEntries(['accounts.env', 'actors.env'].flatMap((f) => fs.readFileSync(path.join(ACC, f), 'utf8').split('\n')).map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, '')]));
const K = actor.replace(/^seed_/, '').toUpperCase(); const mine = !actor.startsWith('seed_') && env[`ACTOR_${K}_EMAIL`]; const email = mine || env[`DESIGN_${K}_EMAIL`], password = mine ? env[`ACTOR_${K}_PASSWORD`] : env.DESIGN_PASSWORD;
const ENDS = /^(sign out|log out|switch account|sign out everywhere|delete account|delete my account)/i;
const ROWS = 5; // a list with more rows of one control than this has its first three and its last pressed
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({ viewport: SIZE, isMobile: device === 'phone', hasTouch: device === 'phone', timezoneId: 'Africa/Kampala', locale: 'en-UG', acceptDownloads: true });
await ctx.route((u) => u.port === '8171', (r) => r.continue({ url: r.request().url().replace(':8171', `:${port}`) }));
await ctx.route((u) => !['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol.startsWith('http'), (r) => r.abort());
const page = await ctx.newPage(); let ev = [];
ctx.on('page', (o) => { if (o === page) return; ev.push({ k: 'window', v: o.url() }); o.waitForLoadState('commit', { timeout: 1500 }).catch(() => {}).then(() => { ev.push({ k: 'window', v: o.url().replace(WEB, '') }); return o.close(); }).catch(() => {}); });
page.on('filechooser', () => ev.push({ k: 'file picker', v: '' })); page.on('download', (d) => { ev.push({ k: 'download', v: d.suggestedFilename() }); d.cancel().catch(() => {}); }); page.on('dialog', (d) => { ev.push({ k: 'question', v: d.message().slice(0, 120) }); d.dismiss().catch(() => {}); });
page.on('pageerror', (e) => ev.push({ k: 'error', v: e.message.split('\n')[0].slice(0, 200) }));
page.on('response', (r) => { const u = new URL(r.url()); if (!u.pathname.startsWith('/api/') || /\/auth\/|\/(activity|presence)\/$/.test(u.pathname)) return; /* the last two are sent by every page on its own */ const m = r.request().method(); if (m === 'OPTIONS') return; if (m !== 'GET' || r.status() >= 400) ev.push({ k: m === 'GET' ? 'read' : 'write', v: `${m} ${u.pathname.replace('/api/v1', '')} ${r.status()}` }); });
async function settle(cap = 9000) { const t = Date.now(); let last = -1, same = 0; while (Date.now() - t < cap) { const s = await page.evaluate(() => ({ n: document.body?.innerText.length ?? 0, busy: [...document.querySelectorAll('[role=progressbar]:not([aria-valuenow]),[aria-busy=true]')].filter((e) => e.getBoundingClientRect().width > 0 && !/\d/.test((e.getAttribute('aria-label') ?? '') + e.innerText + (e.parentElement?.innerText ?? '').slice(0, 24))).length })).catch(() => ({ n: 0, busy: 1 })); if (s.n >= 30 && !s.busy && s.n === last) { if (++same >= 2) return; } else same = 0; last = s.n; await page.waitForTimeout(130); } }
const list = () => page.evaluate(() => {
  const SEL = 'a,button,input,select,textarea,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],[role=radio],[role=option],[role=combobox],[role=slider]';
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[aria-hidden=true]'); };
  const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')].filter(shown);
  const section = (e) => { for (let a = e.parentElement; a; a = a.parentElement) { const h = heads.filter((x) => a.contains(x) && x.compareDocumentPosition(e) & 4); if (h.length) return h.at(-1).innerText.replace(/\s+/g, ' ').trim().slice(0, 60); } return ''; };
  const named = [...document.querySelectorAll(SEL)]; const extra = [...document.querySelectorAll('div,span,img,svg')].filter((e) => !e.matches(SEL) && !e.closest(SEL) && !e.querySelector(SEL) && (e.getAttribute('tabindex') === '0' || (getComputedStyle(e).cursor === 'pointer' && getComputedStyle(e.parentElement).cursor !== 'pointer')));
  document.querySelectorAll('[data-lc]').forEach((e) => e.removeAttribute('data-lc'));
  const all = [...named, ...extra].filter(shown).sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)); const count = {};
  return all.map((e, i) => { e.setAttribute('data-lc', i); const role = e.getAttribute('role') || (named.includes(e) ? e.tagName.toLowerCase() : 'NOROLE'); const label = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 90); const s = section(e); const id = `${s}|${role}|${label}`; const nth = (count[id] = (count[id] ?? 0) + 1); const r = e.getBoundingClientRect(); return { i, section: s, role, label, nth, href: e.getAttribute('href') ?? '', off: e.disabled === true || e.getAttribute('aria-disabled') === 'true', now: e.getAttribute('aria-selected') === 'true' || (role === 'radio' && e.getAttribute('aria-checked') === 'true') || ![null, 'false'].includes(e.getAttribute('aria-current')) || (e.tagName === 'A' && e.href === location.href), box: !!e.closest('[role=dialog],[aria-modal=true],[role=menu]'), w: Math.round(r.width), h: Math.round(r.height) }; });
});
const look = () => page.evaluate(() => { const S = ['aria-selected', 'aria-checked', 'aria-expanded', 'aria-pressed', 'aria-current', 'aria-label']; const all = [...document.querySelectorAll('*')]; const f = document.activeElement; return { path: location.pathname + location.search + location.hash, text: document.body.innerText, states: all.map((e) => S.map((a) => e.getAttribute(a) ?? '').join(',')).filter((v) => /[^,]/.test(v)).join(';'), fields: [...document.querySelectorAll('input,textarea,select')].map((e) => e.value).join('\n'), scrolled: all.map((e) => (e.scrollTop || e.scrollLeft ? `${Math.round(e.scrollTop)}:${Math.round(e.scrollLeft)}` : '')).filter(Boolean).join(';') + '|' + Math.round(scrollY), media: [...document.querySelectorAll('video,audio')].map((v) => v.paused).join(), focus: f && f !== document.body ? `${f.tagName} ${f.getAttribute('data-lc') ?? ''}` : '' }; });
const diff = (a, b, i) => ['path', 'text', 'states', 'fields', 'scrolled', 'media'].find((k) => a[k] !== b[k]) ?? (b.focus && b.focus !== a.focus && !b.focus.endsWith(` ${i}`) ? 'focus' : '');
const key = (c) => `${c.section}|${c.role}|${c.label}|${c.nth}`;
const find = async (c) => (await list()).find((x) => key(x) === key(c));
const say = (o) => fs.appendFileSync(out, JSON.stringify({ actor, device, ...o }) + '\n');
async function signIn() { await page.goto(WEB + '/sign-in'); await settle(); await page.locator('input[type=email],input[autocomplete*=username],input[autocomplete=email]').first().fill(email); await page.locator('input[type=password]').first().fill(password); await page.getByRole('button', { name: /^(sign in|log in)$/i }).last().click(); await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'), { timeout: 20000 }); await settle(); }
const open = async (p) => { await page.goto(WEB + p, { timeout: 30000 }); await settle(); if (page.url().includes('/sign-in')) { await signIn(); await page.goto(WEB + p); await settle(); } };
const press = async (c) => { const el = page.locator(`[data-lc="${c.i}"]`); if (['input', 'textarea', 'combobox'].includes(c.role) && (await el.evaluate((e) => /^(INPUT|TEXTAREA)$/.test(e.tagName) && !['checkbox', 'radio', 'file', 'range'].includes(e.type)))) { const v = await el.inputValue(); const t = await el.getAttribute('type'); return el.fill(t === 'number' ? '7' : t === 'date' ? '2027-01-15' : v === '7' ? '8' : /date|yyyy/i.test(c.label) ? '2027-01-15' : 'Audit', { timeout: 3500 }); } return el.click({ timeout: 3500 }); };
async function one(p, trail, c, deep, fresh) {
  if (!fresh) await open(p);
  for (const t of trail) { const f = await find(t); if (!f) return say({ page: p, trail: trail.map(key), ...c, result: 'gone', words: 'an earlier press removed it' }); await press(f).catch(() => {}); await page.waitForTimeout(250); await settle(5000); }
  const c1 = await find(c); if (!c1) return say({ page: p, trail: trail.map(key), ...c, result: 'gone', words: 'an earlier press removed it' });
  const had = deep ? new Set((await list()).map(key)) : null; const a = await look(); ev = []; let why = ''; let err = '';
  try { await press(c1); for (let t = 0; t < 10 && !why; t++) { await page.waitForTimeout(180); const b = await look().catch(() => null); why = ev.length ? ev[0].k : b === null ? 'path' : diff(a, b, c1.i); } await settle(5000); } catch (e) { err = String(e.message).split('\n').find((l) => /intercepts|outside|not visible|Timeout/.test(l))?.trim().slice(0, 140) ?? 'could not be pressed'; }
  const b = await look().catch(() => a); why ||= diff(a, b, c1.i); const old = new Set(a.text.split('\n')); const words = b.text.split('\n').filter((l) => l.trim() && !old.has(l)).join(' / ').slice(0, 260);
  const bad = /Coming soon|is coming soon/i.test(words) ? 'coming soon' : /isn.t for your|not for your (role|account)|only for/i.test(words) ? 'wrong role' : /Something went wrong|Try again|couldn.t load/i.test(words) ? 'failure' : /not found|couldn.t find|Unmatched Route/i.test(words) ? 'not found' : /sample|preview on|demo/i.test(words) ? 'sample words' : '';
  const row = { page: p, trail: trail.map(key), ...c, result: err ? 'blocked' : why ? (b.path !== a.path ? 'moved' : why) : c.now ? 'already open' : 'nothing', to: b.path !== a.path ? b.path : '', words, bad, sent: ev.filter((e) => e.k === 'write').map((e) => e.v), failedReads: ev.filter((e) => e.k === 'read').map((e) => e.v).slice(0, 4), other: ev.filter((e) => !['write', 'read'].includes(e.k)).slice(0, 4), err };
  const clean = row.result === 'nothing' || row.result === 'already open';
  const fresher = deep && b.path === a.path && !err && why ? (await list()).filter((x) => !had.has(key(x))) : [];
  if (row.sent.some((s) => / 2\d\d$/.test(s))) { await open(p); const k = await look(); row.kept = k.text !== a.text || k.states !== a.states || k.fields !== a.fields; }
  say(row); return { fresher, clean };
}
await signIn(); const catalogue = [];
for (const p of pages) { ev = []; await open(p).catch(() => {}); const cs = await list(); const t = await look(); catalogue.push({ p, cs, at: t.path }); say({ page: p, kind: 'page', at: t.path, words: t.text.replace(/\s+/g, ' ').slice(0, 200), n: cs.length, errors: ev.map((e) => `${e.k} ${e.v}`).slice(0, 5) }); }
const on = {}; for (const { cs } of catalogue) for (const k of new Set(cs.map((c) => `${c.role}|${c.label}|${c.href}`))) on[k] = (on[k] ?? 0) + 1;
const frame = (c) => on[`${c.role}|${c.label}|${c.href}`] >= Math.max(4, pages.length * 0.5); const framed = new Set(); const [part, parts] = (process.env.PART ?? '0/1').split('/').map(Number); // one part of the pages; the frame's controls belong to the first
if (part) for (const { cs } of catalogue) for (const c of cs) if (frame(c)) framed.add(`${c.role}|${c.label}|${c.href}`);
const plan = (cs, done) => { const groups = {}; for (const c of cs) (groups[`${c.section}|${c.role}|${c.label.split(' ')[0]}`] ??= []).push(c); return cs.map((c) => { const g = groups[`${c.section}|${c.role}|${c.label.split(' ')[0]}`]; const at = g.indexOf(c); if (done(c)) return [c, 'frame']; if (c.off) return [c, 'off']; if (!c.label) return [c, 'unnamed']; if (ENDS.test(c.label)) return [c, 'ends']; if (g.length > ROWS && at >= 3 && at !== g.length - 1) return [c, 'row']; return [c, '']; }); };
const SKIPS = { off: 'switched off', ends: 'ends the session', row: 'same control on another row' };
if (mode === 'list') say({ kind: 'sizes', pages: catalogue.length, controls: catalogue.reduce((n, x) => n + x.cs.length, 0), toPress: catalogue.reduce((n, x) => n + plan(x.cs, frame).filter(([, s]) => !s || s === 'unnamed').length, 0) });
else for (const { p, cs, at } of catalogue.filter((_, i) => i % parts === part)) {
  if (at.split('?')[0] !== p.split('?')[0]) { say({ page: p, kind: 'skipped page', at }); continue; }
  const seen = new Set(cs.map(key)); let fresh = false;
  for (const [c, skip] of plan(cs, (x) => frame(x) && framed.has(`${x.role}|${x.label}|${x.href}`))) {
    if (frame(c)) framed.add(`${c.role}|${c.label}|${c.href}`);
    if (skip === 'frame') continue; if (SKIPS[skip]) { say({ page: p, trail: [], ...c, result: 'skipped', words: SKIPS[skip] }); continue; }
    const r = await one(p, [], c, true, fresh).catch((e) => { say({ page: p, trail: [], ...c, result: 'error', words: String(e.message).slice(0, 160) }); return null; }); fresh = !!r?.clean;
    const inner = (r?.fresher ?? []).filter((x) => !seen.has(key(x))); inner.forEach((x) => seen.add(key(x)));
    for (const [d, no] of plan(inner, () => false)) { if (SKIPS[no]) { say({ page: p, trail: [key(c)], ...d, result: 'skipped', words: SKIPS[no] }); continue; } await one(p, [c], d, false, false).catch((e) => say({ page: p, trail: [key(c)], ...d, result: 'error', words: String(e.message).slice(0, 160) })); fresh = false; }
  }
}
say({ kind: 'done' }); await browser.close();
