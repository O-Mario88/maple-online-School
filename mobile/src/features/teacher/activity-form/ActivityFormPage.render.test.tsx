/** The activity form as a teacher uses it: Edwin's Guidance mockup, the other tabs, the learner preview and publishing. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect, useState } from 'react';

import { mock } from '@/mock';

import { ActivityFormPage } from './ActivityFormPage';
import { type Draft, emptyDraft, type FormSource, type FormTab } from './form-page';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: () => '/teach/assignments/new', useFocusEffect: jest.fn() }));
jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));

const sample = mock.teacher.activityForm;
const publish = jest.fn(async () => undefined);
const template = jest.fn(async () => undefined);
/** Told of every draft the page leaves behind, so a test can read the last. */
const kept = jest.fn<void, [Draft]>();
const latest = (): Draft => kept.mock.calls[kept.mock.calls.length - 1][0];

function Page({ first, tab, patch }: { first: Draft; tab: FormTab; patch: Partial<FormSource> }) {
  const [draft, setDraft] = useState(first);
  useEffect(() => kept(draft), [draft]);
  const source: FormSource = { draft, change: (p) => setDraft((d) => ({ ...d, ...p })), lists: sample.lists, art: null, status: 'draft', saved: 'saved', actions: { publish, template, retry: jest.fn(), suggest: async (what) => sample.suggestions[what] }, ...patch };
  return <ActivityFormPage source={source} startTab={tab} />;
}

const open = (tab: FormTab, first: Draft = sample.draft, patch: Partial<FormSource> = {}) => render(<Page first={first} tab={tab} patch={patch} />);
const press = (name: string | RegExp, role = 'button') => act(async () => fireEvent.press(screen.getAllByRole(role as 'button', { name })[0]));

beforeEach(() => jest.clearAllMocks());

describe('Guidance', () => {
  it('draws what the mockup draws', async () => {
    await open('guidance');
    for (const words of ['Starting a School Business', 'Draft', 'Draft saved', 'Senior 1 East   •   Mathematics   •   Business Arithmetic   •   20 marks', 'Guided problem-solving', 'Guidance mode', 'What are you being asked to do?', 'Which costs and limits matter?', 'Transport for beans rises from UGX 10,000 to UGX 15,000 per bag.', 'Unlock after Part 1 submission', 'Independent', '2 marks', 'Comparing Printing Suppliers', 'Independent reassessment', 'AI Teaching Assistant'])
      expect(screen.getByText(words)).toBeTruthy();
    for (const name of ['Preview as learner', 'Review & publish', 'Understand, 3 marks', 'Plan, 4 strategies', 'Solve, 5 tasks', 'Reflect, 2 prompts', 'Back to Scenario & tasks', 'Continue to Part 2', 'Suggest prompts', 'Review activity']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Details, complete' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Guided' }).props.accessibilityState.checked).toBe(true);
    expect(screen.getByLabelText('Expected response, teacher only').props.value).toBe('Identify the budget, transport costs and demand for each product.');
  });

  it('adds, rewords, moves and removes a prompt', async () => {
    await open('guidance');
    const prompts = () => latest().guidance.steps.understand.prompts;
    await press('Add prompt');
    await act(async () => fireEvent.changeText(screen.getByLabelText('New prompt'), 'What is missing?'));
    await press('Keep this prompt');
    expect(prompts()).toHaveLength(3);
    await press('Move prompt 3');
    await press('Move prompt 3 up');
    expect(prompts()[1]).toBe('What is missing?');
    await press('Edit prompt 1');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Edit prompt 1'), 'What must you recommend?'));
    await press('Keep this prompt');
    await press('Remove prompt 2');
    expect(prompts()).toEqual(['What must you recommend?', 'Which costs and limits matter?']);
  });

  it('turns guidance off and on with the switch', async () => {
    await open('guidance');
    await press('Guided problem-solving', 'switch');
    expect(latest().guidance.mode).toBe('none');
    await press('Guided problem-solving', 'switch');
    expect(latest().guidance.mode).toBe('guided');
  });

  it('adds a suggested prompt only when the teacher uses it', async () => {
    await open('guidance');
    await press('Suggest prompts');
    expect(latest().guidance.steps.understand.prompts).toHaveLength(2);
    await press('Use this prompt');
    expect(latest().guidance.steps.understand.prompts).toContain('What information is missing?');
    await press('Dismiss');
    await press('Dismiss');
    expect(screen.getByText('Nothing more to suggest.')).toBeTruthy();
  });

  it('says plainly when no AI service is connected', async () => {
    await open('guidance', sample.draft, { actions: { publish, template, retry: jest.fn(), suggest: null } });
    expect(screen.getByText(/No AI service is connected/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Suggest prompts' })).toBeNull();
  });

  it('opens the follow-up’s rules', async () => {
    await open('guidance');
    await press('Edit follow-up rules', 'link');
    expect(screen.getByText('Who receives it')).toBeTruthy();
    await press('Unsuitable strategy', 'checkbox');
    expect(latest().followUp.rules).toContain('strategy');
  });
});

