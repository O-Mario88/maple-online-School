import { bannerDue } from './hub-data';
import { homeWork, workFromApi, type ApiWork } from './work-data';

// Wed 16 Dec 2026, 10:00 in Kampala.
const NOW = new Date('2026-12-16T07:00:00Z');

const base: ApiWork = {
  id: 1,
  link: '',
  title: 'S3 Quadratic Equations — Activity of Integration',
  kind: 'assignment',
  level: 'S3',
  subject: 'Mathematics',
  topic: 'Quadratic Equations',
  due_at: '2026-12-18T20:59:00Z',
  max_score: 20,
  state: 'due',
  draft_saved_at: null,
  submitted_at: null,
  score: null,
  marked_at: null,
  steps_done: 0,
  steps_total: 0,
  paper_id: null,
  opens_at: null,
  closed: false,
};

describe('the Assignments rows from the API', () => {
  it('names the class, subject and topic, then when the work is due', () => {
    expect(workFromApi([base], NOW)[0]).toEqual({
      id: '1',
      title: base.title,
      subject: 'S3 · Mathematics · Quadratic Equations',
      kind: 'assignment',
      due: 'Fri · 23:59',
      state: 'due',
      max: 20,
      stepsDone: 0,
      stepsTotal: 0,
    });
  });

  it('names an activity and required reading by where they open, so neither is taken for an assignment', () => {
    const activity = { ...base, id: -229, kind: 'activity', link: '/learn/assignments/activity/class-112/229' };
    const reading = { ...base, id: 0, kind: 'reading', link: '/learn/library/08ac' };
    expect(workFromApi([activity, reading], NOW).map((w) => [w.id, w.link])).toEqual([
      [activity.link, activity.link],
      [reading.link, reading.link],
    ]);
    expect(homeWork([activity, { ...base, state: 'draft' }]).map((w) => [w.state, w.link])).toEqual([
      ['todo', activity.link],
      ['todo', undefined],
    ]);
  });

  it('says work past its time was due, and leaves work that has closed out of what the home counts as to do', () => {
    const [earlier, lastWeek] = workFromApi([{ ...base, due_at: '2026-12-16T05:00:00Z' }, { ...base, closed: true, due_at: '2026-12-09T20:59:00Z' }], NOW);
    expect([earlier.due, earlier.closed]).toEqual(['Was due today · 08:00', undefined]);
    expect([lastWeek.due, lastWeek.closed]).toEqual(['Was due Wed 9 Dec · 23:59', true]);
    expect(homeWork([{ ...base, closed: true }, base])).toHaveLength(1);
  });

  it('writes tomorrow and today as words', () => {
    const [tomorrow, today] = workFromApi([{ ...base, due_at: '2026-12-17T05:00:00Z' }, { ...base, due_at: '2026-12-16T14:00:00Z' }], NOW);
    expect(tomorrow.due).toBe('Tomorrow · 08:00');
    expect(today.due).toBe('Today · 17:00');
  });

  it('adds the date once the day is more than a week off, or past', () => {
    const [later, late] = workFromApi([{ ...base, due_at: '2026-12-25T13:00:00Z' }, { ...base, due_at: '2026-12-14T13:00:00Z' }], NOW);
    expect(later.due).toBe('Fri 25 Dec · 16:00');
    expect(late.due).toBe('Was due Mon 14 Dec · 16:00');
  });

  it('says when a past paper opens until it does, then when it closes', () => {
    const paper = { ...base, paper_id: 2, opens_at: '2026-12-17T06:00:00Z' };
    expect(workFromApi([paper], NOW)[0].due).toBe('Opens tomorrow · 09:00');
    expect(bannerDue('Opens tomorrow · 09:00')).toBe('Opens tomorrow at 09:00');
    expect(workFromApi([paper], new Date('2026-12-17T06:00:00Z'))[0].due).toBe('Tomorrow · 23:59');
  });

  it('leaves out a topic the work has none of, and says when nothing is due', () => {
    expect(workFromApi([{ ...base, topic: null, due_at: null }], NOW)[0].subject).toBe('S3 · Mathematics');
    expect(workFromApi([{ ...base, topic: null, due_at: null }], NOW)[0].due).toBe('No due date');
  });

  it('gives a draft the day and time it is due, and the steps done on it', () => {
    const draft = { ...base, state: 'draft' as const, draft_saved_at: '2026-12-15T09:00:00Z', steps_done: 3, steps_total: 4 };
    expect(workFromApi([draft], NOW)[0]).toMatchObject({ state: 'draft', due: 'Fri · 23:59', stepsDone: 3, stepsTotal: 4 });
  });

  it('says when work was handed in and when it was marked, with its mark', () => {
    const [handed, marked, older] = workFromApi(
      [
        { ...base, state: 'submitted', submitted_at: '2026-12-14T09:00:00Z' },
        { ...base, state: 'graded', submitted_at: '2026-12-05T09:00:00Z', marked_at: '2026-12-07T09:00:00Z', score: 17 },
        { ...base, state: 'graded', submitted_at: '2026-11-20T09:00:00Z', marked_at: '2026-11-21T09:00:00Z', score: 15.5 },
      ],
      NOW,
    );
    expect(handed.due).toBe('Submitted Mon');
    expect(marked).toMatchObject({ due: 'Marked last week', state: 'graded', score: 17, max: 20 });
    expect(older.due).toBe('Marked 21 Nov');
    expect(older.score).toBe(15.5);
  });
});
