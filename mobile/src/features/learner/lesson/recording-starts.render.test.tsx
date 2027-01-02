/** The first press on a recorded lesson plays it, from where the learner stopped, on the web as on a phone. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { type Jump, useRecording } from './RecordingVideo';

// As expo-video is on the web: only a video that is on the page plays or moves.
const mockVideo = { onPage: false, at: 0, playing: false };
jest.mock('@/lib/api/client', () => ({ API_URL: 'http://localhost' }));
jest.mock('expo-router', () => ({ router: {}, useIsFocused: () => true }));
jest.mock('expo', () => ({ useEventListener: () => undefined }));
jest.mock('expo-video', () => {
  const { useEffect, useState: useOnce } = jest.requireActual('react');
  const player = {
    play: () => {
      if (mockVideo.onPage) mockVideo.playing = true;
    },
    pause: () => {
      mockVideo.playing = false;
    },
    set currentTime(at: number) {
      if (mockVideo.onPage) mockVideo.at = at;
    },
  };
  return {
    useVideoPlayer: (_url: string, setup: (p: typeof player) => void) =>
      useOnce(() => {
        setup(player);
        return player;
      })[0],
    VideoView: () => {
      useEffect(() => {
        mockVideo.onPage = true;
        return () => {
          mockVideo.onPage = false;
        };
      }, []);
      return null;
    },
  };
});

function Lesson({ start, playNow, cardFirst = true }: { start: number; playNow?: boolean; cardFirst?: boolean }) {
  const [jump, setJump] = useState<Jump | null>(null);
  const p = useRecording({ url: '/v.mp4', total: 300, start, jump, keep: () => undefined, playNow });
  return (
    <>
      {p.started || !cardFirst ? p.view : <Text>Title card</Text>}
      <Text onPress={p.toggle}>Play</Text>
      <Text onPress={() => setJump({ to: 240, n: 1 })}>Minute 4</Text>
    </>
  );
}

beforeEach(() => Object.assign(mockVideo, { onPage: false, at: 0, playing: false }));

test('one press plays it from where the learner stopped', async () => {
  await render(<Lesson start={90} />);
  expect(mockVideo.playing).toBe(false);
  await fireEvent.press(screen.getByText('Play'));
  expect(mockVideo).toMatchObject({ playing: true, at: 90 });
});

test('a moment chosen before it starts is where it starts', async () => {
  await render(<Lesson start={0} />);
  await fireEvent.press(screen.getByText('Minute 4'));
  await fireEvent.press(screen.getByText('Play'));
  expect(mockVideo).toMatchObject({ playing: true, at: 240 });
});

test('one watched to its end starts again', async () => {
  await render(<Lesson start={300} />);
  await fireEvent.press(screen.getByText('Play'));
  expect(mockVideo).toMatchObject({ playing: true, at: 0 });
});

test('a video opened by its picture plays at once', async () => {
  await render(<Lesson start={0} playNow cardFirst={false} />);
  expect(mockVideo.playing).toBe(true);
});