it('shows the learner’s own page as a preview, with nothing for the teacher alone', async () => {
  await open('part2');
  await press('Preview as learner');
  expect(screen.getByText('Preview as learner. Nothing you do here is kept.')).toBeTruthy();
  expect(screen.getByText('Understand the problem')).toBeTruthy();
  await press('Close preview');
  expect(screen.queryByText('Understand the problem')).toBeNull();
});

it.each<[FormTab, readonly string[]]>([
  ['details', ['Activity details', 'Learning outcomes and skills', 'At a glance', 'Outcomes covered']],
  ['scenario', ['Scenario', 'What learners do', 'Expected evidence', 'Thinking asked for']],
  ['part2', ['Questions', 'Marking guide', 'Transport for beans rises by 50%.', 'Follow-up task']],
  ['assessment', ['Marking criteria', '20 marks', 'Common mistakes', 'How the marks are shared', '30%']],
  ['settings', ['Assign to', 'Dates and purpose', 'Follow-up', 'Everyone in Senior 1 East: 50 learners.']],
])('draws the %s tab', async (tab, words) => {
  await open(tab);
  for (const w of words) expect(screen.getAllByText(w).length).toBeGreaterThan(0);
});

describe('Review & publish', () => {
  it('publishes when nothing is missing', async () => {
    await open('review');
    expect(screen.getByText('Everything needed is in place.')).toBeTruthy();
    await press('Publish activity');
    expect(publish).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/^Published\./)).toBeTruthy();
    await press('Save as template');
    expect(template).toHaveBeenCalledTimes(1);
  });

  it('will not publish an unfinished activity, and leads to what is missing', async () => {
    await open('review', emptyDraft());
    expect(screen.getByText('8 things are missing before you can publish.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Publish activity' }).props.accessibilityState.disabled).toBe(true);
    await press('Open Assessment for Assessment', 'link');
    expect(screen.getByText('Marking criteria')).toBeTruthy();
  });

  it('says why a publish was refused', async () => {
    publish.mockRejectedValueOnce(new Error('Choose the topic the activity integrates before publishing.'));
    await open('review');
    await press('Publish activity');
    expect(screen.getByText('Choose the topic the activity integrates before publishing.')).toBeTruthy();
  });
});

describe('The book or video of an activity', () => {
  const report: Draft = { ...sample.draft, type: 'book_report' };

  it('asks a book report for its book, chapter and pages, and says where the book opens', async () => {
    await open('details', report);
    expect(screen.getByRole('header', { name: 'The book' })).toBeTruthy();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Chapter'), '6. Business Arithmetic'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Pages'), '112 to 124'));
    expect(latest().source).toEqual({ item: '', chapter: '6. Business Arithmetic', span: '112 to 124' });
    expect(screen.getByText('Learners open the book at page 112. Nothing can be sent to learners without it.')).toBeTruthy();
  });

  it('asks a video-based activity for its video, and nothing of any other type', async () => {
    await open('details', { ...sample.draft, type: 'video' });
    expect(screen.getByRole('header', { name: 'The video' })).toBeTruthy();
    expect(screen.getByLabelText('Minutes to watch')).toBeTruthy();
    await screen.unmount();
    await open('details');
    expect(screen.queryByRole('header', { name: 'The video' })).toBeNull();
    expect(screen.queryByRole('header', { name: 'The book' })).toBeNull();
  });

  it('will not publish a report on no book', async () => {
    await open('details', report);
    await press('Review & publish');
    expect(screen.getAllByText('Choose the book learners read.').length).toBeGreaterThan(0);
  });
});
