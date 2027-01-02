import type { components } from '@/lib/api/schema';

import { hrefText, mineOf, planFromApi, withStudy } from './plan-api';

type Api = components['schemas']['LearnerPlan'];

const api = (over: Partial<Api> = {}): Api => ({
  plan: {
    hero: '/api/v1/site/assets/plan/hero.jpg',
    goals: ['UNEB UCE (Lower Secondary)', 'UNEB UACE (S5–S6)'],
    targets: ['Mar 2027', 'Oct 2027'],
    lengths: [12, 24],
    weeks: 24,
    styles: ['Visual + Practice', 'Practice first'],
    phases: [{ title: 'Foundations', from: 1, to: 12, about: 'Core topics.' }],
    goal_note: 'Master every outcome.',
    schedule: [{ day: 'Mon', items: ['Maths · 40 min'] }],
    recommended: ['vl-p1'],
    picks: { 'vl-p1': 'Lessons' },
    addable: ['ICT'],
  },
  mine: {
    goal: 'UNEB UACE (S5–S6)',
    target: 'Oct 2027',
    weeks: 24,
    style: 'Practice first',
    focus: [{ id: 'f1', text: 'S3 Maths', done: true, href: '/learn/lessons?subject=Mathematics' }],
    milestones: [{ id: 'g1', title: 'Foundations', week: 6, done: true, progress: 1 }],
    sessions: [{ day: 'Mon', start: '15:00', end: '15:45', subject: 'Mathematics', topic: 'Quadratics', kind: 'study' }],
    subjects: [],
  },
  week: 7,
  subjects: [
    { name: 'Mathematics', progress_before: 0.75, next: 'S3 Topic 6 · Quadratic Equations', average: 0.4 },
    { name: 'Physics', progress_before: 0, next: '', average: null },
  ],
  ...over,
});

const look = (name: string) => ({ icon: 'book' as const, tint: name === 'Mathematics' ? '#111111' : '#222222' });
const ctx = { base: 'http://api.test', level: 'Senior 3 · Uganda NCDC', look, coverage: { Physics: { done: 1, of: 4 }, Mathematics: { done: 2, of: 9 } }, focus: [] };

describe('the learning plan from the API', () => {
  it('draws what Maple offers and what the learner chose', () => {
    const p = planFromApi(api(), ctx);
    expect(p.hero).toEqual({ uri: 'http://api.test/api/v1/site/assets/plan/hero.jpg' });
    expect(p).toMatchObject({ goal: 'UNEB UACE (S5–S6)', level: 'Senior 3 · Uganda NCDC', target: 'Oct 2027', week: 7, weeks: 24, style: 'Practice first', goalNote: 'Master every outcome.' });
    expect(p.focus).toEqual([{ id: 'f1', text: 'S3 Maths', done: true, href: '/learn/lessons?subject=Mathematics' }]);
    expect(p.milestones).toHaveLength(1);
    expect(p.sessions[0].topic).toBe('Quadratics');
    expect(p.recommended).toEqual(['vl-p1']);
    expect(p.picks).toEqual({ 'vl-p1': 'Lessons' });
  });

  it('shows each subject at the greater of its progress brought forward and what the records cover', () => {
    const [maths, physics] = planFromApi(api(), ctx).subjects;
    expect(maths).toEqual({ name: 'Mathematics', icon: 'book', tint: '#111111', progress: 0.75, evidence: 0.75, next: 'S3 Topic 6 · Quadratic Equations' });
    // No progress brought forward and no next topic: the records' coverage says both.
    expect(physics).toEqual({ name: 'Physics', icon: 'book', tint: '#222222', progress: 0.25, evidence: null, next: '1 of 4 topics covered' });
  });

  it('judges a subject on its marked work, else on the outcomes assessed in it', () => {
    const marked = api({ subjects: [{ name: 'Physics', progress_before: 0, next: '', average: 0.86 }] });
    expect(planFromApi(marked, ctx).subjects[0].evidence).toBe(0.86);
    expect(planFromApi(api(), { ...ctx, shown: { Physics: 0.5 } }).subjects[1].evidence).toBe(0.5);
  });

  it('suggests next steps from the records until the learner keeps their own focus', () => {
    const fallback = [{ id: 'todo-1', text: 'Biology · Project', done: false, href: '/learn/subjects' as const }];
    const fresh = api({ mine: { ...api().mine, focus: [] } });
    expect(planFromApi(fresh, { ...ctx, focus: fallback }).focus).toEqual(fallback);
  });

  it('has no picture when Maple stored none', () => {
    expect(planFromApi(api({ plan: { ...api().plan, hero: null } }), ctx).hero).toBeUndefined();
  });
});

