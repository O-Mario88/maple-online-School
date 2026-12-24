/**
 * One squad's workspace on the teacher's Study Squads page: drawn from Edwin's written specification of 24 December
 * 2026 (screens 04, 05, 09 and 10 have no picture), in the frame and type of the five tabs he drew.
 */
import Head from 'expo-router/head';
import { StyleSheet, Text, View } from 'react-native';

import { Tap, usePageTitle } from '@/components/ui';
import { Icon } from '@/components/icon';
import { ControlHeight, Maple, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, PageCard } from '@/features/learner/activity/parts';
import { Facts } from '@/features/teacher/marking/marking-parts';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { typedDay } from '@/lib/format/dates';

import { RoomDiscussion } from './RoomDiscussion';
import { RoomMembers, RoomResources } from './RoomMembers';
import { RoomProgress } from './RoomProgress';
import { RoomSettingsForm } from './RoomSettings';
import { progressSummary, ROOM_TABS, type SquadRoom } from './squad-room';
import { CASE_LABEL, type Squad, waiting } from './squads-page';
import { CaseTile, ChatDot, Columns, Count, ListRow, MarkOf, StatusPill } from './squads-parts';
import { TabStrip } from './TabStrip';
import type { SquadsPageState } from './useSquadsPage';

export interface RoomProps {
  readonly s: SquadsPageState;
  readonly squad: Squad;
  readonly room: SquadRoom;
  readonly phone: boolean;
}

function ChatButton({ s, squad }: Pick<RoomProps, 's' | 'squad'>) {
  if (squad.chat === 'closed') return <PageButton look="quiet" icon="settings" label="Review setup" onPress={() => s.setDrawer({ kind: 'setup', squad: squad.id })} />;
  return (
    <>
      <PageButton look="quiet" icon={squad.chat === 'open' ? 'pause' : 'lock'} label={squad.chat === 'open' ? 'Pause chat' : 'Close chat'} onPress={() => s.setDrawer({ kind: 'chat', squad: squad.id })} />
      {squad.chat === 'paused' ? <PageButton icon="chat" label="Reopen chat" onPress={() => s.actions.setChat(squad.id, 'open', '').catch(() => undefined)} /> : null}
    </>
  );
}

function WorkspaceHead({ s, squad, stacked }: Pick<RoomProps, 's' | 'squad'> & { stacked: boolean }) {
  const title = usePageTitle();
  const cases = waiting(s.view.cases).filter((c) => c.squad === squad.id).length;
  return (
    <View style={[ui.card, styles.card]}>
      <Head>
        <title>{`${squad.name} · Maple`}</title>
      </Head>
      <Tap onPress={s.leaveSquad} label="Back to Study Squads" role="link" style={styles.back}>
        <Icon name="arrowLeft" size={18} color={Maple.blueText} />
        <Text style={ui.link}>Study Squads</Text>
      </Tap>
      <View style={[styles.top, stacked && styles.topStacked]}>
        <View style={[ui.row, !stacked && ui.grow]}>
          <MarkOf mark={squad.mark} size={56} />
          <View style={[ui.grow, ui.stackTight]}>
            <Text style={[styles.title, title]} {...PAGE_TITLE}>
              {squad.name}
            </Text>
            <View style={[ui.wrap, styles.about]}>
              <Text style={ui.text}>{`${s.view.className} · ${s.view.subject} · ${squad.topic}`}</Text>
              <ChatDot chat={squad.chat} />
            </View>
          </View>
        </View>
        <View style={ui.wrap}>
          <ChatButton s={s} squad={squad} />
        </View>
      </View>
      <TabStrip says={`Parts of ${squad.name}`} tabs={ROOM_TABS.map((t) => (t.key === 'discussion' ? { ...t, count: cases } : t))} value={s.roomTab} onChange={s.setRoomTab} />
    </View>
  );
}

const datesOf = ({ start, end }: { start: string; end: string }): string => (end ? `${typedDay(start)} to ${typedDay(end)}` : `From ${typedDay(start)}`);

