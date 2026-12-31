import { act, renderHook } from '@testing-library/react-native';

import { usePricing } from './pricing-parts';

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockParams: { next?: string } = {};
const mockToast = jest.fn();
const mockPost = jest.fn();
let mockPayer = 'learner';
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a) }, useLocalSearchParams: () => mockParams }));
jest.mock('@/lib/toast', () => ({ toast: (m: string) => mockToast(m) }));
jest.mock('@/lib/mock', () => ({ mockData: () => null }));
jest.mock('@/lib/portal-context', () => ({ usePortal: () => ({ portal: mockPayer }) }));
jest.mock('@/lib/api/client', () => ({ api: { POST: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ access: { phase: 'locked', trialEnds: '2026-12-01', daysLeft: 0 }, plans: [], payer: mockPayer, pay: () => '' }) }));

// Fault A59: the page said a plan was paid for and an extension asked for, and sent neither.
describe('what the Plans page does for a real account', () => {
  beforeEach(() => jest.clearAllMocks());

  it('takes a learner to the payment for the plan they chose, and a school to its subscription', async () => {
    mockPayer = 'learner';
    const learner = await renderHook(() => usePricing());
    learner.result.current.pay('pro');
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/billing', params: { plan: 'pro' } });
    mockPayer = 'school';
    const school = await renderHook(() => usePricing());
    school.result.current.pay('growth');
    expect(mockPush).toHaveBeenLastCalledWith('/admin/subscription');
    expect(mockToast).not.toHaveBeenCalled();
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
