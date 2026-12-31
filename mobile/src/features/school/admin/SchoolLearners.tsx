/** Learners in your school, above the import on Rosters: who is in which class, who can sign in, and what to do for one. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Loading } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { type Pick, PickMenu } from '@/features/command/users-growth/PickMenu';
import { Card, Pill } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY, WHITE } from '@/features/portal/tokens';
import type { LearnersDesk, NewBadge, SchoolLearner } from '@/lib/school/learners';

import { Cell, type Column, DataTable, MiniBtn, Search } from '../kit/AdminKit';
import { AskParentBox } from '../plans/PlanBoxes';
import { InviteBox } from './InviteBox';
import { BadgeBox, PrintBadgesBox, PutInClassBox } from './LearnerBoxes';
import { EndLinkBox, LeaveBox } from './LeavingBoxes';

const NO_CLASS = 'none';
const STATUSES: readonly Pick[] = [
  { key: 'active', label: 'Active' },
  { key: 'left', label: 'Left the school' },
];
const LEAVE: Pick = { key: 'leave', label: 'Transfer or withdraw', icon: 'logout', danger: true };
const ACTIONS: readonly Pick[] = [
  { key: 'class', label: 'Put in a class', icon: 'people' },
  { key: 'badge', label: 'Sign-in badge', icon: 'qr' },
  { key: 'pay', label: 'Ask the parent to pay', icon: 'mail' },
  { key: 'link', label: 'End a parent’s link', icon: 'unlink' },
  LEAVE,
];
const LEARNER_BOXES = { class: PutInClassBox, link: EndLinkBox, leave: LeaveBox };
type LearnerBox = keyof typeof LEARNER_BOXES | 'badge' | 'pay';
type Box = { kind: 'badges' | 'invite' } | { kind: LearnerBox; learner: SchoolLearner };

/** What the school can do for a learner: one who has left has only their leaving to open, where the school recorded it. */
export function actionsFor(x: SchoolLearner): readonly Pick[] {
  if (!x.active) return x.departure ? [LEAVE] : [];
  return ACTIONS.filter((a) => a.key !== 'link' || x.parents.length > 0);
}

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "5 learners · 1 not in a class yet · 2 have no sign-in badge" */
export function countsLine({ learners, no_class, no_badge }: { learners: number; no_class: number; no_badge: number }, phone: boolean): string {
  return [
    counted(learners, 'learner', 'learners'),
    ...(no_class > 0 ? [`${no_class} not in a class yet`] : []),
    ...(no_badge > 0 && !phone ? [`${no_badge} ${no_badge === 1 ? 'has' : 'have'} no sign-in badge`] : []),
  ].join(' · ');
}

const BadgePill = ({ x }: { x: SchoolLearner }) => (x.badge ? <Pill label="Badge ready" tone="green" size={12.5} /> : <Pill label="No badge" tone="grey" size={12.5} />);
/** The class they are in or, for one who has left, were in. */
const classOf = (x: SchoolLearner) => (x.active ? x.class : (x.departure?.class ?? ''));
const needsClass = (x: SchoolLearner) => x.active && !x.class;
const NoClassPill = () => <Pill label="No class yet" tone="orange" size={12.5} />;

function PickButton({ label, picks, chosen, onPick }: { label: string; picks: readonly Pick[]; chosen: string; onPick: (key: string) => void }) {
  const shown = picks.find((p) => p.key === chosen)?.label ?? picks[0].label;
  return (
    <PickMenu label={`${label}: ${shown}`} picks={picks} chosen={chosen} onPick={onPick}>
      <View style={s.pick}>
        <Text style={s.pickText}>{shown}</Text>
        <Icon name="chevronDown" size={16} color={NAVY} />
      </View>
    </PickMenu>
  );
}

function RowOptions({ x, onPick }: { x: SchoolLearner; onPick: (b: Box) => void }) {
  const picks = actionsFor(x);
  if (picks.length === 0) return null;
  return (
    <PickMenu label={`Options for ${x.name}`} picks={picks} onPick={(key) => onPick({ kind: key as LearnerBox, learner: x })}>
      <View style={s.dots}>
        <Icon name="more" size={20} color={BLUE} />
      </View>
    </PickMenu>
  );
}

const columnsFor = (open: (b: Box) => void): readonly Column<SchoolLearner>[] => [
  { label: 'Learner', flex: 1.5, minWidth: 150, render: (x) => <Cell strong>{x.name}</Cell> },
  { label: 'Adm. No.', flex: 1.1, minWidth: 100, render: (x) => <Cell>{x.admission || '-'}</Cell> },
  { label: 'Class', flex: 1.3, minWidth: 120, render: (x) => (needsClass(x) ? <NoClassPill /> : <Cell>{classOf(x) || '-'}</Cell>) },
  { label: 'Parent', flex: 1.3, minWidth: 130, render: (x) => <Cell>{x.parents.map((p) => p.name).join(', ') || 'None linked'}</Cell> },
  { label: 'Sign-in', flex: 1.2, minWidth: 120, render: (x) => <BadgePill x={x} /> },
  { label: ' ', width: 48, align: 'right', render: (x) => <RowOptions x={x} onPick={open} /> },
];

