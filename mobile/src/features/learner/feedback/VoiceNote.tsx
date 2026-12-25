/** The teacher's voice note: play, pause, jump to a moment and change the speed. */
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { clockText } from '@/features/learner/work/workspace';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';
import { waveform } from '@/lib/feedback';

import type { MarkedPageData } from './marked';

const BARS = waveform(58);
const BAR_HEIGHT = 26;
const SPEEDS = [1, 1.5, 2] as const;

export function VoiceNote({ voice, teacher }: { voice: NonNullable<MarkedPageData['voice']>; teacher: string }) {
  const player = useAudioPlayer(apiLink(voice.url, API_URL));
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [width, setWidth] = useState(1);
  const through = Math.min(1, status.currentTime / voice.seconds);
  const begun = status.currentTime > 0;

  const press = () => {
    if (status.playing) {
      player.pause();
      return;
    }
    if (status.didJustFinish || status.currentTime >= voice.seconds) void player.seekTo(0);
    player.play();
  };
  const faster = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    player.setPlaybackRate(next);
    setSpeed(next);
  };

  return (
    <View style={styles.box}>
      <Pressable style={styles.play} onPress={press} accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause the voice note' : `Play ${teacher}’s voice note`}>
        <Icon name={status.playing ? 'pause' : 'playFill'} size={16} color={Maple.white} />
      </Pressable>
      <Pressable
        style={styles.wave}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onPress={(e: GestureResponderEvent) => void player.seekTo(Math.min(1, Math.max(0, e.nativeEvent.locationX / width)) * voice.seconds)}
        accessibilityRole="adjustable"
        accessibilityLabel="Voice note position"
        accessibilityValue={{ min: 0, max: voice.seconds, now: Math.round(status.currentTime), text: clockText(status.currentTime) }}>
        {BARS.map((b, i) => (
          <View key={i} pointerEvents="none" style={[styles.bar, { height: b * BAR_HEIGHT }, begun && i / BARS.length > through && styles.barAhead]} />
        ))}
      </Pressable>
      <Text style={styles.time}>{clockText(begun ? status.currentTime : voice.seconds)}</Text>
      <Pressable style={styles.speed} onPress={faster} accessibilityRole="button" accessibilityLabel={`Speed ${speed} times`} hitSlop={6}>
        <Text style={styles.speedText}>{`${speed}×`}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: Space.md, width: '100%', maxWidth: 440, minHeight: 48, paddingHorizontal: Space.sm, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle },
  play: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Maple.blue },
  wave: { flex: 1, minWidth: 0, height: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', overflow: 'hidden' },
  bar: { width: 2, borderRadius: Radii.pill, backgroundColor: Maple.blue },
  barAhead: { backgroundColor: Maple.blueLine },
  time: { ...TypeScale.meta, color: Maple.body, fontVariant: ['tabular-nums'] },
  speed: { minWidth: 34, alignItems: 'center', paddingHorizontal: Space.xs, paddingVertical: 2, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  speedText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
});
