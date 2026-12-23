/**
 * A Maple Command page's title follows the Accounting page, the standard for every page: the title starts at the
 * page's left edge with no icon tile and no "Maple Command › Section" line above it, and is 32 on screen. Outside a
 * Command page's frame nothing is scaled, so here the written size is the size on screen.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { FinHead } from '@/features/command/finance/FinParts';

import { CmdHead, CommandPage } from './CommandFrame';

jest.mock('@/features/command/navigation/CommandSidebar', () => ({ UnifiedCommandSidebar: () => null }));

const drawn = (name: string) => {
  const style = StyleSheet.flatten(screen.getByRole('header', { name }).props.style as never) as { fontSize: number; fontWeight: string };
  return { size: style.fontSize, weight: style.fontWeight };
};

describe('a Command page’s title', () => {
  it('is drawn at 32 with no breadcrumb above it', async () => {
    await render(<CmdHead title="Invoices" subtitle="Create, manage and track invoices." />);
    expect(drawn('Invoices')).toEqual({ size: 32, weight: '800' });
    expect(screen.queryByText('Maple Command')).toBeNull();
    expect(screen.getByText('Create, manage and track invoices.')).toBeTruthy();
  });

  it('is drawn at 32 on a finance page too', async () => {
    await render(<FinHead title="Corporate General Ledger" subtitle="Maple's chart of accounts." />);
    expect(drawn('Corporate General Ledger')).toEqual({ size: 32, weight: '800' });
  });

  it('keeps the page’s controls on the right', async () => {
    await render(<CmdHead title="Invoices" subtitle="Create invoices." right={<CmdHead title="Inner" subtitle="x" />} />);
    expect(screen.getByRole('header', { name: 'Inner' })).toBeTruthy();
  });
});

describe('a Command page before its room is measured', () => {
  it('already shows its content, so the server\u2019s page and a screen reader are not left with an empty frame', async () => {
    await render(
      <CommandPage>
        <Text>Journal Entries</Text>
      </CommandPage>,
    );
    expect(screen.getByText('Journal Entries')).toBeTruthy();
  });
});
