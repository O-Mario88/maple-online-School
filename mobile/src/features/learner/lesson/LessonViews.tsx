/**
 * The lesson page's design: back link and breadcrumb, the title with its subject icon, what kind of lesson
 * it is, its length, level and topic, Save and Share, the video, the Lesson Details / Chapters / Transcript
 * / Notes tabs, and beside them (below on phones) Your Progress, Continue Learning and the Quick Check.
 * Every part shows only when the page has it: a real build plays the lesson's recording in the page (keeping
 * the learner's place) or joins its live class, and a sample build plays a simulated video.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Share, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tabs, Tap, Type, useShell } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PlayerControls, usePlayback } from '@/features/learner/exam/Walkthrough';
import { lengthSeconds } from '@/features/shared/VideoSheet';
import type { IconName } from '@/lib/icons';
import { lessonWhen } from '@/lib/lessons/lessons';
import { useOpenLiveRoom } from '@/lib/lessons/queries';
import { stopPlayback } from '@/lib/media/playback';
import { toast } from '@/lib/toast';

import type { ClassPanels } from './ClassQuestions';
import { clock, type LessonInCourse, type LessonPage, type LessonPlay } from './lesson-data';
import { About, Continue, Exercises, Facts, InCourse, Moments, Notes, Panel, Progress, QuickCheck } from './LessonParts';
import { type Jump, useRecording } from './RecordingVideo';
import { WatchPrompts } from './WatchPrompts';

type LessonTab = 'details' | 'chapters' | 'transcript' | 'notes';

const SIDE_WIDTH = 360;
const TILE = 64;
const PLAY_DISC = 72;
const FAULT_WIDTH = 420;
const GOLD_RULE = { width: 120, height: 4 } as const;

/** Shares the lesson: the phone's share sheet, or on the web the browser's (else its link is copied). */
async function shareLesson(title: string) {
  const here = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : '';
  try {
    await Share.share({ message: here ? `${title} on Maple: ${here}` : `${title} on Maple` });
  } catch {
    if (!here || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(here);
      toast('Link copied.');
    } catch {
      toast('Could not share this lesson from this browser.');
    }
  }
}

/**
 * The course page the lesson is in (the one still open under it, or else in the lesson's place), or, where it is in
 * none, wherever the learner came from. What is playing stops first.
 */
function goBack(course: LessonInCourse | undefined) {
  stopPlayback();
  if (course) {
    router.dismissTo(course.href);
    return;
  }
  if (router.canGoBack()) router.back();
  else router.replace('/learn/lessons');
}

function Crumbs({ page, withTitle }: { page: LessonPage; withTitle: boolean }) {
  const trail = [page.subject, page.strand, page.topic].filter((x): x is string => Boolean(x));
  if (trail.length === 0) return null;
  const parts = withTitle ? [...trail, page.title] : trail;
  return (
    <View style={styles.crumbs} accessible accessibilityLabel={`In ${parts.join(', ')}`}>
      {parts.map((p, i) => (
        <View key={`${i}-${p}`} style={styles.crumb}>
          {i > 0 ? <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} /> : null}
          <Type role="meta" tone={withTitle && i === parts.length - 1 ? 'default' : 'muted'}>
            {p}
          </Type>
        </View>
      ))}
    </View>
  );
}

function Meta({ icon, children }: { icon: IconName; children: string }) {
  return (
    <View style={styles.meta}>
      <Icon name={icon} size={IconSize.standard} color={Maple.secondary} />
      <Type role="label">{children}</Type>
    </View>
  );
}

const KIND: Readonly<Record<LessonPlay['kind'], string | null>> = { recording: 'Video Lesson', sample: 'Video Lesson', live: 'Live class', link: 'Video Lesson', none: null };

function MetaRow({ page }: { page: LessonPage }) {
  const kind = KIND[page.play.kind];
  return (
    <View style={styles.metaRow}>
      {kind ? <Meta icon="play">{kind}</Meta> : null}
      {page.length ? <Meta icon="clock">{`${page.length} min`}</Meta> : null}
      {page.level ? (
        <View style={styles.meta}>
          <Icon name="chart" size={IconSize.standard} color={Maple.blue} />
          <View style={styles.level}>
            <Type role="label">{page.level}</Type>
          </View>
        </View>
      ) : null}
      {page.topic ? <Meta icon="layers">{`Part of: ${page.topic}`}</Meta> : null}
    </View>
  );
}

