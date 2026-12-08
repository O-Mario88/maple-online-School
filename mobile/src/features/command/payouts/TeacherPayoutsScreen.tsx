/**
 * Maple Command › Teacher Payouts (/command/finance/payouts and /command/finance/teacher-payables) on real
 * earnings, drawn like the design's payout centre: headline figures, then what Maple owes each teacher and
 * the withdrawals teachers made. Teachers withdraw their own earnings at once, so the design's approval
 * queue, retries, disputes, risk scores and exports have nothing behind them and are left out.
 */
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { CmdStat, KpiGrid, Panel, PersonCell } from '@/features/command/kit/CmdParts';
import { CmdHead } from '@/features/command/kit/CommandFrame';
import { Pill } from '@/features/portal/PortalParts';
import { BLUE, GREEN } from '@/features/portal/tokens';
import { Cell, type Column, DataTable, PageHead } from '@/features/school/kit/AdminKit';

import { useTeacherPayouts } from './teacher-payouts-api';
import { type PayoutRow, payoutsFromApi, type PayoutsView, type TeacherOwedRow } from './teacher-payouts-data';

const SUBTITLE = 'What Maple owes each teacher, what waits in escrow until classes finish, and the withdrawals teachers made.';
const NO_EARNINGS = 'No teacher has earnings yet';
const NO_PAYOUTS = 'No teacher has withdrawn yet';
const pillSize = TypeScale.meta.fontSize - 1.5;

const OWED_COLUMNS: readonly Column<TeacherOwedRow>[] = [
  { label: 'Teacher', flex: 1.4, render: (r) => <PersonCell name={r.name} size={30} /> },
  { label: 'Earned', flex: 1, align: 'right', render: (r) => <Cell small>{r.earned}</Cell> },
  { label: 'In Escrow', flex: 1, align: 'right', render: (r) => <Cell small>{r.escrow}</Cell> },
  { label: 'Paid Out', flex: 1, align: 'right', render: (r) => <Cell small>{r.paidOut}</Cell> },
  { label: 'Owed', flex: 1, align: 'right', render: (r) => <Cell small strong>{r.owed}</Cell> },
];

const PAYOUT_COLUMNS: readonly Column<PayoutRow>[] = [
  { label: 'Date & Time', flex: 1.3, render: (p) => <Cell small>{p.when}</Cell> },
  { label: 'Teacher', flex: 1.2, render: (p) => <Cell small strong>{p.name}</Cell> },
  { label: 'Method', flex: 1.1, render: (p) => <Cell small>{`${p.method} · ${p.destination}`}</Cell> },
  { label: 'Amount', flex: 1, align: 'right', render: (p) => <Cell small strong>{p.amount}</Cell> },
  { label: 'Status', width: 96, render: (p) => <Pill label={p.status} tone={p.tone} size={pillSize} /> },
  { label: 'Reference', flex: 1.2, render: (p) => <Cell small>{p.reference}</Cell> },
];

function useView() {
  const q = useTeacherPayouts();
  const view = useMemo(() => (q.data ? payoutsFromApi(q.data) : undefined), [q.data]);
  return { view, failed: q.isError, retry: () => void q.refetch() };
}

function NotLoaded({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (!failed) return <Loading label="Loading teacher payouts" />;
  return (
    <View style={s.phone}>
      <ErrorText message="Could not load teacher payouts." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={retry} />
    </View>
  );
}

function Desk({ title, v }: { title: string; v: PayoutsView }) {
  return (
    <View style={s.page}>
      <CmdHead icon="wallet" title={title} subtitle={SUBTITLE} />
      <View style={s.kpis}>
        {v.kpis.map((k) => (
          <CmdStat key={k.label} k={k} style={s.grow} />
        ))}
      </View>
      <Panel title="What Maple Owes Teachers" icon={<Icon name="wallet" size={20} color={BLUE} />}>
        {v.teachers.length ? <DataTable columns={OWED_COLUMNS} rows={v.teachers} rowKey={(r) => r.key} compact /> : <EmptyState icon="wallet" title={NO_EARNINGS} />}
      </Panel>
      <Panel title="Withdrawals" icon={<Icon name="check" size={20} color={GREEN} />}>
        {v.payouts.length ? <DataTable columns={PAYOUT_COLUMNS} rows={v.payouts} rowKey={(p) => p.key} compact /> : <EmptyState icon="check" title={NO_PAYOUTS} />}
      </Panel>
    </View>
  );
}

function Phone({ title, v }: { title: string; v: PayoutsView }) {
  return (
    <View style={s.phone}>
      <PageHead title={title} subtitle={SUBTITLE} phone />
      <KpiGrid items={v.kpis} title="Teacher Money" subtitle="Counted from teachers' earnings and withdrawals." />
      <Panel title="What Maple Owes Teachers" icon={<Icon name="wallet" size={20} color={BLUE} />}>
        {v.teachers.length ? null : <EmptyState icon="wallet" title={NO_EARNINGS} />}
        {v.teachers.map((r) => (
          <View key={r.key} style={s.card}>
            <View style={s.line}>
              <View style={s.grow}>
                <PersonCell name={r.name} size={36} />
              </View>
              <Text style={s.amount}>{r.owed}</Text>
            </View>
            <Text style={s.meta}>{`Earned ${r.earned} · In escrow ${r.escrow} · Paid out ${r.paidOut}`}</Text>
          </View>
        ))}
      </Panel>
      <Panel title="Withdrawals" icon={<Icon name="check" size={20} color={GREEN} />}>
        {v.payouts.length ? null : <EmptyState icon="check" title={NO_PAYOUTS} />}
        {v.payouts.map((p) => (
          <View key={p.key} style={s.card}>
            <View style={s.line}>
              <Text style={[s.name, s.grow]}>{p.name}</Text>
              <Text style={s.amount}>{p.amount}</Text>
            </View>
            <View style={s.line}>
              <Text style={[s.meta, s.grow]}>{`${p.method} · ${p.destination}`}</Text>
              <Pill label={p.status} tone={p.tone} size={pillSize} />
            </View>
            <Text style={s.meta}>{`${p.when} · ${p.reference}`}</Text>
          </View>
        ))}
      </Panel>
    </View>
  );
}

/** The live page for a real build; `title` names the route it opened from. */
export function LiveTeacherPayouts({ title = 'Teacher Payouts' }: { title?: string }) {
  const { wide } = useShell();
  const { view, failed, retry } = useView();
  return (
    <Screen width="wide">
      {!view ? <NotLoaded failed={failed} retry={retry} /> : wide ? <Desk title={title} v={view} /> : <Phone title={title} v={view} />}
    </Screen>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  page: { gap: Space.md - 2 },
  kpis: { flexDirection: 'row', gap: Space.md - 2 },
  phone: { gap: Space.sm },
  card: { gap: Space.xs, padding: Space.sm, borderRadius: Radii.panel - 2, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  name: { ...TypeScale.label, color: Maple.navy },
  amount: { ...TypeScale.label, color: Maple.navy },
  meta: { ...TypeScale.meta, color: Maple.body },
});
