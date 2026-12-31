// Third part of the permission check, written on 31 December 2026 for the corrected build: the writes that were built
// since, and three that an earlier pass sent with a body the server does not take. Each is sent with a proper body by
// people who should be refused, and last by one who may. Run it on a fresh copy.
//   ACC=<audit folder> node permissions-new.mjs <port> <out.json>
import fs from 'node:fs'; import { people, caller } from './people.mjs';
const [, , port, out] = process.argv; const API = `http://127.0.0.1:${port}`; const sign = people(API);
const OUT = ['visitor', 'unassigned', 'tutor', 'seed_teacher_math', 'seed_institution', 'seed_student', 'second', 'indep', 'parent2', 'revoked', 'seed_parent'];
const tokens = {}; for (const a of [...OUT, 'teacher', 'learner', 'parent', 'head', 'dual']) tokens[a] = await sign(a); const call = caller(API, tokens);
const whole = async (a, m, p, b) => { const r = await fetch(`${API}/api/v1${p}`, { method: m, headers: { authorization: `Bearer ${tokens[a]}`, 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() }, body: b && JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => null) }; };

// A collection of Liam's and an invitation to Diana, made here so that there is something to reach.
const kept = await whole('learner', 'POST', '/library/collections/', { name: 'Audit: mine only' }); const collection = kept.j?.id ?? kept.j?.collection?.id;
const work = { title: 'AUDIT outsider', instructions: 'AUDIT', max_score: 10 }; const levels = [{ criterion_id: 1, level: 'developing' }];
const C = [
  ['change an assignment', 'PATCH', '/assessments/assessment/196/', work, OUT, null], ['withdraw an assignment', 'POST', '/assessments/assessment/196/withdraw/', { reason: 'AUDIT outsider' }, OUT, 'teacher'],
  ['set a Maple project for a class', 'POST', '/activities/102/set/', { class_id: 112 }, OUT, 'teacher'], ["rename another learner's collection", 'PATCH', `/library/collections/${collection}/`, { name: 'AUDIT outsider' }, OUT, 'learner'],
  ['assess an activity', 'POST', '/activities/attempts/318/assessment/', { outcome: 'returned', feedback: 'AUDIT outsider', criteria: levels }, [...OUT, 'learner', 'parent'], null], ['correct an assessment', 'POST', '/activities/attempts/306/assessment/correction/', { reason: 'AUDIT outsider', criteria: levels }, [...OUT, 'learner', 'parent'], null],
  ['report-card marks', 'PUT', '/schools/32/report-cards/marks/', { term: 11, class: 112, subject: 2, marks: [{ student: 144705, mark: 10 }] }, [...OUT, 'learner', 'parent'], null], ['correct a card', 'POST', '/schools/32/report-cards/corrections/', { term: 11, class: 112, subject: 2, student: 144705, mark: 10, reason: 'AUDIT outsider' }, [...OUT, 'learner', 'parent', 'teacher'], null],
  ['put a learner in a class', 'PUT', '/schools/32/learners/144705/class/', { stream_id: 111, subject_classes: [112] }, [...OUT, 'learner', 'parent', 'teacher'], null], ['end a place', 'POST', '/schools/32/learners/144705/departure/', { kind: 'left', last_day: '2027-01-05', reason: 'AUDIT outsider' }, [...OUT, 'learner', 'parent', 'teacher'], null],
  ['close a term', 'POST', '/schools/32/academic-structure/terms/11/close/', {}, [...OUT, 'learner', 'parent', 'teacher'], null], ['make badges', 'POST', '/schools/32/sign-in-badges/', { class_id: 111 }, [...OUT, 'learner', 'parent', 'teacher'], null],
];
const rows = []; const refused = (s) => [401, 403, 404].includes(s);
for (const [what, m, p, b, who, ok] of C) {
  const r = {}; for (const a of who) r[a] = await call(a, m, p, b); if (ok) r[ok] = await call(ok, m, p, b);
  rows.push({ what, m, p, ok, r }); const got = who.filter((a) => !refused(r[a].s));
  console.log(`${got.length ? '>>' : 'ok'} ${what}: ${got.map((a) => `${a} ${r[a].s} ${r[a].t.replace(/\s+/g, ' ').slice(0, 120)}`).join(' ; ') || [...new Set(who.map((a) => r[a].s))].join('/')}${ok ? ` | allowed ${ok} ${r[ok].s} ${r[ok].s >= 400 ? r[ok].t.slice(0, 120) : ''}` : ''}`);
}
// A new version of Tessa's private file, sent as a form.
const version = {}; for (const a of OUT) { const form = new FormData(); form.set('file', new Blob(['%PDF-1.4 audit'], { type: 'application/pdf' }), 'audit.pdf'); form.set('what_changed', 'AUDIT outsider'); const r = await fetch(`${API}/api/v1/teacher/library/files/08ac54e6-fbd5-4094-8d2d-26ac2e35eb56/versions/`, { method: 'POST', headers: { ...(tokens[a] ? { authorization: `Bearer ${tokens[a]}` } : {}), 'idempotency-key': crypto.randomUUID() }, body: form }); version[a] = { s: r.status, t: (await r.text()).slice(0, 200) }; }
rows.push({ what: "a version of a colleague's file", m: 'POST', p: '/teacher/library/files/{id}/versions/', ok: null, r: version }); const got = OUT.filter((a) => !refused(version[a].s)); console.log(`${got.length ? '>>' : 'ok'} a version of a colleague's file: ${got.map((a) => `${a} ${version[a].s} ${version[a].t}`).join(' ; ') || [...new Set(OUT.map((a) => version[a].s))].join('/')}`);
fs.writeFileSync(out, JSON.stringify(rows, null, 1));
