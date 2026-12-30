import {
  type ActivityView,
  CHECKS,
  FULL_SUPPORT,
  REFLECT_BEFORE,
  STEP_KEYS,
  STRATEGIES,
  type Support,
  WORK_LIMITS,
  type WorkDraft,
  cellText,
  changeDelta,
  emptyDraft,
  heroStatus,
  markTone,
  missingForHandIn,
  partTimeline,
  percentOf,
  planCount,
  promptLine,
  stepProgress,
  stepStates,
  tabsOf,
} from './activity-page';

type Gate = Pick<ActivityView, 'status' | 'partOneIn' | 'partTwo' | 'hasPartTwo' | 'squad' | 'results' | 'followUp'>;

const base: Gate = { status: 'in_progress', partOneIn: false, hasPartTwo: true, partTwo: null, squad: { name: 'Business Arithmetic', members: 5, faces: [], optional: false, slug: 's' }, results: null, followUp: null };
const stateOf = (view: Gate) => Object.fromEntries(tabsOf(view).map((t) => [t.key, t.state]));

describe('the activity page tabs', () => {
  it('opens only the activity and the discussion while the first part is being written', () => {
    expect(stateOf(base)).toEqual({ activity: 'open', part2: 'locked', discussion: 'open', results: 'locked', followup: 'locked' });
  });

  it('ticks the activity and opens Part 2 once the first part is handed in', () => {
    const view: Gate = { ...base, partOneIn: true, partTwo: { handedIn: false } as ActivityView['partTwo'] };
    expect(stateOf(view)).toMatchObject({ activity: 'done', part2: 'open', results: 'locked', followup: 'locked' });
  });

  it('ticks Part 2 when it is handed in and opens the last two tabs only after assessment', () => {
    const handedIn: Gate = { ...base, status: 'submitted', partOneIn: true, partTwo: { handedIn: true } as ActivityView['partTwo'] };
    expect(stateOf(handedIn)).toMatchObject({ part2: 'done', results: 'locked', followup: 'locked' });
    const assessed: Gate = { ...handedIn, status: 'assessed', results: {} as ActivityView['results'], followUp: {} as ActivityView['followUp'] };
    expect(stateOf(assessed)).toMatchObject({ results: 'open', followup: 'open' });
  });

  it('opens results on returned work but keeps the follow-up for assessed work', () => {
    const returned: Gate = { ...base, status: 'returned', partOneIn: false, results: {} as ActivityView['results'] };
    expect(stateOf(returned)).toMatchObject({ results: 'open', followup: 'locked' });
  });

  it('leaves out Part 2 on an activity without one, and the discussion without a squad', () => {
    expect(tabsOf({ ...base, hasPartTwo: false, squad: null }).map((t) => t.key)).toEqual(['activity', 'results', 'followup']);
  });
});

describe('the status in the hero', () => {
  it('stays In progress until every part is handed in', () => {
    expect(heroStatus({ ...base, status: 'in_progress' }).label).toBe('In progress');
    expect(heroStatus({ ...base, status: 'submitted', partOneIn: true, partTwo: { handedIn: false } as ActivityView['partTwo'] }).label).toBe('In progress');
    expect(heroStatus({ ...base, status: 'submitted', partOneIn: true, partTwo: { handedIn: true } as ActivityView['partTwo'] }).label).toBe('Submitted');
    expect(heroStatus({ ...base, status: 'submitted', partOneIn: true, hasPartTwo: false }).label).toBe('Submitted');
  });

  it('has the first part open again, not done, once the work is returned', () => {
    const returned: Gate = { ...base, status: 'returned', partOneIn: true, partTwo: { handedIn: true } as ActivityView['partTwo'] };
    expect(stateOf(returned)).toMatchObject({ activity: 'open', part2: 'done' });
    expect(partTimeline(returned)[0]).toEqual({ label: 'Part 1', text: 'To improve', state: 'current' });
  });

  it('names assessed, returned and unstarted work', () => {
    expect(heroStatus({ ...base, status: 'assessed' })).toEqual({ label: 'Assessed', tone: 'good' });
    expect(heroStatus({ ...base, status: 'returned' })).toEqual({ label: 'Returned for improvement', tone: 'warning' });
    expect(heroStatus({ ...base, status: 'not_started' })).toEqual({ label: 'Not started', tone: 'neutral' });
  });
});

describe('the four steps', () => {
  const steps = ['understand', 'plan', 'solve', 'reflect'] as const;

  it('marks earlier steps done, this one current and the rest upcoming', () => {
    expect(stepStates(steps, 'solve')).toEqual(['done', 'done', 'current', 'upcoming']);
    expect(stepStates(steps, 'understand')).toEqual(['current', 'upcoming', 'upcoming', 'upcoming']);
  });

  it('keeps the steps already reached green while the learner looks back at an earlier one', () => {
    expect(stepStates(steps, 'solve', 'understand')).toEqual(['current', 'done', 'upcoming', 'upcoming']);
    expect(stepStates(steps, 'reflect', 'reflect', true)).toEqual(['done', 'done', 'done', 'done']);
  });

  it('reads as Step 1 of 4 and a quarter at the first step', () => {
    expect(stepProgress(steps, 'understand')).toEqual({ number: 1, total: 4, percent: 25 });
    expect(stepProgress(steps, 'reflect')).toEqual({ number: 4, total: 4, percent: 100 });
  });
});

