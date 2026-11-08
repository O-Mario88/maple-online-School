/**
 * While the signed-in account is still loading, nobody's portal is known yet. Audit defects FP-003 /
 * RT-005 (staff see the learner shell and "This page isn't part of your account" on every cold load)
 * come from the provider guessing "learner" here. Recorded as a known failure until T-17 adds a
 * pending state; when it lands, this test passes, Jest flags the `failing` test, and it becomes normal.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

jest.mock('@/lib/mock', () => ({ mockApi: () => null, mockData: () => null }));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ data: undefined, isPending: true, error: null }),
}));

// eslint-disable-next-line import/first -- the provider must load after the mocks above
import { PortalProvider, usePortal } from './portal-context';

function ShowPortal() {
  return <Text>{`portal:${usePortal().portal}`}</Text>;
}

describe('portal while the account is loading', () => {
  it.failing('does not claim the learner portal before the account is known (FP-003: fails until T-17)', async () => {
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <PortalProvider>
          <ShowPortal />
        </PortalProvider>
      </QueryClientProvider>,
    );
    expect(screen.queryByText('portal:learner')).toBeNull();
  });
});
