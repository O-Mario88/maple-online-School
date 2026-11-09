/**
 * Audit SC-018: on a phone, Fees & Finance had no way to record a cash or bank payment; only the
 * desktop quick actions opened "Record a payment". The phone menu now has it too, from one shared
 * action, and it opens the same sheet.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockEmpty = { data: [], isPending: false, error: null, refetch: jest.fn() };
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({
    isPending: false,
    data: { full_name: 'Dr. Mukasa', memberships: [{ status: 'active', role: 'headteacher', institution_id: 1, institution_name: 'Kampala Hill School' }] },
  }),
}));
jest.mock('@/lib/finance/queries', () => ({
  ...jest.requireActual('@/lib/finance/queries'),
  useFeeItems: () => mockEmpty,
  useSchoolInvoices: () => mockEmpty,
  useSchoolPayments: () => mockEmpty,
  useInstallments: () => mockEmpty,
  useBursaries: () => mockEmpty,
}));
jest.mock('@/lib/school/queries', () => ({ ...jest.requireActual('@/lib/school/queries'), useClasses: () => mockEmpty, useClassLevels: () => mockEmpty }));
jest.mock('@/lib/school/timetable-queries', () => ({ ...jest.requireActual('@/lib/school/timetable-queries'), useTerms: () => mockEmpty }));
jest.mock('@/lib/inbox/queries', () => ({ ...jest.requireActual('@/lib/inbox/queries'), useUnreadCount: () => ({ data: 0 }) }));

// eslint-disable-next-line import/first -- the board must load after the mocks above
import { LiveFees } from './LiveFees';

describe('Fees & Finance on a phone', () => {
  it('has "Record a payment" in its menu, and it opens the payment sheet', async () => {
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <QueryClientProvider client={new QueryClient()}>
          <LiveFees />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );
    expect(screen.queryByLabelText('Learner or invoice number')).toBeNull();
    await fireEvent.press(screen.getByText('Record a payment'));
    expect(screen.getByLabelText('Learner or invoice number')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Record payment' })).toBeTruthy();
  });
});
