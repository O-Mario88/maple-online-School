/**
 * A real build of a counselling session (/counseling/:session), on the API: the design's waiting room until the room
 * opens ten minutes before, then a button that opens the session's private video room. Before then the learner can
 * preview the room: the design's call screen, where they check their camera, with no stand-in call.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LiveCounselingCall, roomWait } from './CounselingCall';

type Session = {
  id: number;
  topic: string;
  starts_at: string;
  minutes: number;
  opens_at: string;
  state: 'early' | 'open' | 'ended';
  join_url: string | null;
  counsellor: { id: number; name: string; title: string; photo: string };
};
let mockSession: { data?: Session | null; isLoading: boolean; isError: boolean; refetch: jest.Mock } = { isLoading: true, isError: false, refetch: jest.fn() };

jest.mock('./counselling-api', () => ({ useCounsellingSession: () => mockSession }));
let mockCamera = { granted: false, canAskAgain: true };
const mockAskCamera = jest.fn();
jest.mock('expo-camera', () => {
  const { Text } = jest.requireActual('react-native');
  return { CameraView: () => <Text>Your camera</Text>, useCameraPermissions: () => [mockCamera, mockAskCamera] };
});
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const frame = { frame: { x: 0, y: 0, width: 390, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const draw = () => render(<SafeAreaProvider initialMetrics={frame}><LiveCounselingCall sessionId="5" /></SafeAreaProvider>);

const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const session = (over: Partial<Session> = {}): Session => ({
  id: 5,
  topic: 'Choosing A-Level subjects',
  starts_at: at(48 * 60),
  minutes: 45,
  opens_at: at(48 * 60 - 10),
  state: 'early',
  join_url: null,
  counsellor: { id: 8, name: 'Dr. Miriam Akello', title: 'Career Counselor', photo: '/api/v1/site/assets/counsellors/c1.png' },
  ...over,
});

beforeEach(() => {
  mockSession = { isLoading: true, isError: false, refetch: jest.fn() };
  mockCamera = { granted: false, canAskAgain: true };
  mockAskCamera.mockReset();
});

it('waits for the room to open, with no way in yet', async () => {
  mockSession = { data: session(), isLoading: false, isError: false, refetch: jest.fn() };
  await draw();
  expect(screen.getByText('Your session with Dr. Miriam Akello')).toBeTruthy();
  expect(screen.getByText(/The room opens 10 minutes before your session/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Join the video call' })).toBeNull();
  // A public video room can't promise that nobody records or joins, so the page promises only what Maple does.
  expect(screen.queryByText(/never recorded|Only you and your counselor are in the room/)).toBeNull();
  expect(screen.getByText('Your room has its own link, given only to you and your counselor. Maple doesn’t record sessions.')).toBeTruthy();
});

it('previews the room before it opens: the counselor is not here yet, and the camera can be checked', async () => {
  mockSession = { data: session(), isLoading: false, isError: false, refetch: jest.fn() };
  await draw();
  await fireEvent.press(screen.getByRole('button', { name: 'Preview the room' }));
  expect(screen.getByText('Not here yet')).toBeTruthy();
  expect(screen.getByText(/^Preview: Dr. Miriam Akello joins at/)).toBeTruthy();
  expect(screen.getByText('Camera off')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Start video' }));
  expect(mockAskCamera).toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Chat' }));
  expect(screen.getByText('Chat with Dr. Miriam Akello in the video call once your room opens.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Leave' }));
  expect(screen.getByRole('button', { name: 'Preview the room' })).toBeTruthy();
});

it('shows the learner their own camera in the preview once they allow it', async () => {
  mockCamera = { granted: true, canAskAgain: true };
  mockSession = { data: session(), isLoading: false, isError: false, refetch: jest.fn() };
  await draw();
  await fireEvent.press(screen.getByRole('button', { name: 'Preview the room' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start video' }));
  expect(screen.getByText('Your camera')).toBeTruthy();
  expect(mockAskCamera).not.toHaveBeenCalled();
});

it('opens the private video room once it is open', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  mockSession = { data: session({ state: 'open', starts_at: at(5), opens_at: at(-5), join_url: 'https://meet.jit.si/maple-abcdefghij0123456789' }), isLoading: false, isError: false, refetch: jest.fn() };
  await draw();
  await fireEvent.press(screen.getByRole('button', { name: 'Join the video call' }));
  expect(open).toHaveBeenCalledWith('https://meet.jit.si/maple-abcdefghij0123456789');
});

it('says when the session has ended', async () => {
  mockSession = { data: session({ state: 'ended', starts_at: at(-120), opens_at: at(-130) }), isLoading: false, isError: false, refetch: jest.fn() };
  await draw();
  expect(screen.getByText('This session has ended')).toBeTruthy();
});

it('says when the session isn’t booked', async () => {
  mockSession = { data: null, isLoading: false, isError: false, refetch: jest.fn() };
  await draw();
  expect(screen.getByText('This session isn’t booked')).toBeTruthy();
});

it('offers to try again when it doesn’t load', async () => {
  const refetch = jest.fn();
  mockSession = { isLoading: false, isError: true, refetch };
  await draw();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(refetch).toHaveBeenCalled();
});

test('says how long until the room opens in plain words', () => {
  expect(roomWait(1500)).toBe('1 day');
  expect(roomWait(3000)).toBe('2 days');
  expect(roomWait(65)).toBe('1 h 5 min');
  expect(roomWait(9)).toBe('9 min');
});