function Actions({ page }: { page: LessonPage }) {
  const [saved, setSaved] = useState(page.saved ?? false);
  const toggle = () => {
    const on = !saved;
    setSaved(on);
    page.actions?.save(on).catch(() => {
      setSaved(!on);
      toast("Couldn't save that. Please try again.");
    });
  };
  return (
    <View style={styles.actions}>
      {page.saveable ? <Button label={saved ? 'Saved' : 'Save'} icon={saved ? 'bookmarkOn' : 'bookmark'} variant="secondary" compact onPress={toggle} /> : null}
      <Button label="Share" icon="share" variant="secondary" compact onPress={() => shareLesson(page.title)} />
    </View>
  );
}

/** Back, breadcrumb, the title, what kind of lesson it is, and Save and Share. */
function LessonHead({ page, wide }: { page: LessonPage; wide: boolean }) {
  return (
    <View style={styles.head}>
      <View style={styles.topLine}>
        <Tap onPress={() => goBack(page.course)} role="link" style={styles.back} hoverStyle={styles.backHover}>
          <Icon name="chevronLeft" size={IconSize.inline} color={Maple.navy} />
          <Type role="label">{page.course ? 'Back to Course' : 'Back to Videos'}</Type>
        </Tap>
        {wide ? <Crumbs page={page} withTitle /> : null}
      </View>
      {wide ? null : <Crumbs page={page} withTitle={false} />}
      <View style={styles.titleRow}>
        <View style={styles.tile}>
          <Icon name={page.icon} size={IconSize.feature} color={Maple.navy} />
        </View>
        <View style={styles.flex}>
          <Type role={wide ? 'displayTitle' : 'displayTitlePhone'} pageTitle>
            {page.title}
          </Type>
          {page.summary ? <Type role="bodySecondary">{page.summary}</Type> : null}
        </View>
        {wide ? <Actions page={page} /> : null}
      </View>
      <MetaRow page={page} />
      {wide ? null : <Actions page={page} />}
    </View>
  );
}

interface Face {
  icon: IconName;
  /** Shown under the title; the card is then read by its title and caption. */
  caption?: string;
  /** The name of a card with no caption. */
  label?: string;
  onPress?: () => void;
}

/** What the video does in a real build without a recording: join the live class, or nothing yet. */
function realFace(play: Exclude<LessonPlay, { kind: 'sample' | 'recording' }>, join: (id: number) => void): Face {
  if (play.kind === 'live') {
    const when = lessonWhen(play.start);
    return { icon: 'live', caption: `Join the live class · ${when}`, onPress: () => join(play.sessionId) };
  }
  if (play.kind === 'link') {
    return { icon: 'playFill', caption: 'Watch the video on YouTube', onPress: () => void Linking.openURL(play.url).catch(() => toast("Couldn't open the video.")) };
  }
  return { icon: 'playFill', caption: play.caption ?? 'No recording yet · it appears here once your teacher adds it' };
}

/**
 * The video's title card: the lesson's title and a gold rule on the left, the play button in the middle (on phones, beside the title).
 * It is read by the title and caption it shows (WCAG 2.5.3), or by its label when it has no caption.
 */
function Poster({ title, face, wide, disabled = false }: { title: string; face: Face; wide: boolean; disabled?: boolean }) {
  const live = Boolean(face.onPress);
  return (
    <Tap onPress={face.onPress ?? (() => undefined)} label={face.label} disabled={disabled || !live} style={styles.poster}>
      <View style={styles.posterText}>
        <Type role={wide ? 'displayTitle' : 'displayCard'} tone="onDark" lines={3}>
          {title}
        </Type>
        <View style={styles.goldRule} />
        {face.caption ? (
          <Type role="meta" tone="onDark" lines={2}>
            {face.caption}
          </Type>
        ) : null}
      </View>
      <View style={[styles.disc, !live && styles.discQuiet]}>
        <Icon name={face.icon} size={IconSize.feature} color={live ? Maple.navy : Maple.onBlueMuted} />
      </View>
      {wide ? <View style={styles.posterSpace} /> : null}
    </Tap>
  );
}

/** The sample's video with working play, seek, speed and captions (simulated playback). */
function SampleVideo({ title, seconds, at, wide }: { title: string; seconds: number; at: Jump | null; wide: boolean }) {
  const p = usePlayback(seconds);
  const [muted, setMuted] = useState(false);
  const [cc, setCc] = useState(true);
  const [seen, setSeen] = useState<Jump | null>(null);
  if (at && at !== seen) {
    setSeen(at);
    p.seek(at.to / seconds);
  }
  const face: Face = { icon: p.running ? 'pause' : 'playFill', label: p.running ? 'Pause' : `Play ${title}`, onPress: p.toggle };
  return (
    <View style={styles.player}>
      <Poster title={title} face={face} wide={wide} />
      <PlayerControls total={seconds} p={p} muted={muted} onMute={() => setMuted(!muted)} cc={cc} onCc={() => setCc(!cc)} />
    </View>
  );
}

