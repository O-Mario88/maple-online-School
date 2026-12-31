/**
 * The learner's home (/) as the Dec 2026 redesign draws it: a two-column page on desktop, the
 * design's stacked cards on phones. The sample build passes the design's sample; the real build
 * reads it from the API (dashboardFromApi) and saves the term target the learner sets.
 */
import { type ReactNode, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { PageScroll } from '@/components/shell/PageScroll';
import { Image } from '@/components/picture';
import { Button, Chip, ChipRow, ErrorText, Type, useShell } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Maple, Radii, Space } from '@/constants/maple';
import { useHomeWork } from '@/features/learner/assignments/work-api';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { API_URL } from '@/lib/api/client';
import { useInbox } from '@/lib/inbox/queries';
import { PAGE_CONTENT_MAX_WIDTH } from '@/lib/layout';
import { useLearnerContext } from '@/lib/learner-context';
import { useLessons, useLiveSessions, useOpenLiveRoom } from '@/lib/lessons/queries';
import { useMySubjectMarks } from '@/lib/reports/queries';

import { averageName, type DashboardLive, dashboardFromApi, type LearnerDashboard } from './dashboard';
import { go } from './DashboardKit';
import { Hero, LiveCard, ReadingCard, RecordedCard, Stats, SubjectsCard, WorkCard } from './DashboardMain';
import { AchievementCard, GoalCard, NoticesCard, QuickLinks, StreakCard } from './DashboardSide';
import { useLearnerHome, useSetTermTarget } from './home-api';
import { LiveSuggestionsCard } from './LiveSuggestionsCard';

/** The term averages a learner can aim for. */
const TARGETS = [75, 80, 85, 90, 95, 100] as const;
const DEFAULT_TARGET = 90;
const SIDE_WIDTH = 340;
/** Below the design's phone width, its half-width cards are too narrow to read: they stack. */
const PHONE_PAIR_MIN = 430;

interface ViewProps {
  d: LearnerDashboard;
  onJoin: (live: DashboardLive) => void;
  /** Saves the term target; a rejection keeps the sheet open with its message. */
  onSaveGoal: (target: number) => Promise<unknown>;
  /** Shown above the page when part of it didn't load. */
  problem?: string | null;
  /** The learner has not chosen a class and subjects yet: the page asks them to. */
  needsClass?: boolean;
  /** Real builds' extra card (live lessons to register for), under the announcements on desktop. */
  extra?: ReactNode;
}

function GoalSheet({ visible, d, onClose, onSave }: { visible: boolean; d: LearnerDashboard; onClose: () => void; onSave: ViewProps['onSaveGoal'] }) {
  const [picked, setPicked] = useState<number>(d.goal ?? DEFAULT_TARGET);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    try {
      await onSave(picked);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your target. Please try again.');
    }
  };
  return (
    <Sheet visible={visible} title="My Learning Goal" onClose={onClose}>
      <Type role="bodySecondary">{`Choose the ${averageName(d)} you are aiming for.`}</Type>
      <ChipRow>
        {TARGETS.map((t) => (
          <Chip key={t} label={`${t}%`} selected={picked === t} onPress={() => setPicked(t)} />
        ))}
      </ChipRow>
      {error ? <ErrorText message={error} /> : null}
      <SheetButton label="Save target" primary onPress={save} busyLabel="Saving…" />
    </Sheet>
  );
}

function Desk({ d, onJoin, onEdit, extra }: { d: LearnerDashboard; onJoin: ViewProps['onJoin']; onEdit: () => void; extra?: ReactNode }) {
  return (
    <View style={s.desk}>
      <View style={s.main}>
        <Hero d={d} wide />
        <Stats d={d} wide />
        <View style={s.pair}>
          <WorkCard d={d} wide />
          <LiveCard d={d} onJoin={onJoin} />
        </View>
        <View style={s.pair}>
          <SubjectsCard d={d} wide />
          <ReadingCard d={d} />
        </View>
      </View>
      <View style={s.side}>
        <GoalCard d={d} onEdit={onEdit} />
        <StreakCard d={d} />
        <NoticesCard d={d} />
        {extra}
        <QuickLinks wide />
      </View>
    </View>
  );
}

function Phone({ d, onJoin, onEdit, extra }: { d: LearnerDashboard; onJoin: ViewProps['onJoin']; onEdit: () => void; extra?: ReactNode }) {
  const { width } = useWindowDimensions();
  const paired = width >= PHONE_PAIR_MIN;
  const pair = paired ? s.phonePair : s.phoneStack;
  return (
    <View style={s.phone}>
      <Hero d={d} wide={false} />
      <Stats d={d} wide={false} />
      <SubjectsCard d={d} wide={false} />
      <View style={pair}>
        <LiveCard d={d} onJoin={onJoin} />
        <GoalCard d={d} onEdit={onEdit} compact />
      </View>
      <View style={pair}>
        <WorkCard d={d} wide={false} />
        {paired && d.workArt ? <Image source={d.workArt} decorative style={s.workArt} contentFit="cover" /> : null}
      </View>
      <RecordedCard d={d} />
      {extra}
      <View style={pair}>
        <AchievementCard d={d} />
        <QuickLinks wide={false} />
      </View>
    </View>
  );
}

