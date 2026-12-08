/**
 * Maple Command › Payment Transactions Centre (/command/finance/transactions) on the fee payments schools take,
 * drawn like the design's transactions centre: headline figures, then each payment with its school, invoice,
 * method, provider, amount, state and receipt. Nothing stores refunds, chargebacks, settlements, reconciliation
 * or provider reports for Maple, so those tabs are left out; the payer's number and the learner are never shown.
 */
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { CmdStat, KpiGrid, Panel } from '@/features/command/kit/CmdParts';
import { CmdHead } from '@/features/command/kit/CommandFrame';
import { Pill } from '@/features/portal/PortalParts';
import { BLUE } from '@/features/portal/tokens';
import { Cell, type Column, DataTable, PageHead } from '@/features/school/kit/AdminKit';

import { useCommandTransactions } from './transactions-api';
import { type TransactionRow, transactionsFromApi, type TransactionsView } from './transactions-data';

const SUBTITLE = 'Fee payments across every school: what was collected, what waits on the payer, and what failed.';
const NO_PAYMENTS = 'No fee payments yet';
const pillSize = TypeScale.meta.fontSize - 1.5;

/** A failed payment's reason, else its receipt. */
const detail = (r: TransactionRow) => r.note || r.receipt;

const COLUMNS: readonly Column<TransactionRow>[] = [
  { label: 'Date & Time', flex: 1.3, render: (r) => <Cell small>{r.when}</Cell> },
  { label: 'School', flex: 1.4, render: (r) => <Cell small strong>{r.school}</Cell> },
  { label: 'Invoice', flex: 1, render: (r) => <Cell small>{r.invoice}</Cell> },
  { label: 'Method', flex: 1.4, render: (r) => <Cell small>{`${r.method} · ${r.provider}`}</Cell> },
  { label: 'Amount', flex: 1, align: 'right', render: (r) => <Cell small strong>{r.amount}</Cell> },
  { label: 'Status', width: 150, render: (r) => <Pill label={r.status} tone={r.tone} size={pillSize} /> },
  { label: 'Receipt or Reason', flex: 1.3, render: (r) => <Cell small>{detail(r)}</Cell> },
];

function useView() {
  const q = useCommandTransactions();
  const view = useMemo(() => (q.data ? transactionsFromApi(q.data) : undefined), [q.data]);
  return { view, failed: q.isError, retry: () => void q.refetch() };
}

function NotLoaded({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (!failed) return <Loading label="Loading payment transactions" />;
  return (
    <View style={s.phone}>
      <ErrorText message="Could not load payment transactions." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={retry} />
    </View>
  );
}

function Desk({ title, v }: { title: string; v: TransactionsView }) {
  return (
    <View style={s.page}>
      <CmdHead icon="wallet" title={title} subtitle={SUBTITLE} />
      <View style={s.kpis}>
        {v.kpis.map((k) => (
          <CmdStat key={k.label} k={k} style={s.grow} />
        ))}
      </View>
      <Panel title="All Transactions" icon={<Icon name="wallet" size={20} color={BLUE} />}>
        {v.rows.length ? <DataTable columns={COLUMNS} rows={v.rows} rowKey={(r) => r.key} compact /> : <EmptyState icon="wallet" title={NO_PAYMENTS} />}
      </Panel>
    </View>
  );
}

function Phone({ title, v }: { title: string; v: TransactionsView }) {
  return (
    <View style={s.phone}>
      <PageHead title={title} subtitle={SUBTITLE} phone />
      <KpiGrid items={v.kpis} title="Fee Payments" subtitle="Counted from every school's payments." />
      <Panel title="All Transactions" icon={<Icon name="wallet" size={20} color={BLUE} />}>
        {v.rows.length ? null : <EmptyState icon="wallet" title={NO_PAYMENTS} />}
        {v.rows.map((r) => (
          <View key={r.key} style={s.card}>
            <View style={s.line}>
              <Text style={[s.name, s.grow]}>{r.school}</Text>
              <Text style={s.amount}>{r.amount}</Text>
            </View>
            <View style={s.line}>
              <Text style={[s.meta, s.grow]}>{`${r.method} · ${r.provider}`}</Text>
              <Pill label={r.status} tone={r.tone} size={pillSize} />
            </View>
            <Text style={s.meta}>{[r.when, r.invoice, detail(r)].filter(Boolean).join(' · ')}</Text>
          </View>
        ))}
      </Panel>
    </View>
  );
}

/** The live page for a real build; `title` names the route it opened from. */
export function LiveTransactions({ title = 'Payment Transactions Centre' }: { title?: string }) {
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
