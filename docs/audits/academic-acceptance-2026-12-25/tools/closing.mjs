// Writes accessibility.csv, visual-parity.csv, evidence-index.md and retest.md from what was measured. It repeats
// results and judges only by the written rules below. ACC=<audit folder> node closing.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)); const OUT = path.dirname(HERE); const R = path.join(process.env.ACC, 'results');
const lines = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const files = (dir, start) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith(start) && f.endsWith('.jsonl')).flatMap((f) => lines(path.join(dir, f))) : []);
const hide = (s) => String(s ?? '').replace(/eyJ[\w-]+(\.[\w-]+)*/g, '[signed link]').replace(/\/(Users|private)\/[^\s"]*/g, '[local path]').replace(/((?:token|sig|code)=)[^&\s"]+/g, '$1[hidden]').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]');
const cell = (v) => `"${hide(v).replace(/"/g, '""').replace(/\s*\n\s*/g, ' | ')}"`;
const csv = (name, head, rows) => { fs.writeFileSync(path.join(OUT, name), `${head.join(',')}\n${rows.map((r) => head.map((h) => cell(r[h])).join(',')).join('\n')}\n`); return rows.length; };
const cases = lines(path.join(R, 'cases.jsonl')); const defects = JSON.parse(fs.readFileSync(path.join(HERE, 'defects.json'), 'utf8')); const owner = new Map(defects.flatMap((d) => d.cases.map((c) => [c, d.id])));

// Accessibility and layout: one row per page, width and rule. Critical and serious axe results fail; so does a page that
// scrolls sideways, text cut with no dots, or a control outside the screen. The rest pass.
const looks = files(path.join(R, 'looks'), 'looks.'); const a11y = [];
for (const l of looks) {
  const row = (check, status, severity, found) => a11y.push({ case_id: `LOOK|${l.actor}|${l.url}|${l.width ?? ''}|${l.kind}|${check}`, role: l.actor, route: l.url, device: `${l.kind} ${l.width ?? ''}`, check, status, severity, found });
  if (l.state !== 'ok') { row('page opens', 'FAIL', 'P2', `${l.state} ${l.error ?? ''}`); if (!l.width) continue; }
  const bad = (l.axe ?? []).filter((v) => v.impact === 'critical' || v.impact === 'serious'); for (const v of bad) row(`axe ${v.id}`, 'FAIL', v.impact === 'critical' ? 'P2' : 'P3', `${v.n} places, such as ${v.at[0]}`);
  if (l.axe && !bad.length) row('axe, WCAG A and AA', 'PASS', '', 'nothing critical or serious');
  const layout = [l.wide && `the page is ${l.wide} wide`, l.cut.length && `cut with no dots: ${l.cut.slice(0, 5).join('; ')}`, l.off.length && `outside the screen: ${l.off.slice(0, 5).join('; ')}`, l.thin.length && `one letter a line: ${l.thin.join('; ')}`].filter(Boolean);
  row('layout', layout.length ? 'FAIL' : 'PASS', layout.length ? (l.wide || l.thin.length ? 'P2' : 'P3') : '', layout.join(' / '));
}
const n = { accessibility: csv('accessibility.csv', ['case_id', 'role', 'route', 'device', 'check', 'status', 'severity', 'found'], a11y) };

const parity = files(path.join(R, 'parity'), 'parity.'); if (parity.length) n.parity = csv('visual-parity.csv', ['case_id', 'route', 'role', 'width', 'differs_pct', 'limit_pct', 'status', 'severity', 'why', 'defect_id'], parity);

fs.writeFileSync(path.join(OUT, 'evidence-index.md'), `# Evidence index\n\nPictures, raw answers and sign-ins stay on the audit's own computer, outside version control, because they show people's names and records. Each line names the file a finding rests on. Files under \`shots/\` and \`results/\` are in the private audit folder; a path in \`api/\`, \`mobile/\` or \`analytics/\` is the code at commit af78be10.\n\n| Case | Result | Fault | Evidence |\n|---|---|---|---|\n${cases.map((c) => `| ${c.case_id} | ${c.status}${c.severity ? ` ${c.severity}` : ''} | ${owner.get(c.case_id) ?? ''} | ${hide(c.evidence || c.api || 'seen on the page').replace(/\|/g, '/').replace(/\n/g, ' ')} |`).join('\n')}\n`);

// repeats.json: each fault's fixing commit and how far its repeat has come ('tests', 'seen', 'part' or 'passed').
const repeats = JSON.parse(fs.readFileSync(new URL('repeats.json', import.meta.url), 'utf8'));
const STATE = { tests: 'fixed, its tests pass; the listed cases are not repeated yet', seen: 'fixed, its tests pass and it was seen working in the browser on the corrected build; the listed cases are not repeated as a set yet', part: 'repeated in part', passed: 'repeated: passed' };
const result = (id) => { const r = repeats[id]; if (!r) return 'not fixed yet, not repeated'; return `${STATE[r.state]}${r.when ? `, ${r.when}` : ''}${r.commit ? ` (${r.commit})` : ''}.${r.note ? ` ${r.note}` : ''}`; };
const rank = { P0: 0, P1: 1, P2: 2, P3: 3 }; const by = new Map(cases.map((c) => [c.case_id, c])); const worst = (d) => d.cases.map((c) => by.get(c)?.severity).filter(Boolean).sort((a, b) => rank[a] - rank[b])[0] ?? 'P3';
const group = (p) => defects.filter((d) => worst(d) === p).map((d) => `### ${d.id}. ${d.title}\n\n- Change: ${hide(d.fix)}\n- Failing test first: ${hide(d.test)}\n${d.draw ? '- Needs a picture approved by Edwin before the page changes\n' : ''}- Then repeat: ${d.cases.join(', ')}\n- Result of the repeat: ${result(d.id)}\n`).join('\n');
fs.writeFileSync(path.join(OUT, 'retest.md'), `# Retest\n\n**The three P0 and all 46 P1 faults are fixed, at Edwin's word on 30 December 2026.** The first three were begun before the verdict: their failing tests are in [early-fixes.md](early-fixes.md). The cases were repeated on 31 December, on a copy of the audit's records; what they turned up besides is in [summary.md](summary.md). Each fault below says how far its repeat has come. A fault is closed only when it says "repeated: passed". Each fault keeps its failing result above until the same cases, with the same people and records, pass on the corrected build.\n\nFor each fault: write the failing test, make the change, run the test, then repeat the listed cases through the page and the server with the fixtures in \`fixtures/\`. A P0 or P1 fix also repeats the whole connected journey (handoffs.csv) and the permission table.\n\n${['P0', 'P1', 'P2', 'P3'].map((p) => `## ${p}\n\n${group(p)}`).join('\n')}`);
const fails = a11y.filter((r) => r.status === 'FAIL'); const count = {}; for (const f of fails) count[f.check] = (count[f.check] ?? 0) + 1;
console.log(JSON.stringify(n), JSON.stringify(Object.fromEntries(Object.entries(count).sort((a, b) => b[1] - a[1]))));

// Sample people's addresses are cut short in button labels, so what is left of one is hidden here, in every table.
const here = new URL('..', import.meta.url);
for (const f of fs.readdirSync(here).filter((x) => x.endsWith('.csv') || x.endsWith('.md'))) {
  const u = new URL(f, here); const s = fs.readFileSync(u, 'utf8'); const t = s.replace(/[\w.+-]+@gm[\w.]*/g, '[email]'); if (t !== s) fs.writeFileSync(u, t);
}
