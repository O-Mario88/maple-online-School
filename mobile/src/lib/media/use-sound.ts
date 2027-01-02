/** A recording to listen to: play, pause and how far through it is. It stops when its page is left. */
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect } from 'react';

import { toast } from '@/lib/toast';

import { usePlaySession } from './playback';

export const CANNOT_PLAY = 'This recording could not be played. Try again, or open it on another device.';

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
    if (status.error) {
      toast(CANNOT_PLAY);
      // Fetched again, in case it was the connection.
      player.replace(url);
      return;
    }
    const end = seconds ?? status.duration;
    if (status.didJustFinish || (end > 0 && status.currentTime >= end)) void player.seekTo(0);
    session.begin(() => player.play());
  };
  return { player, status, playing, toggle };
}
