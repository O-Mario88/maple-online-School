/** "Group work": the squads' tasks, the open one's submission, and what each learner handed in as their own part. */
import { type Href, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SearchField } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, IconTap, PageButton, PageCard } from '@/features/learner/activity/parts';
import { shortDayMonth } from '@/lib/format/dates';

import { type Contribution, type GroupTask, received, squadOf, TASK_LABEL, type TaskFilter } from './squads-page';
import { Badge, FilterButton, FilterChoices, ListRow, MarkOf, StatusPill, useFold } from './squads-parts';
import type { SquadsPageState } from './useSquadsPage';

/** Where group projects are set and marked: Marking's Project Work tab. */
export const PROJECTS = '/teach/grading?tab=projects' as Href;

const SHOW: readonly { readonly key: TaskFilter; readonly label: string }[] = [
  { key: 'all', label: 'All tasks' },
  { key: 'submitted', label: TASK_LABEL.submitted },
  { key: 'in_progress', label: TASK_LABEL.in_progress },
  { key: 'draft', label: TASK_LABEL.draft },
  { key: 'marked', label: TASK_LABEL.marked },
];

const dueOf = (task: GroupTask): string => (task.due ? `Due ${shortDayMonth(`${task.due}T12:00:00Z`)}` : '');

export function TaskList({ s }: { s: SquadsPageState }) {
  const [open, turn] = useFold();
  const t = s.tasks;
  return (
    <PageCard title="Group tasks" icon="clipboard" aside={<FilterButton label="Filter tasks by standing" open={open} narrowed={t.status !== 'all'} onPress={turn} />}>
      {open ? <FilterChoices label="Show" value={t.status} options={SHOW} onChange={t.setStatus} /> : null}
      <PageButton block icon="plus" label="Assign group work" onPress={() => router.push(PROJECTS)} />
      <SearchField label="Search tasks" value={t.words} onChangeText={t.setWords} />
      <View>
        {t.shown.map((task, i) => {
          const squad = squadOf(s.view.squads, task.squad)?.name ?? '';
          return (
            <View key={task.id} style={i > 0 && ui.line}>
              <ListRow says={[task.title, squad, TASK_LABEL[task.status], dueOf(task)].filter(Boolean).join(', ')} on={task.id === t.open?.id} onPress={() => t.pick(task.id)} tile={<MarkOf mark={task.mark} />}
                aside={
                  <View style={styles.standing}>
                    <StatusPill status={task.status} />
                    {task.due ? <Text style={ui.quiet}>{dueOf(task)}</Text> : null}
                  </View>
                }>
                <Text style={ui.strong}>{task.title}</Text>
                <Text style={ui.quiet}>{squad}</Text>
              </ListRow>
            </View>
          );
        })}
        {t.shown.length === 0 ? <Text style={[ui.text, styles.none]}>{s.view.tasks.length === 0 ? 'No group work has been set yet.' : 'No task matches.'}</Text> : null}
      </View>
    </PageCard>
  );
}

function TaskCard({ s, task }: { s: SquadsPageState; task: GroupTask }) {
  const squad = squadOf(s.view.squads, task.squad);
  const n = squad?.members.length ?? 0;
  const [open, turn] = useFold();
  return (
    <View style={ui.card}>
      <View style={[ui.row, styles.top]}>
        <MarkOf mark={task.mark} />
        <View style={[ui.grow, ui.stackTight]}>
          <View style={ui.wrap}>
            <Text style={ui.title} accessibilityRole="header">
              {task.title}
            </Text>
            <StatusPill status={task.status} />
          </View>
          <Text style={ui.text}>{`${squad?.name ?? ''} · Group project · ${n} ${n === 1 ? 'learner' : 'learners'}`}</Text>
          {task.due ? (
            <View style={ui.row}>
              <Icon name="calendar" size={18} color={Maple.secondary} />
              <Text style={ui.text}>{dueOf(task)}</Text>
            </View>
          ) : null}
        </View>
        <IconTap icon="more" label={`More for ${task.title}`} onPress={turn} />
      </View>
      {open ? (
        <View style={styles.more}>
          {squad ? <PageButton look="quiet" icon="people" label="Manage squad" onPress={() => s.openSquad(squad.id)} /> : null}
          <PageButton look="quiet" trailing="external" label="Open in Marking" onPress={() => router.push(PROJECTS)} />
        </View>
      ) : null}
      <Text style={ui.text}>{task.brief}</Text>
      {task.file ? (
        <View style={styles.file}>
          <Icon name="doc" size={22} color={Maple.errorText} />
          <Text style={[ui.strong, styles.fileName]}>{task.file}</Text>
          <PageButton look="quiet" trailing="external" label="View submission" onPress={() => s.setDrawer({ kind: 'submission', task: task.id })} />
        </View>
      ) : null}
    </View>
  );
}

