/**
 * The Settlements page's title follows the Accounting page, the standard for every page: 32 on a laptop and 27 on a
 * phone, with a 15.5 line under it. It had its own 36 and 28.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { SettlementsPage } from './SettlementsPage';
import type { ApiSettlements } from './settlements-model';

jest.mock('@/features/command/navigation/CommandSidebar', () => ({ UnifiedCommandSidebar: () => null }));

const data = { months: ['2026-10'], batches: [] } as unknown as ApiSettlements;
const actions = { sync: jest.fn(), record: jest.fn() } as never;
const size = (el: { props: { style?: unknown } }) => (StyleSheet.flatten(el.props.style as never) as { fontSize: number }).fontSize;

describe('the Settlements page’s title', () => {
  it('is 32 with a 15.5 line on a laptop', async () => {
    await render(<SettlementsPage data={data} month="2026-10" onMonth={jest.fn()} actions={actions} wide />);
    expect(size(screen.getByRole('header', { name: 'Settlements' }))).toBe(32);
    expect(size(screen.getByText('Reconcile provider payments with bank deposits.'))).toBe(15.5);
  });

  it('is 27 on a phone', async () => {
    await render(<SettlementsPage data={data} month="2026-10" onMonth={jest.fn()} actions={actions} wide={false} />);
    expect(size(screen.getByRole('header', { name: 'Settlements' }))).toBe(27);
  });
});
