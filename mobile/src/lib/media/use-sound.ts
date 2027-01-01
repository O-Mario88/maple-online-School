/** A recording to listen to: play, pause and how far through it is. It stops when its page is left. */
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect } from 'react';

import { usePlaySession } from './playback';

/** `seconds` is its length where Maple knows it; otherwise the player's own reading of it. */
export function useSound(url: string, seconds?: number) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  const session = usePlaySession(() => player.pause());
  const { playing } = status;
  useEffect(() => {
    if (playing && !session.allowed()) player.pause();
  }, [playing, player, session]);

  const toggle = () => {
    if (playing) {
      session.stop();
      return;
    }
    const end = seconds ?? status.duration;
    if (status.didJustFinish || (end > 0 && status.currentTime >= end)) void player.seekTo(0);
    session.begin(() => player.play());
  };
  return { player, status, playing, toggle };
}
