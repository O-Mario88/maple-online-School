/**
 * A lesson's recording played in the page with the design's own player bar: seek, play and pause, mute,
 * time, speed and captions. It starts from where the learner left off and keeps their place as they watch,
 * when they pause, seek or leave the page, and when they reach the end. Leaving the page stops it at once.
 */
import { useEventListener } from 'expo';
import { useVideoPlayer, type VideoPlayer, VideoView } from 'expo-video';
import { type ReactElement, useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import type { usePlayback } from '@/features/learner/exam/Walkthrough';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';
import { usePlaySession } from '@/lib/media/playback';

type Playback = ReturnType<typeof usePlayback>;
/** A request to move the video to a moment, in seconds; n makes a second tap on the same line count. */
export type Jump = { to: number; n: number };
type Speed = Playback['speed'];

const SPEEDS: readonly Speed[] = [1, 1.5, 2];
/** How often, while watching, the learner's place is kept. */
const KEEP_EVERY_S = 15;
/** How soon the first is kept. A browser asks the API's leave before its first save, which a closing page can't wait for. */
const FIRST_KEPT_S = 2;

/** Sets the player's own properties (the player is the video's, not React state). */
function apply(player: VideoPlayer, patch: Partial<Pick<VideoPlayer, 'currentTime' | 'muted' | 'playbackRate' | 'timeUpdateEventInterval'>>) {
  Object.assign(player, patch);
}

export interface RecordingPlayback extends Playback {
  /** Whether the learner has started it; until then the page shows the lesson's title card. */
  started: boolean;
  muted: boolean;
  toggleMute: () => void;
  /** Whether the video could not be loaded or stopped with a fault. */
  broken: boolean;
  view: ReactElement;
}

interface RecordingProps {
  url: string;
  /** Its length in seconds. */
  total: number;
  /** Where the learner left off. */
  start: number;
  /** A chapter or transcript line the learner tapped. */
  jump: Jump | null;
  /** Told the learner's place as they watch. */
  keep: (seconds: number, finished: boolean) => void;
  /** Plays at once, when the learner has just pressed play on its picture. */
  playNow?: boolean;
}

export function useRecording({ url, total, start, jump, keep, playNow = false }: RecordingProps): RecordingPlayback {
  const player = useVideoPlayer(apiLink(url, API_URL), (p) => {
    apply(p, { timeUpdateEventInterval: 1, currentTime: start });
  });
  const [pos, setPos] = useState(start);
  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState(playNow);
  const [speed, setSpeed] = useState<Speed>(1);
  const [muted, setMuted] = useState(false);
  const [failed, setFailed] = useState(false);
  const kept = useRef(start);
  const keepsAfter = useRef(FIRST_KEPT_S);
  const wasPlaying = useRef(false);
  const keeper = useRef(keep);
  const [jumped, setJumped] = useState<Jump | null>(null);
  if (jump && jump !== jumped) {
    setJumped(jump);
    setPos(Math.min(total, jump.to));
  }
  useEffect(() => {
    keeper.current = keep;
  }, [keep]);
  const keepAt = (seconds: number, finished = false) => {
    kept.current = seconds;
    keepsAfter.current = KEEP_EVERY_S;
    keeper.current(seconds, finished);
  };
  /** Keeps the place it stopped at. Only once it has played: one that never did has no place of its own. */
  const keepStop = () => {
    if (!wasPlaying.current) return;
    wasPlaying.current = false;
    const at = Math.min(total, Math.floor(player.currentTime));
    setPos(at);
    keepAt(at);
  };
  const session = usePlaySession(() => {
    player.pause();
    setRunning(false);
    keepStop();
  });
  // On the web a video plays and moves only once it is on the page, which it is after the press that starts it.
  const begin = useEffectEvent(() => {
    apply(player, { currentTime: pos >= total ? 0 : pos });
    session.begin(() => player.play());
  });
  useEffect(() => {
    if (started) begin();
  }, [started]);
  useEffect(() => {
    if (!jump) return;
    apply(player, { currentTime: jump.to });
    kept.current = jump.to;
    keeper.current(jump.to, false);
  }, [jump, player]);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    // Only while it plays: a paused or unloaded video reports a time it isn't moving through.
    if (!wasPlaying.current) return;
    const at = Math.min(total, Math.floor(currentTime));
    setPos(at);
    if (Math.abs(at - kept.current) >= keepsAfter.current) keepAt(at);
  });
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    // It started late, after the learner had stopped it or left: it is silenced again.
    if (isPlaying && !session.allowed()) {
      player.pause();
      return;
    }
    setRunning(isPlaying);
    if (isPlaying) wasPlaying.current = true;
    else keepStop();
  });
  useEventListener(player, 'statusChange', ({ status }) => {
    setFailed(status === 'error');
    if (status === 'error') setRunning(false);
  });
  useEventListener(player, 'playToEnd', () => {
    if (!session.allowed()) return;
    wasPlaying.current = false;
    setPos(total);
    keepAt(total, true);
  });

  return {
    pos,
    running,
    speed,
    started,
    muted,
    // One not started yet still shows its title card: pressing play is what finds the fault.
    broken: started && failed,
    toggle: () => {
      if (!started) {
        setStarted(true);
        return;
      }
      if (running) {
        session.stop();
        return;
      }
      if (pos >= total) apply(player, { currentTime: 0 });
      session.begin(() => player.play());
    },
    seek: (fraction: number) => {
      const at = Math.round(Math.min(1, Math.max(0, fraction)) * total);
      apply(player, { currentTime: at });
      setPos(at);
      keepAt(at);
    },
    nextSpeed: () => {
      const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
      apply(player, { playbackRate: next });
      setSpeed(next);
    },
    toggleMute: () => {
      apply(player, { muted: !muted });
      setMuted(!muted);
    },
    view: <VideoView player={player} style={styles.video} nativeControls={false} contentFit="contain" />,
  };
}

const styles = StyleSheet.create({
  video: { width: '100%', aspectRatio: 16 / 9 },
});
