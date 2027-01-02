/** Promotion as the learner and the parent read it: figures against targets, the decision, and asking for a review. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ChildPromotion } from './ChildPromotionCard';
import type { Standing, Work } from './promotion';
import { ReadinessView, withWork } from './ReadinessCard';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock('@/lib/api/client', () => ({ api: {} }));

const WORK = { id: 'need-9', subject: 'Physics', subject_id: 9, skill: 'Read a circuit', outcome_id: 4, ref: 'exercise:3', set: false, topic: 'Circuits', title: '10 questions', why: '', kind: 'exercise', link: '/learn/lesson?id=3', minutes: 15 } as Work;
const S = {
  kind: 'school', level: 'S2', next: 'S3', targets: { average: 60, outcomes: 70, compulsory: 40, projects: 100, assessments: 100 }, average: 68, outcomes: { met: 21, of: 25 },
  compulsory: [{ subject_id: 1, name: 'English', mark: 71 }, { subject_id: 9, name: 'Physics', mark: 36 }], critical: ['Read a circuit'], projects: { met: 4, of: 4 }, assessments: { met: 28, of: 28 },
  standing: 'with_support', work: [WORK], decision: null, progression: null,
} as unknown as Standing;
const DECISION = { decided: 'promote_support', decided_at: '2026-12-04T09:00:00Z', year: '2026', from: 'S2', class: 'S3 East', starts_on: '2027-02-01', reason: 'Liam improved every term.', condition: '', due_on: null, ask_until: '2026-12-18', can_ask: true, request: null };
const decided = (over = {}) => ({ ...S, decision: { ...DECISION, ...over } }) as unknown as Standing;

beforeEach(() => mockPush.mockReset());

describe('the learner', () => {
  it('sees each figure against its target, and whether it is met without relying on colour', async () => {
    await render(<ReadinessView standing={S} addToPlan={null} />);
    expect(screen.getByText('Senior 2 to Senior 3')).toBeTruthy();
    expect(screen.getByLabelText('Year’s average: 68%, target 60%, met')).toBeTruthy();
    expect(screen.getByLabelText('Compulsory subjects: 1 of 2, target 2 of 2, not met yet')).toBeTruthy();
    expect(screen.getByText('On course, with some support')).toBeTruthy();
    expect(screen.queryByText('Add these to My Plan')).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'Physics: Circuits. 10 questions, about 15 min' }));
    expect(mockPush).toHaveBeenCalledWith('/learn/lesson?id=3');
  });

  it('adds the work to My Plan once, then offers to open it', async () => {
    const add = jest.fn(() => true);
    await render(<ReadinessView standing={S} addToPlan={add} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add these to My Plan' }));
    expect(add).toHaveBeenCalledWith([WORK]);
    await fireEvent.press(screen.getByRole('button', { name: 'Open My Plan' }));
    expect(mockPush).toHaveBeenCalledWith('/learn/plan');
  });

  it('studying alone moves up at the targets, and is told it is Maple’s own progression', async () => {
    const p = { year: 2026, from: 'S2', to: 'S3', moved: true, met_all: true, current: true, average: 72, outcomes: { met: 81, of: 100 } };
    await render(<ReadinessView standing={{ ...S, kind: 'independent', progression: p } as unknown as Standing} addToPlan={null} />);
    expect(screen.getByText('You have moved up to Senior 3')).toBeTruthy();
    expect(screen.getByText('You met every target for Senior 2. Your Senior 2 work stays in your records.')).toBeTruthy();
    expect(screen.getByText('This is Maple’s own progression. It is not a school promotion or a national certificate.')).toBeTruthy();
  });

  it('does not say every target was met when nobody assessed the outcomes', async () => {
    const p = { year: 2026, from: 'S1', to: 'S2', moved: true, met_all: true, current: true, average: 71, outcomes: { met: 0, of: 0 } };
    await render(<ReadinessView standing={{ ...S, kind: 'independent', progression: p } as unknown as Standing} addToPlan={null} />);
    expect(screen.getByText('Your average reached the target for Senior 1. Your Senior 1 work stays in your records.')).toBeTruthy();
    expect(screen.getByText('Not assessed')).toBeTruthy();
  });

  it('studying alone and below 60% gets a list to finish, never the word repeat', async () => {
    const add = jest.fn(() => true);
    const p = { year: 2026, from: 'S2', to: 'S3', moved: false, met_all: false, current: true, average: 54, outcomes: { met: 1, of: 2 } };
    await render(<ReadinessView standing={{ ...S, kind: 'independent', work: [WORK, { ...WORK, id: 'b' }, { ...WORK, id: 'c' }], progression: p } as unknown as Standing} addToPlan={add} />);
    expect(screen.getByText('Finish these three, then move up')).toBeTruthy();
    expect(screen.getByText('Your average is 54%. Moving up needs 60%. These are the areas that will lift it most.')).toBeTruthy();
    expect(screen.queryByText(/repeat/i)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Open my catch-up plan' }));
    expect(add).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/learn/plan');
  });
});

describe('the parent', () => {
  const ask = jest.fn();
  beforeEach(() => ask.mockReset().mockResolvedValue(undefined));

  it('keeps the page’s gap below it, as the card above it does', async () => {
    await render(<ChildPromotion name="Liam Okello" standing={decided()} ask={ask} />);
    expect(screen.getByTestId('child-promotion')).toHaveStyle({ marginBottom: 20 });
  });

  it('reads the decision, the teacher’s words and the support planned', async () => {
    await render(<ChildPromotion name="Liam Okello" standing={decided()} ask={ask} />);
    expect(screen.getByText('Liam’s promotion')).toBeTruthy();
    expect(screen.getByText('Promoted with support')).toBeTruthy();
    expect(screen.getByText('Approved by the Headteacher on 4 Dec 2026. Liam starts Senior 3 East on 1 Feb 2027.')).toBeTruthy();
    expect(screen.getByText('Physics')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'See how to help at home' }));
    expect(screen.getByText('Physics: Circuits. 10 questions, about 15 min')).toBeTruthy();
  });

  it('asks the school to look again, and keeps the box open with why it could not', async () => {
    await render(<ChildPromotion name="Liam Okello" standing={decided()} ask={ask} />);
    expect(screen.getByText('You can ask for a review until 18 Dec 2026. The school replies here.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ask the school to review this' }));
    await fireEvent.changeText(screen.getByLabelText('What should the school look at again for Liam?'), ' The Physics paper. ');
    ask.mockRejectedValueOnce(new Error('You have already asked.'));
    await act(async () => void (await fireEvent.press(screen.getByRole('button', { name: 'Send to the school' }))));
    expect(await screen.findByText('You have already asked.')).toBeTruthy();
    await act(async () => void (await fireEvent.press(screen.getByRole('button', { name: 'Send to the school' }))));
    await waitFor(() => expect(screen.queryByLabelText('What should the school look at again for Liam?')).toBeNull());
    expect(ask).toHaveBeenLastCalledWith('The Physics paper.');
  });

  it('sees the school’s answer, and can no longer ask', async () => {
    const request = { id: 1, reason: 'The Physics paper.', asked_at: '2026-12-05T09:00:00Z', answer: 'We checked it again.', answered_at: '2026-12-07T09:00:00Z' };
    await render(<ChildPromotion name="Liam Okello" standing={decided({ can_ask: false, request })} ask={ask} />);
    expect(screen.getByText('The school’s answer, 7 Dec 2026: We checked it again.')).toBeTruthy();
    expect(screen.queryByText('Ask the school to review this')).toBeNull();
  });

  it('sees where the year stands before anything is decided', async () => {
    await render(<ChildPromotion name="Liam Okello" standing={S} ask={ask} />);
    expect(screen.getByText('This is where Liam stands today. The school decides at the end of the year.')).toBeTruthy();
    expect(screen.queryByText('Ask the school to review this')).toBeNull();
  });
});

test('My Plan keeps what is there, takes nothing twice, and is not overfilled', () => {
  const mine = { focus: [{ id: 'need-9', text: 'Mine', done: true, href: '' }] } as unknown as Parameters<typeof withWork>[0];
  expect(withWork(mine, [WORK])?.focus).toEqual(mine.focus);
  expect(withWork(mine, [{ ...WORK, id: 'new' }])?.focus[1]).toEqual({ id: 'new', text: 'Physics: Circuits: 10 questions', done: false, href: '/learn/lesson?id=3' });
  const full = { focus: Array.from({ length: 20 }, (_, i) => ({ id: `${i}`, text: 'x', done: false, href: '' })) } as unknown as typeof mine;
  expect(withWork(full, [WORK])).toBeNull();
});
