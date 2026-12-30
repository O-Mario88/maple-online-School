// A second look at the presses that seemed to do nothing. Each is opened and pressed again as its owner, and pictures of
// the page before and after are compared, so a change that is only drawn is seen. Where nothing is drawn, the
// control is compared with its neighbours: one that looks unlike them is the choice already made.
//   ACC PW node second-look.mjs <actor> <desktop|phone> <server port> <out.jsonl>, PART=part/parts
import fs from 'node:fs'; import path from 'node:path';
const src = fs.readFileSync(new URL('./sweep.mjs', import.meta.url), 'utf8'); const cut = src.indexOf('async function one(');
const rows = `
const done = new Set(); const dir = path.join(ACC, 'results/sweep'); const [pt, pts] = (process.env.PART ?? '0/1').split('/').map(Number);
const todo = fs.readdirSync(dir).filter((f) => f.startsWith('press.' + actor + '.' + device)).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\\n').map((l) => JSON.parse(l))).filter((c) => c.result === 'nothing').filter((c) => { const k = [c.page, (c.trail ?? []).join('>'), key(c)].join('~'); if (done.has(k)) return false; done.add(k); return true; }).filter((_, i) => i % pts === pt);
const byKey = async (k) => (await list()).find((x) => key(x) === k); const pic = () => page.screenshot({ animations: 'disabled', caret: 'hide' });
const same = (a, b) => page.evaluate(async ([x, y]) => { const L = async (d) => createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob()); const [A, B] = [await L(x), await L(y)]; const px = (i) => { const c = new OffscreenCanvas(A.width, A.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, A.width, A.height).data; }; const p = px(A), q = px(B); let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 40) n++; return n; }, [a.toString('base64'), b.toString('base64')]);
const chosen = (i) => page.evaluate((n) => { const e = document.querySelector('[data-lc="' + n + '"]'); const style = (x) => { const t = [...x.querySelectorAll('*')].find((y) => y.childElementCount === 0 && y.textContent.trim()) ?? x; const a = getComputedStyle(x), b = getComputedStyle(t); return [a.backgroundColor, a.borderBottomColor, a.borderBottomWidth, a.boxShadow, b.color, b.fontWeight].join('|'); }; let p = e; for (let up = 0; up < 3 && p.parentElement; up++) { const kin = [...p.parentElement.children].map((c) => (c.matches('[data-lc]') ? c : c.querySelector('[data-lc]'))).filter(Boolean); if (kin.length > 1) { const mine = style(e), others = kin.filter((k) => k !== e).map(style); return { kin: kin.length, unlike: others.filter((o) => o !== mine).length === others.length && new Set(others).size < others.length + (others.length === 1) }; } p = p.parentElement; } return { kin: 1, unlike: false }; }, i);
await signIn();
for (const c of todo) { const o = { page: c.page, trail: c.trail, section: c.section, role: c.role, label: c.label, nth: c.nth };
  try { await open(c.page); let lost = false; for (const t of c.trail ?? []) { const f = await byKey(t); if (!f) { lost = true; break; } await press(f); await page.waitForTimeout(250); await settle(5000); }
    const e = lost ? null : await byKey(key(c)); if (!e) { say({ ...o, look: 'gone' }); continue; }
    const el = page.locator('[data-lc="' + e.i + '"]'); await el.scrollIntoViewIfNeeded().catch(() => {}); await page.mouse.move(2, 2); await page.waitForTimeout(300); const pick = await chosen(e.i); const a = await pic(); await page.waitForTimeout(500); const noise = await same(a, await pic()); ev = [];
    await press(e); await page.evaluate(() => document.activeElement?.blur?.()); await page.mouse.move(2, 2); await page.waitForTimeout(900); await settle(4000); const n = await same(a, await pic());
    say({ ...o, look: ev.length ? 'sent ' + ev[0].k : n > noise + 60 ? 'drawn' : pick.unlike ? 'already chosen' : 'nothing', n, noise, kin: pick.kin });
  } catch (err) { say({ ...o, look: 'blocked', why: String(err.message).split('\\n')[0].slice(0, 120) }); } }
say({ kind: 'done' }); await browser.close();
`;
const file = path.join(process.env.ACC, `.second-look.${process.pid}.mjs`); fs.writeFileSync(file, src.slice(0, cut) + rows); try { await import(file); } finally { fs.unlinkSync(file); }
