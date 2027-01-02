import { fireEvent, render, screen } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

import { type ApiWeek, spanLabel, weekView } from './week-data';
import { WeekPage } from './WeekPage';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: (to: string) => mockPush(to), back: jest.fn() } }));

const NOW = new Date('2026-12-31T09:00:00Z');
const WEEK: ApiWeek = {
  me: { name: 'Paula Okello', email: '', phone: '', mode: '', avatar: '', notifications: 0, unread_messages: 0 },
  children: [{ id: 'liam', student_user_id: 5, name: 'Liam Okello', level: 'S1', school: 'Acceptance High School', avatar: '', active_term: '' }],
  selected_child_id: 'liam',
  week: { from: '2026-12-28', to: '2027-01-03' },
  current: true,
  lessons: { done: 1, of: 3 },
  work: { done: 0, of: 0 },
  marked: [
    { title: 'Percentages', subject: 'Mathematics', at: '2026-12-31T07:00:00Z', score: 16, max_score: 20 },
    { title: 'Fractions', subject: 'Mathematics', at: '2026-12-29T07:00:00Z', score: 7.5, max_score: 10 },
  ],
  new_skills: ['Percentage profit'],
  coming_up: [
    { kind: 'work', title: 'Working out a percentage profit', subject: 'Mathematics', at: '2026-12-31T14:00:00Z', asked: false },
    { kind: 'meeting', title: 'Parent–Teacher Meeting', subject: '', at: '2027-01-05T12:00:00Z', asked: true },
  ],
  weeks: [
    { from: '2026-12-28', to: '2027-01-03' },
    { from: '2026-12-21', to: '2026-12-27' },
  ],
};

// Acceptance audit A75: a signed-in parent was shown the public digest page.
describe('a parent’s week', () => {
  it('reads the child’s own figures and says plainly when there are none', () => {
    const v = weekView(WEEK, NOW);
    expect(v.subtitle).toBe('Liam Okello · Mon, 28 Dec 2026 to Sun, 3 Jan 2027');
    expect(v.learning.map((l) => l.value)).toEqual(['1 of 3', 'Nothing was due', 'Percentage profit']);
    expect(v.marked).toEqual([
      { label: 'Percentages', value: '16/20', subject: 'Mathematics', day: 'Thu 31 Dec', percent: 80 },
      { label: 'Fractions', value: '7.5/10', subject: 'Mathematics', day: 'Tue 29 Dec', percent: 75 },
    ]);
    expect(v.comingUp).toEqual([
      { label: 'Working out a percentage profit', value: 'Due today', detail: 'Mathematics', day: 'Thu', date: '31' },
      { label: 'Parent–Teacher Meeting (not answered yet)', value: 'Tue, 3:00 PM', detail: 'The teacher hasn’t answered yet', day: 'Tue', date: '5' },
    ]);
  });

  it('writes a week within one month, across two and across two years', () => {
    expect(spanLabel({ from: '2026-12-21', to: '2026-12-27' })).toBe('21 to 27 Dec 2026');
    expect(spanLabel({ from: '2026-11-30', to: '2026-12-06' })).toBe('30 Nov to 6 Dec 2026');
    expect(spanLabel({ from: '2026-12-28', to: '2027-01-03' })).toBe('28 Dec 2026 to 3 Jan 2027');
  });

  it('opens an earlier week, Academics and Messages', async () => {
    const open = jest.fn();
    await render(
      <ShellContext.Provider value={{ inShell: true, wide: false }}>
        <WeekPage view={weekView(WEEK, NOW)} onOpenWeek={open} />
      </ShellContext.Provider>,
    );
    await fireEvent.press(screen.getByText('21 to 27 Dec 2026'));
    expect(open).toHaveBeenCalledWith('2026-12-21');
    await fireEvent.press(screen.getByText('See Academics'));
    await fireEvent.press(screen.getByText('Message a Teacher'));
    expect(mockPush.mock.calls.map((c) => c[0])).toEqual(['/family/academics', '/messages']);
  });

  // Edwin, 2 Jan 2027: "fix that alignment and the entire page design".
  it('lays the week out on a laptop: figures across the top, then a table of marks with their subjects', async () => {
    await render(
      <ShellContext.Provider value={{ inShell: true, wide: true }}>
        <WeekPage view={weekView(WEEK, NOW)} onOpenWeek={jest.fn()} />
      </ShellContext.Provider>,
    );
    for (const shown of ['1 of 3', '2 missed', 'Nothing was due', 'Subject', '16/20', '80%', 'Thu 31 Dec', 'Mathematics · Due today']) expect(screen.getAllByText(shown).length).toBeGreaterThan(0);
    // The weeks before are in the picker at the top right.
    expect(screen.getByLabelText('Week: This week, 28 Dec 2026 to 3 Jan 2027')).toBeTruthy();
    expect(screen.queryByText('Earlier weeks')).toBeNull();
  });

  it('gives each piece of marked work its own row: the newest five, then all of them', async () => {
    const marked = Array.from({ length: 10 }, (_, i) => ({ title: `Work ${i + 1}`, subject: 'English', at: '2026-12-31T07:00:00Z', score: i, max_score: 20 }));
    await render(
      <ShellContext.Provider value={{ inShell: true, wide: false }}>
        <WeekPage view={weekView({ ...WEEK, marked }, NOW)} onOpenWeek={jest.fn()} />
      </ShellContext.Provider>,
    );
    expect(screen.getByText('10 pieces of work')).toBeTruthy();
    expect(screen.getByText('Work 5')).toBeTruthy();
    expect(screen.getByText('4/20')).toBeTruthy();
    expect(screen.queryByText('Work 6')).toBeNull();
    await fireEvent.press(screen.getByText('Show all 10'));
    expect(screen.getByText('Work 10')).toBeTruthy();
    expect(screen.queryByText('Show all 10')).toBeNull();
  });

  it('never breaks a mark in two beside a long title', async () => {
    const marked = [{ title: 'UCE Mathematics 2026, Practice paper 1', subject: 'Mathematics', at: '2026-12-31T07:00:00Z', score: 19, max_score: 30 }];
    await render(
      <ShellContext.Provider value={{ inShell: true, wide: false }}>
        <WeekPage view={weekView({ ...WEEK, marked }, NOW)} onOpenWeek={jest.fn()} />
      </ShellContext.Provider>,
    );
    expect(screen.getByText('19/30')).toHaveStyle({ flexShrink: 0 });
  });

  it('offers no more when all the marked work is shown, and says so when there is none', async () => {
    const page = (marked: ApiWeek['marked']) => (
      <ShellContext.Provider value={{ inShell: true, wide: false }}>
        <WeekPage view={weekView({ ...WEEK, marked }, NOW)} onOpenWeek={jest.fn()} />
      </ShellContext.Provider>
    );
    await render(page([{ title: 'Percentages', subject: 'Mathematics', at: '2026-12-31T07:00:00Z', score: 16, max_score: 20 }]));
    expect(screen.getByText('1 piece of work')).toBeTruthy();
    expect(screen.queryByText(/Show all/)).toBeNull();
    await screen.rerender(page([]));
    expect(screen.getByText('Nothing marked')).toBeTruthy();
  });

  it('has nothing ahead of an earlier week, and leads back to this one', () => {
    const v = weekView({ ...WEEK, current: false, week: WEEK.weeks[1], coming_up: [] }, NOW);
    expect(v.title).toBe('A week at school');
    expect(v.comingUp).toBeNull();
    expect(v.others[0].label).toBe('28 Dec 2026 to 3 Jan 2027 (this week)');
  });
});
