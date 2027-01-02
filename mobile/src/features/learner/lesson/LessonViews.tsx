/**
 * The lesson page's design: back link and breadcrumb, the title with its subject icon, what kind of lesson
 * it is, its length, level and topic, Save and Share, the video, the Lesson Details / Chapters / Transcript
 * / Notes tabs, and beside them (below on phones) what the class was asked, Your Progress, Continue Learning and the
 * Quick Check. Made compact at Edwin's ask (2 Jan 2027): only a video takes a video's room, so a live class to join is
 * one line, and what the class was asked stands beside the video instead of far below it.
 * Every part shows only when the page has it: a real build plays the lesson's recording in the page (keeping
 * the learner's place) or joins its live class, and a sample build plays a simulated video.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Share, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tabs, Tap, Type, useShell } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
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
/** The side column when it holds the class's questions, which need room for their answers. */
const SIDE_WIDTH_ASKED = 470;
const ONWARD_MIN = 340;
const TILE = 48;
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
      {page.level ? <Meta icon="chart">{page.level}</Meta> : null}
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
          <Icon name={page.icon} size={IconSize.section} color={Maple.navy} />
        </View>
        <View style={styles.flex}>
          <Type role="pageTitle" pageTitle>
            {page.title}
          </Type>
          <MetaRow page={page} />
        </View>
        {wide ? <Actions page={page} /> : null}
      </View>
      {page.summary ? <Type role="bodySecondary">{page.summary}</Type> : null}
      {wide ? null : <Actions page={page} />}
    </View>
  );
}

interface Face {
  icon: IconName;
  label: string;
  onPress: () => void;
}

interface Strip {
  icon: IconName;
  /** What it does; with no press, what the lesson waits for. */
  words: string;
  note?: string;
  onPress?: () => void;
}

/** What stands in the video's place in a real build without a recording: join the live class, or nothing yet. */
function stripOf(play: Exclude<LessonPlay, { kind: 'sample' | 'recording' }>, join: (id: number) => void): Strip {
  if (play.kind === 'live') return { icon: 'live', words: 'Join the live class', note: lessonWhen(play.start), onPress: () => join(play.sessionId) };
  if (play.kind === 'link') return { icon: 'playFill', words: 'Watch the video on YouTube', onPress: () => void Linking.openURL(play.url).catch(() => toast("Couldn't open the video.")) };
  return { icon: 'video', words: play.caption ?? 'No recording yet · it appears here once your teacher adds it' };
}

/** One line in the video's place: nothing plays here, so it takes no video's room. */
function PlayStrip({ strip, disabled }: { strip: Strip; disabled: boolean }) {
  const words = (
    <View style={styles.flex}>
      <Type role={strip.onPress ? 'cardTitle' : 'body'} tone={strip.onPress ? 'onDark' : 'default'}>
        {strip.words}
      </Type>
      {strip.note ? (
        <Type role="meta" tone={strip.onPress ? 'onDark' : 'default'}>
          {strip.note}
        </Type>
      ) : null}
    </View>
  );
  if (!strip.onPress) {
    return (
      <View style={[styles.strip, styles.stripQuiet]}>
        <Icon name={strip.icon} size={IconSize.section} color={Maple.secondary} />
        {words}
      </View>
    );
  }
  return (
    <Tap onPress={strip.onPress} disabled={disabled} style={styles.strip} hoverStyle={styles.stripHover}>
      <View style={styles.stripDisc}>
        <Icon name={strip.icon} size={IconSize.section} color={Maple.navy} />
      </View>
      {words}
      <Icon name="chevronRight" size={IconSize.section} color={Maple.white} />
    </Tap>
  );
}

/**
 * The video's title card: the lesson's title and a gold rule on the left, the play button in the middle (on phones, beside the title).
 */
