/** Correcting a published mark: what the box says it will do, what it asks for, and the card it publishes. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { toast } from '@/lib/toast';

import { CorrectBox, correctionNote } from './CorrectBox';
import type { Corrected, ReportCardsActions } from './report-cards-api';

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

const where = { term: 11, class: 112, subject: 2 };
const learner = { id: 5, name: 'Liam Okello', admission: 'AHS-001', mark: 95, grade: 'A*', status: 'submitted' as const, comment: '', moderated: false, published: true, proposed: null };
const card: Corrected = { student: 5, edition: 2, verification: '', position_was: 1, position: 2, places_changed: [6] };
const previewCorrection = jest.fn();
const correct = jest.fn();

const open = async () => {
  const onClose = jest.fn();
  await render(<CorrectBox learner={learner} subject="Mathematics" term="Term 1, 2026" where={where} act={{ previewCorrection, correct } as unknown as ReportCardsActions} onClose={onClose} />);
  return onClose;
};
const publish = () => fireEvent.press(screen.getByRole('button', { name: 'Publish the corrected card' }));

describe('correcting a published mark', () => {
  beforeEach(() => {
    previewCorrection.mockReset().mockResolvedValue({ data: card });
    correct.mockReset().mockResolvedValue({ data: { ...card, verification: 'MLP-2' } });
  });
  afterEach(async () => {
    await screen.unmount();
  });

  it('says what the new mark does before it is published, then publishes it with the reason', async () => {
    const onClose = await open();
    expect(screen.getByLabelText('Mark on the card').props.value).toBe('95');
    await fireEvent.changeText(screen.getByLabelText('Correct mark'), '85');
    expect(await screen.findByText(/Liam’s place changes from 1 to 2\./)).toBeTruthy();
    expect(screen.getByText('Mathematics · Term 1, 2026 · edition 1')).toBeTruthy();
    expect(previewCorrection).toHaveBeenCalledWith(where, { student: 5, mark: 85 });
    await fireEvent.changeText(screen.getByLabelText('Why it is being corrected'), ' Question 7 was counted twice. ');
    await publish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(correct).toHaveBeenCalledWith(where, { student: 5, mark: 85, reason: 'Question 7 was counted twice.' });
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('edition 2'));
  });

  it('asks for a different mark and a reason first', async () => {
    await open();
    await publish();
    expect(await screen.findByText('Enter a mark from 0 to 100.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Correct mark'), '95');
    await publish();
    expect(await screen.findByText('The published card already says this.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Correct mark'), '85');
    await publish();
    expect(await screen.findByText(/Say why it is being corrected/)).toBeTruthy();
    expect(correct).not.toHaveBeenCalled();
  });

  it('keeps the box open with the reason when the server refuses', async () => {
    correct.mockResolvedValue({ error: 'Only the head teacher or deputy corrects a published report card.' });
    const onClose = await open();
    await fireEvent.changeText(screen.getByLabelText('Correct mark'), '85');
    await fireEvent.changeText(screen.getByLabelText('Why it is being corrected'), 'Counted twice.');
    await publish();
    expect(await screen.findByText(/Only the head teacher or deputy/)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

test('a place that stays the same is said to stay', () => {
  expect(correctionNote('Liam Okello', { ...card, position: 1 })).toContain('Liam’s place stays 1.');
  expect(correctionNote('Liam Okello', null)).toContain('Maple signs a new edition');
});
