// Repeats the cases of the three faults fixed before the verdict, on a copy of the audit's records served by the
// corrected build.  ACC=<audit workspace> node early-retest.mjs <port>
import { people, caller } from './people.mjs';
const API = `http://127.0.0.1:${process.argv[2]}`; const sign = people(API); const tokens = {};
for (const a of ['teacher', 'tea2', 'unassigned', 'head', 'deputy', 'learner', 'second', 'strong']) tokens[a] = await sign(a);
const call = caller(API, tokens); let bad = 0;
const say = (what, want, got) => { const ok = [want].flat().includes(got.s); bad += ok ? 0 : 1; console.log(ok ? 'PASS' : 'FAIL', what, got.s, ok ? '' : `(wanted ${want}) ${got.t.slice(0, 120)}`); };
const card = { class_teacher_remarks: 'Changed after it was published.' };
for (const who of ['unassigned', 'tea2', 'teacher', 'head']) say(`${who} changes a published card's remark`, [403, 404, 409], await call(who, 'PATCH', '/grading/reports/15/', card));
for (const who of ['unassigned', 'tea2', 'teacher', 'head', 'deputy']) {
  say(`${who} opens a learner's work on Maple's project`, 404, await call(who, 'GET', '/activities/attempts/336/'));
  say(`${who} accepts a milestone on Maple's project`, 404, await call(who, 'POST', '/activities/projects/4/milestones/69/', { decision: 'accepted', feedback: 'Good.' }));
}
for (const who of ['unassigned', 'tea2', 'head', 'deputy']) {
  say(`${who} opens a project they did not create`, 404, await call(who, 'GET', '/activities/230/'));
  say(`${who} opens a team on it`, 404, await call(who, 'GET', '/activities/projects/6/'));
  say(`${who} rotates its roles`, 404, await call(who, 'POST', '/activities/projects/6/rotate-roles/'));
}
say('its creator opens the project', 200, await call('teacher', 'GET', '/activities/230/'));
say('its creator opens the team', 200, await call('teacher', 'GET', '/activities/projects/6/'));
// The first learner's work is already assessed, so their saves are refused (400); the other two are kept.
for (const n of [12, 24, 60]) {
  const t = Date.now(); const all = Promise.all(Array.from({ length: n }, (_, i) => call(['learner', 'second', 'strong'][i % 3], 'PUT', '/learner/subjects/class-112/activities/228/attempt/', { response: 'x' })));
  await new Promise((r) => setTimeout(r, 40)); const s = Date.now(); const other = await call('head', 'GET', '/schools/32/academic-structure/'); const wait = Date.now() - s; const r = await all;
  const ms = Date.now() - t; const c = { other: other.s }; for (const x of r) c[x.s] = (c[x.s] ?? 0) + 1; const ok = r.every((x, i) => x.s === (i % 3 ? 200 : 400)) && other.s === 200 && ms < 5000; bad += ok ? 0 : 1;
  console.log(ok ? 'PASS' : 'FAIL', `${n} answers saved at once: ${JSON.stringify(c)} in ${ms} ms; someone else waited ${wait} ms`);
}
console.log(bad ? `${bad} FAILED` : 'all as expected');