function Purpose({ s, squad, room }: RoomProps) {
  const { settings } = room;
  return (
    <PageCard title="What this squad is for" icon="target">
      <Text style={ui.text}>{settings.objective || 'No objective is written yet. Add one in Settings.'}</Text>
      {settings.description ? <Text style={ui.quiet}>{settings.description}</Text> : null}
      <View style={ui.stackTight}>
        <Text style={ui.label}>Learning outcomes</Text>
        {room.outcomes.map((o) => (
          <View key={o} style={ui.row}>
            <Icon name="tick" size={18} color={Maple.successText} />
            <Text style={[ui.text, ui.grow]}>{o}</Text>
          </View>
        ))}
      </View>
      <Facts
        items={[
          ['Teacher', s.view.roster.teacher],
          ['Co-moderator', settings.coModerator || 'Nobody yet'],
          ['Moderates the chat', squad.setup.moderator || 'Nobody yet'],
          ['Members', `${room.members.length} of ${settings.max ?? room.members.length}`],
          ['Dates', datesOf(settings)],
        ]}
      />
    </PageCard>
  );
}

function OverviewSide({ s, squad, room }: RoomProps) {
  const cases = waiting(s.view.cases).filter((c) => c.squad === squad.id);
  const tasks = s.view.tasks.filter((t) => t.squad === squad.id);
  const next = s.view.upcoming?.squad === squad.id ? s.view.upcoming : null;
  const { better, compared, waiting: unmeasured } = progressSummary(room.progress);
  return (
    <>
      <PageCard title="Needs review" icon="shield" beside={cases.length > 0 ? <Count n={cases.length} /> : undefined}>
        {cases.map((c) => (
          <ListRow key={c.id} says={`Review: ${CASE_LABEL[c.kind]}, ${c.about}`} on={false} onPress={() => s.openCase(c.id)} tile={<CaseTile kind={c.kind} />} aside={<Icon name="chevronRight" size={20} color={Maple.secondary} />}>
            <Text style={ui.strong}>{CASE_LABEL[c.kind]}</Text>
            <Text style={ui.quiet}>{`${c.about} · ${c.ago}`}</Text>
          </ListRow>
        ))}
        {cases.length === 0 ? <Text style={ui.text}>Nothing waits for you.</Text> : null}
      </PageCard>
      <PageCard title="Working alone" icon="chart">
        <Text style={ui.text}>{compared > 0 ? `${better} of ${compared} learners did better on work they did alone.` : 'Nobody has two pieces of work done alone yet.'}</Text>
        {unmeasured > 0 ? <Text style={ui.quiet}>{`${unmeasured} not assessed yet.`}</Text> : null}
        <PageButton block look="quiet" label="See progress" onPress={() => s.setRoomTab('progress')} />
      </PageCard>
      <PageCard title="Group work" icon="clipboard">
        {tasks.map((t) => (
          <ListRow key={t.id} says={`Open ${t.title}`} on={false} onPress={() => s.openTask(t.id)} tile={<MarkOf mark={t.mark} />} aside={<StatusPill status={t.status} />}>
            <Text style={ui.strong}>{t.title}</Text>
            <Text style={ui.quiet}>{t.due ? `Due ${typedDay(t.due)}` : 'No due date'}</Text>
          </ListRow>
        ))}
        {tasks.length === 0 ? <Text style={ui.text}>No group work is set.</Text> : null}
      </PageCard>
      {next ? (
        <PageCard title="Upcoming discussion" icon="video">
          <Text style={ui.strong}>{next.title}</Text>
          <Text style={ui.quiet}>{next.when}</Text>
        </PageCard>
      ) : null}
    </>
  );
}

function Tab(props: RoomProps & { two: boolean }) {
  const { s, two } = props;
  if (s.roomTab === 'discussion') return <RoomDiscussion {...props} />;
  if (s.roomTab === 'members') return <RoomMembers {...props} />;
  if (s.roomTab === 'resources') return <RoomResources {...props} />;
  if (s.roomTab === 'progress') return <RoomProgress {...props} />;
  if (s.roomTab === 'settings') return <RoomSettingsForm key={props.squad.id} {...props} />;
  const [left, right] = [<Purpose key="purpose" {...props} />, <OverviewSide key="side" {...props} />];
  return two ? (
    <Columns side="right" left={left} right={right} />
  ) : (
    <View style={styles.stack}>
      {left}
      {right}
    </View>
  );
}

export function SquadWorkspace(props: RoomProps & { two: boolean }) {
  return (
    <>
      <WorkspaceHead s={props.s} squad={props.squad} stacked={!props.two} />
      <Tab {...props} />
    </>
  );
}

const styles = StyleSheet.create({
  card: { paddingBottom: 0, gap: Space.sm },
  back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.compact },
  top: { flexDirection: 'row', alignItems: 'center', gap: Space.lg, paddingBottom: Space.xs },
  topStacked: { flexDirection: 'column', alignItems: 'stretch', gap: Space.md },
  title: { color: Maple.navy },
  about: { columnGap: Space.md },
  stack: { gap: Space.md },
});
