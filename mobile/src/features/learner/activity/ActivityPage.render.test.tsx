/**
 * The learner's activity page as drawn (Edwin's design of 24 Dec 2026): one activity in five tabs. Each tab shows
 * what its mockup shows, a tab that is not open yet says when it opens, and what the design says a learner must
 * never be given before hand-in (the second part, the marks) is not on the page before then.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mock } from '@/mock';

import type { ActivityView, PageTab } from './activity-page';
import { type SampleStage, useSampleActivity } from './activity-sample';
import { ActivityPage } from './ActivityPage';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: (...a: unknown[]) => mockPush(...a) } }));

function Sample({ stage, tab }: { stage: SampleStage; tab?: PageTab }) {
  const { view, actions } = useSampleActivity(mock.learner.activityPage, stage);
  return <ActivityPage view={view} actions={actions} startTab={tab} />;
}

/** The sample once marked, changed the way a real activity can differ from the mockup's. */
function Changed({ change, tab, stage = 'assessed' }: { change: (view: ActivityView) => ActivityView; tab: PageTab; stage?: SampleStage }) {
  const { view, actions } = useSampleActivity(mock.learner.activityPage, stage);
  return <ActivityPage view={change(view)} actions={actions} startTab={tab} />;
}

const drawChanged = (change: (view: ActivityView) => ActivityView, tab: PageTab, stage?: SampleStage) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <Changed change={change} tab={tab} stage={stage} />
    </SafeAreaProvider>,
  );

const draw = (stage: SampleStage, tab?: PageTab) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <Sample stage={stage} tab={tab} />
    </SafeAreaProvider>,
  );

const tab = (name: RegExp) => screen.getByRole('tab', { name });

