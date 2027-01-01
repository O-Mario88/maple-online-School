/** The teacher's video walkthrough: its picture on the overview, and the player with its chapters and words. */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { PlayerControls } from '@/features/learner/exam/Walkthrough';
import { type Jump, useRecording } from '@/features/learner/lesson/RecordingVideo';
import { card } from '@/features/learner/work/work-style';
import { clockText } from '@/features/learner/work/workspace';
import { chapterAt } from '@/lib/feedback';

import type { MarkedPageData } from './marked';

type Video = NonNullable<MarkedPageData['video']>;

/** The picture's own dark circle and corner patch sit under the play mark and the length (their share of its width). */
const FRAME_RATIO = 316 / 148;
/** Nothing remembers how far a walkthrough was watched. */
const keepNothing = () => undefined;

function Frame({ video }: { video: Video }) {
  return (
    <>
      {video.frame ? <Image decorative source={video.frame} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      <View style={styles.playMark}>
        <Icon name="playFill" size={24} color={Maple.white} />
      </View>
      <View style={styles.length}>
        <Text style={styles.lengthText}>{clockText(video.seconds)}</Text>
      </View>
    </>
  );
}

/** On the overview. Pressing it opens the player, playing. */
export function VideoCard({ video, onPlay, phone }: { video: Video; onPlay: () => void; phone: boolean }) {
  return (
    <View style={[styles.card, phone && styles.cardPhone]}>
      <Pressable style={[styles.frame, phone && styles.framePhone]} onPress={onPlay} accessibilityRole="button" accessibilityLabel={`Play the video walkthrough, ${clockText(video.seconds)}`}>
        <Frame video={video} />
      </Pressable>
      <View style={styles.words}>
        <Text style={styles.title}>{video.title}</Text>
        <Text style={styles.text}>{video.text}</Text>
      </View>
    </View>
  );
}

export function VideoPlayer({ video, playNow, wide }: { video: Video; playNow: boolean; wide: boolean }) {
  const [jump, setJump] = useState<Jump | null>(null);
  const [captions, setCaptions] = useState(true);
  const p = useRecording({ url: video.url, total: video.seconds, start: 0, jump, keep: keepNothing, playNow });
  const go = (to: number) => setJump((j) => ({ to, n: (j?.n ?? 0) + 1 }));
  const line = video.transcript.length > 0 ? chapterAt(video.transcript, p.pos) : -1;
  const chapter = video.chapters.length > 0 ? chapterAt(video.chapters, p.pos) : -1;
  return (
    <View style={[styles.player, wide && styles.playerWide]}>
      <View style={wide ? styles.screen : undefined}>
        <View style={styles.screenCard}>
          <Pressable onPress={p.toggle} accessibilityRole="button" accessibilityLabel={p.running ? 'Pause the walkthrough' : 'Play the walkthrough'}>
            {p.view}
            {p.started ? null : (
              <View style={StyleSheet.absoluteFill}>
                <Frame video={video} />
              </View>
            )}
            {captions && p.started && line >= 0 ? <Text style={styles.caption}>{video.transcript[line].text}</Text> : null}
          </Pressable>
          <PlayerControls total={video.seconds} p={p} muted={p.muted} onMute={p.toggleMute} cc={captions} onCc={() => setCaptions((c) => !c)} />
        </View>
        <Text style={[styles.title, styles.under]}>{video.title}</Text>
        <Text style={styles.text}>{video.text}</Text>
      </View>
      <View style={wide ? styles.aside : styles.below}>
        {video.chapters.length > 0 ? (
          <View style={card.card}>
            <Text style={card.title} accessibilityRole="header">
              Chapters
            </Text>
            {video.chapters.map((c, i) => (
              <Pressable key={c.at} style={[styles.chapter, i === chapter && styles.chapterOn]} onPress={() => go(c.at)} accessibilityRole="button" accessibilityLabel={`${c.title}, from ${clockText(c.at)}`} accessibilityState={{ selected: i === chapter }}>
                <Text style={styles.at}>{clockText(c.at)}</Text>
                <Text style={[card.text, card.grow]}>{c.title}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {video.transcript.length > 0 ? (
          <View style={card.card}>
            <Text style={card.title} accessibilityRole="header">
              Transcript
            </Text>
            <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.transcript} nestedScrollEnabled>
              {video.transcript.map((t, i) => (
                <Pressable key={t.at} style={[styles.chapter, i === line && styles.chapterOn]} onPress={() => go(t.at)} accessibilityRole="button" accessibilityLabel={`From ${clockText(t.at)}: ${t.text}`}>
                  <Text style={styles.at}>{clockText(t.at)}</Text>
                  <Text style={[card.text, card.grow]}>{t.text}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: Space.lg, padding: Space.xs, paddingLeft: Space.sm, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.sm, padding: Space.sm },
  frame: { width: 200, aspectRatio: FRAME_RATIO, borderRadius: Radii.controlLarge, overflow: 'hidden', backgroundColor: Maple.navy },
  framePhone: { width: '100%' },
  playMark: { position: 'absolute', left: '39.5%', top: '28%', width: '21%', height: '44%', alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Overlay.blackA60 },
  length: { position: 'absolute', right: '3%', bottom: '6%', minWidth: '18%', alignItems: 'center', paddingHorizontal: Space.xxs, paddingVertical: 2, borderRadius: Radii.control, backgroundColor: Overlay.blackA75 },
  lengthText: { ...TypeScale.meta, fontWeight: '600', color: Maple.white },
  words: { flex: 1, minWidth: 0, gap: Space.xxs },
  title: { ...TypeScale.lead, fontWeight: '700', color: Maple.navy },
  text: { ...TypeScale.meta, color: Maple.body },
  player: { gap: Space.md },
  playerWide: { flexDirection: 'row', alignItems: 'flex-start' },
  screen: { flex: 3, minWidth: 0 },
  screenCard: { borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Maple.navy },
  caption: { ...TypeScale.label, position: 'absolute', left: Space.xl, right: Space.xl, bottom: Space.sm, padding: Space.xxs, textAlign: 'center', borderRadius: Radii.control, overflow: 'hidden', backgroundColor: Overlay.blackA70, color: Maple.white },
  under: { marginTop: Space.sm },
  aside: { flex: 2, minWidth: 0, gap: Space.sm },
  below: { gap: Space.sm },
  chapter: { flexDirection: 'row', gap: Space.sm, paddingHorizontal: Space.xs, paddingVertical: Space.xs, borderRadius: Radii.control },
  chapterOn: { backgroundColor: Maple.blueSelected },
  at: { ...TypeScale.meta, width: 34, fontWeight: '600', color: Maple.blue, fontVariant: ['tabular-nums'] },
  transcript: { maxHeight: 300 },
});
