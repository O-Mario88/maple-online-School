import { averageLine, className, decidedWords, decisionWords, measures, readinessTone, type ReviewLearner, reviewLine, type Standing, standingWords, supportSubjects, whyWords, workBySubject, workWordsOf, yearLine } from './promotion';

const TARGETS = { average: 60, outcomes: 70, compulsory: 40, projects: 100, assessments: 100 };
const LIAM: ReviewLearner = {
  id: 1,
  name: 'Liam Okello',
  band: 'Good',
  average: 67.6,
  outcomes: { met: 84, of: 100 },
  compulsory: [{ subject_id: 1, name: 'English', mark: 71 }, { subject_id: 9, name: 'Physics', mark: 36 }],
  below: [{ subject_id: 9, name: 'Physics', mark: 36 }],
  critical: ['Reading a circuit'],
  projects: { met: 4, of: 4 },
  assessments: { met: 27, of: 28 },
  suggested: 'promote_support',
  recommended: '',
  reason: '',
} as ReviewLearner;
const STANDING = {
  kind: 'school', level: 'S2', next: 'S3', targets: TARGETS, average: 67.6, outcomes: LIAM.outcomes, compulsory: LIAM.compulsory, critical: LIAM.critical,
  projects: LIAM.projects, assessments: LIAM.assessments, standing: 'with_support', work: [], decision: null, progression: null,
} as unknown as Standing;

test('why a learner needs support names each thing below its target', () => {
  expect(whyWords(LIAM, TARGETS)).toBe('Physics is at 36%, below the 40% each subject needs. 1 required project or assessment not done yet. Still to show: Reading a circuit.');
});

test('a subject with no mark is said to be missing, never a zero', () => {
  const joy = { ...LIAM, average: null, compulsory: [{ subject_id: 9, name: 'Physics', mark: null }], below: [], critical: [], assessments: { met: 0, of: 0 } };
  expect(whyWords(joy, TARGETS)).toBe('Physics has no mark yet, which is not counted as zero.');
  expect(readinessTone(null)).toBe('quiet');
});

test('59.5 reads as 60% and meets the average, as the server rounds it', () => {
  expect(measures({ ...STANDING, average: 59.5 })[0]).toEqual({ label: 'Year’s average', now: '60%', target: '60%', met: true });
  expect(measures({ ...STANDING, average: 59.4 })[0].met).toBe(false);
});

test('a figure nothing is known about has no line, or is neither met nor missed', () => {
  const rows = measures({ ...STANDING, average: null, outcomes: { met: 0, of: 0 }, compulsory: [], projects: { met: 0, of: 0 } });
  expect(rows.map((m) => [m.label, m.now, m.met])).toEqual([['Year’s average', 'Not yet', null], ['Learning outcomes met', 'Not yet', null], ['Assessments done', '27 of 28', false]]);
});

test('a learner below the average is never told they will repeat before the school decides', () => {
  const says = standingWords({ ...STANDING, average: 46, standing: 'below' });
  expect(says).toEqual({ title: 'Not on course yet', body: 'Your average is 46% and the target is 60%. Your school decides at the end of the year.' });
  expect(standingWords({ ...STANDING, standing: 'on_course' }, 'Liam').body).toBe('This is where Liam stands today. The school decides at the end of the year.');
});

test('a decision says who approved it, when, and where the learner goes', () => {
  const d = { decided: 'promote_support', decided_at: '2026-12-04T09:00:00Z', year: '2026', from: 'S2', class: 'S3 East', starts_on: '2027-02-01', reason: '', condition: '', due_on: null, ask_until: '2026-12-18', can_ask: true, request: null } as unknown as NonNullable<Standing['decision']>;
  expect(decisionWords(d, 'Liam')).toBe('Approved by the Headteacher on 4 Dec 2026. Liam starts Senior 3 East on 1 Feb 2027.');
  expect(decisionWords({ ...d, decided: 'repeat', class: 'S2 East' })).toBe('Approved by the Headteacher on 4 Dec 2026. You do Senior 2 again, starting on 1 Feb 2027.');
  expect(decisionWords({ ...d, decided: 'remedial', condition: 'Pass the Physics paper', due_on: '2027-01-18' })).toBe('Approved by the Headteacher on 4 Dec 2026. To meet by 18 Jan 2027: Pass the Physics paper');
  expect(decidedWords('repeat', 'S2')).toBe('Repeat Senior 2');
});

test('a review says whose turn it is', () => {
  const r = { class_id: 1, class: 'S2 East', teacher_id: 3, status: 'agreed', sent_by: 'T', sent_at: '2026-11-28T09:00:00Z', agreed_by: 'D', agreed_at: '2026-12-01T09:00:00Z' } as const;
  expect(reviewLine(r)).toBe('Senior 2 East · Class teacher recommended 28 Nov 2026 · Director of Studies agreed 1 Dec 2026');
  expect(reviewLine({ ...r, status: 'sent' })).toBe('Senior 2 East · Class teacher recommended 28 Nov 2026 · Waiting for the Director of Studies');
  expect(className('Blue House')).toBe('Blue House');
});

test('study is grouped by subject with the learner’s mark in it', () => {
  const w = { id: 'a', subject: 'Physics', subject_id: 9, topic: 'Circuits', title: '10 questions' };
  expect(workBySubject([w, { ...w, id: 'b' }, { ...w, id: 'c', subject: 'Art', subject_id: 4 }] as never, LIAM.compulsory).map((s) => [s.subject, s.work.length])).toEqual([['Physics 36%', 2], ['Art', 1]]);
});

test('support is planned in the subjects that hold the average down, or in all with study where none does', () => {
  const work = [{ subject: 'English' }, { subject: 'Physics' }, { subject: 'Physics' }] as unknown as Standing['work'];
  expect(supportSubjects({ ...STANDING, work })).toEqual(['Physics']);
  expect(supportSubjects({ ...STANDING, work, compulsory: [{ subject_id: 1, name: 'English', mark: 71 }] as Standing['compulsory'] })).toEqual(['English', 'Physics']);
});

test('an average that falls short is shown with its target', () => {
  expect(averageLine(STANDING)).toBe('68%');
  expect(averageLine({ ...STANDING, average: 46 })).toBe('46%, target 60%');
});

test('a learner studying alone who stays a little longer is checked every day, not at the next year’s end', () => {
  const alone = { ...STANDING, kind: 'independent', average: 47, standing: 'below' } as Standing;
  expect(standingWords(alone, 'Ivy').body).toContain('when the year ends');
  const longer = { ...alone, progression: { current: true, moved: false } } as unknown as Standing;
  expect(standingWords(longer, 'Ivy').body).toBe('Ivy’s average is 47% and the target is 60%. Maple checks again each day as work is finished.');
});

test('a phone’s line about the year leaves out what was never set, and counts one skill as one', () => {
  expect(yearLine(LIAM, TARGETS)).toBe('Average 68% · 84% of outcomes met · 1 of 2 compulsory subjects · 1 critical skill still to show · 31 of 32 projects and assessments done');
  const bare = { ...LIAM, outcomes: { met: 0, of: 0 }, critical: [], projects: { met: 0, of: 0 }, assessments: { met: 0, of: 0 } };
  expect(yearLine(bare, TARGETS)).toBe('Average 68% · 1 of 2 compulsory subjects');
  expect(workWordsOf(bare)).toBe('None set');
});