describe('figures', () => {
  it('writes money with its currency in the full table and without it in the short one', () => {
    expect(cellText({ amount: 80000, currency: 'UGX' })).toBe('UGX 80,000');
    expect(cellText({ amount: 80000, currency: 'UGX' }, true)).toBe('80,000');
    expect(cellText({ text: '5 bags' }, true)).toBe('5 bags');
  });

  it('says how far a changed figure moved', () => {
    expect(changeDelta(10000, 15000)).toBe('+50%');
    expect(changeDelta(20000, 15000)).toBe('−25%');
    expect(changeDelta(0, 15000)).toBe('');
  });

  it('turns marks into a whole percentage, and nothing out of nothing', () => {
    expect(percentOf(16, 20)).toBe(80);
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBe(0);
  });

  it('shows full marks as good and anything less as something to work on', () => {
    expect(markTone(3, 3)).toBe('good');
    expect(markTone(4, 6)).toBe('warning');
  });

  it('counts the finished items of an improvement plan', () => {
    expect(planCount([{ state: 'completed' }, { state: 'next' }, { state: 'locked' }])).toEqual({ done: 1, total: 3, percent: 33 });
    expect(planCount([])).toEqual({ done: 0, total: 0, percent: 0 });
  });
});

describe('handing in the first part', () => {
  it('starts with an answer box for each task and one plan step', () => {
    const draft = emptyDraft(3);
    expect(draft.solve.answers).toEqual(['', '', '']);
    expect(draft.plan.steps).toEqual(['']);
    expect(draft.step).toBe('understand');
  });

  it('asks for the understanding and every task before it can be handed in', () => {
    const draft = emptyDraft(2);
    expect(missingForHandIn(draft)).toEqual(['what you are being asked to do', 'your answer to task 1', 'your answer to task 2']);
    const ready = { ...draft, understand: { task: 'Pick the better business', information: '' }, solve: { ...draft.solve, answers: ['a', ' b '] } };
    expect(missingForHandIn(ready)).toEqual([]);
    // A task shown on an attached page is answered there.
    const page = { id: 1, where: 'task:2', name: 'page.jpg', path: '' };
    expect(missingForHandIn(draft, FULL_SUPPORT, [page])).toEqual(['what you are being asked to do', 'your answer to task 1']);
  });

  it('asks for the steps the teacher marked, and the reason for a strategy where the teacher wants one', () => {
    const answered = { ...emptyDraft(1), solve: { answers: ['a'], changes: [], checks: [] } };
    const support: Support = { ...FULL_SUPPORT, explainStrategy: true, required: ['plan', 'reflect'] };
    expect(missingForHandIn(answered, support)).toEqual(['your plan', 'an answer to one Reflect question']);
    const chosen: WorkDraft = { ...answered, plan: { ...answered.plan, strategies: ['table'] }, reflect: { sense: 'Yes.' } };
    expect(missingForHandIn(chosen, support)).toEqual(['why you chose your strategy']);
    expect(missingForHandIn(answered, { ...support, required: [] })).toEqual([]);
  });

  it('leaves out of a prompt what the step’s own boxes ask', () => {
    expect(promptLine('understand', ['What are you being asked to do?', 'Which costs matter?', 'What can you ignore?'])).toBe('Which costs matter? What can you ignore?');
    expect(promptLine('reflect', ['Does your answer make sense?'])).toBe('');
  });
});

describe('the Part 2 timeline', () => {
  it('follows the two parts and the result', () => {
    const during: Gate = { ...base, status: 'submitted', partOneIn: true, partTwo: { handedIn: false } as ActivityView['partTwo'] };
    expect(partTimeline(during)).toEqual([
      { label: 'Part 1', text: 'Submitted', state: 'done' },
      { label: 'Part 2', text: 'In progress', state: 'current' },
      { label: 'Results', text: 'Awaiting submission', state: 'locked' },
    ]);
    const after: Gate = { ...during, partTwo: { handedIn: true } as ActivityView['partTwo'] };
    expect(partTimeline(after).map((t) => t.text)).toEqual(['Submitted', 'Submitted', 'Awaiting marking']);
    expect(partTimeline({ ...after, status: 'assessed' }).map((t) => t.text)).toEqual(['Submitted', 'Submitted', 'Ready']);
  });
});

// The page's fixed choices live twice: here, and in the Go API that stores them and writes them out in words for the
// teacher. Both are tested on one file, so they cannot drift.
describe('the fixed choices shared with the API', () => {
  const shared: { steps: string[]; strategies: Choice[]; checks: Choice[]; reflect: Choice[]; limits: Record<string, number> } = require('../../../../../api/internal/activities/testdata/work_keys.json');
  type Choice = { key: string; label: string };
  const choices = (list: readonly Choice[]) => list.map(({ key, label }) => ({ key, label }));

  it('offers the strategies, checks and questions the API knows, in its words', () => {
    expect(choices(STRATEGIES)).toEqual(shared.strategies);
    expect(choices(CHECKS)).toEqual(shared.checks);
    expect(choices(REFLECT_BEFORE)).toEqual(shared.reflect);
  });

  it('names the four steps as the API does', () => {
    expect(STEP_KEYS).toEqual(shared.steps);
  });

  it('holds each box to the length the API takes', () => {
    expect(WORK_LIMITS).toEqual({
      understand: shared.limits.understand,
      planText: shared.limits.plan_text,
      planStep: shared.limits.plan_step,
      planSteps: shared.limits.plan_steps,
      answer: shared.limits.answer,
      changeText: shared.limits.change_text,
      changes: shared.limits.changes,
      reflect: shared.limits.reflect,
      secondText: shared.limits.second_text,
      figure: shared.limits.figure,
    });
    expect(Object.keys(shared.limits)).toHaveLength(Object.keys(WORK_LIMITS).length);
  });
});
