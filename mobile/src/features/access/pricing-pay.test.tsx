import { act, renderHook } from '@testing-library/react-native';

import { usePricing } from './pricing-parts';

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockParams: { next?: string } = {};
const mockToast = jest.fn();
const mockPost = jest.fn();
let mockPayer = 'learner';
const LOCKED = { phase: 'locked', trialEnds: '2026-12-01', daysLeft: 0 };
let mockAccess: object = LOCKED;
const mockPlans = [{ id: 'basic', tier: 'basic', name: 'Basic', monthly: 60000 }, { id: 'premium', tier: 'premium', name: 'Premium', monthly: 150000 }];
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a) }, useLocalSearchParams: () => mockParams }));
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: mockPayer }) }));
jest.mock('@/lib/api/client', () => ({ api: { POST: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ access: mockAccess, plans: mockPlans, payer: mockPayer, pay: () => '' }) }));

// Fault A59: the page said a plan was paid for and an extension asked for, and sent neither.
describe('what the Plans page does for a real account', () => {
  beforeEach(() => jest.clearAllMocks());

  it('takes a learner to the payment for the plan they chose, and a school to its subscription', async () => {
    mockPayer = 'learner';
    const learner = await renderHook(() => usePricing());
    learner.result.current.pay('pro');
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/billing', params: { plan: 'pro', cycle: 'monthly' } });
    mockPayer = 'school';
    const school = await renderHook(() => usePricing());
    school.result.current.pay('growth');
    expect(mockPush).toHaveBeenLastCalledWith('/admin/subscription');
    expect(mockToast).not.toHaveBeenCalled();
  });

  // Edwin, 31 December 2026: 10% off a term, 20% off a year, and a switch between a month, a term and a year.
  it('prices each plan for a month, a term or a year, and pays for the length chosen', async () => {
    mockPayer = 'learner';
    const { result } = await renderHook(() => usePricing());
    const amounts = () => mockPlans.map((p) => result.current.priceOf(p as never).amount);
    expect(amounts()).toEqual(['UGX 60,000', 'UGX 150,000']);
    await act(async () => result.current.setCycle('term'));
    expect(amounts()).toEqual(['UGX 216,000', 'UGX 540,000']);
    await act(async () => result.current.setCycle('annual'));
    expect(amounts()).toEqual(['UGX 576,000', 'UGX 1,440,000']);
    result.current.pay('basic');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/learn/billing', params: { plan: 'basic', cycle: 'annual' } });
  });

  it('keeps the plan they hold open to a longer length', async () => {
    mockPayer = 'learner';
    mockAccess = { phase: 'paid', trialEnds: '2026-12-01', daysLeft: 0, tier: 'basic', cycle: 'term' };
    const { result } = await renderHook(() => usePricing());
    expect(result.current.cycle).toBe('term');
    expect(result.current.currentId).toBe('basic');
    await act(async () => result.current.setCycle('annual'));
    expect(result.current.currentId).toBeUndefined();
    mockAccess = LOCKED;
  });

  it('leaves a school’s and a teacher’s plans priced by the month', async () => {
    mockPayer = 'school';
    const { result } = await renderHook(() => usePricing());
    expect(result.current.lengths).toBe(false);
  });

  it('Continue leads to the page they asked for, else to Explore', async () => {
    mockPayer = 'learner';
    mockParams = { next: '/learn/assignments?tab=due' };
    const asked = await renderHook(() => usePricing());
    asked.result.current.browseFree();
    expect(mockReplace).toHaveBeenLastCalledWith('/learn/assignments?tab=due');
    mockParams = {};
    const none = await renderHook(() => usePricing());
    none.result.current.browseFree();
    expect(mockReplace).toHaveBeenLastCalledWith('/learn/explore');
  });

  it('sends the request for more time and says so only once it is sent', async () => {
    mockPayer = 'teacher';
    const { result } = await renderHook(() => usePricing());
    mockPost.mockResolvedValueOnce({ data: { ticket_ref: 'EXT-7' } });
    await act(async () => {
      await result.current.extension();
    });
    expect(mockPost).toHaveBeenCalledWith('/api/v1/access/extension/', { body: { payer: 'teacher' } });
    expect(mockToast).toHaveBeenLastCalledWith(expect.stringContaining('EXT-7'));
    mockPost.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      await result.current.extension();
    });
    expect(mockToast).toHaveBeenLastCalledWith('Your request for more time was not sent. Please try again.');
  });
});
