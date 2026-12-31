import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { attendanceRegister } from '@/mock/teacher-attendance';

import { recordingProblem } from './AddRecording';
import type { RegisterView, ReviewView } from './attendance-data';
import { AttendanceDesk, type RegisterLive } from './AttendanceViews';
import { minutesIn, names, panelFor } from './review-panels';

jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost' }));
jest.mock('./VideoQuestions', () => ({ VideoQuestions: () => null }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (to: string) => mockPush(to) } }));

const sample = attendanceRegister as unknown as RegisterView;
const me = {} as Parameters<typeof AttendanceDesk>[0]['me'];
const liveWith = (over: Partial<RegisterLive> = {}): RegisterLive => ({
  save: async () => undefined,
  download: async () => undefined,
  play: jest.fn(),
  lesson: 4,
  addRecording: async () => undefined,
  review: { data: sample.review, failed: false, read: jest.fn(), again: jest.fn() },
  ...over,
});
const inputs = (over: Partial<Parameters<typeof panelFor>[1]> = {}) => ({ r: sample, rows: sample.students, review: sample.review as ReviewView, recorded: true, ...over });

// Acceptance audit A98: nine side items and three tabs moved the highlight and showed the same register.
describe('the attendance page’s side items and tabs', () => {
  it.each(sample.sideNav.map((n) => n.label).filter((l) => l !== 'Attendance & Engagement'))('%s opens its own panel in place of the register', async (label) => {
    await render(<AttendanceDesk r={sample} me={me} />);
    await fireEvent.press(screen.getAllByText(label)[0]);
    expect(screen.getAllByRole('header', { name: label }).length).toBeGreaterThan(0);
    expect(screen.queryByText('Rows per page')).toBeNull();
    await fireEvent.press(screen.getByText('Attendance & Engagement'));
    expect(screen.getByText('Rows per page')).toBeTruthy();
  });

  it.each(['Engagement Analytics', 'Participation Details', 'Notes & Follow-up'])('the %s tab opens its own part, beside the other tabs', async (tab) => {
    await render(<AttendanceDesk r={sample} me={me} />);
    await fireEvent.press(screen.getByText(tab));
    expect(screen.getByRole('header', { name: tab })).toBeTruthy();
    expect(screen.queryByText('Rows per page')).toBeNull();
    await fireEvent.press(screen.getByText('Attendance Register'));
    expect(screen.getByText('Rows per page')).toBeTruthy();
  });

  it('asks for what the class left when a panel needs it, and offers another try when it fails', async () => {
    const review = { data: undefined, failed: true, read: jest.fn(), again: jest.fn() };
    await render(<AttendanceDesk r={sample} me={me} live={liveWith({ review })} />);
    expect(review.read).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Quiz Results'));
    expect(review.read).toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Try again'));
    expect(review.again).toHaveBeenCalled();
  });

  it('says there is no recording instead of a player, and takes one by its address', async () => {
    const addRecording = jest.fn(async () => undefined);
    await render(<AttendanceDesk r={{ ...sample, chapters: [], recordingUrl: undefined }} me={me} live={liveWith({ addRecording })} />);
    expect(screen.getByText(/There is no recording of this class yet/)).toBeTruthy();
    expect(screen.queryByLabelText('Play the class recording')).toBeNull();
    await fireEvent.press(screen.getByText('Add a recording'));
    await fireEvent.changeText(screen.getByLabelText('Web address'), 'https://videos.example.test/class.mp4');
    await fireEvent.changeText(screen.getByLabelText('Length in minutes'), '45');
    await fireEvent.press(screen.getByText('Add Recording'));
    await waitFor(() => expect(addRecording).toHaveBeenCalledWith('https://videos.example.test/class.mp4', 2700));
  });
});

describe('what a panel says', () => {
  it('names who came and did not answer, and never calls an answer a mark', () => {
    const p = panelFor('Quiz Results', inputs({ rows: sample.students.slice(0, 5) }));
    expect(p?.pill).toBe('1 question');
    expect(p?.tables[0].rows).toEqual([['What are the factors of x² − 5x + 6?', '3 answered', '2 right']]);
    expect(p?.says).toBe('James T. and Mary N. did not answer. An answer in a live class is never a mark.');
  });

  it('gives a school’s leader, who is not told who answered, no names', () => {
    const review = { ...(sample.review as ReviewView), questions: (sample.review as ReviewView).questions.map((q) => ({ ...q, answers: [] })) };
    expect(panelFor('Quiz Results', inputs({ review }))?.says).toBe('An answer in a live class is never a mark.');
  });

  it('says plainly when there is nothing', () => {
    const review: ReviewView = { questions: [], resources: [], changes: [] };
    expect(panelFor('Quiz Results', inputs({ review }))?.says).toMatch(/not asked any quiz questions/);
    expect(panelFor('Student Feedback', inputs({ review }))?.says).toMatch(/not given an end task/);
    expect(panelFor('Resources Shared', inputs({ review }))?.says).toBe('Nothing was shared with this class.');
    expect(panelFor('Class Analytics', inputs({ review, rows: [] }))?.tables[0].rows[0]).toEqual(['Came to class', '0 of 0 (0%)']);
    expect(panelFor('Attendance Register', inputs())).toBeNull();
  });

  it('lists names and reads the time in class', () => {
    expect(names(['A'])).toBe('A');
    expect(names(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])).toBe('A, B, C, D, E and 3 more');
    expect([minutesIn('1h 01m'), minutesIn('38m'), minutesIn('—')]).toEqual([61, 38, 0]);
  });

  it('asks for a full web address and whole minutes', () => {
    expect(recordingProblem('teams recording', '40')).toMatch(/https/);
    expect(recordingProblem('https://a.test/x', '0')).toMatch(/whole minutes/);
    expect(recordingProblem(' https://a.test/x ', '40')).toBeNull();
  });
});
