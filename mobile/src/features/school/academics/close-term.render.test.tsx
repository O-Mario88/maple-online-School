/** Closing a term from Academic Structure: what stands before it, why it can't be closed yet, and the close itself. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { academicStructure } from '@/mock/school-academics';

import { CloseTermBox } from './CloseTermBox';
import { CalendarCard } from './StructureRail';
import { closingRows, type StructureLive, type TermClosing } from './structure';

const term = academicStructure.terms.find((t) => t.status === 'active')!;
const READY: TermClosing = {
  term_id: term.id,
  name: 'Term 3 2026',
  blocked: '',
  cards: { done: 3, of: 3 },
  not_approved: [],
  unmarked: 2,
  registers: { done: 64, of: 64 },
  next: { name: 'Term 1 2027', start_date: '2027-05-10' },
};

const closeTerm = jest.fn();
const open = async (closing: TermClosing | string) => {
  const live = { closing: jest.fn().mockResolvedValue(closing), closeTerm } as unknown as StructureLive;
  const onClose = jest.fn();
  await render(<CloseTermBox s={academicStructure} term={term} live={live} onClose={onClose} />);
  return onClose;
};

describe('closing a term', () => {
  beforeEach(() => closeTerm.mockReset().mockResolvedValue(null));
  afterEach(async () => {
    await screen.unmount();
  });

  it('shows what stands before it and closes it', async () => {
    const onClose = await open(READY);
    expect(await screen.findByText('3 of 3')).toBeTruthy();
    expect(screen.getByText('All subjects')).toBeTruthy();
    expect(screen.getByText('64 of 64 days')).toBeTruthy();
    expect(screen.getByText(/Term 1 2027 starts on 10 May 2027/)).toBeTruthy();
    expect(screen.getByText(/2 pieces of work are not marked yet/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Close Term 3' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(closeTerm).toHaveBeenCalledWith(term.id);
  });

  it('says why a term can’t be closed yet and leaves the button off', async () => {
    await open({ ...READY, blocked: 'Term 3 2026 ends on 22 January 2027 and can be closed from that day.' });
    expect(await screen.findByText(/can be closed from that day/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Close Term 3' }));
    expect(closeTerm).not.toHaveBeenCalled();
  });

  it('keeps the box open with the reason when the server refuses', async () => {
    closeTerm.mockResolvedValue('Approve the marks of S1 on Report Cards first.');
    const onClose = await open(READY);
    await fireEvent.press(await screen.findByRole('button', { name: 'Close Term 3' }));
    expect(await screen.findByText('Approve the marks of S1 on Report Cards first.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says so when the term could not be read', async () => {
    await open('Something went wrong. Please try again.');
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeTruthy();
  });

  it('offers it under the calendar only while a term is running', async () => {
    const today = new Date(2026, 10, 20);
    const { rerender } = await render(<CalendarCard s={academicStructure} today={today} onCloseTerm={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Close Term 3' })).toBeTruthy();
    await rerender(<CalendarCard s={{ ...academicStructure, terms: academicStructure.terms.map((t) => ({ ...t, status: 'completed' as const })) }} today={today} onCloseTerm={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Close Term 3' })).toBeNull();
  });
});

it('marks what is not finished', () => {
  const rows = closingRows({ ...READY, cards: { done: 1, of: 3 }, not_approved: ['S1', 'S2'], unmarked: 0, registers: { done: 1, of: 64 } });
  expect(rows.map((r) => [r.value, r.done])).toEqual([
    ['1 of 3', false],
    ['Not S1, S2', false],
    ['None', true],
    ['1 of 64 days', false],
  ]);
  expect(closingRows({ ...READY, cards: { done: 0, of: 0 } })[0]).toMatchObject({ value: 'No marks entered', done: false });
});
