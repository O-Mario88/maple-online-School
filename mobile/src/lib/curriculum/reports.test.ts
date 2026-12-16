import type { Measures } from './progress';
import {
  completionLine,
  learnerSupportLine,
  nextSteps,
  outcomeSupportLine,
  parentMeasureLines,
  subjectLine,
  supportReason,
  supportNote,
  workBadge,
  workLine,
  type ChildWork,
  type OutcomeSupport,
} from './reports';

const measures: Measures = {
  coverage: { done: 6, of: 44 },
  activities: { done: 1, of: 1 },
  practice: { of: 2, tried: 1, secure: 0, developing: 1, gap: 0 },
  outcomes: { of: 8, demonstrating: 0, developing: 1, further_practice: 0 },
};

const work = (over: Partial<ChildWork> = {}): ChildWork => ({
  kind: 'integration',
  activity_id: 4,
  title: 'Sharing water fairly',
  subject_key: 'class-12',
  subject_name: 'Mathematics',
  due_at: null,
  state: 'handed_in',
  assessed_at: null,
  levels: null,
  ...over,
});

const outcome = (over: Partial<OutcomeSupport> = {}): OutcomeSupport => ({
  subject_name: 'Mathematics',
  topic_id: 10,
  topic_name: 'Fractions',
  outcome: { id: 100, code: 'a', description: 'Compares fractions in a real situation' },
  further_practice: [{ id: 1, name: 'Amina' }],
  developing: [{ id: 2, name: 'Brian' }],
  practice_gap: [],
  demonstrating: 3,
  not_assessed: 2,
  exercise: { id: 50, title: 'Comparing fractions' },
  activity: { id: 60, title: 'Sharing water fairly', kind: 'integration' },
  ...over,
});

describe('a parent report', () => {
  it('keeps the four measures apart and speaks of the child, never of a score', () => {
    const lines = parentMeasureLines(measures, 'Daniel');
    expect(lines.map((l) => l.key)).toEqual(['coverage', 'activities', 'practice', 'outcomes']);
    expect(lines[0].about).toBe('Resources and lessons on Daniel’s topics that Daniel opened or attended');
    expect(lines[3].about).toBe('Learning outcomes by the level Daniel’s teachers last assessed');
    expect(lines[3].value).toBe('1 of 8 assessed');
    expect(lines.map((l) => `${l.about} ${l.value} ${l.detail}`).join(' ')).not.toMatch(/%|rank|position|grade/i);
  });

  it('reads each subject on one line, the four measures apart', () => {
    expect(subjectLine(measures, 'Daniel')).toBe(
      'Curriculum Coverage: 6 of 44, opened or attended · Learning Activities: 1 of 1, handed in · Practice: 1 of 2 tried, 1 developing · Competency Achievement: 1 of 8 assessed, 1 developing',
    );
    const unchecked = { ...measures, practice: { of: 2, tried: 1, secure: 0, developing: 0, gap: 0 } };
    expect(subjectLine(unchecked, 'Daniel')).toContain('Practice: 1 of 2 tried, waiting for Daniel to check their written answers');
    const none = { coverage: { done: 0, of: 0 }, activities: { done: 0, of: 0 }, practice: { of: 0, tried: 0, secure: 0, developing: 0, gap: 0 }, outcomes: { of: 0, demonstrating: 0, developing: 0, further_practice: 0 } };
    expect(subjectLine(none, 'Daniel')).toBe('Curriculum Coverage: none yet · Learning Activities: none yet · Practice: none yet · Competency Achievement: none yet');
  });

  it('says where each piece of work stands in plain words', () => {
    expect(workBadge('handed_in')).toEqual({ label: 'Handed in, waiting for the teacher', tone: 'accent' });
    expect(workBadge('assessed').tone).toBe('good');
    expect(workLine(work({ due_at: '2026-12-10T09:00:00Z' }))).toBe('Activity of Integration · Mathematics');
    expect(workLine(work({ state: 'assessed', kind: 'practical', levels: { demonstrating: 2, developing: 1, further_practice: 0 } }))).toBe(
      'Practical · Mathematics · 2 criteria demonstrating competency · 1 developing',
    );
  });

  it('says why an outcome needs support without blaming the child', () => {
    expect(supportReason('further_practice')).toBe('Their teacher recommends more practice on this');
    expect(supportReason('developing')).toBe('Developing: more practice will help');
    expect(supportReason('practice_gap')).toBe('Their practice on this shows a gap');
  });
});

describe('a class’s next steps', () => {
  it('counts the learners on an outcome by level', () => {
    expect(outcomeSupportLine(outcome())).toBe('1 further practice recommended · 1 developing · 3 demonstrating competency · 2 not yet assessed');
    expect(outcomeSupportLine(outcome({ further_practice: [], developing: [], practice_gap: [{ id: 4, name: 'David' }], demonstrating: 0, not_assessed: 1 }))).toBe(
      '1 with a practice gap · 1 not yet assessed',
    );
  });

  it('suggests the exercise and activity that can help, or writing an exercise when there is none', () => {
    expect(nextSteps(outcome())).toEqual(['Ask them to try the exercise “Comparing fractions”', 'Work with them through the Activity of Integration “Sharing water fairly”']);
    expect(nextSteps(outcome({ exercise: null, activity: null }))).toEqual(['No exercise on this outcome yet: write one for Fractions']);
  });

  it('describes a learner by what they need, never by a rank', () => {
    expect(learnerSupportLine({ learner: { id: 2, name: 'Brian' }, further_practice: 0, developing: 1, practice_gap: 0, returned: 1, not_handed_in: 2 })).toBe(
      '1 outcome developing · 1 piece of work returned · 2 not handed in',
    );
    expect(learnerSupportLine({ learner: { id: 1, name: 'Amina' }, further_practice: 2, developing: 0, practice_gap: 1, returned: 0, not_handed_in: 0 })).toBe(
      '2 outcomes with further practice recommended · 1 practice gap',
    );
  });

  it('says how much of an activity is handed in', () => {
    const now = new Date('2026-12-08T09:00:00Z');
    expect(completionLine({ learners: 4, handed_in: 1, due_at: '2026-12-10T09:00:00Z' }, now)).toBe('1 of 4 handed in · Due Thu 10 Dec');
  });

  it('records a follow-up in the teacher’s own words for the learner’s history', () => {
    const note = supportNote(outcome(), 'Amina');
    expect(note).toBe('Follow-up for Amina on Fractions, outcome a: Compares fractions in a real situation. Next: Ask them to try the exercise “Comparing fractions”.');
    expect(note.length).toBeLessThanOrEqual(2000);
  });
});