/** The home itself, from whichever data the build has. */
export function DashboardView({ d, onJoin, onSaveGoal, problem = null, needsClass = false, extra }: ViewProps) {
  const { wide } = useShell();
  const [editing, setEditing] = useState(false);
  const edit = () => setEditing(true);
  return (
    <PageScroll style={s.bg} contentContainerStyle={wide ? s.deskWrap : s.phoneWrap}>
      {problem ? (
        <View style={wide ? s.problemWide : s.problem}>
          <ErrorText message={problem} />
        </View>
      ) : null}
      {needsClass ? (
        <View style={wide ? s.problemWide : s.problem}>
          <SetUpLearning />
        </View>
      ) : null}
      {wide ? <Desk d={d} onJoin={onJoin} onEdit={edit} extra={extra} /> : <Phone d={d} onJoin={onJoin} onEdit={edit} extra={extra} />}
      {editing ? <GoalSheet visible d={d} onClose={() => setEditing(false)} onSave={onSaveGoal} /> : null}
    </PageScroll>
  );
}

/** Asks a learner with no class yet to choose it and their subjects, which the rest of the page draws from. */
function SetUpLearning() {
  return (
    <View style={s.setup}>
      <View style={s.setupText}>
        <Type role="cardTitle">Choose your class and subjects</Type>
        <Type role="meta">Pick your class (P4–S6) and subjects, and your lessons, library and work follow them.</Type>
      </View>
      <Button label="Set up learning" compact onPress={() => go('/get-started')} />
    </View>
  );
}

/** The design build: the sample learner's home; the target set here lasts until the page reloads. */
export function SampleDashboard({ d }: { d: LearnerDashboard }) {
  const [goal, setGoal] = useState(d.goal);
  const shown = useMemo(() => ({ ...d, goal }), [d, goal]);
  return <DashboardView d={shown} onJoin={() => go('/learn/live')} onSaveGoal={async (t) => setGoal(t)} />;
}

/** A real build: the signed-in learner's home from the API. */
export function LiveDashboard({ firstName }: { firstName: string }) {
  const now = useMemo(() => new Date(), []);
  const home = useLearnerHome();
  const work = useHomeWork();
  const sessions = useLiveSessions();
  const lessons = useLessons();
  const marks = useMySubjectMarks();
  const inbox = useInbox();
  const library = useSubjectLibrary();
  const room = useOpenLiveRoom();
  const target = useSetTermTarget();
  // Lessons and live classes are always a school class's, so own study has none.
  const own = useLearnerContext() === 'personal';

  const d = dashboardFromApi(
    {
      firstName,
      home: home.data,
      work: work.data ?? [],
      sessions: own ? [] : (sessions.data ?? []),
      lessons: own ? [] : (lessons.data ?? []),
      marks: marks.data ?? [],
      notices: inbox.data ?? [],
    },
    API_URL,
    now,
  );
  const join = (live: DashboardLive) => (live.session === null ? go('/learn/live') : void room.open(live.session));
  return (
    <DashboardView
      d={d}
      extra={<LiveSuggestionsCard />}
      onJoin={join}
      onSaveGoal={(t) => target.mutateAsync(t)}
      problem={home.isError ? home.error.message : null}
      needsClass={library.data?.context.ready === false}
    />
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: Maple.canvas },
  deskWrap: { alignItems: 'center', padding: Space.xl },
  phoneWrap: { paddingBottom: 110 },
  desk: { width: '100%', maxWidth: PAGE_CONTENT_MAX_WIDTH, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: Space.xl },
  main: { flex: 1, minWidth: 560, gap: Space.md },
  side: { width: SIDE_WIDTH, gap: Space.md },
  pair: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: Space.md },
  phone: { gap: Space.sm, padding: Space.md },
  phonePair: { flexDirection: 'row', alignItems: 'stretch', gap: Space.sm },
  phoneStack: { gap: Space.sm },
  workArt: { width: '34%', borderRadius: Radii.panel },
  problem: { paddingHorizontal: Space.md },
  problemWide: { width: '100%', maxWidth: PAGE_CONTENT_MAX_WIDTH, marginBottom: Space.md },
  setup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    padding: Space.md,
    borderRadius: Radii.panel,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  setupText: { flex: 1, minWidth: 220, gap: Space.xxs },
});
