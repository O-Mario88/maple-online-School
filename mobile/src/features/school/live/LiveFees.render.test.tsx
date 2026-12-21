/**
 * Audit SC-018: on a phone, Fees & Finance had no way to record a cash or bank payment; only the
 * desktop quick actions opened "Record a payment". The phone menu now has it too, from one shared
 * action, and it opens the same sheet.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

const mockEmpty = { data: [], isPending: false, error: null, refetch: jest.fn() };
const mockOf = <T,>(data: T) => ({ data, isPending: false, error: null, refetch: jest.fn() });
/** What the queries answer; each test sets the school's records (empty by default). */
const mockApi: Record<string, ReturnType<typeof mockOf>> = {};
const mockAnswer = (name: string) => mockApi[name] ?? mockEmpty;
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({
    isPending: false,
    data: { full_name: 'Dr. Mukasa', role: 'institution', children: [], memberships: [{ status: 'active', sees_finances: true, role: 'headteacher', institution_id: 1, institution_name: 'Kampala Hill School' }] },
  }),
}));
const mockAddFee = jest.fn(async (body: { name: string; amount_minor: number; currency: string }) => ({ status: 'done', value: { ...body, id: 99 } }));
jest.mock('@/lib/finance/queries', () => ({
  ...jest.requireActual('@/lib/finance/queries'),
  useAddFeeItem: () => ({ submit: mockAddFee, busy: false }),
  useFeeItems: () => mockAnswer('items'),
  useSchoolInvoices: () => mockEmpty,
  useSchoolPayments: () => mockEmpty,
  useInstallments: () => mockAnswer('plan'),
  useBursaries: () => mockEmpty,
  useFeesBroughtForward: () => mockAnswer('forward'),
}));
jest.mock('@/lib/school/queries', () => ({ ...jest.requireActual('@/lib/school/queries'), useClasses: () => mockEmpty, useClassLevels: () => mockAnswer('levels') }));
jest.mock('@/lib/school/timetable-queries', () => ({ ...jest.requireActual('@/lib/school/timetable-queries'), useTerms: () => mockAnswer('terms') }));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 0 }) }));

// eslint-disable-next-line import/first -- the board must load after the mocks above
import { LiveFees } from './LiveFees';

const show = (width: number) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height: 1024 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={new QueryClient()}>
        <ShellContext.Provider value={{ inShell: false, wide: width >= 1024, contentWidth: width }}>
          <LiveFees />
        </ShellContext.Provider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );

const fee = (id: number, name: string, amount: number, level: number | null, extra = {}) => ({
  id, school: 1, name, amount_minor: amount, currency: 'UGX', term: 3, class_level: level, applies_to: 'all', grade_group: null, created_at: '2026-10-10T08:00:00Z', ...extra,
});

/** Kampala Hill's open term as the design database holds it: the design's fee items, plan and totals brought forward. */
function seedTerm() {
  Object.assign(mockApi, {
    terms: mockOf([
      { id: 2, institution: 1, name: 'Term 2 2026', start_date: '2026-05-25', end_date: '2026-08-21', is_active: false },
      { id: 3, institution: 1, name: 'Term 3 2026', start_date: '2026-10-10', end_date: '2027-01-08', is_active: true },
    ]),
    levels: mockOf([{ id: 4, name: 'P4' }, { id: 8, name: 'S1' }]),
    items: mockOf([fee(1, 'Tuition Fee', 450000, 4), fee(2, 'Boarding Fee', 1200000, 8, { applies_to: 'boarding' }), fee(3, 'ICT Fee', 250000, null, { grade_group: 'Secondary' })]),
    plan: mockOf([{ id: 9, school: 1, term: 3, position: 1, title: 'First Installment', due_date: '2026-10-25', percent: 40 }]),
    forward: mockOf({ billed: 237_948_718, collected: 185_600_000, outstanding: 41_200_000, students: 1248, 'status:full': 975, 'status:partial': 60, 'status:arrears': 213 }),
  });
}

describe('Fees & Finance on the design database', () => {
  beforeEach(seedTerm);
  afterEach(() => Object.keys(mockApi).forEach((k) => delete mockApi[k]));

  it("shows the open term's figures as the design words them, on a phone", async () => {
    await show(390);
    expect(screen.getByText('UGX 185.6M')).toBeTruthy();
    expect(screen.getByText('78% of target')).toBeTruthy();
    expect(screen.getByText('17% of target')).toBeTruthy();
    expect(screen.getByText('1,248')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.getByText('Term 3, 2026')).toBeTruthy();
  });

  it('keeps the design\'s menu first, with recording a payment after it', async () => {
    await show(390);
    const order = ['Fee Structures', 'Scholarships & Bursaries', 'Record a payment'].map((t) => JSON.stringify(screen.toJSON()).indexOf(`"${t}"`));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("lists the fee items, plan and pickers as the design does, on a computer", async () => {
    await show(1440);
    expect(screen.getAllByText('Primary 4').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Secondary 1').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Termly')).toHaveLength(3);
    expect(screen.getByText('Boarding Students')).toBeTruthy();
    expect(screen.getAllByText('All Students')).toHaveLength(2);
    expect(screen.getByText('Due: Oct 25, 2026')).toBeTruthy();
    expect(screen.getByText('Term 3')).toBeTruthy();
    expect(screen.getByText('Main Campus')).toBeTruthy();
    expect(screen.getAllByText('Term 3, 2026').length).toBeGreaterThan(0);
  });
});

describe('Adding a fee item', () => {
  beforeEach(seedTerm);
  afterEach(() => Object.keys(mockApi).forEach((k) => delete mockApi[k]));

  it('says who pays it and which classes, as the fee structures list them', async () => {
    await show(1440);
    await fireEvent.press(screen.getByRole('button', { name: 'Add Fee Item' }));
    await fireEvent.changeText(screen.getByLabelText('Fee name'), 'Boarding Fee');
    await fireEvent.changeText(screen.getByLabelText('Amount (UGX)'), '1,200,000');
    // The sheet's chips come after the page's own rows that share their words.
    await fireEvent.press(screen.getAllByText('Secondary').at(-1)!);
    await fireEvent.press(screen.getAllByText('Boarding Students').at(-1)!);
    await fireEvent.press(screen.getByRole('button', { name: 'Add fee' }));
    expect(mockAddFee).toHaveBeenCalledWith(expect.objectContaining({ name: 'Boarding Fee', amount_minor: 1_200_000, applies_to: 'boarding', grade_group: 'Secondary' }));
  });
});

describe('Fees & Finance on a phone', () => {
  it('has "Record a payment" in its menu, and it opens the payment sheet', async () => {
    await show(390);
    expect(screen.queryByLabelText('Learner or invoice number')).toBeNull();
    await fireEvent.press(screen.getByText('Record a payment'));
    expect(screen.getByLabelText('Learner or invoice number')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Record payment' })).toBeTruthy();
  });
});
