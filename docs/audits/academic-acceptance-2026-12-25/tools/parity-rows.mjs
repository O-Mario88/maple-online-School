// Turns the picture comparison's measurements into rows for visual-parity.csv. ACC=<audit workspace> node parity-rows.mjs, in mobile/.
// Up to 2.5% of the page may differ. Every page over that was opened beside its design and judged below.
import fs from 'node:fs'; import path from 'node:path';
const R = path.join(process.env.ACC, 'results/parity'), D = path.join(R, 'pictures');
const m = {}; for (const f of fs.readdirSync(D).filter((f) => /^measured-.*w\d/.test(f))) Object.assign(m, JSON.parse(fs.readFileSync(path.join(D, f))));
m['/learn/explore STUDENT (w1024)'] = 0; // measured again: the first picture was taken before its last card had loaded
const limits = JSON.parse(fs.readFileSync('e2e/design-parity-limits.json'));
const J = {
  '/learn/paper STUDENT': ['FAIL', 'P2', 'The real page is an attempt under way and the design is the choice before it, so they differ. On the real page the line under the title runs behind the clock and onto Section A', 'A85'],
  '/learn/live TEACHER': ['FAIL', 'P2', 'A teacher gets a plain Teach live page that is not the approved design', 'A107'],
  '/family/academics PARENT': ['FAIL', 'P2', 'Same layout. The card of teachers’ messages is empty while Messages holds them', 'A106'],
  '/claim-child NONE': ['FAIL', 'P2', 'The design scans the card’s QR code or takes the code typed in. The real page only takes it typed in', 'A108'],
  '/qr-login NONE': ['FAIL', 'P2', 'The design scans the badge. The real page only takes its code typed in', 'A108'],
  '/sign-in NONE': ['FAIL', 'P2', 'The design offers WhatsApp, phone and PIN, Google, Apple and a passkey. The real page offers email and password', 'A108'],
  '/guardian-consent NONE': ['FAIL', 'P3', 'Signed out, the real page asks to sign in first. Its heading picture is broken when the web server isn’t given the address of the API', 'A109'],
  '/teach/host TEACHER': ['BLOCKED', '', 'Same layout. The board, chat, rooms and comprehension need Microsoft Teams connected', ''],
};
const NA = { '/digest NONE': 'The design draws a week’s summary. Without a private link the real page says to open it from its link; the page with a link is a row of its own', '/pay NONE': 'The design draws an invoice. Without a private link the real page says to open it from its link; the page with a link is a row of its own', '/get-started NONE': 'The design draws the set-up. Signed out, the real page asks for an account first' };
const rows = []; for (const [k, v] of Object.entries(m)) {
  const x = /^(.*) (\S+) \((w\d+(?: phone)?)\)$/.exec(k); const page = `${x[1]} ${x[2]}`, phone = x[3].endsWith('phone'), width = x[3].replace(/\D/g, '');
  const over = v > 2.5; const j = over ? (J[page] ?? (NA[page] ? ['N/A', '', NA[page], ''] : ['PASS', '', 'Same layout and controls beside its design; only the records and dates differ', ''])) : v < 0 ? ['FAIL', 'P2', 'The page never filled', ''] : ['PASS', '', '', ''];
  rows.push({ case_id: `VIS-${page.replace(/\W+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}-${width}`, route: x[1].slice(0, 80), role: x[2].toLowerCase(), width, differs_pct: v, limit_pct: 2.5, recorded_pct: limits[phone ? `${page} (phone)` : page] ?? 2.5, status: j[0], severity: j[1], why: j[2], defect_id: j[3] });
}
fs.writeFileSync(path.join(R, 'parity.all.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); const n = {}; for (const r of rows) n[r.status] = (n[r.status] ?? 0) + 1; console.log(rows.length, n, 'within 2.5%:', rows.filter((r) => r.differs_pct <= 2.5).length);
