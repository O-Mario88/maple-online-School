import { render, screen } from '@testing-library/react-native';

import { ReturnedCard } from './ReturnedCard';

it('tells the learner what to change, by when, and that it is not a mark (audit A27)', async () => {
  await render(<ReturnedCard returned={{ note: 'Show the step where you divide.', hand_in_by: '2027-01-01T15:00:00Z', returned_at: '2026-12-31T08:00:00Z' }} />);
  expect(screen.getByText('Your teacher asked for changes')).toBeTruthy();
  expect(screen.getByText('Show the step where you divide.')).toBeTruthy();
  expect(screen.getByText(/^Hand it in again by .*It has no mark yet, and this doesn’t count against you\.$/)).toBeTruthy();
});
