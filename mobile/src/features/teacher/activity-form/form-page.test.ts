/** The teacher's activity form: what it adds up, what it still asks for, and what changing one part does to another. */
import { mock } from '@/mock';

import { addPrompt, changeSays, changeWords, checklist, copyTask, dropTask, type Draft, editPrompt, emptyDraft, movePrompt, moveTask, nextTab, problemsOf, publishedSays, setMode, stepAside, thinkingOf, totalMarks, weights } from './form-page';

const sample = mock.teacher.activityForm.draft as Draft;

describe('the sample activity', () => {
  it('adds up to the twenty marks the learner’s page and the marking page show', () => {
    expect(totalMarks(sample)).toBe(20);
    expect(weights(sample).map((w) => `${w.name} ${w.marks} ${w.percent}%`)).toEqual([
      'Understanding 3 15%',
      'Planning 3 15%',
      'Calculations 6 30%',
      'Justification 4 20%',
      'Reflection 2 10%',
      'Part 2 · Changed costs 2 10%',
    ]);
    expect(totalMarks(sample)).toBe(mock.learner.activityPage.marks);
    expect(sample.tasks.map((t) => t.text)).toEqual([...mock.learner.activityPage.tasks]);
  });

  it('says beside each step what the design says', () => {
    expect((['understand', 'plan', 'solve', 'reflect'] as const).map((k) => stepAside(sample, k))).toEqual(['3 marks', '4 strategies', '5 tasks', '2 prompts']);
  });

  it('is ready to publish', () => {
    expect(problemsOf(sample)).toEqual([]);
    expect(checklist(sample).filter((c) => c.state === 'todo')).toEqual([]);
  });
});

describe('what the form still asks for', () => {
  it('names each missing part and the tab it is on', () => {
    expect(problemsOf(emptyDraft()).map((p) => `${p.tab}: ${p.says}`)).toEqual([
      'details: Give the activity a title.',
      'details: Choose the class and subject.',
      'details: Choose the topic.',
      'details: Choose at least one learning outcome.',
      'scenario: Describe the situation learners work in.',
      'scenario: Add at least one task.',
      'scenario: Choose the evidence learners hand in.',
      'assessment: Add at least one criterion.',
    ]);
  });

  it('asks for whole marks and all three levels on each criterion', () => {
    const [first, ...rest] = sample.criteria;
    const broken = { ...sample, criteria: [{ ...first, marks: '2.5', levels: { ...first.levels, developing: ' ' } }, ...rest] };
    expect(problemsOf(broken).map((p) => p.says)).toEqual(['Understanding: give whole marks from 1 to 100.', 'Understanding: say what each of the three levels looks like.']);
  });

  it('wants a criterion for Part 2 while the activity has one, and none when it has not', () => {
    const without = { ...sample, criteria: sample.criteria.filter((c) => c.part !== 'two') };
    expect(problemsOf(without).map((p) => p.says)).toEqual(['Give Part 2 a criterion of its own.']);
    expect(problemsOf({ ...without, partTwo: { ...without.partTwo, on: false } })).toEqual([]);
    expect(problemsOf({ ...sample, partTwo: { ...sample.partTwo, on: false } }).map((p) => p.says)).toEqual(['“Part 2 · Changed costs” marks a Part 2 the activity no longer has.']);
  });

  it('counts a Part 2 criterion only while the activity has a Part 2', () => {
    expect(totalMarks({ ...sample, partTwo: { ...sample.partTwo, on: false } })).toBe(18);
  });

  it('refuses a hand-in date before the day it opens', () => {
    expect(problemsOf({ ...sample, settings: { ...sample.settings, opens: '20/12/2026', due: '19/12/2026' } }).map((p) => `${p.tab}: ${p.says}`)).toEqual(['settings: The due date comes after the day it opens.']);
    expect(problemsOf({ ...sample, settings: { ...sample.settings, due: 'soon' } }).map((p) => p.says)).toEqual(['Write the due date as DD/MM/YYYY.']);
  });
});

