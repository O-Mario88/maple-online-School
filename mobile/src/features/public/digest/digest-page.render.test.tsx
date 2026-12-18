/**
 * A real build of /p/digest/<token> draws the family's week from the API in the digest's design: the register,
 * the work a teacher assessed and what they wrote, a teacher's voice note and class photos, the outcomes the child
 * demonstrated, their marks and the fees. Until a teacher assesses an outcome at Demonstrating it says nothing was
 * mastered, and it leaves out what no one sent.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ParentDigestScreen from '@/app/p/digest/[token]';

import type { DigestState, DigestWeek } from './digest-api';

const TOKEN = 'ZTPixHOOMqaSVSNVh50NRjqQ5BSFkSqpP5htPxn0_hk';
const retry = jest.fn();

const week: DigestWeek = {
  learner: { id: 1, name: 'Daniel Okello' },
  levels: ['Senior 1'],
  schools: ['Kampala Hill School'],
  week_start: '2026-12-07',
  expires_at: '2026-12-22T16:30:00Z',
  days: [
    { date: '2026-12-07', status: 'present' },
    { date: '2026-12-08', status: 'present' },
    { date: '2026-12-09', status: '' },
    { date: '2026-12-10', status: '' },
    { date: '2026-12-11', status: '' },
  ],
  assessed: [{ kind: 'integration', activity_id: 3, title: 'Sharing water fairly', subject_key: 'class-1', subject_name: 'Mathematics', due_at: null, state: 'assessed', assessed_at: '2026-12-08T09:00:00Z', levels: null }],
  feedback: [{ kind: 'integration', activity_id: 3, title: 'Sharing water fairly', subject_key: 'class-1', subject_name: 'Mathematics', stage: 'assessed', feedback: 'Compare with a common denominator first.', by: 'Ms Achieng', at: '2026-12-08T09:00:00Z' }],
  subjects: ['Mathematics', 'English'],
  fees: { invoice: 'INV-000002', term: 'Term 3', currency: 'UGX', total_minor: 570_000, paid_minor: 200_000, credited_minor: 0, balance_minor: 370_000, status: 'partially_paid' },
  learner_photo: null,
  voice: null,
  photos: [],
  competencies: [],
  marks: [],
};

const mockPlay = jest.fn();
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ play: mockPlay, pause: jest.fn(), seekTo: jest.fn() }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, duration: 20, didJustFinish: false }),
}));

let mockState: DigestState = { status: 'ready', week };
let mockToken = TOKEN;

jest.mock('./digest-api', () => ({ ...jest.requireActual('./digest-api'), useDigest: () => mockState }));
jest.mock('@/lib/mock', () => ({ ...jest.requireActual('@/lib/mock'), mockData: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  usePathname: () => `/p/digest/${mockToken}`,
  useLocalSearchParams: () => ({ token: mockToken }),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ParentDigestScreen />
    </SafeAreaProvider>,
  );

describe('the family digest on a real build', () => {
  beforeEach(() => {
    mockState = { status: 'ready', week };
    mockToken = TOKEN;
    retry.mockClear();
  });

  it("draws the child's week from the API", async () => {
    await draw();
    expect(screen.getByText('Daniel Okello')).toBeTruthy();
    expect(screen.getByText('Senior 1  •  Kampala Hill School')).toBeTruthy();
    expect(screen.getByText('Week of 7 – 11 Dec 2026')).toBeTruthy();
    expect(screen.getByText('“Compare with a common denominator first.”')).toBeTruthy();
    expect(screen.getByText('Assessed This Week')).toBeTruthy();
    expect(screen.getByLabelText('Wed Dec 9: not marked')).toBeTruthy();
    expect(screen.getByText('UGX 370,000')).toBeTruthy();
  });

  it("draws the teacher's voice note, the class photos, the outcomes demonstrated and the marks", async () => {
    mockState = {
      status: 'ready',
      week: {
        ...week,
        voice: { teacher: 'Ms. Achieng', role: 'S3 Mathematics Teacher', teacher_photo: null, audio: '/api/v1/media/v/?sig=x', duration_ms: 20_000, transcript: 'A fantastic week.' },
        photos: [{ photo: '/api/v1/media/p/?sig=y', caption: 'Graphs on the board' }],
        competencies: [{ title: 'Draw and read straight-line graphs', topic: 'Linear Algebra', subject: 'Mathematics' }],
        marks: [{ subject: 'Mathematics', score: 92 }],
      },
    };
    await draw();
    expect(screen.getByText('A Message from the Teacher')).toBeTruthy();
    expect(screen.getByText('S3 Mathematics Teacher')).toBeTruthy();
    expect(screen.getByText('“A fantastic week.”')).toBeTruthy();
    expect(screen.getByText('0:00 / 0:20')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Play the voice note' }));
    expect(mockPlay).toHaveBeenCalled();
    expect(screen.getByText('Graphs on the board')).toBeTruthy();
    expect(screen.getAllByText('Competencies Mastered').length).toBeGreaterThan(0);
    expect(screen.getByText('Draw and read straight-line graphs')).toBeTruthy();
    expect(screen.getByText('Subject Progress')).toBeTruthy();
    expect(screen.getByText('92%')).toBeTruthy();
  });

  it('says nothing was mastered before any outcome was, and draws no voice note or class photos no one sent', async () => {
    await draw();
    expect(screen.queryByText(/master/i)).toBeNull();
    expect(screen.queryByText('A Message from the Teacher')).toBeNull();
    expect(screen.queryByText('Class Highlights')).toBeNull();
    // Subjects are named without a score; the only percentage is the register's.
    expect(screen.queryByText('Subject Progress')).toBeNull();
    expect(screen.getByRole('header', { name: 'Subjects' })).toBeTruthy();
    expect(screen.getAllByText(/%$/).map((t) => t.props.children)).toEqual(['100%']);
  });

  it('says when the link has expired', async () => {
    mockState = { status: 'expired' };
    await draw();
    expect(screen.getByText('This digest link has expired')).toBeTruthy();
  });

  it('says when the link was never valid', async () => {
    mockState = { status: 'invalid' };
    await draw();
    expect(screen.getByText("This link isn't valid")).toBeTruthy();
  });

  it('offers to try again when the digest does not load', async () => {
    mockState = { status: 'failed', retry };
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });
});