describe('the activity page', () => {
  beforeEach(() => mockPush.mockReset());

  it('gives no hints under examination conditions', async () => {
    await drawChanged((v) => ({ ...v, support: { ...v.support, exam: true, strategies: [], checks: [] }, steps: v.steps.map((st) => ({ ...st, prompt: '' })) }), 'activity', 'start');

    expect(screen.getByLabelText('What are you being asked to do?').props.placeholder).toBeUndefined();
    expect(screen.queryByText('Choose your strategy')).toBeNull();
    expect(screen.queryByText('Stuck?')).toBeNull();
  });

  it('opens on the situation and the Understand step, with the later tabs locked', async () => {
    await draw('start');

    expect(screen.getByRole('header', { name: 'Starting a School Business' })).toBeTruthy();
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(screen.getByText('The situation')).toBeTruthy();
    expect(screen.getByLabelText('What are you being asked to do?')).toBeTruthy();
    expect(screen.getByLabelText('What information matters?')).toBeTruthy();
    expect(screen.getByText('Step 1 of 4')).toBeTruthy();
    expect(tab(/^Part 2, locked$/)).toBeTruthy();
    expect(tab(/^Results & Feedback, locked$/)).toBeTruthy();
    expect(tab(/^Follow-up, locked$/)).toBeTruthy();
  });

  it('says when a locked tab opens and shows nothing of the second part before hand-in', async () => {
    await draw('start');

    await fireEvent.press(tab(/^Part 2, locked$/));

    expect(screen.getByText('Part 2 opens when you submit Part 1.')).toBeTruthy();
    expect(screen.queryByText('What if the cost changes?')).toBeNull();
    expect(screen.queryByText(/15,000/)).toBeNull();
  });

  it('offers only the strategies and checks the teacher chose, and keeps light support’s prompts folded until asked for', async () => {
    const steps = (view: ActivityView) => view.steps.map((s) => ({ ...s, prompt: s.key === 'plan' ? 'Which costs come first?' : '' }));
    const change = (view: ActivityView): ActivityView => ({ ...view, steps: steps(view), draft: { ...view.draft, step: 'solve' }, support: { ...view.support, folded: true, strategies: ['table'], checks: ['units'], taskPrompts: ['Include transport.'] } });
    await drawChanged(change, 'activity', 'part2');

    await fireEvent.press(screen.getByRole('tab', { name: /Plan/ }));
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.queryByText('Which costs come first?')).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'Show a prompt' }));
    expect(screen.getByText('Which costs come first?')).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: /Solve/ }));
    expect(screen.queryByText('Include transport.')).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'Show a prompt' }));
    expect(screen.getByText('Include transport.')).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });

  it('puts the teacher’s resource with its task, and shows how much a figure changed only where the teacher chose to', async () => {
    const change = (view: ActivityView): ActivityView => ({
      ...view,
      draft: { ...view.draft, step: 'solve' },
      taskResources: [{ title: 'Buying prices', href: '/learn/library/item-1' }, { title: 'Transport notes', href: '' }],
      partTwo: view.partTwo?.change ? { ...view.partTwo, change: { ...view.partTwo.change, showPercent: false } } : view.partTwo,
    });
    await drawChanged(change, 'part2', 'part2');
    expect(screen.getByText('UGX 15,000')).toBeTruthy();
    expect(screen.queryByText('+50%')).toBeNull();

    await fireEvent.press(tab(/^Activity/));
    await fireEvent.press(screen.getByRole('tab', { name: /Solve/ }));
    expect(screen.getByRole('link', { name: 'Open the resource Buying prices' })).toBeTruthy();
    expect(screen.getByText('Resource: Transport notes')).toBeTruthy();
  });

  it('moves through Plan, Solve and Reflect and offers the hand-in only once the answers are in', async () => {
    await draw('start');

    await fireEvent.press(screen.getByRole('button', { name: 'Continue to Plan' }));
    expect(screen.getByText('Choose your strategy')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /^Make a table/ })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Continue to Solve' }));
    expect(screen.getByLabelText('Your answer to task 1')).toBeTruthy();
    expect(screen.getByText(/never costs marks/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Continue to Reflect' }));
    expect(screen.getByLabelText('Does your answer make sense?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Submit Part 1' })).toBeDisabled();
  });

  // Acceptance audit A40: one press handed the work in for good.
  it('asks before the work is handed in, naming what is blank, and lets the learner go back', async () => {
    const ready = (view: ActivityView): ActivityView => ({ ...view, tasks: ['Work out the profit.'], draft: { step: 'reflect', understand: { task: 'Find the profit.', information: '' }, plan: { strategies: ['table'], why: 'It compares.', steps: [], prediction: 'Beans.' }, solve: { answers: ['UGX 45,000'], changes: [], checks: [] }, reflect: { sense: 'Yes.', assumptions: 'None.', evidence: 'The table.' } } });
    await drawChanged(ready, 'activity', 'start');
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Part 1' }));
    expect(screen.getByText('Hand in Starting a School Business?')).toBeTruthy();
    expect(screen.getByText('You can’t change your answers after this.')).toBeTruthy();
    expect(screen.getByText('Not answered yet: What information matters? Has your original prediction changed?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Go back to my work' }));
    expect(tab(/^Part 2, locked$/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Part 1' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Hand it in' }));
    expect(await screen.findByText('What if the cost changes?')).toBeTruthy();
  });

  // Acceptance audit A36: "Two printers have offered to print them", and their prices were nowhere on the page.
  it('gives the learner everything the task needs before they start: the facts, what to do, what to hand in and what to use', async () => {
    const facts = { given: 'Printer A asks UGX 9,000 a shirt; Printer B asks UGX 7,500 and UGX 60,000 to set up.', output: 'A one-page recommendation.', materials: 'Paper and a calculator.' };
    await drawChanged((view) => ({ ...view, situation: { ...view.situation, ...facts }, tasks: ['Work out the profit.', 'Choose a printer.'] }), 'activity', 'start');

    expect(screen.getByText('What you are given')).toBeTruthy();
    expect(screen.getByText(facts.given)).toBeTruthy();
    expect(screen.getByText('What to hand in')).toBeTruthy();
    expect(screen.getByText(facts.output)).toBeTruthy();
    expect(screen.getByText('What you need')).toBeTruthy();
    expect(screen.getByText(facts.materials)).toBeTruthy();
    // The first step asks what the task is, so the tasks are there to read.
    expect(screen.getByLabelText('What are you being asked to do?')).toBeTruthy();
    expect(screen.getByText('Work out the profit.')).toBeTruthy();
    expect(screen.getByText('Choose a printer.')).toBeTruthy();
  });

  it('opens the book the activity is on at its first page, and names the part to read', async () => {
    const source = { kind: 'book' as const, part: '6. Business Arithmetic, pages 112 to 124', resource: { title: 'Senior 1 Mathematics', href: '/learn/library/b1?page=112' } };
    await drawChanged((view) => ({ ...view, situation: { ...view.situation, source } }), 'activity', 'start');
    expect(screen.getByText('What to read')).toBeTruthy();
    expect(screen.getByText('6. Business Arithmetic, pages 112 to 124')).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'Open the book Senior 1 Mathematics' }));
    expect(mockPush).toHaveBeenCalledWith('/learn/library/b1?page=112');
  });

  it('heads no part of the situation the activity leaves out', async () => {
    await draw('start');

    for (const heading of ['What you are given', 'What to hand in', 'What you need']) expect(screen.queryByText(heading)).toBeNull();
  });

  // Acceptance audit A37: returned work said it could no longer be changed.
  it('opens returned work again with the teacher’s note, and offers to submit it again', async () => {
    const returned = (view: ActivityView): ActivityView => ({ ...view, status: 'returned', editable: true, partOneIn: true, results: view.results && { ...view.results, score: null, max: null, feedback: 'Include transport in the cost.' }, followUp: null });
    await drawChanged(returned, 'results');

    await fireEvent.press(screen.getByRole('button', { name: 'Improve your work' }));

    expect(screen.queryByText(/it can no longer be changed/)).toBeNull();
    expect(screen.getByText('Your teacher returned this for you to improve. Change your work, then submit it again.')).toBeTruthy();
    expect(screen.getByText('Include transport in the cost.')).toBeTruthy();
    expect(screen.queryByText('Submitted')).toBeNull();
    expect(screen.getByRole('button', { name: 'Submit again' })).toBeEnabled();
  });

  it('shows the changed condition and the three questions of Part 2, with the discussion closed until it is in', async () => {
    await draw('part2');

    expect(screen.getByText('What if the cost changes?')).toBeTruthy();
    expect(screen.getByText('+50%')).toBeTruthy();
    expect(screen.getByText('Which calculations will change?')).toBeTruthy();
    expect(screen.getByLabelText('Total cost (UGX)')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Submit Part 2' })).toBeDisabled();
    expect(screen.getByText('Discussion opens after submission')).toBeTruthy();
  });

  it('shows the squad discussion with the pinned question, the teacher marked as one, and no marks', async () => {
    await draw('submitted', 'discussion');

    expect(screen.getByText('Pinned by Mr Daniel Kato')).toBeTruthy();
    expect(screen.getByText('Teacher')).toBeTruthy();
    expect(screen.getByLabelText('Your message to the squad')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    expect(screen.queryByText('16 / 20')).toBeNull();
    expect(tab(/^Results & Feedback, locked$/)).toBeTruthy();
  });

  it('lets a learner read a discussion they may not write in, and says why, with nothing to write or reply with', async () => {
    const why = 'Squad chat is not open yet. It opens when your teacher can look after it.';
    await drawChanged((view) => ({ ...view, discussion: view.discussion && { ...view.discussion, writeClosed: why, nextStep: '' } }), 'discussion', 'submitted');

    expect(screen.getByText('Pinned by Mr Daniel Kato')).toBeTruthy();
    expect(screen.getByText('How did you get UGX 45,000 for beans?')).toBeTruthy();
    expect(screen.getByText(why)).toBeTruthy();
    expect(screen.queryByLabelText('Your message to the squad')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(screen.queryByLabelText('Reply to Joel K.')).toBeNull();
    expect(screen.queryByText('Your next step')).toBeNull();
  });

  const waiting = (text: string, again: (() => void) | null) => (view: ActivityView) => ({ ...view, discussion: view.discussion && { ...view.discussion, messages: [], pinned: null, waiting: { text, retry: again } } });

  it('says the discussion is loading in place of the thread', async () => {
    await drawChanged(waiting('Loading the discussion', null), 'discussion', 'submitted');

    expect(screen.getByText('Loading the discussion')).toBeTruthy();
    expect(screen.queryByLabelText('Your message to the squad')).toBeNull();
    expect(screen.queryByText(/Nobody has written yet/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('says a discussion could not be loaded, with a way to try again', async () => {
    const retry = jest.fn();
    await drawChanged(waiting('Something went wrong. Please try again.', retry), 'discussion', 'submitted');

    expect(screen.getByText('Something went wrong. Please try again.')).toBeTruthy();
    expect(screen.queryByLabelText('Your message to the squad')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('does not ask a learner who may not write to start an empty discussion', async () => {
    const why = 'Squad chat is not open yet. It opens when your teacher can look after it.';
    await drawChanged((view) => ({ ...view, discussion: view.discussion && { ...view.discussion, writeClosed: why, messages: [], nextStep: '' } }), 'discussion', 'submitted');

    expect(screen.getByText('Nobody has written yet.')).toBeTruthy();
  });

  it('takes a message no longer than the squads take, and says nothing of who is online where nobody can tell', async () => {
    await drawChanged(
      (view) => ({ ...view, discussion: view.discussion && { ...view.discussion, online: 0, members: view.discussion.members.map((m) => ({ ...m, online: null })) } }),
      'discussion',
      'submitted',
    );

    expect(screen.getByLabelText('Your message to the squad').props.maxLength).toBe(500);
    expect(screen.queryByText(/ online$/)).toBeNull();
    fireEvent.press(screen.getByLabelText('View members'));
    expect(screen.queryByText('Away')).toBeNull();
    expect(screen.queryByText('Online')).toBeNull();
  });

  it('shows the score, each criterion with the teacher’s note, and the reflection that opens after marking', async () => {
    await draw('assessed', 'results');

    expect(screen.getByText('Assessed')).toBeTruthy();
    expect(screen.getByText('16 / 20')).toBeTruthy();
    expect(screen.getByText('4 marks to improve')).toBeTruthy();
    expect(screen.getByText('Use total cost to find percentage profit.')).toBeTruthy();
    expect(screen.getByLabelText('What would you do differently next time?')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'View follow-up' }));
    expect(screen.getByText('Your improvement plan')).toBeTruthy();
  });

  it('shows the improvement plan as results for this activity, with the check locked until the practice', async () => {
    await draw('assessed', 'followup');

    expect(screen.getByText('1 of 3 complete')).toBeTruthy();
    expect(screen.getByText('Completed')).toBeTruthy();
    expect(screen.getByText('Up next')).toBeTruthy();
    expect(screen.getByText('Opens after practice')).toBeTruthy();
    expect(screen.getByText('Original score')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'I can’t access a resource' })).toBeTruthy();
  });

  it('keeps the way to say a resource will not open where the plan has no extra help', async () => {
    const noExtras = (view: ActivityView): ActivityView => ({
      ...view,
      followUp: view.followUp && { ...view.followUp, extras: [], items: view.followUp.items.map((item, i) => (i === 1 ? { ...item, study: 12 } : item)) },
    });
    await drawChanged(noExtras, 'followup');

    expect(screen.queryByText('Extra help')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'I can’t access a resource' }));
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'Percentage profit practice' })).toBeTruthy();
  });

  it('shows the level reached and no score where the work was marked by level alone', async () => {
    const byLevel = (view: ActivityView): ActivityView => ({
      ...view,
      marks: null,
      results: view.results && { ...view.results, score: null, max: null, breakdown: view.results.breakdown.map((row, i) => ({ ...row, marks: null, max: null, level: i === 0 ? 'Demonstrating competency' : 'Developing' })) },
    });
    await drawChanged(byLevel, 'results');

    expect(screen.queryByText('Your score')).toBeNull();
    expect(screen.queryByText(/\/ 20|null/)).toBeNull();
    expect(screen.getByText('Level')).toBeTruthy();
    expect(screen.getByText('Demonstrating competency')).toBeTruthy();
    expect(screen.getAllByText('Developing').length).toBe(5);
    expect(screen.getByText('Use total cost to find percentage profit.')).toBeTruthy();

    await fireEvent.press(tab(/^Follow-up/));
    expect(screen.queryByText('Original score')).toBeNull();
    expect(screen.getByText('Your progress')).toBeTruthy();
  });

  it('heads the teacher’s card Teacher guidance only where the teacher wrote some', async () => {
    await drawChanged((view) => ({ ...view, followUp: view.followUp && { ...view.followUp, guidance: '' } }), 'followup');

    expect(screen.queryByText('Teacher guidance')).toBeNull();
    expect(screen.getByText('Your teacher')).toBeTruthy();
  });

  it('says the teacher has set no follow-up where the work is assessed and there is none', async () => {
    await drawChanged((view) => ({ ...view, followUp: null }), 'followup');

    expect(screen.getByText('Your teacher has not set a follow-up for this activity.')).toBeTruthy();
    expect(screen.queryByText('Your follow-up opens once your teacher has marked your work.')).toBeNull();
  });

  it('opens the teacher’s messages from Ask teacher', async () => {
    await draw('start');

    await fireEvent.press(screen.getByRole('button', { name: 'Ask teacher' }));

    expect(mockPush).toHaveBeenCalledWith('/messages/new');
  });
});
