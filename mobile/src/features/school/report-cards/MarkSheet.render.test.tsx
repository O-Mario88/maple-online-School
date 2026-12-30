/**
 * The mark sheet enters or moderates a learner's mark, and once the learner's card for the term is published it says
 * the marks are locked and offers nothing to change.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { toast } from '@/lib/toast';

import { MarkSheet } from './MarkSheet';
import type { ReportCardsActions } from './report-cards-api';

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

const act = { saveMark: jest.fn(), moderate: jest.fn() } as unknown as ReportCardsActions;
const where = { term: 1, class: 5, subject: 3 };
const learner = { id: 9, name: 'Sarah Nabwire', admission: 'P4A-002', mark: 63, grade: 'C', status: 'submitted' as const, comment: '', moderated: false, published: false, proposed: null };
const piece = (kind: 'test' | 'assignment', percent: number) => ({ kind, percent, title: kind, day: '2026-11-30' });

describe('the mark sheet', () => {
  it('lets someone who marks change the mark or moderate it', async () => {
    await render(<MarkSheet learner={learner} subject="Art & Craft" where={where} canMark act={act} onClose={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Save mark' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Moderate' })).toBeTruthy();
  });

  it('says a published card’s marks are locked and offers nothing to change', async () => {
    await render(<MarkSheet learner={{ ...learner, published: true }} subject="Art & Craft" where={where} canMark act={act} onClose={jest.fn()} />);
    expect(screen.getByText('Sarah Nabwire’s report card for the term is published, so the marks are locked.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save mark' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Moderate' })).toBeNull();
    expect(screen.queryByLabelText('Mark (100)')).toBeNull();
  });
  it('starts from the mark the term’s work gives, and keeps nothing until it is saved', async () => {
    const saveMark = jest.fn(async () => ({}));
    const proposed = { mark: 60, basis: 'both' as const, work: [piece('test', 50), piece('assignment', 100)], waiting: 1 };
    await render(<MarkSheet learner={{ ...learner, mark: null, grade: '', status: 'pending', proposed }} subject="Mathematics" where={where} canMark act={{ ...act, saveMark } as unknown as ReportCardsActions} onClose={jest.fn()} />);
    expect(screen.getByLabelText('Mark (100)').props.value).toBe('60');
    expect(screen.getByText('This term’s marked work gives 60, from 1 test and 1 other piece. 1 piece handed in is not marked yet.')).toBeTruthy();
    expect(saveMark).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Save mark' }));
    expect(saveMark).toHaveBeenCalledWith(where, { student: 9, mark: 60, comment: undefined });
  });

  it('keeps the teacher’s own mark where the work now gives another', async () => {
    const proposed = { mark: 80, basis: 'tests' as const, work: [piece('test', 80)], waiting: 0 };
    await render(<MarkSheet learner={{ ...learner, proposed }} subject="Mathematics" where={where} canMark act={act} onClose={jest.fn()} />);
    expect(screen.getByLabelText('Mark (100)').props.value).toBe('63');
    expect(screen.getByText('This term’s marked work gives 80, from 1 test. No coursework is marked, so it rests on tests alone.')).toBeTruthy();
  });

  it('says the approvals are needed again when a changed mark took them back', async () => {
    const saveMark = jest.fn(async () => ({ data: { saved: 1, reopened: true } }));
    await render(<MarkSheet learner={learner} subject="Mathematics" where={where} canMark act={{ ...act, saveMark } as unknown as ReportCardsActions} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText('Mark (100)'), '60');
    await fireEvent.press(screen.getByRole('button', { name: 'Save mark' }));
    expect(toast).toHaveBeenLastCalledWith('Sarah Nabwire’s Mathematics mark is 60. The approvals for this class are needed again.');
  });

  it('sends the comment only when it was changed, and an empty one to take it away', async () => {
    const saveMark = jest.fn(async () => ({}));
    const own = { ...act, saveMark } as unknown as ReportCardsActions;
    await render(<MarkSheet learner={{ ...learner, comment: 'Shares fairly' }} subject="Mathematics" where={where} canMark act={own} onClose={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save mark' }));
    expect(saveMark).toHaveBeenLastCalledWith(where, { student: 9, mark: 63, comment: undefined });
    await fireEvent.changeText(screen.getByLabelText('Comment'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Save mark' }));
    expect(saveMark).toHaveBeenLastCalledWith(where, { student: 9, mark: 63, comment: '' });
  });
});
