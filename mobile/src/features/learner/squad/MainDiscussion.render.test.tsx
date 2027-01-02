/** The strip on a squad that came from a live class: what it is about, what was asked, and the recording once there is one. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { classDay, MainDiscussion } from './MainDiscussion';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (to: unknown) => mockPush(to) } }));

const from = { title: 'Percentages in the market', at: '2027-01-02T07:00:00Z', question: 'Why do we divide by the cost price?', lesson_id: null };

it('says what the squad is about and what the teacher asked', async () => {
  await render(<MainDiscussion from={from} phone={false} />);
  expect(screen.getByRole('header', { name: 'Percentages in the market' })).toBeTruthy();
  expect(screen.getByText('Your teacher asked: “Why do we divide by the cost price?”')).toBeTruthy();
  expect(screen.queryByText('Watch the class')).toBeNull();
});

it('opens the lesson once its recording is posted', async () => {
  await render(<MainDiscussion from={{ ...from, lesson_id: 155 }} phone />);
  await fireEvent.press(screen.getByText('Watch the class'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/lesson', params: { id: '155' } });
});

it('is not drawn on a squad made another way', async () => {
  await render(<MainDiscussion from={null} phone={false} />);
  expect(screen.toJSON()).toBeNull();
});

it('names the day in the school’s own time', () => {
  // 22:30 in London is already the next day in Kampala.
  expect(classDay('2027-01-01T22:30:00Z', new Date('2027-01-02T09:00:00Z'))).toBe('today');
  expect(classDay('2027-01-01T07:00:00Z', new Date('2027-01-02T09:00:00Z'))).toBe('on 1 Jan 2027');
});
