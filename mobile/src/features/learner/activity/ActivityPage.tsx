/**
 * The learner's activity page, to Edwin's design of 24 December 2026: the hero and five tabs, with the work on the
 * left and what goes with it on the right. One component draws the sample in the design build and the learner's own
 * activity from the Go API in the real one.
 */
import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Maple, Space } from '@/constants/maple';
import { useWindowDimensions } from '@/lib/window-size';
import type { DeviceCopy } from '@/lib/work/device-copy';

import type { ActivityActions, ActivityView, PageTab } from './activity-page';
import { ActivityHead } from './ActivityHead';
import { DiscussionSide, DiscussionTab } from './DiscussionTab';
import { FollowUpSide, FollowUpTab } from './FollowUpTab';
import { LearnerWork } from './LearnerWork';
import { ui } from './page-style';
import { PartTwoTab } from './PartTwoTab';
import { ResultsSide, ResultsTab } from './ResultsTab';
import { OutcomesCard, ProgressCard, SquadCard, TeacherCard, TimelineCard } from './SideCards';
import { OriginalDetailsCard, SituationCard } from './SituationCard';
import { type ActivityPageState, useActivityPage } from './useActivityPage';
import type { Unsent } from './useUnsentWork';
import { useWorkInView } from './useWorkInView';

/** The side column sits beside the work from this width; under it, it follows the work. */
const TWO_COLUMNS = 1000;
const PHONE = 640;
/** The hero's drawing needs this much width to sit clear of the activity's facts. */
const DRAWN = 1240;
const SCROLL_NOTED_MS = 100;

const LOCKED: Readonly<Record<PageTab, string>> = {
  activity: '',
  part2: 'Part 2 opens when you submit Part 1.',
  discussion: '',
  results: 'Your results appear here once your teacher has marked your work.',
  followup: 'Your follow-up opens once your teacher has marked your work.',
};

/** The work is assessed and the teacher scheduled nothing to follow it. */
const NO_FOLLOW_UP = 'Your teacher has not set a follow-up for this activity.';

function Locked({ why }: { why: string }) {
  return (
    <View style={[ui.card, styles.locked]}>
      <Icon name="lock" size={28} color={Maple.secondary} />
      <Text style={[ui.text, styles.lockedText]}>{why}</Text>
    </View>
  );
}

/** What each tab puts in the main column and beside it. */
function columns(s: ActivityPageState, write: number, onWrite: () => void, onWork: (e: LayoutChangeEvent) => void): { main: ReactNode; side: ReactNode } {
  const { view, tab } = s;
  const state = s.tabs.find((t) => t.key === tab)?.state;
  const teacher = <TeacherCard s={s} />;
  const squad = <SquadCard s={s} />;
  if (tab === 'part2') {
    const side = (
      <>
        <TimelineCard view={view} />
        {view.partTwo && view.situation.table ? <OriginalDetailsCard table={view.situation.table} note={view.partTwo.tableNote} /> : null}
        {teacher}
        {squad}
      </>
    );
    return { main: view.partTwo && state !== 'locked' ? <PartTwoTab s={s} part={view.partTwo} /> : <Locked why={LOCKED.part2} />, side };
  }
  if (tab === 'discussion' && view.discussion) {
    return { main: <DiscussionTab s={s} talk={view.discussion} write={write} />, side: <DiscussionSide s={s} talk={view.discussion} onWrite={onWrite} /> };
  }
  if (tab === 'results') {
    if (!view.results || state === 'locked') return { main: <Locked why={LOCKED.results} />, side: teacher };
    return { main: <ResultsTab s={s} results={view.results} />, side: <ResultsSide s={s} results={view.results} teacher={<TeacherCard s={s} title="Teacher feedback" words={view.results.feedback} />} /> };
  }
  if (tab === 'followup') {
    if (!view.followUp || state === 'locked') return { main: <Locked why={view.status === 'assessed' ? NO_FOLLOW_UP : LOCKED.followup} />, side: teacher };
    return { main: <FollowUpTab s={s} plan={view.followUp} />, side: <FollowUpSide s={s} plan={view.followUp} teacher={view.followUp.guidance ? <TeacherCard s={s} title="Teacher guidance" words={view.followUp.guidance} showRole={false} /> : teacher} squad={squad} /> };
  }
  const side = (
    <>
      <ProgressCard s={s} />
      <OutcomesCard view={view} />
      {teacher}
      {squad}
    </>
  );
  return {
    main: (
      <>
        <SituationCard view={view} />
        <View onLayout={onWork}>
          <LearnerWork s={s} />
        </View>
      </>
    ),
    side,
  };
}

interface ActivityPageProps {
  readonly view: ActivityView;
  readonly actions: ActivityActions;
  /** The tab to open on, when the address names one. */
  readonly startTab?: PageTab;
  /** The device's copy of work Maple does not have yet; none in a preview. */
  readonly copy?: DeviceCopy<Unsent>;
}

export function ActivityPage({ view, actions, startTab, copy }: ActivityPageProps) {
  const { width } = useWindowDimensions();
  const s = useActivityPage(view, actions, startTab, copy);
  const [write, setWrite] = useState(0);
  const phone = width < PHONE;
  const two = width >= TWO_COLUMNS;
  const { scroller, onScroll, onColumns, onWork } = useWorkInView(s.tab, s.showing);
  const { main, side } = columns(s, write, () => setWrite((n) => n + 1), onWork);
  return (
    <PageScroll ref={scroller} onScroll={onScroll} scrollEventThrottle={SCROLL_NOTED_MS} style={styles.page} contentContainerStyle={[styles.content, phone && styles.contentPhone]} keyboardShouldPersistTaps="handled">
      <ActivityHead view={view} tabs={s.tabs} tab={s.tab} onTab={s.setTab} phone={phone} drawn={width >= DRAWN} />
      <View style={two ? styles.columns : styles.stack} onLayout={onColumns}>
        <View style={two ? styles.main : styles.stack}>{main}</View>
        <View style={two ? styles.side : styles.stack}>{side}</View>
      </View>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Maple.canvas },
  content: { width: '100%', maxWidth: 1400, alignSelf: 'center', paddingHorizontal: Space.xl, paddingTop: Space.xs, paddingBottom: Space.xxxl, gap: Space.md },
  contentPhone: { paddingHorizontal: Space.md },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  main: { flex: 9, minWidth: 0, gap: Space.md },
  side: { flex: 5, minWidth: 300, gap: Space.md },
  stack: { gap: Space.md },
  locked: { alignItems: 'center', gap: Space.sm, paddingVertical: Space.xxxl },
  lockedText: { textAlign: 'center', maxWidth: 420 },
});
