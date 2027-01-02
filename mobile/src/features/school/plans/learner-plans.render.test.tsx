/**
 * Learners' own plans (Edwin, 31 December 2026): the school ticks the learners whose payment is agreed, sees what each is
 * asked for, says they agreed, and the page shows who has paid. The school is never asked for a PIN.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { type LearnerPlan, type LearnerPlans, localPhone, paidLine, type PlansDesk } from '@/lib/school/learner-plans';

import { LearnerPlansStep } from './LearnerPlansStep';
import { AskPaymentBox } from './PlanBoxes';

jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost' }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));

const learner = (id: number, name: string, over: Partial<LearnerPlan> = {}): LearnerPlan => ({
  id, name, class: 'S1', phone: '+256772410226', network: 'MTN', status: 'not_asked', reason: '', paid_until: null, plan: null, billing: null, amount: null, can_ask: true, ...over,
});
const NO_PHONE = { phone: '', network: '', status: 'no_phone', can_ask: false } as const;
const page = (learners: LearnerPlan[], over: Partial<LearnerPlans> = {}): LearnerPlans => ({
  currency: 'UGX', closed: '', learners,
  plans: [
    { id: 'basic', name: 'Basic', prices: [{ billing: 'Monthly', months: 1, off: 0, amount: 60000 }, { billing: 'Termly', months: 4, off: 10, amount: 216000 }, { billing: 'Annual', months: 12, off: 20, amount: 576000 }] },
  ],
  ...over,
});
const desk = (p: LearnerPlans): PlansDesk => ({ page: p, failed: false, retry: jest.fn(), load: jest.fn().mockResolvedValue(p), setPhone: jest.fn().mockResolvedValue(null), ask: jest.fn().mockResolvedValue(null) });
const press = (role: 'button' | 'checkbox' | 'tab', name: string | RegExp) => act(async () => fireEvent.press(screen.getByRole(role, { name })));

beforeEach(() => jest.clearAllMocks());

it('asks for only the ticked learners’ payments, once the school says they are agreed', async () => {
  const d = desk(page([learner(1, 'Diana Auma'), learner(2, 'Joy Nabirye'), learner(3, 'Mark Okot', NO_PHONE)]));
  await render(<LearnerPlansStep desk={d} />);
  expect(screen.getAllByText('UGX 216,000')).toHaveLength(3);
  await press('checkbox', 'Select row 2');
  await press('checkbox', 'Select row 3');
  expect(mockToast).toHaveBeenCalledWith('Add the number that pays first.');
  await press('button', 'Ask for 1 payment');
  await press('button', 'Send the request');
  expect(d.ask).not.toHaveBeenCalled();
  await press('checkbox', 'The people paying have agreed');
  await press('button', 'Send the request');
  expect(d.ask).toHaveBeenCalledWith([{ learner_id: 1, plan: 'basic', billing: 'Termly' }]);
  expect(screen.queryByLabelText(/PIN/)).toBeNull();
});

it('switches everybody between a month, a term and a year, with the prices', async () => {
  const d = desk(page([learner(1, 'Diana Auma'), learner(2, 'Joy Nabirye')]));
  await render(<LearnerPlansStep desk={d} />);
  expect(screen.getByRole('button', { name: 'Plan: Basic · UGX 216,000 a term' })).toBeTruthy();
  await press('tab', /^Annual/);
  expect(screen.getByRole('button', { name: 'Plan: Basic · UGX 576,000 a year' })).toBeTruthy();
  expect(screen.getAllByText('UGX 576,000')).toHaveLength(2);
  await press('tab', /^Monthly/);
  expect(screen.getAllByText('UGX 60,000')).toHaveLength(2);
  await press('button', 'Ask for 2 payments');
  await press('checkbox', 'The people paying have agreed');
  await press('button', 'Send the requests');
  expect(d.ask).toHaveBeenCalledWith([{ learner_id: 1, plan: 'basic', billing: 'Monthly' }, { learner_id: 2, plan: 'basic', billing: 'Monthly' }]);
});

it('shows who has paid, and asks again only where a request wasn’t paid', async () => {
  const d = desk(page([
    learner(1, 'Diana Auma', { status: 'paid', paid_until: '2027-04-30', plan: 'basic', billing: 'Termly', can_ask: false }),
    learner(2, 'Liam Okello', { status: 'waiting', plan: 'basic', billing: 'Termly', amount: 216000, can_ask: false }),
    learner(3, 'Sarah Nambi', { status: 'not_paid', reason: 'Not enough money', plan: 'basic', billing: 'Monthly', amount: 60000 }),
  ]));
  await render(<LearnerPlansStep desk={d} />);
  expect(screen.getByText('1 of 3 plans are paid. The others stay on the Free plan until they are.')).toBeTruthy();
  expect(screen.getByText('Paid to 30 Apr 2027')).toBeTruthy();
  expect(screen.getByText('Waiting for the PIN')).toBeTruthy();
  expect(screen.getByText('Not enough money')).toBeTruthy();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Ask again' })).toHaveLength(1);
});

it('says why nobody can be asked instead of offering it', async () => {
  await render(<LearnerPlansStep desk={desk(page([learner(1, 'Diana Auma', { can_ask: false })], { closed: 'Maple isn’t connected yet.', plans: [] }))} />);
  expect(screen.getByText('Maple isn’t connected yet.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Ask for/ })).toBeNull();
});

it('saves a changed number before asking for one payment', async () => {
  const d = desk(page([learner(7, 'Una Atim')]));
  await render(<AskPaymentBox calls={d} learner={{ id: 7, name: 'Una Atim' }} onClose={jest.fn()} />);
  await act(async () => fireEvent.changeText(screen.getByLabelText('Phone that pays'), '0701 553 904'));
  // Whose number it is doesn't matter (Edwin, 2 Jan 2027).
  expect(screen.getByText('Any MTN or Airtel number can pay: a parent’s, a relative’s or a sponsor’s.')).toBeTruthy();
  await press('button', 'Send the request');
  expect(d.setPhone).toHaveBeenCalledWith(7, '0701 553 904');
  expect(d.ask).toHaveBeenCalledWith([{ learner_id: 7, plan: 'basic', billing: 'Termly' }]);
});

it('on a phone finishes once everybody has been asked', async () => {
  const onFinish = jest.fn();
  await render(<LearnerPlansStep phone onFinish={onFinish} desk={desk(page([learner(1, 'Diana Auma', { status: 'waiting', plan: 'basic', billing: 'Termly', amount: 216000, can_ask: false })]))} />);
  await press('button', 'Finish');
  expect(onFinish).toHaveBeenCalled();
});

it('writes numbers and counts as people read them', () => {
  expect(localPhone('+256772410226')).toBe('0772 410 226');
  expect(paidLine(page([learner(1, 'A', { status: 'paid' })]))).toBe('The plan is paid.');
});