/** In the video's place when it can't be played: try it again from the same place, or tell the teacher. */
function VideoFault({ at, wide, onRetry, tell }: { at: number; wide: boolean; onRetry: () => void; tell?: (seconds: number) => Promise<void> }) {
  const [told, setTold] = useState(false);
  const onTell = async () => {
    try {
      await tell?.(at);
      setTold(true);
      toast('Your teacher has been told.');
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't tell your teacher. Please try again.");
    }
  };
  return (
    <View style={[styles.fault, wide && styles.faultWide]} role="alert">
      <Type role="sectionTitle" tone="onDark">
        This video can’t be played now
      </Type>
      <Text style={styles.faultText}>
        {`Check your connection and try again. If it still won’t play, tell your teacher.${at > 0 ? ` Your place is kept at ${clock(at)}.` : ''}`}
      </Text>
      <View style={styles.faultButtons}>
        <Button label="Try again" variant="secondary" compact onPress={onRetry} />
        {tell ? <Button label={told ? 'Your teacher knows' : 'Tell my teacher'} variant="inverse" compact disabled={told} onPress={onTell} /> : null}
      </View>
    </View>
  );
}

/** The lesson's recording, begun again from the same place each time the learner retries one that failed. */
function RecordingLesson({ play, ...rest }: RecordingLessonProps) {
  const [again, setAgain] = useState({ tries: 0, start: play.start });
  const renew = rest.page.actions?.renew;
  const onRetry = (at: number) => (renew ? renew() : setAgain((was) => ({ tries: was.tries + 1, start: at })));
  return <RecordingPlayer key={again.tries} {...rest} play={{ ...play, start: again.start }} playNow={again.tries > 0} onRetry={onRetry} />;
}

interface RecordingLessonProps {
  page: LessonPage;
  play: Extract<LessonPlay, { kind: 'recording' }>;
  at: Jump | null;
  wide: boolean;
}

/** The recording played in the page: its title card until the learner starts it, then the video. */
function RecordingPlayer({ page, play, at, wide, playNow, onRetry }: RecordingLessonProps & { playNow: boolean; onRetry: (at: number) => void }) {
  // A place chosen before a retry is already where it starts.
  const [old] = useState(playNow ? at : null);
  const p = useRecording({ url: play.url, total: play.seconds, start: play.start, jump: at === old ? null : at, playNow, keep: (s, finished) => page.actions?.place(s, finished) });
  const [cc, setCc] = useState(true);
  const face: Face = { icon: p.running ? 'pause' : 'playFill', label: p.running ? 'Pause' : `Play ${page.title}`, onPress: p.toggle };
  const pause = () => {
    if (p.running) p.toggle();
  };
  return (
    <>
      <View style={styles.player}>
        {p.broken ? (
          <VideoFault at={p.pos} wide={wide} onRetry={() => onRetry(p.pos)} tell={page.actions?.tellFault} />
        ) : (
          <>
            {p.started ? p.view : <Poster title={page.title} face={face} wide={wide} />}
            <PlayerControls total={play.seconds} p={p} muted={p.muted} onMute={p.toggleMute} cc={cc} onCc={() => setCc(!cc)} />
          </>
        )}
      </View>
      {page.prompts && page.actions ? <WatchPrompts prompts={page.prompts} pos={p.pos} onWrite={pause} answer={page.actions.answer} /> : null}
    </>
  );
}

function LessonVideo({ page, at, wide }: { page: LessonPage; at: Jump | null; wide: boolean }) {
  const room = useOpenLiveRoom();
  const { play } = page;
  if (play.kind === 'sample') return <SampleVideo title={page.title} seconds={play.seconds} at={at} wide={wide} />;
  if (play.kind === 'recording') return <RecordingLesson page={page} play={play} at={at} wide={wide} />;
  return (
    <View style={styles.player}>
      <Poster title={page.title} face={realFace(play, (id) => void room.open(id))} wide={wide} disabled={room.busy} />
    </View>
  );
}

function tabsFor(page: LessonPage) {
  return [
    { key: 'details' as const, label: 'Lesson Details', icon: 'book' as const },
    ...(page.chapters.length > 0 ? [{ key: 'chapters' as const, label: 'Chapters', icon: 'list' as const }] : []),
    ...(page.transcript.length > 0 ? [{ key: 'transcript' as const, label: 'Transcript', icon: 'transcript' as const }] : []),
    ...(page.notes.length > 0 ? [{ key: 'notes' as const, label: 'Notes', icon: 'notes' as const }] : []),
  ];
}