describe('saving the plan', () => {
  it('sends the choices, the week’s focus as links on Maple, and only the subjects the learner added', () => {
    const p = planFromApi(api(), ctx);
    const body = mineOf(
      {
        goal: p.goal,
        target: p.target,
        weeks: 12,
        style: p.style,
        focus: [...p.focus, { id: 'asg-9', text: 'Assignment · Essay', done: false, href: { pathname: '/learn/assignments/[id]', params: { id: '9' } } }],
        milestones: p.milestones,
        sessions: p.sessions,
        subjects: [...p.subjects, { name: 'ICT', icon: 'book', tint: '#333333', progress: 0, next: 'First lesson' }],
      },
      p.addable,
    );
    expect(body).toEqual({
      goal: 'UNEB UACE (S5–S6)',
      target: 'Oct 2027',
      weeks: 12,
      style: 'Practice first',
      focus: [
        { id: 'f1', text: 'S3 Maths', done: true, href: '/learn/lessons?subject=Mathematics' },
        { id: 'asg-9', text: 'Assignment · Essay', done: false, href: '/learn/assignments/9' },
      ],
      milestones: [{ id: 'g1', title: 'Foundations', week: 6, done: true, progress: 1 }],
      sessions: [{ day: 'Mon', start: '15:00', end: '15:45', subject: 'Mathematics', topic: 'Quadratics', kind: 'study' }],
      subjects: ['ICT'],
    });
  });

  it('writes a link with its params filled in', () => {
    expect(hrefText('/learn/plan')).toBe('/learn/plan');
    expect(hrefText({ pathname: '/learn/subjects/[key]', params: { key: 'maths s3', tab: 'projects' } })).toBe('/learn/subjects/maths%20s3?tab=projects');
  });
});

type Study = components['schemas']['StudyPlan'];
type StudyItem = components['schemas']['StudyPlanItem'];

const item = (id: string, over: Partial<StudyItem> = {}): StudyItem => ({
  id,
  recommendations: [Number(id.slice(4))],
  subject: 'Mathematics',
  skill: 'Equations with brackets',
  goal: 'Solve equations with brackets',
  criterion: '4 of 6 fresh questions correct',
  purpose: 'support',
  required: true,
  resource: { kind: 'library_item', title: 'Algebra in Context', pages: '18-19', link: '/learn/library/abc?page=18' },
  steps: [],
  effort_minutes: 15,
  due_on: '2026-12-23',
  fallback: '',
  state: 'assigned',
  why: 'Ms Achieng set this for Equations with brackets. Done when: 4 of 6 fresh questions correct.',
  teachers: [{ id: 7, name: 'Ms Achieng', note: '' }],
  outcome: 'Solves equations with brackets.',
  answers: 'Week 4 test',
  check: null,
  source: 'teacher',
  ...over,
});
const study = (over: Partial<Study> = {}): Study => ({
  next_action: item('rec-5'),
  alternatives: [item('rec-9', { required: false, purpose: 'challenge', resource: { kind: 'video', title: 'Brackets in 5 minutes', link: '' } })],
  week: [item('rec-5')],
  deferred: [],
  conflicts: [],
  ranking: 'python-rules',
  rule_version: 'study-rank-pilot-2026-12',
  weekly_minutes: 150, not_assessed: [],
  ...over,
});

