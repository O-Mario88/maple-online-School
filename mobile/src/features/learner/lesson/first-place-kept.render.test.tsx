/**
 * The first place is kept soon after a video starts. A browser asks the API's leave before its first save, and a page
 * being closed can't wait for the answer: closing it in the first fifteen seconds kept nothing of what was watched.
 */
import { act, render } from '@testing-library/react-native';

import { useRecording } from './RecordingVideo';

const mockHeard: Record<string, (e: unknown) => void> = {};
const mockPlayer = { play: () => undefined, pause: () => undefined, currentTime: 0 };
jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost' }));
jest.mock('expo-router', () => ({ router: {}, useIsFocused: () => true }));
jest.mock('expo', () => ({ useEventListener: (_p: unknown, name: string, heard: (e: unknown) => void) => void (mockHeard[name] = heard) }));
jest.mock('expo-video', () => ({ VideoView: () => null, useVideoPlayer: () => mockPlayer }));

const keep = jest.fn();

function Lesson() {
  return useRecording({ url: '/v.mp4', total: 300, start: 90, jump: null, keep, playNow: true }).view;
}

const reach = (currentTime: number) => act(async () => mockHeard.timeUpdate({ currentTime }));

test('keeps the place two seconds in, then every fifteen', async () => {
  await render(<Lesson />);
  await act(async () => mockHeard.playingChange({ isPlaying: true }));
  await reach(91);
  expect(keep).not.toHaveBeenCalled();
  await reach(92);
  expect(keep.mock.calls).toEqual([[92, false]]);
  for (const at of [93, 100, 106]) await reach(at);
  expect(keep).toHaveBeenCalledTimes(1);
  await reach(107);
  expect(keep).toHaveBeenLastCalledWith(107, false);
});
