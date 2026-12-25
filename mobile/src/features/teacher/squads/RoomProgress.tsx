/**
 * Whether being in the squad helped each learner on their own (Edwin: "Maple should evaluate whether participating in a
 * squad actually improves each learner's independent understanding"). It compares two pieces of work each learner did
 * alone. Beside it, and apart from any mark, stands how each took part: messages and their own parts of the group work
 * (Edwin, 24 December 2026: "include messages, not time online"). Learners keep the squad's order: it is no ranking.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { Face, PageCard } from '@/features/learner/activity/parts';

import { type Change, changeOf, type IndependentMark, partSays, type ProgressRow, progressSummary, shareOf } from './squad-room';
import { TASK_LABEL } from './squads-page';
import { Badge, Columns, Quietly } from './squads-parts';
import type { RoomProps } from './SquadWorkspace';

const SUPPORT = { alone: '', helped: ' · done with help', unknown: ' · help not recorded' } as const;
const markOf = (m: IndependentMark | null): string => (m ? `${m.marks}/${m.max} (${shareOf(m)}%)${SUPPORT[m.support]}` : 'Not assessed yet');

const TONE: Readonly<Record<Change['kind'], { readonly bg: string; readonly fg: string }>> = {
  up: { bg: Maple.successSoft, fg: Maple.successText },
  same: { bg: Maple.blueSelected, fg: Maple.blueText },
  down: { bg: Maple.goldTint, fg: Maple.warningText },
  waiting: { bg: Maple.subtle, fg: Maple.secondary },
  unlike: { bg: Maple.subtle, fg: Maple.secondary },
};

function saysOf({ kind, points }: Change): string {
  if (kind === 'waiting') return 'Waiting for work';
  if (kind === 'unlike') return 'Can’t compare';
  if (kind === 'same') return 'No change';
  return `${kind === 'up' ? '+' : '−'}${Math.abs(points ?? 0)} points`;
}

function Row({ r, phone }: { r: ProgressRow; phone: boolean }) {
  const change = changeOf(r);
  const pill = <Badge label={saysOf(change)} {...TONE[change.kind]} />;
  const cell = (label: string, m: IndependentMark | null) => (
    <View style={phone ? styles.cellPhone : styles.cell}>
      {phone ? <Text style={ui.quiet}>{label}</Text> : null}
      <Text style={ui.text}>{markOf(m)}</Text>
    </View>
  );
  return (
    <View style={[ui.line, styles.row, phone && styles.rowPhone]}>
      <View style={[ui.row, styles.who]}>
        <Face face={r.face} name={r.name} size={36} />
        <Text style={[ui.strong, ui.grow]}>{r.name}</Text>
        {phone ? pill : null}
      </View>
      {cell('Before the squad', r.before)}
      {cell('Latest since', r.after)}
      {phone ? null : <View style={styles.change}>{pill}</View>}
    </View>
  );
}

function PartRow({ r, phone }: { r: ProgressRow; phone: boolean }) {
  const says = partSays(r.took);
  const cell = (label: string, words: string) => (
    <View style={phone ? styles.cellPhone : styles.cell}>
      {phone ? <Text style={ui.quiet}>{label}</Text> : null}
      <Text style={ui.text}>{words}</Text>
    </View>
  );
  return (
    <View style={[ui.line, styles.row, phone && styles.rowPhone]}>
      <View style={[ui.row, styles.who]}>
        <Face face={r.face} name={r.name} size={36} />
        <Text style={[ui.strong, ui.grow]}>{r.name}</Text>
      </View>
      {cell('Messages', says.messages)}
      {cell('Own part of group work', says.parts)}
    </View>
  );
}

const learners = (n: number): string => `${n} ${n === 1 ? 'learner' : 'learners'}`;

export function RoomProgress({ s, squad, room, phone, two }: RoomProps & { two: boolean }) {
  const { better, compared, waiting, unlike } = progressSummary(room.progress);
  const before = room.progress.find((r) => r.before)?.before?.task;
  const after = room.progress.find((r) => r.after)?.after?.task;
  const tasks = s.view.tasks.filter((t) => t.squad === squad.id);
  const part = (
    <PageCard title="Taking part" icon="people">
      <View>
        {phone ? null : (
          <View style={styles.row}>
            <Text style={[ui.label, styles.who]}>Learner</Text>
            <Text style={[ui.label, styles.cell]}>Messages</Text>
            <Text style={[ui.label, styles.cell]}>Own part of group work</Text>
          </View>
        )}
        {room.progress.map((r) => (
          <PartRow key={r.id} r={r} phone={phone} />
        ))}
      </View>
      <Text style={ui.quiet}>Taking part never changes a mark. Time online is not measured, because it does not show studying.</Text>
    </PageCard>
  );
  const main = (
    <PageCard title="Each learner, working alone" icon="chart">
      <Text style={ui.text}>{[before && `Before the squad: ${before}`, after && `Since: ${after}`].filter(Boolean).join('. ') || 'No work on this topic is assessed yet.'}</Text>
      <View>
        {phone ? null : (
          <View style={styles.row}>
            <Text style={[ui.label, styles.who]}>Learner</Text>
            <Text style={[ui.label, styles.cell]}>Before the squad</Text>
            <Text style={[ui.label, styles.cell]}>Latest since</Text>
            <Text style={[ui.label, styles.change]}>Change</Text>
          </View>
        )}
        {room.progress.map((r) => (
          <Row key={r.id} r={r} phone={phone} />
        ))}
      </View>
      <Quietly icon="lock" says="Only the squad’s teachers see this. Learners never see each other’s marks." />
    </PageCard>
  );
  const side = (
    <>
      <PageCard title="Is the squad helping?" icon="target">
        <Text style={ui.title}>{compared > 0 ? `${better} of ${learners(compared)} did better` : 'Too early to say'}</Text>
        <Text style={ui.text}>{compared > 0 ? 'Compared on work each did alone, before the squad and since.' : 'It needs two pieces of work that a learner did alone: one before the squad and one since.'}</Text>
        {waiting > 0 ? <Text style={ui.quiet}>{`${learners(waiting)} not assessed yet.`}</Text> : null}
        {unlike > 0 ? <Text style={ui.quiet}>{`${learners(unlike)} left out: one piece of work was done with help.`}</Text> : null}
        <Text style={ui.quiet}>Better marks can have other causes too. Messages and group work are shown apart, under Taking part.</Text>
      </PageCard>
      <PageCard title="The squad’s group work" icon="people">
        {tasks.map((t) => (
          <View key={t.id} style={ui.between}>
            <Text style={ui.strong}>{t.title}</Text>
            <Text style={ui.quiet}>{TASK_LABEL[t.status]}</Text>
          </View>
        ))}
        {tasks.length === 0 ? <Text style={ui.text}>No group work is set.</Text> : null}
        <Text style={ui.quiet}>A group’s mark is never used as a learner’s own.</Text>
      </PageCard>
    </>
  );
  return two ? (
    <Columns side="right" left={
      <View style={styles.stack}>
        {main}
        {part}
      </View>
    } right={side} />
  ) : (
    <View style={styles.stack}>
      {side}
      {main}
      {part}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 56, paddingVertical: Space.xs },
  rowPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.xs, paddingVertical: Space.sm },
  who: { flex: 5, minWidth: 0 },
  cell: { flex: 5, minWidth: 0 },
  cellPhone: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Space.xs },
  change: { flex: 4, minWidth: 0, alignItems: 'flex-start' },
});
