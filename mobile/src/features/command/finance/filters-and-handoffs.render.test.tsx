import { fireEvent, render, screen } from '@testing-library/react-native';

import { mock } from '@/mock';

import { IntegrationsDesk } from './IntegrationsViews';
import { LedgerDesk } from './LedgerViews';
import { ReportsDesk } from './ReportsViews';
import { SettlementsDesk } from './SettlementsViews';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), navigate: (...a: unknown[]) => mockPush(...a), replace: jest.fn() },
  usePathname: () => '/command/finance/integrations',
}));

describe('Command Finance filters, tabs, global search and handoffs', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it('filters Integrations by tab and jumps via top-bar search', async () => {
    await render(<IntegrationsDesk c={mock.commandCenter} />);
    expect(screen.getAllByText('Stanbic Bank (UG)').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('MTN MoMo').length).toBeGreaterThanOrEqual(1);

    await fireEvent.press(screen.getByRole('tab', { name: 'Bank Feeds' }));
    expect(screen.getByText('Bank Feeds (1)')).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Webhooks' }));
    expect(screen.getByText('Webhook Endpoints (12)')).toBeTruthy();

    const search = screen.getByLabelText('Search finance');
    await fireEvent.changeText(search, 'Settlements');
    await fireEvent.press(screen.getAllByRole('link', { name: /Settlements/i })[0]);
    expect(mockPush).toHaveBeenCalledWith('/command/finance/settlements');
  });

  it('filters Settlements batches across Payout Batches and Differences & Exceptions tabs', async () => {
    await render(<SettlementsDesk c={mock.commandCenter} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Differences & Exceptions' }));
    expect(screen.getByText('AM-20261031-006')).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Payout Batches' }));
    expect(screen.getByText('ST-20261031-001')).toBeTruthy();
  });

  it('hands off from General Ledger to Financial Reports and back', async () => {
    await render(<LedgerDesk c={mock.commandCenter} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Reports' }));
    expect(mockPush).toHaveBeenCalledWith('/command/finance/reports');

    mockPush.mockClear();
    await render(<ReportsDesk c={mock.commandCenter} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'General Ledger' }));
    expect(mockPush).toHaveBeenCalledWith('/command/finance/accounting');
  });
});
