/**
 * A Short playing in its own tall frame: it starts by itself when it comes on screen, loops, and stops when it leaves.
 * A press pauses it and plays it on. One filmed sideways keeps its whole picture inside the tall frame.
 */
import { useEventListener } from 'expo';
import { useVideoPlayer, type VideoPlayer, VideoView } from 'expo-video';
import { useEffect, useEffectEvent, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui';
import { Maple, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';
import { usePlaySession } from '@/lib/media/playback';

/** How often the line under the Short moves. */
const TICK_S = 0.25;
/** A browser refuses sound until the page has been pressed: a Short still silent after this long starts muted instead. */
const SOUND_REFUSED_MS = 1200;

/** Sets the player's own properties (the player is the video's, not React state). */
function apply(player: VideoPlayer, patch: Partial<Pick<VideoPlayer, 'loop' | 'muted' | 'timeUpdateEventInterval'>>) {
  Object.assign(player, patch);
}

interface ShortVideoProps {
  url: string;
  title: string;
  seconds: number;
  muted: boolean;
  /** Told when the browser only let it start without sound. */
  onMuted: () => void;
  onRetry: () => void;
}

export function ShortVideo({ url, title, seconds, muted, onMuted, onRetry }: ShortVideoProps) {
  const player = useVideoPlayer(apiLink(url, API_URL), (p) => apply(p, { loop: true, timeUpdateEventInterval: TICK_S }));
  const [running, setRunning] = useState(false);
  // Until it has played, a still frame is a Short that is loading, not one the learner paused.
  const [begun, setBegun] = useState(false);
  const [broken, setBroken] = useState(false);
  const [part, setPart] = useState(0);
  const session = usePlaySession(() => {
    player.pause();
    setRunning(false);
  });
  const play = () => session.begin(() => player.play());

  useEffect(() => apply(player, { muted }), [player, muted]);
  const start = useEffectEvent(play);
  const startQuietly = useEffectEvent(() => {
    if (running || !session.allowed() || muted) return;
    onMuted();
    apply(player, { muted: true });
    play();
  });
  useEffect(() => {
    start();
    if (Platform.OS !== 'web') return undefined;
    const later = setTimeout(startQuietly, SOUND_REFUSED_MS);
    return () => clearTimeout(later);
  }, []);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => setPart(Math.min(1, currentTime / Math.max(1, player.duration || seconds))));
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    // It started late, after the learner had left it: it is silenced again.
    if (isPlaying && !session.allowed()) {
      player.pause();
      return;
    }
    setRunning(isPlaying);
    if (isPlaying) setBegun(true);
  });
  useEventListener(player, 'statusChange', ({ status }) => setBroken(status === 'error'));

  if (broken) {
    return (
      <View style={[StyleSheet.absoluteFill, s.note]} role="alert">
        <Text style={s.noteText}>This Short can’t be played now. Check your connection and try again.</Text>
        <Button label="Try again" variant="secondary" compact onPress={onRetry} />
      </View>
    );
  }
  const paused = begun && !running;
  return (
    <>
      {/* Sized outright: a browser's video keeps its own size where only its edges are given. */}
      <VideoView player={player} style={s.video} nativeControls={false} contentFit="contain" />
      <Pressable style={[StyleSheet.absoluteFill, s.press]} onPress={() => (running ? session.stop() : play())} accessibilityRole="button" accessibilityLabel={`${running ? 'Pause' : 'Play'} ${title}`}>
        {paused ? (
          <View style={s.play}>
            <Icon name="playFill" size={30} color={Maple.white} />
          </View>
        ) : null}
      </Pressable>
      <View style={s.track} pointerEvents="none">
        <View style={[s.fill, { width: `${part * 100}%` }]} />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  video: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  press: { alignItems: 'center', justifyContent: 'center' },
  play: { width: 68, height: 68, alignItems: 'center', justifyContent: 'center', borderRadius: 34, backgroundColor: Overlay.blackA55 },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 2, height: 3, backgroundColor: Overlay.whiteA30 },
  fill: { height: 3, backgroundColor: Maple.white },
  note: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  noteText: { ...TypeScale.body, color: Maple.white, textAlign: 'center' },
});
