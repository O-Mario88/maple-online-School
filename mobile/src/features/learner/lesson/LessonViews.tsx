/**
 * The lesson page's design: the video, the title, the video quality, chapters, a transcript and a quick
 * check. Each part shows only when the page has it; a real build plays the lesson's recording or joins its
 * live class, and a sample build plays a simulated video.
 */
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import type { IconName } from '@/lib/icons';
import { Banner, Card, Chip, ChipRow, Grid, Row } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Radius, Spacing, type Theme, Type } from '@/constants/theme';
import { PlayerControls, usePlayback } from '@/features/learner/exam/Walkthrough';
import { lengthSeconds } from '@/features/shared/VideoSheet';
import { useStyles } from '@/hooks/use-styles';
import { lessonWhen } from '@/lib/lessons/lessons';
import { useOpenLiveRoom } from '@/lib/lessons/queries';
import { toast } from '@/lib/toast';

import type { LessonCheck, LessonMoment, LessonPage, LessonPlay } from './lesson-data';

/** A request to move the player to a moment; n makes a second tap on the same line count. */
type Jump = { to: number; n: number };

const SECONDS_PER_MINUTE = 60;
const PLAY_ICON = 28;

async function openRecording(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    toast('Could not open the recording on this device.');
  }
}

/** The sample's video with working play, seek, speed and captions (simulated playback). */
function SamplePlayer({ title, seconds, quality, at }: { title: string; seconds: number; quality: string; at: Jump | null }) {
  const { styles } = useStyles(makeStyles);
  const p = usePlayback(seconds);
  const [muted, setMuted] = useState(false);
  const [cc, setCc] = useState(true);
  const [seen, setSeen] = useState<Jump | null>(null);
  if (at && at !== seen) {
    setSeen(at);
    p.seek(at.to / seconds);
  }
  return (
    <View style={styles.player}>
      <VideoFace icon={p.running ? null : 'playFill'} caption={`${quality} · uses about 6 MB`} label={p.running ? 'Pause' : `Play ${title}`} onPress={p.toggle} />
      <PlayerControls total={seconds} p={p} muted={muted} onMute={() => setMuted(!muted)} cc={cc} onCc={() => setCc(!cc)} />
    </View>
  );
}

/** The video's face on the dark screen: a round button, what it does, and a line under it. */
function VideoFace({ icon, heading, caption, label, onPress, disabled }: { icon: IconName | null; heading?: string; caption: string; label: string; onPress?: () => void; disabled?: boolean }) {
  const { styles } = useStyles(makeStyles);
  return (
    <Pressable style={styles.video} onPress={onPress} disabled={disabled || !onPress} accessibilityRole="button" accessibilityLabel={label}>
      {icon ? (
        <View style={[styles.disc, !onPress && styles.discQuiet]}>
          <Icon name={icon} size={PLAY_ICON} color={onPress ? Maple.navy : Maple.onBlueMuted} />
        </View>
      ) : null}
      {heading ? <Text style={styles.videoHeading}>{heading}</Text> : null}
      <Text style={styles.playerText}>{caption}</Text>
    </Pressable>
  );
}

/** A real lesson's video: its recording opens, or its live class is joined, or it says none is there yet. */
function LessonVideo({ title, play }: { title: string; play: Exclude<LessonPlay, { kind: 'sample' }> }) {
  const { styles } = useStyles(makeStyles);
  const room = useOpenLiveRoom();
  const minutes = play.kind === 'recording' ? Math.max(1, Math.round(play.seconds / SECONDS_PER_MINUTE)) : 0;
  const face =
    play.kind === 'recording'
      ? { icon: 'playFill' as const, heading: 'Play the recording', caption: `${minutes} min · opens in your browser`, label: `Play the recording of ${title}, ${minutes} minutes`, onPress: () => void openRecording(play.url) }
      : play.kind === 'live'
        ? { icon: 'live' as const, heading: 'Join the live class', caption: lessonWhen(play.start), label: `Join the live class for ${title}, ${lessonWhen(play.start)}`, onPress: () => void room.open(play.sessionId) }
        : { icon: 'playFill' as const, heading: 'No recording yet', caption: 'It appears here once your teacher adds it', label: `${title} has no recording yet` };
  return (
    <View style={styles.player}>
      <VideoFace {...face} disabled={room.busy} />
    </View>
  );
}

