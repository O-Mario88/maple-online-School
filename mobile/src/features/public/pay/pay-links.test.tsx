/**
 * /pay/<token> opens both kinds of link: a school's (43 characters, GET /api/v1/pay-links/…) and one of Maple's own
 * invoices (m and 43 characters, GET /api/v1/maple-pay/…); anything else is not a link.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockGet = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), POST: jest.fn() } }));

// eslint-disable-next-line import/first -- the hook must load after the mock above
import { isPayToken, usePayLink } from './pay-api';

const SCHOOL = 'BegzIqZ8Cw6h6dkmjr9WO7zkCK-MNlBFrVMNVneBt2E';
const MAPLE = `m${SCHOOL}`;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

describe('the pay page’s two kinds of link', () => {
  beforeEach(() => mockGet.mockReset().mockResolvedValue({ data: { invoice: 'INV-1' }, response: { status: 200 } }));

  it('knows a link from anything else', () => {
    expect(isPayToken(SCHOOL)).toBe(true);
    expect(isPayToken(MAPLE)).toBe(true);
    expect(isPayToken(`x${SCHOOL}`)).toBe(false);
    expect(isPayToken('short')).toBe(false);
  });

  it.each([
    [SCHOOL, '/api/v1/pay-links/{token}/'],
    [MAPLE, '/api/v1/maple-pay/{token}/'],
  ])('reads %s from its own endpoint', async (token, path) => {
    const { result } = await renderHook(() => usePayLink(token), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(mockGet).toHaveBeenCalledWith(path, { params: { path: { token } } });
  });
});
