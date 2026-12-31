/**
 * The teacher's Study Squads page, to Edwin's specification and mockups of 24 December 2026: the class's squads, the
 * moderation queue, group work, live sessions and the activity log. One component draws the sample in the design build
 * and the Go API's answer in the real one.
 */
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Maple, Space } from '@/constants/maple';
import { Problem, ProblemContext } from '@/features/teacher/marking/marking-parts';
import { useWindowDimensions } from '@/lib/window-size';

import { LiveMain, type LivePanel, LiveSide, NoSession } from './LiveTab';
import { LogDetails, LogFilters, LogList } from './LogTab';
import { ModerationCaseView, ModerationQueue } from './ModerationTab';
import { PlannedSessions } from './PlannedSessions';
import { SquadsDrawers } from './SquadsDrawers';
import { SquadsHead } from './SquadsHead';
import { type PageTab, squadOf, type SquadsActions, type SquadsView } from './squads-page';
import type { RoomTab } from './squad-room';
import { Columns } from './squads-parts';
import { SquadWorkspace } from './SquadWorkspace';
import { SquadsMain, SquadsSide } from './SquadsTab';
import { type SquadsPageState, useSquadsPage } from './useSquadsPage';
import { TaskList, TaskView } from './WorkTab';

/** Two columns from this width; under it each tab is one. */
const TWO_COLUMNS = 1000;
const PHONE = 640;

function Body({ s, two, phone }: { s: SquadsPageState; two: boolean; phone: boolean }) {
  const [panel, setPanel] = useState<LivePanel>('chat');
  const pair = (side: 'left' | 'right', left: ReactNode, right: ReactNode) =>
    two ? (
      <Columns side={side} left={left} right={right} />
    ) : (
      <View style={styles.stack}>
        {left}
        {right}
      </View>
    );
  if (s.tab === 'moderation') return pair('left', <ModerationQueue s={s} />, <ModerationCaseView s={s} narrow={phone} />);
  if (s.tab === 'work') return pair('left', <TaskList s={s} />, <TaskView s={s} phone={phone} />);
  if (s.tab === 'live') {
    const live = s.view.live;
    return live ? pair('right', <LiveMain s={s} live={live} phone={phone} onChat={() => setPanel('chat')} />, <LiveSide s={s} live={live} panel={panel} setPanel={setPanel} />) : (
      <>
        <NoSession s={s} />
        <PlannedSessions s={s} phone={phone} />
      </>
    );
  }
  if (s.tab === 'log') {
    const list = <LogList s={s} phone={phone} />;
    return (
      <>
        <LogFilters s={s} stacked={!two} />
        {s.log.open ? two ? <Columns side="right" left={list} right={<LogDetails s={s} event={s.log.open} />} /> : pair('right', <LogDetails s={s} event={s.log.open} />, list) : list}
      </>
    );
  }
  return pair('right', <SquadsMain s={s} phone={phone} />, <SquadsSide s={s} />);
}

interface SquadsPageProps {
  readonly view: SquadsView;
  readonly actions: SquadsActions;
  /** The tab to open on, when the address names one. */
  readonly startTab?: PageTab;
  readonly startRoomTab?: RoomTab;
  /** The squad to plan a session for at once, when the address names one. */
  readonly plan?: string | null;
}

export function SquadsPage({ view, actions, startTab, startRoomTab, plan }: SquadsPageProps) {
  const { width } = useWindowDimensions();
  const s = useSquadsPage(view, actions, startTab, startRoomTab, plan);
  const phone = width < PHONE;
  const squad = view.room ? squadOf(view.squads, view.room.squad) : undefined;
  return (
    <PageScroll style={styles.page} contentContainerStyle={[styles.content, phone && styles.contentPhone]} keyboardShouldPersistTaps="handled">
      {squad && view.room ? null : <SquadsHead s={s} stacked={width < TWO_COLUMNS} />}
      {s.drawer === null ? <Problem says={s.problem} /> : null}
      {squad && view.room ? <SquadWorkspace s={s} squad={squad} room={view.room} two={width >= TWO_COLUMNS} phone={phone} /> : <Body s={s} two={width >= TWO_COLUMNS} phone={phone} />}
      <ProblemContext.Provider value={s.problem}>
        <SquadsDrawers s={s} />
      </ProblemContext.Provider>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Maple.canvas },
  content: { width: '100%', maxWidth: 1480, alignSelf: 'center', paddingHorizontal: Space.xl, paddingTop: Space.lg, paddingBottom: Space.xxxl, gap: Space.md },
  contentPhone: { paddingHorizontal: Space.md },
  stack: { gap: Space.md },
});
