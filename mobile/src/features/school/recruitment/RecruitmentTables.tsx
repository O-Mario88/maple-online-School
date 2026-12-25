/** Recruitment & transitions' people (Edwin's School Connect mockup 20): the prospective learners and those offered a place. */
import { type ReactNode, useState } from 'react';
import { type StyleProp, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Card, Pill } from '@/features/portal/PortalParts';

import { type AdmittedRow, PAGE_SIZE, type ProspectRow } from './recruitment';
import { CardTitle, type Room } from './RecruitmentCards';

/** The rows ticked, by id. */
export interface Ticks {
  on: readonly number[];
  set: (ids: readonly number[]) => void;
}

function Box({ label, checked, onPress, disabled }: { label: string; checked: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Tap label={label} role="checkbox" checked={checked} disabled={disabled} onPress={onPress} style={s.boxTap} hoverStyle={s.hover}>
      <View style={[s.box, checked && s.boxOn, disabled && s.boxOff]}>{checked ? <Icon name="tick" size={14} color={Maple.white} /> : null}</View>
    </Tap>
  );
}

const flip = (ids: readonly number[], id: number): number[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

function AllBox({ what, ids, ticks }: { what: string; ids: readonly number[]; ticks: Ticks }) {
  const all = ids.length > 0 && ids.every((id) => ticks.on.includes(id));
  const others = ticks.on.filter((id) => !ids.includes(id));
  return <Box label={all ? `Untick every ${what} shown` : `Tick every ${what} shown`} checked={all} disabled={ids.length === 0} onPress={() => ticks.set(all ? others : [...others, ...ids])} />;
}

type Cell = { text: string; style: StyleProp<TextStyle> };

/** A person's row: columns on a desk, a stacked card on a phone. */
function PersonRow({ room, box, name, cells, pill, action, end = s.colAction }: { room: Room; box: ReactNode; name: string; cells: Cell[]; pill: ReactNode; action: ReactNode; end?: StyleProp<ViewStyle> }) {
  const who = (
    <View style={[s.who, room === 'phone' ? s.fill : s.colName]}>
      <Icon name="user" size={18} color={Maple.navy} />
      <Text style={[s.name, s.fill]}>{name}</Text>
    </View>
  );
  if (room === 'phone') {
    return (
      <View style={[s.rowPhone, s.rule]}>
        <View style={s.rowTop}>
          {box}
          {who}
          <View>{pill}</View>
        </View>
        <Text style={[s.cell, s.under]}>{cells.map((c) => c.text).join(' · ')}</Text>
        <View style={s.under}>{action}</View>
      </View>
    );
  }
  return (
    <View style={[s.tr, s.rule]}>
      {box}
      {who}
      {cells.slice(0, 2).map((c, i) => (
        <Text key={i} style={[s.cell, c.style]}>
          {c.text}
        </Text>
      ))}
      <View style={s.colStatus}>{pill}</View>
      {cells.slice(2).map((c, i) => (
        <Text key={i} style={[s.cell, c.style]}>
          {c.text}
        </Text>
      ))}
      <View style={end}>{action}</View>
    </View>
  );
}

function Pages({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const step = (label: string, icon: 'chevronLeft' | 'chevronRight', to: number) => {
    const off = to < 1 || to > pages;
    return (
      <Tap label={label} onPress={() => onPage(to)} disabled={off} style={[s.pageBtn, off && s.off]} hoverStyle={s.hover}>
        <Icon name={icon} size={18} color={Maple.navy} />
      </Tap>
    );
  };
  return (
    <View style={s.pages}>
      {step('Previous page', 'chevronLeft', page - 1)}
      <Text style={s.small}>
        Page {page} of {pages}
      </Text>
      {step('Next page', 'chevronRight', page + 1)}
    </View>
  );
}

interface ProspectsProps {
  rows: ProspectRow[];
  school: string;
  room: Room;
  ticks: Ticks;
  onInvite: (learners: readonly number[]) => void;
  onReview: (row: ProspectRow) => void;
}

export function ProspectsCard({ rows, school, room, ticks, onInvite, onReview }: ProspectsProps) {
  const [wanted, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(wanted, pages);
  const first = (page - 1) * PAGE_SIZE;
  const shown = rows.slice(first, first + PAGE_SIZE);
  const canInvite = shown.filter((r) => r.action === 'invite').map((r) => r.learner);
  const action = (r: ProspectRow) => {
    if (r.action === 'invited') return <Text style={s.small}>{r.invited}</Text>;
    if (r.action === 'review') return <Button label="Review" accessibilityHint={`Opens ${r.name}’s application`} size="compact" variant="secondary" block onPress={() => onReview(r)} />;
    return <Button label="Invite to apply" accessibilityHint={`Invites ${r.name}`} size="compact" block onPress={() => onInvite([r.learner])} />;
  };
  return (
    <Card style={s.card}>
      <View style={[s.head, room === 'phone' && s.headPhone]}>
        <CardTitle title="Prospective learners (external candidates)" line={`People interested in joining ${school}`} />
        <Button label={ticks.on.length > 0 ? `Invite to apply (${ticks.on.length})` : 'Invite to apply'} icon="userPlus" block={room === 'phone'} onPress={() => onInvite(ticks.on)} />
      </View>
      <View>
        {room === 'phone' ? null : (
          <View style={s.tr}>
            <AllBox what="learner you can invite" ids={canInvite} ticks={ticks} />
            <Text style={[s.th, s.colName]}>Name</Text>
            <Text style={[s.th, s.colContext]}>Current context</Text>
            <Text style={[s.th, s.colInterest]}>Interest</Text>
            <Text style={[s.th, s.colStatus]}>Status</Text>
            <Text style={[s.th, s.colLast]}>Last activity</Text>
            <View style={s.colAction} />
          </View>
        )}
        {shown.map((r) => (
          <PersonRow
            key={r.learner}
            room={room}
            name={r.name}
            box={<Box label={`Choose ${r.name}`} checked={ticks.on.includes(r.learner)} disabled={r.action !== 'invite'} onPress={() => ticks.set(flip(ticks.on, r.learner))} />}
            cells={[
              { text: r.context, style: s.colContext },
              { text: r.interest, style: s.colInterest },
              { text: r.last, style: s.colLast },
            ]}
            pill={<Pill label={r.status.label} tone={r.status.tone} icon="tick" />}
            action={action(r)}
          />
        ))}
        {rows.length === 0 ? <Text style={[s.cell, s.none]}>Nobody yet. Learners appear here when they save your school, send you an exam application or start an admission application.</Text> : null}
      </View>
      {pages > 1 ? (
        <View style={s.foot}>
          <Text style={s.small}>{`Showing ${first + 1}–${first + shown.length} of ${rows.length}`}</Text>
          <Pages page={page} pages={pages} onPage={setPage} />
        </View>
      ) : null}
    </Card>
  );
}

interface AdmittedProps {
  rows: AdmittedRow[];
  room: Room;
  ticks: Ticks;
  onConfirm: (ids: readonly number[]) => void;
}

export function AdmittedCard({ rows, room, ticks, onConfirm }: AdmittedProps) {
  return (
    <Card style={s.card}>
      <View style={[s.head, room === 'phone' && s.headPhone]}>
        <CardTitle title="Admitted learners" line="Offered a place · Awaiting enrolment confirmation" />
        {ticks.on.length > 1 ? <Button label={`Confirm ${ticks.on.length} enrolments`} block={room === 'phone'} onPress={() => onConfirm(ticks.on)} /> : null}
      </View>
      <View>
        {room === 'phone' ? null : (
          <View style={s.tr}>
            <AllBox what="admitted learner" ids={rows.map((r) => r.id)} ticks={ticks} />
            <Text style={[s.th, s.colName]}>Name</Text>
            <Text style={[s.th, s.colGroup]}>Year group</Text>
            <Text style={[s.th, s.colLast]}>Offer date</Text>
            <Text style={[s.th, s.colStatus]}>Status</Text>
            <View style={s.colConfirm} />
          </View>
        )}
        {rows.map((r) => (
          <PersonRow
            key={r.id}
            room={room}
            end={s.colConfirm}
            name={r.name}
            box={<Box label={`Choose ${r.name}`} checked={ticks.on.includes(r.id)} onPress={() => ticks.set(flip(ticks.on, r.id))} />}
            cells={[
              { text: r.group, style: s.colGroup },
              { text: r.offered, style: s.colLast },
            ]}
            pill={<Pill label="Admitted" tone="green" icon="tick" />}
            action={<Button label="Confirm enrolment" accessibilityHint={`Confirms ${r.name}’s place`} size="compact" block onPress={() => onConfirm([r.id])} />}
          />
        ))}
        {rows.length === 0 ? <Text style={[s.cell, s.none]}>Nobody is waiting. A learner appears here once you offer them a place.</Text> : null}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  card: { padding: Space.lg, gap: Space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  headPhone: { flexDirection: 'column', alignItems: 'stretch' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 52, paddingVertical: Space.xs },
  rule: { borderTopWidth: 1, borderTopColor: Maple.border },
  th: { ...TypeScale.label, color: Maple.navy },
  who: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  name: { ...TypeScale.button, color: Maple.navy },
  cell: { ...TypeScale.bodySecondary, color: Maple.navy },
  small: { ...TypeScale.meta, color: Maple.body },
  none: { paddingVertical: Space.lg, color: Maple.body },
  colName: { flex: 1.25, minWidth: 0 },
  colContext: { flex: 1.3, minWidth: 0 },
  colInterest: { flex: 1.05, minWidth: 0 },
  colGroup: { flex: 1, minWidth: 0 },
  colStatus: { width: 138, alignItems: 'flex-start' },
  colLast: { width: 84 },
  colAction: { width: 136 },
  colConfirm: { width: 156 },
  rowPhone: { gap: Space.sm, paddingVertical: Space.md },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  under: { marginLeft: 44 + Space.sm },
  boxTap: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control },
  box: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: Maple.secondary, borderRadius: Space.xs, backgroundColor: Maple.surface },
  boxOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  boxOff: { borderColor: Maple.disabledBorder, backgroundColor: Maple.disabledSurface },
  hover: { backgroundColor: Maple.blueSoft },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Space.sm },
  pages: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  pageBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control },
  off: { opacity: 0.4 },
});