describe('guidance', () => {
  it('turns off with None and back on with any other mode', () => {
    const none = setMode(sample.guidance, 'none');
    expect(none.mode).toBe('none');
    expect(none.steps).toBe(sample.guidance.steps);
    expect(setMode(none, 'light').mode).toBe('light');
  });

  it('adds, edits, moves and removes a step’s prompts without touching the others', () => {
    const steps = addPrompt(sample.guidance.steps, 'understand', 'What information is missing?');
    expect(steps.understand.prompts).toHaveLength(3);
    const moved = movePrompt(steps, 'understand', 2, -1);
    expect(moved.understand.prompts.map((p) => p)).toEqual(['What are you being asked to do?', 'What information is missing?', 'Which costs and limits matter?']);
    expect(movePrompt(steps, 'understand', 0, -1)).toEqual(steps);
    expect(editPrompt(moved, 'understand', 1, '').understand.prompts).toEqual(['What are you being asked to do?', 'Which costs and limits matter?']);
    expect(moved.plan).toBe(sample.guidance.steps.plan);
  });
});

describe('once it is published', () => {
  const now = new Date('2026-12-25T09:00:00+03:00');

  test.each([
    ['', 'Published. Learners can see it now.'],
    ['21/12/2026', 'Published. Learners can see it now.'],
    ['25/12/2026', 'Published. Learners can see it now.'],
    ['04/01/2027', 'Published. Learners see it from 04/01/2027.'],
  ])('opening "%s" says when learners see it', (opens, says) => {
    expect(publishedSays(opens, now)).toBe(says);
  });
});

describe('tasks', () => {
  test('a task with nothing written yet is not counted', () => {
    const d: Draft = { ...emptyDraft(), tasks: [{ id: 't1', text: 'Compare the two.', outcome: 'o1', prompt: '', resource: '' }, { id: 't2', text: ' ', outcome: '', prompt: '', resource: '' }] };
    const says = (name: string) => checklist(d).find((c) => c.name === name)?.says;

    expect(says('Tasks linked to outcomes')).toBe('Every task');
    expect(stepAside(d, 'solve')).toBe('1 task');
  });

  it('copies, moves and removes a task', () => {
    const copied = copyTask(sample.tasks, 0);
    expect(copied).toHaveLength(6);
    expect(copied[1].text).toBe(copied[0].text);
    expect(new Set(copied.map((t) => t.id)).size).toBe(6);
    expect(moveTask(sample.tasks, 0, 1).map((t) => t.id).slice(0, 2)).toEqual([sample.tasks[1].id, sample.tasks[0].id]);
    expect(moveTask(sample.tasks, 4, 1)).toEqual(sample.tasks);
    expect(dropTask(sample.tasks, 2)).toHaveLength(4);
  });

  it('reads from their first words the thinking the tasks ask for', () => {
    expect(thinkingOf(sample.tasks.map((t) => t.text))).toEqual([
      { name: 'Apply', count: 4 },
      { name: 'Evaluate', count: 1 },
    ]);
    expect(thinkingOf(['Garden plan'])).toEqual([]);
  });
});

it('works out how much a changed figure rises or falls', () => {
  expect(changeSays({ label: 'Transport per bag of beans', currency: 'UGX', from: '10,000', to: '15,000', per: '' })).toBe('Transport per bag of beans rises by 50%.');
  expect(changeSays({ label: 'Demand', currency: '', from: '3', to: '2', per: '' })).toBe('Demand falls by 33.3%.');
  expect(changeSays({ label: 'Demand', currency: '', from: '3', to: '3', per: '' })).toBe('');
  expect(changeSays({ label: 'Demand', currency: '', from: '0', to: '3', per: '' })).toBe('');
  expect(changeSays({ label: 'Demand', currency: '', from: 'x', to: '3', per: '' })).toBe('');
});

it('says the change as a sentence', () => {
  expect(changeWords(sample.partTwo.change)).toBe('Transport for beans rises from UGX 10,000 to UGX 15,000 per bag.');
  expect(changeWords({ label: '', currency: '', from: '', to: '', per: '' })).toBe('');
});

it('moves through the tabs in order', () => {
  expect(nextTab('guidance', 1)).toBe('part2');
  expect(nextTab('details', -1)).toBeNull();
  expect(nextTab('settings', 1)).toBe('review');
  expect(nextTab('review', 1)).toBeNull();
});
