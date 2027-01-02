/**
 * The marked assignment page: each tab shows what the teacher sent, what they didn't send is said or left out, practice
 * is marked and kept, and a message to the teacher opens the conversation.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Maple } from '@/constants/maple';
import { assignmentThinking } from '@/mock/assignment-thinking';
import { assignmentFeedback as f } from '@/mock/assignment-feedback';

import type { MarkedActions, MarkedPageData } from './marked';
import { MarkedPage } from './MarkedPage';

const mockPush = jest.fn();
const mockPlay = jest.fn();

jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ play: mockPlay, pause: jest.fn(), seekTo: jest.fn(), setPlaybackRate: jest.fn() }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, didJustFinish: false }),
}));
jest.mock('@/features/learner/lesson/RecordingVideo', () => ({
  useRecording: () => ({ pos: 160, running: false, speed: 1, started: true, muted: false, toggle: jest.fn(), seek: jest.fn(), nextSpeed: jest.fn(), toggleMute: jest.fn(), view: null }),
}));

const work: MarkedPageData = {
  ...f,
  bands: [
    { min: 80, label: 'A (Exceeding)', level: 'Exceeding', verdict: 'Well done', tone: 'good' },
    { min: 0, label: 'D (Developing)', level: 'Developing', verdict: '', tone: 'danger' },
  ],
  assessment_id: 1,
  thinking: null,
  submitted_at: '2026-12-07T10:00:00+03:00',
  marked_at: '2026-12-09T10:00:00+03:00',
  criteria: [...f.criteria],
  skills: [...f.skills],
  teacher: { ...f.teacher, id: 5, handle: '' },
  voice: { url: '/v', seconds: 42 },
  video: { ...f.video, url: '/w' },
  pages: f.pages,
  pdf_path: '/pdf',
  practice: { ...f.practice, result: null },
  thread_id: null,
  quick_comments: [],
  change_reason: '',
  attempts: [],
  late_seconds: 0,
  model_answer: '',
  peer_review: false,
  peer_reviews: [],
};

const actionsWith = (over: Partial<MarkedActions> = {}): MarkedActions => ({
  practise: jest.fn(async (picks: number[]) => ({ picks, correct: 5, total: 5, completed_at: '' })),
  message: jest.fn(async () => 9),
  download: jest.fn(async () => undefined),
  reflect: jest.fn(async () => undefined),
  ...over,
});

const show = async (over: Partial<MarkedPageData> = {}, actions = actionsWith()) => {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1440, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <MarkedPage work={{ ...work, ...over }} actions={actions} />
    </SafeAreaProvider>,
  );
  return actions;
};
const tab = (name: string) => fireEvent.press(screen.getByRole('tab', { name }));

beforeEach(() => jest.clearAllMocks());

it('shows what classmates said without saying who, and apart from the mark', async () => {
  await show({ peer_reviews: [{ strengths: 'Your reason is clear.', improve: 'Say why it is a square.', criteria: [{ name: 'Explains why', answer: 'partly' }] }] });
  expect(screen.getByText('What your classmates said')).toBeTruthy();
  expect(screen.getByText('These are not part of your mark.')).toBeTruthy();
  expect(screen.getByText(/Your reason is clear\./)).toBeTruthy();
  expect(screen.getByText('Explains why: Partly')).toBeTruthy();
});

it('draws a low mark in its level’s own colour, with no tick beside what is to be worked on', async () => {
  await show({ score: 9, max_score: 20, percent: 45, level: 'Developing', verdict: "Let's work on this", summary: '' });
  expect(screen.getByText('CBC: Developing')).toHaveStyle({ color: Maple.errorText });
  expect(screen.getByTestId('verdict-mark')).toHaveStyle({ backgroundColor: Maple.error });
  await show();
  expect(screen.getByText('CBC: Exceeding')).toHaveStyle({ color: Maple.successText });
});

it('shows the mark, the level, each criterion and the teacher', async () => {
  await show();
  expect(screen.getByText('18/20')).toBeTruthy();
  expect(screen.getByText('CBC: Exceeding')).toBeTruthy();
  expect(screen.getByText('3/5')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/What the levels mean/));
  expect(screen.getByText('80% and above')).toBeTruthy();
  expect(screen.getByText('Physics Teacher · Maple Online School')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Play Grace Namusoke’s voice note'));
  expect(mockPlay).toHaveBeenCalled();
});

it('says where marks were lost', async () => {
  await show();
  await tab('Detailed feedback');
  expect(screen.getByText('Accuracy: 2 marks')).toBeTruthy();
});

it('leaves out what the teacher did not send', async () => {
  await show({ level: '', framework: '', voice: null, video: null, pages: [], pdf_path: '', practice: null, criteria: [], rubric: '', skills: [], next_steps: '', comment: '' });
  expect(screen.queryByText(/RACE/)).toBeNull();
  expect(screen.queryByLabelText(/voice note/)).toBeNull();
  expect(screen.queryByText('Download PDF')).toBeNull();
  expect(screen.queryByText('Start remedial practice')).toBeNull();
  expect(screen.getByText('Your teacher marked this without a written comment.')).toBeTruthy();
  await fireEvent.press(screen.getByText('See what you handed in'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/assignments/[id]', params: { id: 'm7' } });
  await tab('Voice & video');
  expect(screen.getByText(/sent no voice note or video/)).toBeTruthy();
  await tab('Remedial practice');
  expect(screen.getByText(/set no practice/)).toBeTruthy();
});

it('keeps a finished practice, and says why when it could not', async () => {
  const practise = jest.fn().mockRejectedValueOnce(new Error('No connection.')).mockResolvedValue({});
  await show({}, actionsWith({ practise }));
  await fireEvent.press(screen.getByText('Start remedial practice'));
  for (const [i, q] of f.practice.questions.entries()) {
    await fireEvent.press(screen.getAllByRole('radio')[q.answer]);
    expect(screen.getByText('That’s right')).toBeTruthy();
    if (i < f.practice.questions.length - 1) await fireEvent.press(screen.getByText('Next question'));
  }
  await fireEvent.press(screen.getByText('See my result'));
  expect(screen.getByText('No connection.')).toBeTruthy();
  await fireEvent.press(screen.getByText('See my result'));
  expect(practise).toHaveBeenLastCalledWith(f.practice.questions.map((q) => q.answer));
});

it('starts a conversation with the teacher, and opens the one there is', async () => {
  const actions = await show();
  await fireEvent.press(screen.getByText('Open chat'));
  await fireEvent.changeText(screen.getByLabelText('Message to Grace Namusoke'), 'Why is it squared?');
  await fireEvent.press(screen.getByText('Send message'));
  expect(actions.message).toHaveBeenCalledWith('Why is it squared?');
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/messages/[id]', params: { id: '9' } });
  await screen.unmount();
  await show({ thread_id: 12 });
  await fireEvent.press(screen.getByText('Open chat'));
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/messages/[id]', params: { id: '12' } });
});

it('asks the learner to look back only on work with the learning steps, and keeps what they write', async () => {
  const actions = await show();
  expect(screen.queryByText('Look back')).toBeNull();
  await screen.unmount();
  await show({ thinking: assignmentThinking.forces }, actions);
  expect(screen.getByText('Your plan')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Save reflection' })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Reflect. What will you do differently next time?'), ' Check the units first. ');
  await fireEvent.press(screen.getByRole('button', { name: 'Save reflection' }));
  expect(actions.reflect).toHaveBeenCalledWith('Check the units first.');
});

it('says it was late, shows what the teacher picked and why the mark changed, and opens each attempt (audit A31, A33, A34)', async () => {
  const attempt = (number: number, solution: string, late_seconds: number) => ({ number, handed_in_at: '2026-12-07T10:00:00+03:00', late_seconds, understanding: '', plan: number === 1 ? 'Divide by the cost.' : '', answer_text: solution, solution: '', final_answer: '', graph: '', code: '', code_language: '', files: [] });
  await show({ late_seconds: 90_000, quick_comments: ['Show more working'], change_reason: 'I missed the second method.', attempts: [attempt(1, 'My first answer.', 0), attempt(2, 'My second answer.', 90_000)] });
  expect(screen.getByText('Handed in late')).toBeTruthy();
  expect(screen.getByText('Show more working')).toBeTruthy();
  expect(screen.getByText('I missed the second method.')).toBeTruthy();
  expect(screen.getByText(/, 1 day late$/)).toBeTruthy();
  expect(screen.getByText('Not marked')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'See What You Handed In, attempt 1' }));
  expect(screen.getByText('My first answer.')).toBeTruthy();
  expect(screen.getByText('Divide by the cost.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'See What You Handed In, attempt 2' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/assignments/[id]', params: { id: 'm7' } });
});

it('sets the teacher’s model answer beside the mark, and nothing where there is none', async () => {
  await show();
  expect(screen.queryByText('Model answer')).toBeNull();
  await show({ model_answer: 'The resultant force is 6 N, so the trolley speeds up.' });
  expect(screen.getByText('Model answer')).toBeTruthy();
  expect(screen.getByText('The resultant force is 6 N, so the trolley speeds up.')).toBeTruthy();
});
