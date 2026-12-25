/**
 * While the signed-in account is still loading, nobody's portal is known yet, so nothing under the provider is drawn:
 * guessing "learner" showed staff and parents the learner shell, "This page isn't part of your account" and the
 * learner home's refused requests on a cold load (audit defects FP-003, RT-005 and F-002).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

interface Account {
  data: { roles: string[] } | undefined;
  isLoading: boolean;
}
let mockMe: Account;
jest.mock('@/lib/mock', () => ({ mockApi: () => null, mockData: () => null }));
jest.mock('@/lib/navigation', () => ({
  ...jest.requireActual('@/lib/navigation'),
  portalsFor: (me: { roles: string[] }) => me.roles,
}));
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => mockMe,
}));

// eslint-disable-next-line import/first -- the provider must load after the mocks above
import { PortalProvider, usePortal } from './portal-context';

function ShowPortal() {
  return <Text>{`portal:${usePortal().portal}`}</Text>;
}

const client = new QueryClient();
const tree = () => (
  <QueryClientProvider client={client}>
    <PortalProvider>
      <ShowPortal />
    </PortalProvider>
  </QueryClientProvider>
);

describe('the portal of the signed-in account', () => {
  it('draws no portal until the account has loaded, then the account’s own', async () => {
    mockMe = { data: undefined, isLoading: true };
    const { rerender } = await render(tree());
    expect(screen.queryByText(/^portal:/)).toBeNull();
    expect(screen.getByLabelText('Loading your account')).toBeTruthy();

    mockMe = { data: { roles: ['school'] }, isLoading: false };
    await rerender(tree());
    expect(screen.getByText('portal:school')).toBeTruthy();
  });

  it('lets a visitor browsing free, or a learner with no connection, into the learner’s pages', async () => {
    mockMe = { data: undefined, isLoading: false };
    await render(tree());
    expect(screen.getByText('portal:learner')).toBeTruthy();
  });
});
