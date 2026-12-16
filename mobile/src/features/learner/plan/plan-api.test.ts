import type { components } from '@/lib/api/schema';

import { hrefText, mineOf, planFromApi } from './plan-api';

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
    tips: [{ id: 't1', title: 'Watch Physics', sub: 'Daily.', subject: 'Physics', action: 'lesson', href: '/learn/lesson?id=vl-p1' }],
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
    { name: 'Mathematics', progress_before: 0.75, next: 'S3 Topic 6 · Quadratic Equations' },
    { name: 'Physics', progress_before: 0, next: '' },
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
    expect(maths).toEqual({ name: 'Mathematics', icon: 'book', tint: '#111111', progress: 0.75, next: 'S3 Topic 6 · Quadratic Equations' });
    // No progress brought forward and no next topic: the records' coverage says both.
    expect(physics).toEqual({ name: 'Physics', icon: 'book', tint: '#222222', progress: 0.25, next: '1 of 4 topics covered' });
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
