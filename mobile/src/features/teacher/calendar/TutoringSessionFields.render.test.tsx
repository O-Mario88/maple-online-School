import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { NEW_TUTORING, tutoringInput, type TutoringDraft, TutoringSessionFields } from './TutoringSessionFields';

const learners = [
  { id: 11, name: 'Adam Kato' },
  { id: 12, name: 'Mary Achieng' },
];

let latest: TutoringDraft = NEW_TUTORING;

function Harness() {
  const [draft, setDraft] = useState<TutoringDraft>(NEW_TUTORING);
  const change = (next: TutoringDraft) => {
    latest = next;
    setDraft(next);
  };
  return <TutoringSessionFields value={draft} onChange={change} learners={learners} />;
}

describe('a tutoring session scheduled from the calendar', () => {
  it('sets a group, its seats and price, adds the teacher’s learners and opens it for registration', async () => {
    await render(<Harness />);
    expect(screen.queryByText('Seats')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Group' }));
    expect(screen.getByText('Seats')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '6' }));
    await fireEvent.changeText(screen.getByLabelText('Price per learner (UGX)'), '15,000');
    await fireEvent.press(screen.getByRole('button', { name: 'Adam Kato' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Mary Achieng' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Mary Achieng' }));

    expect(tutoringInput(latest)).toEqual({
      ok: true,
      value: { mode: 'group', seats: 6, priceMinor: 15000, open: true, learners: [11] },
    });
  });

  it('says what to fix before the session is created', () => {
    expect(tutoringInput({ ...NEW_TUTORING, price: '' })).toEqual({ ok: false, error: 'Set the session’s price.' });
    expect(tutoringInput({ ...NEW_TUTORING, price: '20000', learners: [11, 12] })).toEqual({
      ok: false,
      error: 'A 1:1 session has one learner.',
    });
    expect(tutoringInput({ ...NEW_TUTORING, price: '20000', open: false })).toEqual({
      ok: false,
      error: 'Add a learner, or let learners register from your page.',
    });
  });

  it('tells learners with the same name apart by their class', async () => {
    const twins = [
      { id: 21, name: 'Daniel O.', detail: 'S3 Mathematics' },
      { id: 22, name: 'Daniel O.', detail: 'Tutoring' },
      { id: 23, name: 'Grace A.', detail: 'S3 Mathematics' },
    ];
    await render(<TutoringSessionFields value={NEW_TUTORING} onChange={jest.fn()} learners={twins} />);
    expect(screen.getByRole('button', { name: 'Daniel O. · S3 Mathematics' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Daniel O. · Tutoring' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Grace A.' })).toBeTruthy();
  });

  it('finds a learner by name when the teacher has many, keeping the ones already added', async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ id: 100 + i, name: i === 3 ? 'Grace Akol' : `Learner ${i}`, detail: 'S3' }));
    await render(<TutoringSessionFields value={{ ...NEW_TUTORING, learners: [105] }} onChange={jest.fn()} learners={many} />);
    await fireEvent.changeText(screen.getByLabelText('Find a learner'), 'grace');
    expect(screen.getByRole('button', { name: 'Grace Akol' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Learner 5' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Learner 6' })).toBeNull();
  });

  it('tells a teacher with no learners yet that learners can register from their page', async () => {
    await render(<TutoringSessionFields value={NEW_TUTORING} onChange={jest.fn()} learners={[]} />);
    expect(screen.getByText('No learners yet. Keep it open so learners can register from your page.')).toBeTruthy();
  });
});
