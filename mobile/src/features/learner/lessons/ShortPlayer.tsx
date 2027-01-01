/** One Maple Short in a small box over the page, with the lesson player's own bar. Closing it stops it. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { PlayerControls } from '@/features/learner/exam/Walkthrough';
import { useRecording } from '@/features/learner/lesson/RecordingVideo';

import type { ShortItem } from './shorts';

function Playing({ url, seconds, onRetry }: { url: string; seconds: number; onRetry: () => void }) {
  // Watching a Short is not watching a lesson: its place is not kept.
  const p = useRecording({ url, total: seconds, start: 0, jump: null, playNow: true, keep: () => undefined });
  if (p.broken) {
    return (
      <View style={s.note} role="alert">
        <Text style={s.noteText}>This Short can’t be played now. Check your connection and try again.</Text>
        <Button label="Try again" variant="secondary" compact onPress={onRetry} />
      </View>
    );
  }
  return (
    <View style={s.player}>
      {p.view}
      <PlayerControls total={seconds} p={p} muted={p.muted} onMute={p.toggleMute} />
    </View>
  );
}

export function ShortPlayer({ short, onClose }: { short: ShortItem; onClose: () => void }) {
  const [tries, setTries] = useState(0);
  return (
    <Sheet visible title={short.title} onClose={onClose}>
      {short.video_url ? (
        <Playing key={tries} url={short.video_url} seconds={short.seconds} onRetry={() => setTries(tries + 1)} />
      ) : (
        <View style={s.note}>
          <Text style={s.noteText}>This Short has no video to play yet. You can save it to your flashcards, or open its full subject.</Text>
        </View>
      )}
      <Text style={s.meta}>{`${short.subject} · ${short.teacher}`}</Text>
    </Sheet>
  );
}

const s = StyleSheet.create({
  player: { overflow: 'hidden', borderRadius: Radii.tile, backgroundColor: Palette.teal950c },
  note: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  noteText: { ...TypeScale.body, color: Maple.body, textAlign: 'center' },
  meta: { ...TypeScale.meta, color: Maple.secondary },
});
