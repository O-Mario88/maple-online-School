/**
 * Maple Command's Subscription Management in a real build is the design's own page (SubscriptionsDesk /
 * SubscriptionsPhone, frame and all) on Maple's subscriptions from the Go API: its tiles, trend, plans, table,
 * alerts, activity and revenue summary; and every control goes to the API: subscribing a school or learner, putting
 * a plan on sale, changing a plan, cancelling, renewing, collecting a failed payment again, emailing renewal
 * reminders and retrying failed payments in bulk, and the CSV export, with the API's refusals shown where the design
 * shows its own.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui/screen';

import type { SubscriptionsApi } from './subscriptions-data';
import { SUBSCRIPTIONS_API } from './subscriptions-sample';

const mockRefetch = jest.fn();
const mockActions = { create: jest.fn(), createPlan: jest.fn(), changePlan: jest.fn(), cancel: jest.fn(), renew: jest.fn(), retry: jest.fn(), reminders: jest.fn(), retries: jest.fn() };
let mockQuery: { data?: SubscriptionsApi; isError: boolean } = { isError: false };
jest.mock('./subscriptions-api', () => ({
  ...jest.requireActual('./subscriptions-api'),
  useCommandSubscriptions: () => ({ ...mockQuery, refetch: mockRefetch }),
  useSubscriptionActions: () => mockActions,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ isPending: false, data: { full_name: 'Grace Admin', role: 'admin', memberships: [] } }),
}));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 3 }) }));
const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
const mockSaveCsv = jest.fn();
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (...a: unknown[]) => mockSaveCsv(...a) }));
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: jest.fn() } }));

// eslint-disable-next-line import/first -- the page must load after the mocks above
import { LiveSubscriptions } from './LiveSubscriptions';

const wrap = (node: ReactNode, wide: boolean) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: wide ? 1440 : 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <QueryClientProvider client={new QueryClient()}>
      <ShellContext.Provider value={{ inShell: false, wide, contentWidth: wide ? 1440 : 390 }}>{node}</ShellContext.Provider>
    </QueryClientProvider>
  </SafeAreaProvider>
);
const draw = (wide = true) => render(wrap(<LiveSubscriptions title="Subscription Management" />, wide));
const press = (name: string | RegExp) => act(async () => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!));
const type = (label: string, text: string) => act(async () => fireEvent.changeText(screen.getAllByLabelText(label).at(-1)!, text));
const pick = (name: string) => act(async () => fireEvent.press(screen.getAllByRole('radio', { name }).at(-1)!));
const open = (name: string) => act(async () => fireEvent.press(screen.getAllByText(name)[0]));
const sub = (over: Record<string, unknown> = {}) => ({
  id: '9', ref: 'SCH-00009', subscriber: 'Kololo Secondary School', kind: 'School', plan: 'launch', billing: 'Termly', start: '2026-12-09',
  nextRenewal: '2027-04-09', status: 'Active', failedAttempts: 0, ...over,
});

describe('Maple Command’s Subscription Management on the design’s own page', () => {
  beforeEach(() => {
    mockQuery = { data: SUBSCRIPTIONS_API, isError: false };
    mockRefetch.mockReset();
    mockToast.mockReset();
    mockSaveCsv.mockReset().mockResolvedValue(undefined);
    for (const f of Object.values(mockActions)) f.mockReset().mockResolvedValue({});
  });

  it('draws the design’s page, frame and all, on Maple’s subscriptions', async () => {
    await draw();
    expect(screen.getByText('Grace Admin')).toBeTruthy();
    for (const text of ['Subscription Management', '4,892', 'UGX 468,750,000', 'UGX 5,625,000,000', '327', 'Recurring Revenue Trend', 'Subscription Plans', 'Maple Enterprise', 'Up to 2,000 learners', 'Subscriptions (4,892)', 'Schools (1,898)', 'Green Valley School', 'LRN-045772', 'Ends Dec 28, 2026', 'Past Due', 'UGX 16,200,000', 'Green Valley School upgraded to Premium', '10:24 AM', 'Yesterday', 'Net Recurring Revenue', 'UGX 476,000,000']) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
  });

  it('draws the phone page with the subscriptions as cards', async () => {
    await draw(false);
    expect(screen.getByText('Subscription Metrics')).toBeTruthy();
    expect(screen.getAllByText('Hope Primary School').length).toBeGreaterThan(0);
  });

  it('subscribes a school through the API', async () => {
    mockActions.create.mockResolvedValue({ sub: sub() });
    await draw();
    await press('Create Subscription');
    await type('School or learner', 'Kololo Secondary School');
    await pick('Maple Launch');
    await pick('Termly');
    await press('Create Subscription');
    expect(mockActions.create).toHaveBeenCalledWith({ name: 'Kololo Secondary School', plan: 'launch', billing: 'Termly', trial: false });
    expect(mockToast).toHaveBeenCalledWith('Kololo Secondary School subscribed: UGX 1,500,000 each termly cycle, renewing Apr 9, 2027.');
  });

  it('shows the API’s refusal in the dialog', async () => {
    mockActions.create.mockResolvedValue({ error: 'No school called Nowhere High is on Maple.' });
    await draw();
    await press('Create Subscription');
    await type('School or learner', 'Nowhere High');
    await press('Create Subscription');
    expect(screen.getByText('No school called Nowhere High is on Maple.')).toBeTruthy();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('puts a plan on sale through the API', async () => {
    await draw();
    await press('Create Plan');
    await type('Plan name', 'School Plus');
    await type('Monthly price (UGX)', '750000');
    await type('What it includes', 'Up to 500 learners');
    await press('Create Plan');
    expect(mockActions.createPlan).toHaveBeenCalledWith({ name: 'School Plus', payer: 'school', monthly: 750_000, summary: 'Up to 500 learners' });
    expect(mockToast).toHaveBeenCalledWith('School Plus created at UGX 750,000 a month.');
  });

  it('changes a plan, cancels and renews through the API', async () => {
    mockActions.changePlan.mockResolvedValue({ kind: 'Downgrade', proration: -6_000_000 });
    await draw();
    await open('Green Valley School');
    await pick('Change plan');
    await pick('Maple Launch');
    await press('Apply');
    expect(mockActions.changePlan).toHaveBeenCalledWith('1', 'launch');
    expect(mockToast).toHaveBeenCalledWith('Downgrade done. Credit of UGX 6,000,000 for the rest of the cycle.');

    await open('Green Valley School');
    await pick('Cancel');
    await press('Apply');
    expect(screen.getByText('Give a reason for the cancellation.')).toBeTruthy();
    expect(mockActions.cancel).not.toHaveBeenCalled();
    mockActions.cancel.mockResolvedValue({ sub: sub({ id: '1', subscriber: 'Green Valley School', status: 'Cancelled', endsOn: '2027-02-28' }) });
    await type('Reason (for a cancellation)', 'School merged with another campus');
    await press('Apply');
    expect(mockActions.cancel).toHaveBeenCalledWith('1', 'School merged with another campus');
    expect(mockToast).toHaveBeenCalledWith('Green Valley School keeps access until Feb 28, 2027.');

    mockActions.renew.mockResolvedValue({ sub: sub({ id: '2', subscriber: 'Amina N.', nextRenewal: '2027-01-15' }) });
    await open('Amina N.');
    await pick('Renew now');
    await press('Apply');
    expect(mockActions.renew).toHaveBeenCalledWith('2');
    expect(mockToast).toHaveBeenCalledWith('Amina N. renewed to Jan 15, 2027.');
  });

  it('collects a failed payment again through the payer’s provider', async () => {
    mockActions.retry.mockResolvedValue({ outcome: 'pending', amount: 1_500_000 });
    await draw();
    await open('Hope Primary School');
    await pick('Retry payment');
    await press('Apply');
    expect(mockActions.retry).toHaveBeenCalledWith('4');
    expect(mockToast).toHaveBeenCalledWith('UGX 1,500,000 requested from Hope Primary School again. It counts once the provider confirms the payment.');

    await open('Green Valley School');
    await pick('Retry payment');
    await press('Apply');
    expect(screen.getByText('Green Valley School has no failed payment.')).toBeTruthy();
    expect(mockActions.retry).toHaveBeenCalledTimes(1);
  });

  it('emails renewal reminders and retries failed payments for the ticked subscriptions', async () => {
    mockActions.reminders.mockResolvedValue({ sent: ['Green Valley School'], noEmail: ['Hope Primary School'] });
    mockActions.retries.mockResolvedValue({ pending: ['Hope Primary School'], suspended: [] });
    await draw();
    const boxes = screen.getAllByRole('checkbox');
    await act(async () => fireEvent.press(boxes[0]));
    await act(async () => fireEvent.press(boxes[3]));
    await press('Bulk Actions');
    await press('Run');
    expect(mockActions.reminders).toHaveBeenCalledWith(['1', '4']);
    expect(mockToast).toHaveBeenCalledWith('Renewal reminders emailed to 1 subscriber. No billing email for Hope Primary School.');
    await press('Bulk Actions');
    await pick('Retry failed payments');
    await press('Run');
    expect(mockActions.retries).toHaveBeenCalledWith(['4']);
    expect(mockToast).toHaveBeenCalledWith('1 failed payment requested again. Each counts once the provider confirms it.');
  });

  it('shows six activities until View All opens the whole log', async () => {
    const more = Array.from({ length: 8 }, (_, i) => ({ kind: 'renewed' as const, note: `School ${i + 1} renewed (Annual)`, at: '2026-12-05T09:00:00Z' }));
    mockQuery = { data: { ...SUBSCRIPTIONS_API, activity: more }, isError: false };
    await draw();
    expect(screen.queryByText('School 7 renewed (Annual)')).toBeNull();
    expect(screen.getByText('School 6 renewed (Annual)')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('link', { name: 'View All: Recent Activity' })));
    expect(screen.getByText('School 8 renewed (Annual)')).toBeTruthy();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('exports the subscriptions as CSV', async () => {
    await draw();
    await press('Export');
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-subscriptions-2026-12-09.csv', expect.stringContaining('SCH-00211,Hope Primary School,School,Maple Launch,Termly'));
    expect(mockToast).toHaveBeenCalledWith('Subscriptions exported: 5 subscriptions (CSV).');
  });

  it('keeps the frame while the subscriptions load, and offers to try again when they don’t', async () => {
    mockQuery = { isError: false };
    await draw();
    expect(screen.getByLabelText('Loading Maple’s subscriptions')).toBeTruthy();
    mockQuery = { isError: true };
    await draw();
    expect(screen.getByText('Could not load Maple’s subscriptions.')).toBeTruthy();
    await press('Try again');
    expect(mockRefetch).toHaveBeenCalled();
  });
});
