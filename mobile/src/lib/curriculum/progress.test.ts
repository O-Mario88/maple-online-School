import {
  entryBadge,
  measureLines,
  outcomeLevel,
  REASON_LABELS,
  skillLevelsLine,
  sumMeasures,
  toDoLine,
  topicHref,
  workHref,
  type Measures,
  type PortfolioEntry,
} from './progress';

const measures = (over: Partial<Measures> = {}): Measures => ({
  coverage: { done: 3, of: 8 },
  activities: { done: 1, of: 2 },
  practice: { of: 5, tried: 3, secure: 1, developing: 1, gap: 1 },
  outcomes: { of: 6, demonstrating: 1, developing: 2, further_practice: 0 },
  ...over,
});

const entry = (over: Partial<PortfolioEntry> = {}): PortfolioEntry => ({
  kind: 'integration',
  id: 4,
  title: 'Sharing water fairly',
  subject_key: 'class-12',
  subject_name: 'Mathematics',
  status: 'assessed',
  handed_in_at: '2026-12-01T09:00:00Z',
  assessed_at: '2026-12-03T09:00:00Z',
  assessed_by: 'Sarah N.',
  feedback: 'Clear and fair.',
  reflection: '',
  outcomes: [],
  verification: null,
  project: null,
  best: null,
  ...over,
});

describe('learner progress', () => {
  it('keeps the four measures apart, each saying what it counts', () => {
    const [coverage, activities, practice, outcomes] = measureLines(measures());
    expect(coverage).toMatchObject({ key: 'coverage', title: 'Curriculum Coverage', value: '3 of 8', ratio: 3 / 8 });
    expect(activities).toMatchObject({ title: 'Learning Activities', value: '1 of 2', ratio: 0.5 });
    expect(practice).toMatchObject({ title: 'Practice', value: '3 of 5 tried', detail: '1 secure · 1 developing · 1 gap' });
    expect(outcomes).toMatchObject({ title: 'Competency Achievement', value: '3 of 6 assessed', detail: '1 demonstrating competency · 2 developing' });
    expect(outcomes.ratio).toBeCloseTo(1 / 6);
  });

  it('reads None yet, without a ratio, when there is nothing to count', () => {
    const lines = measureLines(measures({ coverage: { done: 0, of: 0 }, practice: { of: 0, tried: 0, secure: 0, developing: 0, gap: 0 } }));
    expect(lines[0]).toMatchObject({ value: 'None yet', ratio: null });
    expect(lines[2]).toMatchObject({ value: 'None yet', detail: 'No exercises on these topics yet' });
  });

  it("says when practice was tried but not yet checked, and that untried outcomes aren't assessed", () => {
    const lines = measureLines(measures({ practice: { of: 2, tried: 1, secure: 0, developing: 0, gap: 0 }, outcomes: { of: 2, demonstrating: 0, developing: 0, further_practice: 0 } }));
    expect(lines[2].detail).toBe('Check your written answers to see how it reads');
    expect(lines[3]).toMatchObject({ value: '0 of 2 assessed', detail: 'Not yet assessed by a teacher' });
  });

  it('adds each measure only to itself across subjects', () => {
    const total = sumMeasures([measures(), measures({ coverage: { done: 1, of: 2 } })]);
    expect(total.coverage).toEqual({ done: 4, of: 10 });
    expect(total.practice).toEqual({ of: 10, tried: 6, secure: 2, developing: 2, gap: 2 });
    expect(total.outcomes.of).toBe(12);
    expect(sumMeasures([]).coverage).toEqual({ done: 0, of: 0 });
  });

  it('adds what is due by now across subjects apart from the whole year', () => {
    const due = (of: number) => measures({ outcomes: { of: 9, demonstrating: 3, developing: 1, further_practice: 0, due: { of, assessed: 4, demonstrating: 3, transfer_verified: 2 } } });
    expect(sumMeasures([due(6), due(5)]).outcomes).toEqual({
      of: 18, demonstrating: 6, developing: 2, further_practice: 0, due: { of: 11, assessed: 8, demonstrating: 6, transfer_verified: 4 },
    });
  });

  it("names an outcome's level in Maple's formative words", () => {
    expect(outcomeLevel('')).toEqual({ label: 'Not yet assessed', tone: 'neutral' });
    expect(outcomeLevel('demonstrating')).toEqual({ label: 'Demonstrating competency', tone: 'good' });
    expect(outcomeLevel('further_practice')).toEqual({ label: 'Further practice recommended', tone: 'warning' });
    expect(REASON_LABELS.practice_gap).toBe('Your practice shows a gap');
  });

  it('opens work where it lives in the subject', () => {
    expect(workHref('integration', 'class-12', 4)).toEqual({ pathname: '/learn/subjects/[key]', params: { key: 'class-12', tab: 'activities', activity: '4' } });
    expect(workHref('practical', 'class-12', 5).params).toMatchObject({ tab: 'practicals', practical: '5' });
    expect(workHref('project', 'class-12', 6).params).toMatchObject({ tab: 'projects', project: '6' });
    expect(workHref('exercise', 'class-12', 7).params).toMatchObject({ tab: 'exercises', exercise: '7' });
    expect(topicHref('class-12', 9).params).toEqual({ key: 'class-12', tab: 'topics', topic: '9' });
  });

  it('badges a portfolio entry by where the work stands, and an exercise by its reading', () => {
    expect(entryBadge(entry())).toEqual({ label: 'Assessed', tone: 'good' });
    expect(entryBadge(entry({ status: 'returned' }))).toEqual({ label: 'Returned for improvement', tone: 'warning' });
    expect(entryBadge(entry({ kind: 'exercise', status: 'gap' }))).toEqual({ label: 'Gap', tone: 'warning' });
    expect(entryBadge(entry({ kind: 'exercise', status: 'check' }))).toEqual({ label: 'Check your answers', tone: 'info' });
  });

  it('describes a skill by its levels, never as a score', () => {
    expect(skillLevelsLine({ demonstrating: 2, developing: 1, further_practice: 0 })).toBe('2 criteria demonstrating competency · 1 developing');
    expect(skillLevelsLine({ demonstrating: 0, developing: 0, further_practice: 1 })).toBe('1 criterion with further practice recommended');
  });

  it('says what is still to do and by when', () => {
    const now = new Date('2026-12-06T08:00:00Z');
    expect(toDoLine({ state: 'returned', due_at: null }, now)).toBe('Returned for improvement');
    expect(toDoLine({ state: 'not_started', due_at: '2026-12-10T14:00:00Z' }, now)).toBe('Not started · Due Thu 10 Dec');
  });
});