function QuickCheck({ check }: { check: LessonCheck }) {
  const [answer, setAnswer] = useState<number | null>(null);
  return (
    <Card title="Quick check" subtitle={check.question} icon="clipboard">
      <ChipRow>
        {check.options.map((opt, i) => (
          <Chip key={opt} label={opt} selected={answer === i} onPress={() => setAnswer(i)} />
        ))}
      </ChipRow>
      {answer == null ? null : answer === check.answer ? (
        <Banner tone="good" title="Correct" body={check.right} />
      ) : (
        <Banner tone="warning" title="Not quite" body={check.wrong} />
      )}
    </Card>
  );
}

function Moments({ chapters, transcript, onJump }: { chapters: readonly LessonMoment[]; transcript: readonly LessonMoment[]; onJump: (at: string) => void }) {
  const { styles } = useStyles(makeStyles);
  if (chapters.length === 0 && transcript.length === 0) return null;
  return (
    <Grid min={320}>
      {chapters.length > 0 ? (
        <Card title="Chapters" subtitle="Parts of the recording" icon="list">
          {chapters.map((c, i) => (
            <Row key={c.at} icon="play" title={c.text} detail={`Part ${i + 1} · ${c.at}`} onPress={() => onJump(c.at)} />
          ))}
        </Card>
      ) : null}
      {transcript.length > 0 ? (
        <Card title="Transcript" subtitle="Tap a line to jump there" icon="book">
          {transcript.map((t) => (
            <Pressable key={t.at} style={styles.line} onPress={() => onJump(t.at)} accessibilityRole="button" accessibilityLabel={`Jump to ${t.at}`}>
              <Text style={styles.at}>{t.at}</Text>
              <Text style={styles.lineText}>{t.text}</Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
    </Grid>
  );
}

/** The lesson page's body, under the screen's own header. */
export function LessonBody({ page }: { page: LessonPage }) {
  const { styles } = useStyles(makeStyles);
  const [quality, setQuality] = useState(page.qualities[1] ?? page.qualities[0] ?? '');
  const [jump, setJump] = useState<Jump | null>(null);
  const { play } = page;
  return (
    <>
      {play.kind === 'sample' ? <SamplePlayer title={page.title} seconds={play.seconds} quality={quality} at={jump} /> : <LessonVideo title={page.title} play={play} />}
      <Text style={styles.title}>{page.title}</Text>
      {page.detail ? <Text style={styles.detail}>{page.detail}</Text> : null}
      {page.qualities.length > 0 ? (
        <ChipRow>
          {page.qualities.map((q) => (
            <Chip key={q} label={q} selected={q === quality} onPress={() => setQuality(q)} />
          ))}
        </ChipRow>
      ) : null}
      <Moments chapters={page.chapters} transcript={page.transcript} onJump={(at) => setJump({ to: lengthSeconds(at), n: Date.now() })} />
      {page.check ? <QuickCheck check={page.check} /> : null}
    </>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    player: { borderRadius: Radius.lg, backgroundColor: Maple.navyDeep, overflow: 'hidden' },
    video: { aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center', gap: Spacing.two, padding: Spacing.four },
    disc: { width: Spacing.six, height: Spacing.six, borderRadius: Radius.pill, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.one },
    discQuiet: { backgroundColor: Maple.onBlueTint },
    videoHeading: { ...Type.bodyStrong, color: Maple.surface, textAlign: 'center' },
    playerText: { ...Type.caption, color: Maple.onBlueMuted, textAlign: 'center' },
    title: { ...Type.title, color: t.text },
    detail: { ...Type.small, color: t.textSecondary },
    line: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.two },
    at: { ...Type.caption, color: t.accentText, width: 44 },
    lineText: { ...Type.small, color: t.text, flex: 1 },
  });
}