describe('teachers’ study tasks in the plan', () => {
  it('says what to do instead when the resource no longer opens, and sends the learner nowhere that fails', () => {
    const gone = item('rec-5', { fallback: 'Use pages 40–42 of your class textbook.', resource: { kind: 'library_item', title: 'Algebra in Context', pages: '18-19', available: false } });
    const p = withStudy(planFromApi(api(), ctx), study({ next_action: gone, alternatives: [], week: [gone] }));
    expect(p.tips[0].sub).toMatch(/^This isn’t open to you now\. Instead: Use pages 40–42 of your class textbook\. About 15 min, due 23 Dec( 2026)?\.$/);
    expect(p.tips[0].href).toBe('/learn/plan');
    const untold = withStudy(planFromApi(api(), ctx), study({ next_action: { ...gone, fallback: '' } }));
    expect(untold.tips[0].sub).toContain('This isn’t open to you now. Ask Ms Achieng what to use instead.');
  });

  it('says who a step is from, or that it comes back to see whether it has stayed', () => {
    const maple = (id: string, purpose: string) => item(id, { source: 'maple', required: false, purpose });
    const p = withStudy(planFromApi(api(), ctx), study({ alternatives: [], week: [maple('again-topic-3', 'retention'), maple('need-topic-4', 'challenge'), maple('need-topic-5', 'support')] }));
    expect(p.tips.map((t) => t.tag)).toEqual(['From your teacher', 'Still know it?', 'Ready for more', undefined]);
  });

  it('treats a recording or a class lesson as a lesson to watch', () => {
    const watch = item('rec-5', { resource: { kind: 'recording', title: 'Profit and loss', link: '/learn/lesson?id=9&t=540' } });
    expect(withStudy(planFromApi(api(), ctx), study({ next_action: watch })).tips[0]).toMatchObject({ action: 'lesson', href: '/learn/lesson?id=9&t=540' });
  });

  it('opens a topic as a topic, and does not call it practice', () => {
    const topic = item('need-topic-70', { source: 'maple', required: false, purpose: 'challenge', resource: { kind: 'topic', title: 'Start Number Bases', link: '/learn/subjects/subject-2?tab=topics&topic=70' } });
    expect(withStudy(planFromApi(api(), ctx), study({ next_action: topic })).tips[0]).toMatchObject({ action: 'topic', title: 'Start Number Bases' });
  });

  it('lists the ranked steps in What to Do Next, once each, and nothing else', () => {
    const p = withStudy(planFromApi(api(), ctx), study());
    expect(p.tips.map((t) => t.id)).toEqual(['rec-5', 'rec-9']);
    expect(p.tips[0]).toMatchObject({
      title: 'Algebra in Context, pages 18-19',
      subject: 'Mathematics',
      action: 'practice',
      href: '/learn/library/abc?page=18',
    });
    expect(p.tips[0].sub).toMatch(/About 15 min, due 23 Dec/);
    expect(p.tips[1]).toMatchObject({ action: 'lesson', href: '/learn/plan' });
  });

  it('keeps required work in the week’s focus even when the learner saved their own, and keeps their tick', () => {
    const saved = api({ mine: { ...api().mine, focus: [{ id: 'rec-5', text: 'old', done: true, href: '/learn/library/abc' }, { id: 'f1', text: 'S3 Maths', done: false, href: '/learn/lessons' }] } });
    const p = withStudy(planFromApi(saved, ctx), study({ next_action: item('rec-5'), week: [item('rec-5'), item('rec-6', { skill: 'Fractions' })] }));
    expect(p.focus.map((f) => [f.id, f.done])).toEqual([
      ['rec-6', false],
      ['rec-5', true],
      ['f1', false],
    ]);
    expect(p.focus[0].text).toBe('Mathematics · Algebra in Context, pages 18-19');
  });

  it('drops a teacher’s task from the saved focus once it is withdrawn, and keeps the learner’s own', () => {
    const saved = api({ mine: { ...api().mine, focus: [{ id: 'rec-3', text: 'gone', done: false, href: '/learn/plan' }, { id: 'f1', text: 'S3 Maths', done: false, href: '/learn/lessons' }] } });
    const p = withStudy(planFromApi(saved, ctx), study({ next_action: null, alternatives: [], week: [] }));
    expect(p.focus.map((f) => f.id)).toEqual(['f1']);
  });

  it('leaves the plan as it was when there is no study', () => {
    const plan = planFromApi(api(), ctx);
    expect(withStudy(plan, undefined)).toBe(plan);
  });

  it('names the topics nobody has assessed', () => {
    const topic = { subject: 'Mathematics', topic: 'Matrices' };
    expect(withStudy(planFromApi(api(), ctx), study({ not_assessed: [topic] })).notAssessed).toEqual([topic]);
  });
});
