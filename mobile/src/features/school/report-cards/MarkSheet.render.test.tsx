/**
 * The mark sheet enters or moderates a learner's mark, and once the learner's card for the term is published it says
 * the marks are locked and offers nothing to change.
 */
import { render, screen } from '@testing-library/react-native';

import { MarkSheet } from './MarkSheet';
import type { ReportCardsActions } from './report-cards-api';

const act = { saveMark: jest.fn(), moderate: jest.fn() } as unknown as ReportCardsActions;
const where = { term: 1, class: 5, subject: 3 };
const learner = { id: 9, name: 'Sarah Nabwire', admission: 'P4A-002', mark: 63, grade: 'C', status: 'submitted' as const, comment: '', moderated: false, published: false };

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
});