function PartRow({ s, task, part, phone }: { s: SquadsPageState; task: GroupTask; part: Contribution; phone: boolean }) {
  const here = part.evidence !== '';
  const evidence = here ? (
    <View style={ui.row}>
      <Icon name="doc" size={18} color={Maple.secondary} />
      <Text style={[ui.text, ui.grow]}>{part.evidence}</Text>
    </View>
  ) : (
    <Badge label="Pending" />
  );
  const act = here ? (
    <PageButton look="quiet" block label="View" says={`View ${part.evidence} by ${part.by.name}`} onPress={() => s.setDrawer({ kind: 'submission', task: task.id })} />
  ) : part.reminded ? (
    <Text style={ui.quiet}>Reminded</Text>
  ) : (
    <PageButton look="quiet" block label="Remind" says={`Remind ${part.by.name}`} onPress={() => s.actions.remind(task.id, part.learner ?? part.by.name)} />
  );
  const who = (
    <View style={ui.row}>
      <Face face={part.by.face} name={part.by.name} size={32} />
      <View style={[ui.grow, styles.who]}>
        <Text style={ui.strong}>{part.by.name}</Text>
        {phone ? <Text style={ui.quiet}>{part.role}</Text> : null}
        {phone ? evidence : null}
      </View>
    </View>
  );
  return (
    <View style={[ui.line, styles.part]}>
      <View style={styles.colWho}>{who}</View>
      {phone ? null : <Text style={[ui.text, styles.colRole]}>{part.role}</Text>}
      {phone ? null : <View style={styles.colEvidence}>{evidence}</View>}
      <View style={styles.colAct}>{act}</View>
    </View>
  );
}

function Parts({ s, task, phone }: { s: SquadsPageState; task: GroupTask; phone: boolean }) {
  const got = received(task);
  const squad = squadOf(s.view.squads, task.squad);
  const count = <Text style={ui.text}>{`${got.done} of ${got.of} received`}</Text>;
  const bar = (
      <View style={[ui.row, phone ? null : styles.bar]}>
        {phone ? null : count}
        <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityLabel={`${got.done} of ${got.of} contributions received`} accessibilityValue={{ min: 0, max: 100, now: got.percent }}>
          <View style={[styles.fill, { width: `${got.percent}%` }]} />
        </View>
        <Text style={ui.strong}>{`${got.percent}%`}</Text>
      </View>
  );
  return (
    <PageCard title="Individual contributions" icon="people" aside={phone ? count : bar}>
      {phone ? bar : null}
      <View>
        <View style={styles.head}>
          <Text style={[styles.headText, styles.colWho]}>Learner</Text>
          {phone ? null : <Text style={[styles.headText, styles.colRole]}>Role</Text>}
          {phone ? null : <Text style={[styles.headText, styles.colEvidence]}>Evidence</Text>}
          <Text style={[styles.headText, styles.colAct]}>Action</Text>
        </View>
        {task.parts.map((p) => (
          <PartRow key={p.learner ?? p.by.name} s={s} task={task} part={p} phone={phone} />
        ))}
      </View>
      <View style={[ui.wrap, styles.foot]}>
        {squad ? <PageButton look="quiet" icon="chat" label="Open discussion" onPress={() => (squad.chat === 'closed' ? s.setDrawer({ kind: 'setup', squad: squad.id }) : s.openSquad(squad.id, 'discussion'))} /> : null}
        {task.status === 'submitted' ? <PageButton forward label="Review & mark" onPress={() => router.push(PROJECTS)} /> : null}
      </View>
    </PageCard>
  );
}

export function TaskView({ s, phone }: { s: SquadsPageState; phone: boolean }) {
  const task = s.tasks.open;
  if (!task) {
    return (
      <PageCard>
        <Text style={ui.text}>Choose a task to see what its squad handed in.</Text>
      </PageCard>
    );
  }
  return (
    <>
      <TaskCard s={s} task={task} />
      {task.parts.length > 0 ? <Parts s={s} task={task} phone={phone} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  none: { paddingVertical: Space.lg, textAlign: 'center' },
  top: { alignItems: 'flex-start' },
  file: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
  fileName: { flex: 1, minWidth: 140 },
  track: { flex: 1, height: 10, borderRadius: Radii.pill, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radii.pill, backgroundColor: Maple.success },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 40, paddingHorizontal: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSelected },
  headText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  part: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 52, paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  who: { gap: Space.xxs, alignItems: 'flex-start' },
  colWho: { flex: 5, minWidth: 0 },
  colRole: { flex: 4, minWidth: 0 },
  colEvidence: { flex: 4, minWidth: 0 },
  colAct: { width: 104 },
  standing: { alignItems: 'flex-end', gap: Space.xxs },
  more: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  bar: { width: 340 },
  foot: { justifyContent: 'space-between', gap: Space.sm },
});
