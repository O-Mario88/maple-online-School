/**
 * Maple Command › Subscription Management (/command/finance/subscriptions) on real plans and payers, drawn
 * like the design's page: headline counts, the plans on sale with how many pay for each, and each payer's
 * plan and standing. Maple keeps no record of billing cycles, renewals, failed payments or recurring-revenue
 * history, and nothing here changes a subscription, so the design's trend, alerts and actions are left out.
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

import { useCommandSubscriptions } from './subscriptions-api';
import { type PayerRow, type PlanRow, subscriptionsFromApi, type SubscriptionsView } from './subscriptions-data';

const SUBTITLE = 'The plans on sale for learners, teachers and schools, who pays for each, and where every payer stands.';
const NO_PLANS = 'No plans yet';
const NO_PAYERS = 'No subscriptions yet';
const pillSize = TypeScale.meta.fontSize - 1.5;

const PLAN_COLUMNS: readonly Column<PlanRow>[] = [
  { label: 'Plan', flex: 1.4, render: (p) => <Cell small strong>{p.name}</Cell> },
  { label: 'For', flex: 0.8, render: (p) => <Cell small>{p.payer}</Cell> },
  { label: 'Price', flex: 1.4, render: (p) => <Cell small>{p.price}</Cell> },
  { label: 'Paying', flex: 0.6, align: 'right', render: (p) => <Cell small strong>{p.paying}</Cell> },
  { label: 'Status', width: 96, render: (p) => <Pill label={p.onSale ? 'On sale' : 'Retired'} tone={p.onSale ? 'green' : 'grey'} size={pillSize} /> },
];

const PAYER_COLUMNS: readonly Column<PayerRow>[] = [
  { label: 'Subscriber', flex: 1.5, render: (r) => <PersonCell name={r.name} size={30} /> },
  { label: 'Type', width: 80, render: (r) => <Pill label={r.payer} tone={r.payer === 'School' ? 'blue' : 'purple'} size={pillSize} /> },
  { label: 'Plan', flex: 1.1, render: (r) => <Cell small>{r.plan}</Cell> },
  { label: 'Standing', width: 130, render: (r) => <Pill label={r.status} tone={r.tone} size={pillSize} /> },
  { label: 'When', flex: 1.3, render: (r) => <Cell small>{r.when}</Cell> },
];

function useView() {
  const q = useCommandSubscriptions();
  const view = useMemo(() => (q.data ? subscriptionsFromApi(q.data) : undefined), [q.data]);
  return { view, failed: q.isError, retry: () => void q.refetch() };
}

function NotLoaded({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (!failed) return <Loading label="Loading subscriptions" />;
  return (
    <View style={s.phone}>
      <ErrorText message="Could not load subscriptions." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={retry} />
    </View>
  );
}

function Desk({ title, v }: { title: string; v: SubscriptionsView }) {
  return (
    <View style={s.page}>
      <CmdHead icon="layers" title={title} subtitle={SUBTITLE} />
      <View style={s.kpis}>
        {v.kpis.map((k) => (
          <CmdStat key={k.label} k={k} style={s.grow} />
        ))}
      </View>
      <Panel title="Subscription Plans" icon={<Icon name="layers" size={20} color={GREEN} />}>
        {v.plans.length ? <DataTable columns={PLAN_COLUMNS} rows={v.plans} rowKey={(p) => p.key} compact /> : <EmptyState icon="layers" title={NO_PLANS} />}
      </Panel>
      <Panel title="Subscribers" icon={<Icon name="people" size={20} color={BLUE} />}>
        {v.subscriptions.length ? <DataTable columns={PAYER_COLUMNS} rows={v.subscriptions} rowKey={(r) => r.key} compact /> : <EmptyState icon="people" title={NO_PAYERS} />}
      </Panel>
    </View>
  );
}

function Phone({ title, v }: { title: string; v: SubscriptionsView }) {
  return (
    <View style={s.phone}>
      <PageHead title={title} subtitle={SUBTITLE} phone />
      <KpiGrid items={v.kpis} title="Subscription Metrics" subtitle="Counted from every payer's free month and plan." />
      <Panel title="Subscription Plans" icon={<Icon name="layers" size={20} color={GREEN} />}>
        {v.plans.length ? null : <EmptyState icon="layers" title={NO_PLANS} />}
        {v.plans.map((p) => (
          <View key={p.key} style={s.card}>
            <View style={s.line}>
              <Text style={[s.name, s.grow]}>{p.name}</Text>
              <Pill label={p.onSale ? 'On sale' : 'Retired'} tone={p.onSale ? 'green' : 'grey'} size={pillSize} />
            </View>
            <Text style={s.meta}>{`${p.payer} · ${p.price} · ${p.paying} paying`}</Text>
          </View>
        ))}
      </Panel>
      <Panel title="Subscribers" icon={<Icon name="people" size={20} color={BLUE} />}>
        {v.subscriptions.length ? null : <EmptyState icon="people" title={NO_PAYERS} />}
        {v.subscriptions.map((r) => (
          <View key={r.key} style={s.card}>
            <View style={s.line}>
              <View style={s.grow}>
                <PersonCell name={r.name} sub={`${r.payer} · ${r.plan}`} size={36} />
              </View>
              <Pill label={r.status} tone={r.tone} size={pillSize} />
            </View>
            <Text style={s.meta}>{r.when}</Text>
          </View>
        ))}
      </Panel>
    </View>
  );
}

/** The live page for a real build. */
export function LiveSubscriptions({ title = 'Subscription Management' }: { title?: string }) {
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
  meta: { ...TypeScale.meta, color: Maple.body },
});
