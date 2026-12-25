/**
 * The head of the school's books pages (Chart of Accounts, Journal Entries, Vendors, Expenses, Payroll) is the
 * Accounting page's head, the design standard (Edwin, 23 Dec 2026): the 32 title and its line, with the pickers
 * and the page's buttons on the right. It used to borrow Maple Command's head: an icon tile, a breadcrumb and a
 * 28 title set in from the page's edge.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { NAVY } from '@/features/portal/tokens';

import { BooksHead, type BooksFrameData } from './BooksFrame';

const DATA: BooksFrameData = {
  me: { name: 'Dr. James Mukasa', role: 'School Administrator' } as BooksFrameData['me'],
  books: { years: ['2026'], terms: ['Term 3, 2026'], campuses: ['Main Campus'] },
};

describe('BooksHead', () => {
  it("draws the standard's 32 title as the page's one title, with no breadcrumb above it", async () => {
    await render(<BooksHead a={DATA} title="Chart of Accounts" subtitle="Every account in the school's books" actions={<Text>New Account</Text>} />);
    const title = screen.getByRole('header', { name: 'Chart of Accounts' });
    expect(StyleSheet.flatten(title.props.style)).toMatchObject({ fontSize: 32, fontWeight: '800', letterSpacing: -0.6, color: NAVY });
    expect(title.props['aria-level']).toBe(1);
    expect(screen.queryByText('Accounting & Finance')).toBeNull();
    expect(screen.getAllByText('Chart of Accounts')).toHaveLength(1);
  });

  it('keeps the year, term and campus pickers and the page buttons', async () => {
    await render(<BooksHead a={DATA} title="Journal Entries" subtitle="Posted and draft entries" actions={<Text>New Entry</Text>} />);
    expect(screen.getByText('Academic Year')).toBeTruthy();
    expect(screen.getByText('Term')).toBeTruthy();
    expect(screen.getByText('Campus')).toBeTruthy();
    expect(screen.getByText('New Entry')).toBeTruthy();
  });
});