function PhoneRow({ x, last, open }: { x: SchoolLearner; last: boolean; open: (b: Box) => void }) {
  return (
    <View style={[s.row, !last && s.rowLine]}>
      <View style={s.grow}>
        <Text style={s.name}>{x.name}</Text>
        <Text style={s.meta}>{[x.admission, classOf(x)].filter(Boolean).join(' · ')}</Text>
      </View>
      <View>{needsClass(x) ? <NoClassPill /> : <BadgePill x={x} />}</View>
      <RowOptions x={x} onPick={open} />
    </View>
  );
}

const nothingFound = (desk: LearnersDesk) =>
  desk.page?.counts.learners === 0 && desk.view.status === 'active' ? 'No learners yet. Import them below, or add one by hand.' : 'No learner matches.';

export function SchoolLearnersCard({ desk, print, phone = false }: { desk: LearnersDesk; print: (badges: readonly NewBadge[]) => void; phone?: boolean }) {
  const [box, setBox] = useState<Box | null>(null);
  const { page, view, setView } = desk;
  const close = () => setBox(null);
  const OneLearner = box && 'learner' in box && box.kind !== 'badge' && box.kind !== 'pay' ? LEARNER_BOXES[box.kind] : null;
  const classes: readonly Pick[] = [{ key: '', label: 'All classes' }, { key: NO_CLASS, label: 'No class yet' }, ...(page?.streams ?? []).map((x) => ({ key: String(x.id), label: x.name }))];
  const search = <Search placeholder="Name or admission number" value={view.q} onChange={(q) => setView({ q })} style={phone ? undefined : s.search} />;
  const list = page ? (
    <>
      {phone ? (
        page.learners.map((x, i) => <PhoneRow key={x.id} x={x} last={i === page.learners.length - 1} open={setBox} />)
      ) : (
        <DataTable columns={columnsFor(setBox)} rows={page.learners} rowKey={(x) => String(x.id)} />
      )}
      {page.learners.length === 0 ? <Text style={s.meta}>{nothingFound(desk)}</Text> : null}
      {page.learners.length < page.count ? (
        <View style={s.more}>
          <Text style={s.meta}>{`Showing ${page.learners.length} of ${page.count}`}</Text>
          {desk.more ? <MiniBtn label="Show more" onPress={desk.more} /> : null}
        </View>
      ) : null}
    </>
  ) : desk.failed ? (
    <View style={s.failed}>
      <ErrorText message="Could not load the learners." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={desk.retry} />
    </View>
  ) : (
    <Loading label="Loading the learners" />
  );
  return (
    <Card style={s.card}>
      <View style={[s.head, phone && s.headPhone]}>
        <View style={phone ? undefined : s.grow}>
          <Text style={s.title} accessibilityRole="header">
            Learners in your school
          </Text>
          {page ? <Text style={s.meta}>{countsLine(page.counts, phone)}</Text> : null}
        </View>
        <View style={s.tools}>
          <MiniBtn label={phone ? 'Badges' : 'Print badges'} icon="print" onPress={() => setBox({ kind: 'badges' })} />
          <MiniBtn label="Invite a learner" icon="mail" onPress={() => setBox({ kind: 'invite' })} />
        </View>
      </View>
      {phone ? (
        search
      ) : (
        <View style={s.tools}>
          {search}
          <PickButton label="Class" picks={classes} chosen={view.cls} onPick={(cls) => setView({ cls })} />
          <PickButton label="Status" picks={STATUSES} chosen={view.status} onPick={(status) => setView({ status: status === 'left' ? 'left' : 'active' })} />
        </View>
      )}
      <View>{list}</View>
      {OneLearner && box && 'learner' in box ? <OneLearner desk={desk} learner={box.learner} onClose={close} /> : null}
      {box?.kind === 'badge' ? <BadgeBox desk={desk} learner={box.learner} onClose={close} print={print} /> : null}
      {box?.kind === 'pay' ? <AskParentBox calls={desk.plans} learner={box.learner} onClose={close} /> : null}
      {box?.kind === 'invite' ? <InviteBox desk={desk} onClose={close} /> : null}
      {box?.kind === 'badges' ? <PrintBadgesBox desk={desk} onClose={close} print={print} /> : null}
    </Card>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  card: { gap: Space.sm, marginBottom: 18, padding: 18 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  headPhone: { flexDirection: 'column', alignItems: 'flex-start' },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: NAVY },
  meta: { fontSize: 13.5, lineHeight: 19, color: BODY },
  tools: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  search: { width: 300 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: 40, paddingHorizontal: 14, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  pickText: { fontSize: 14, color: NAVY },
  dots: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: Space.sm },
  rowLine: { borderBottomWidth: 1, borderBottomColor: Maple.border },
  name: { fontSize: 14.5, lineHeight: 20, fontWeight: '600', color: NAVY },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, paddingTop: Space.sm },
  failed: { alignItems: 'flex-start', gap: Space.sm },
});