function Poster({ title, face, wide }: { title: string; face: Face; wide: boolean }) {
  return (
    <Tap onPress={face.onPress} label={face.label} style={styles.poster}>
      <View style={styles.posterText}>
        <Type role={wide ? 'pageTitle' : 'displayCard'} tone="onDark" lines={3}>
          {title}
        </Type>
        <View style={styles.goldRule} />
      </View>
      <View style={styles.disc}>
        <Icon name={face.icon} size={IconSize.feature} color={Maple.navy} />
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
  return <PlayStrip strip={stripOf(play, (id) => void room.open(id))} disabled={room.busy} />;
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
  if (!hasAbout) return <Facts facts={page.facts} alone />;
  if (wide) {
    return (
      <Panel>
        <View style={styles.detailsRow}>
          {about}
          <View style={styles.factsSide}>
            <Facts facts={page.facts} />
          </View>
        </View>
      </Panel>
    );
  }
  return (
    <>
      <Panel>{about}</Panel>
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

  // Beside a video on a wide screen, a question just asked is seen while it plays; a live class's comes straight under its line.
  const plays = page.play.kind === 'recording' || page.play.kind === 'sample';
  const nowBeside = wide && plays;
  const main = (
    <>
      {nowBeside ? null : asked?.now}
      <LessonVideo page={page} at={jump} wide={wide} />
      {wide ? null : asked?.before}
      {page.exercises && page.exercises.length > 0 ? <Exercises items={page.exercises} /> : null}
      {tabs.length > 1 ? <Tabs items={tabs} active={shown} onChange={onTab} scroll={!wide} label="Lesson sections" /> : null}
      {!wide && shown === 'details' && page.progress.length > 0 ? <Progress items={page.progress} compact /> : null}
      {shown === 'details' ? <Details page={page} wide={wide} /> : null}
      {shown === 'chapters' ? <Moments items={page.chapters} numbered onJump={onJump} /> : null}
      {shown === 'transcript' ? <Moments items={page.transcript} numbered={false} onJump={onJump} /> : null}
      {shown === 'notes' ? <Notes notes={page.notes} /> : null}
    </>
  );
  const onward = [
    wide && page.progress.length > 0 ? <Progress key="progress" items={page.progress} /> : null,
    page.course && page.course.of > 1 ? <InCourse key="course" course={page.course} /> : null,
    page.next ? <Continue key="next" next={page.next} /> : null,
  ].filter(Boolean);
  // The class's questions fill the side column, so where the learner goes on from here stands under the video instead.
  const sideAsked = wide && Boolean(asked?.before || (nowBeside && asked?.now));
  const side = (
    <>
      {nowBeside ? asked?.now : null}
      {wide ? asked?.before : null}
      {sideAsked ? null : onward}
      {page.check ? <QuickCheck check={page.check} mark={page.actions?.mark} /> : null}
      {page.checks?.map((q) => (
        <QuickCheck key={q.id} title="Exercise" check={q} mark={page.actions ? (choice) => page.actions!.mark(choice, q.id) : undefined} />
      ))}
    </>
  );
  if (!wide) {
    return (
      <View style={styles.column}>
        <LessonHead page={page} wide={wide} />
        {main}
        {side}
      </View>
    );
  }
  return (
    <View style={styles.column}>
      <LessonHead page={page} wide={wide} />
      <View style={styles.columns}>
        <View style={styles.main}>
          {main}
          {sideAsked && onward.length > 0 ? (
            <View style={styles.onward}>
              {onward.map((card) => (
                <View key={card?.key} style={styles.onwardCard}>
                  {card}
                </View>
              ))}
            </View>
          ) : null}
        </View>
        <View style={[styles.side, sideAsked && styles.sideAsked]}>{side}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  column: { gap: Space.lg },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.lg, width: '100%' },
  main: { flex: 1, minWidth: 0, gap: Space.lg },
  side: { width: SIDE_WIDTH, gap: Space.lg },
  sideAsked: { width: SIDE_WIDTH_ASKED },
  onward: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: Space.lg },
  onwardCard: { flexGrow: 1, flexShrink: 1, flexBasis: ONWARD_MIN, minWidth: ONWARD_MIN },
  head: { gap: Space.sm },
  topLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xl },
  back: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: Space.xxs, paddingHorizontal: Space.xxs, borderRadius: Radii.control },
  backHover: { backgroundColor: Maple.blueSoft },
  crumbs: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  tile: { width: TILE, height: TILE, borderRadius: Radii.tile, backgroundColor: Maple.blueSelected, alignItems: 'center', justifyContent: 'center' },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: Space.lg, rowGap: Space.xs, marginTop: Space.xxs },
  meta: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  actions: { flexDirection: 'row', gap: Space.sm, flexWrap: 'wrap' },
  player: { borderRadius: Radii.panel, backgroundColor: Maple.navyDeep, overflow: 'hidden' },
  poster: { aspectRatio: 16 / 9, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Space.xl, gap: Space.md },
  posterText: { flex: 1, minWidth: 0, gap: Space.sm },
  posterSpace: { flex: 1 },
  goldRule: { width: GOLD_RULE.width, height: GOLD_RULE.height, borderRadius: Radii.pill, backgroundColor: Maple.gold },
  disc: { width: PLAY_DISC, height: PLAY_DISC, borderRadius: Radii.pill, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center' },
  strip: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.navy },
  stripHover: { backgroundColor: Maple.blue },
  stripQuiet: { backgroundColor: Maple.surface, borderWidth: 1, borderColor: Maple.border },
  stripDisc: { width: ControlHeight.touch, height: ControlHeight.touch, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill, backgroundColor: Maple.surface },
  fault: { alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.xl },
  faultWide: { aspectRatio: 16 / 9 },
  faultText: { ...TypeScale.bodySecondary, maxWidth: FAULT_WIDTH, textAlign: 'center', color: Maple.onBlueMuted },
  faultButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Space.sm, marginTop: Space.xs },
  detailsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xl },
  factsSide: { width: SIDE_WIDTH - Space.huge },
});