/** About this lesson beside Lesson Details on desktop; one after the other on phones. */
function Details({ page, wide }: { page: LessonPage; wide: boolean }) {
  const hasAbout = Boolean(page.summary) || page.objectives.length > 0;
  const about = <About summary={page.summary} objectives={page.objectives} />;
  if (wide) {
    return (
      <Panel>
        <View style={styles.detailsRow}>
          {about}
          <View style={hasAbout ? styles.factsSide : styles.flex}>
            <Facts facts={page.facts} />
          </View>
        </View>
      </Panel>
    );
  }
  return (
    <>
      {hasAbout ? <Panel>{about}</Panel> : null}
      <Facts facts={page.facts} />
    </>
  );
}

/** The whole lesson page under the app's top bar. */
export function LessonBody({ page, asked }: { page: LessonPage; asked?: ClassPanels }) {
  const { wide } = useShell();
  const [tab, setTab] = useState<LessonTab>('details');
  const [jump, setJump] = useState<Jump | null>(null);
  const tabs = tabsFor(page);
  const shown = tabs.some((t) => t.key === tab) ? tab : 'details';
  const onJump = (at: string) => setJump({ to: lengthSeconds(at), n: Date.now() });
  const onTab = (next: LessonTab) => {
    setTab(next);
    if (next === 'notes') page.actions?.readNotes();
  };

  const main = (
    <>
      <LessonHead page={page} wide={wide} />
      {asked?.now}
      <LessonVideo page={page} at={jump} wide={wide} />
      {asked?.before}
      {page.exercises && page.exercises.length > 0 ? <Exercises items={page.exercises} /> : null}
      {tabs.length > 1 ? <Tabs items={tabs} active={shown} onChange={onTab} scroll={!wide} label="Lesson sections" /> : null}
      {!wide && shown === 'details' && page.progress.length > 0 ? <Progress items={page.progress} compact /> : null}
      {shown === 'details' ? <Details page={page} wide={wide} /> : null}
      {shown === 'chapters' ? <Moments items={page.chapters} numbered onJump={onJump} /> : null}
      {shown === 'transcript' ? <Moments items={page.transcript} numbered={false} onJump={onJump} /> : null}
      {shown === 'notes' ? <Notes notes={page.notes} /> : null}
    </>
  );
  const side = (
    <>
      {wide && page.progress.length > 0 ? <Progress items={page.progress} /> : null}
      {page.course && page.course.of > 1 ? <InCourse course={page.course} /> : null}
      {page.next ? <Continue next={page.next} /> : null}
      {page.check ? <QuickCheck check={page.check} mark={page.actions?.mark} /> : null}
      {page.checks?.map((q) => (
        <QuickCheck key={q.id} title="Exercise" check={q} mark={page.actions ? (choice) => page.actions!.mark(choice, q.id) : undefined} />
      ))}
    </>
  );
  if (!wide) {
    return (
      <View style={styles.column}>
        {main}
        {side}
      </View>
    );
  }
  return (
    <View style={styles.columns}>
      <View style={styles.main}>{main}</View>
      <View style={styles.side}>{side}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  column: { gap: Space.lg },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xxl, width: '100%' },
  main: { flex: 1, minWidth: 0, gap: Space.xl },
  side: { width: SIDE_WIDTH, gap: Space.xl },
  head: { gap: Space.md },
  topLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xl },
  back: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: Space.xxs, paddingHorizontal: Space.xxs, borderRadius: Radii.control },
  backHover: { backgroundColor: Maple.blueSoft },
  crumbs: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.lg },
  tile: { width: TILE, height: TILE, borderRadius: Radii.panel, backgroundColor: Maple.blueSelected, alignItems: 'center', justifyContent: 'center' },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: Space.xl, rowGap: Space.sm },
  meta: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  level: { backgroundColor: Maple.blueSoft, borderRadius: Radii.pill, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  actions: { flexDirection: 'row', gap: Space.sm, flexWrap: 'wrap' },
  player: { borderRadius: Radii.panel, backgroundColor: Maple.navyDeep, overflow: 'hidden' },
  poster: { aspectRatio: 16 / 9, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Space.xl, gap: Space.md },
  posterText: { flex: 1, minWidth: 0, gap: Space.sm },
  posterSpace: { flex: 1 },
  goldRule: { width: GOLD_RULE.width, height: GOLD_RULE.height, borderRadius: Radii.pill, backgroundColor: Maple.gold },
  disc: { width: PLAY_DISC, height: PLAY_DISC, borderRadius: Radii.pill, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center' },
  discQuiet: { backgroundColor: Maple.onBlueTint },
  fault: { alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.xl },
  faultWide: { aspectRatio: 16 / 9 },
  faultText: { ...TypeScale.bodySecondary, maxWidth: FAULT_WIDTH, textAlign: 'center', color: Maple.onBlueMuted },
  faultButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Space.sm, marginTop: Space.xs },
  detailsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xl },
  factsSide: { width: SIDE_WIDTH - Space.huge },
});
