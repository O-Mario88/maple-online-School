/**
 * Maple Command › Finance › Settlements, as the approved mockup draws it, on Maple's settlement batches from the Go
 * API: the month's expected deposits, what reached the bank, what waits to be matched and the net variance; the
 * month's batches by state, the settlement flow and each provider's difference; and the batches table. A batch opens
 * in the drawer to record its deposit, review its difference or read what happened. "Sync from ledger" makes the
 * batches for the days before today; "Record deposit" opens the oldest batch still waiting for its deposit.
 */
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';
import { OutlineBtn, PrimaryBtn } from '@/features/command/kit/CmdParts';
import { useTitleType } from '@/features/command/kit/CommandFrame';
import { BODY, LINE, NAVY, WHITE } from '@/features/portal/tokens';
import { toast } from '@/lib/toast';

import { type SettlementActions, SettlementDrawer } from './SettlementDrawer';
import { Card, KpiStrip, ProviderMark } from './SettlementParts';
import { BatchesTable, Flow, Progress, type TableView, TopDifferences } from './SettlementSections';
import { ALL_PROVIDERS, type ApiSettlements, compact, monthLabel, num, overview, providersOf, rowsOf, type SettlementRow, shownIn, STATUSES, TABS } from './settlements-model';

const EXCEPTIONS = 'Differences & exceptions';

export function SettlementsPage({ data, month, onMonth, actions, wide }: { data: ApiSettlements; month: string; onMonth: (m: string) => void; actions: SettlementActions; wide: boolean }) {
  const rows = useMemo(() => rowsOf(data), [data]);
  const o = useMemo(() => overview(rows), [rows]);
  const [tab, setTab] = useState<string>(TABS[0]);
  const [provider, setProvider] = useState(ALL_PROVIDERS);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<string>(STATUSES[0]);
  const [open, setOpen] = useState<SettlementRow | null>(null);
  const [syncing, setSyncing] = useState(false);
  const pending = rows.filter((r) => r.status === 'Pending match');
  const shown = shownIn(rows, { tab, provider, query, status });
  const v: TableView = { provider, setProvider, query, setQuery, status, setStatus };

  const sync = async () => {
    if (syncing) return;
    setSyncing(true);
    const a = await actions.sync();
    setSyncing(false);
    if (a.error) return toast(a.error);
    toast(a.created ? `Made ${a.created} settlement ${a.created === 1 ? 'batch' : 'batches'} from the ledger.` : 'Every day before today is already in a batch.');
  };
  const record = () => {
    const oldest = [...pending].sort((a, b) => a.day.localeCompare(b.day))[0];
    if (!oldest) return toast('Every batch this month has its deposit.');
    setOpen(oldest);
  };

  const kpis = [
    { label: 'Expected deposits', value: compact(o.expected) },
    { label: 'Bank deposits', value: compact(o.deposits) },
    { label: 'Pending match', value: compact(o.pending) },
    { label: 'Net variance', value: compact(o.netVariance), color: o.netVariance < 0 ? Maple.warningText : undefined },
  ];
  const months = data.months.length ? data.months : [month];
  // Accounting's title and line: 32 and 15.5 on screen whatever scale the page is drawn at.
  const type = useTitleType();
  return (
    <View style={styles.page}>
      <View style={[styles.head, !wide && styles.headPhone]}>
        <View style={styles.flex}>
          <Text style={[styles.title, wide ? type.title : styles.titlePhone]} accessibilityRole="header">
            Settlements
          </Text>
          <Text style={[styles.sub, wide && type.line]}>Reconcile provider payments with bank deposits.</Text>
        </View>
        <View style={[styles.actions, !wide && styles.actionsPhone]}>
          <MonthPicker month={month} months={months} onMonth={onMonth} />
          <OutlineBtn label="Record deposit" icon="plus" onPress={record} />
          <PrimaryBtn label={syncing ? 'Syncing…' : 'Sync from ledger'} icon="sync" onPress={() => void sync()} />
        </View>
      </View>
      <Tabs tab={tab} onTab={setTab} exceptions={o.counts.exceptions} phone={!wide} />
      <KpiStrip items={kpis} phone={!wide} />
      {tab === 'History' ? (
        <History data={data} />
      ) : (
        <>
          {tab === TABS[0] ? (
            <View style={[styles.cards, !wide && styles.cardsPhone]}>
              <Progress o={o} phone={!wide} />
              <Flow o={o} />
              <TopDifferences o={o} onReview={() => setTab(EXCEPTIONS)} />
            </View>
          ) : null}
          <BatchesTable key={`${tab}|${provider}|${query}|${status}|${month}`} rows={shown} providers={providersOf(rows)} v={v} phone={!wide} onOpen={setOpen} />
        </>
      )}
      {open ? <SettlementDrawer key={open.ref} row={open} pending={open.status === 'Pending match' ? pending : []} actions={actions} wide={wide} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}

function MonthPicker({ month, months, onMonth }: { month: string; months: readonly string[]; onMonth: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.monthWrap}>
      <Pressable style={styles.month} onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`Month: ${monthLabel(month)}`} accessibilityState={{ expanded: open }}>
        <Icon name="calendar" size={18} color={NAVY} />
        <Text style={styles.monthText}>{monthLabel(month)}</Text>
        <Icon name="chevronDown" size={16} color={NAVY} />
      </Pressable>
      {open ? (
        <View style={styles.menu}>
          {months.map((m) => (
            <Pressable
              key={m}
              style={[styles.menuItem, m === month && styles.menuOn]}
              onPress={() => {
                setOpen(false);
                onMonth(m);
              }}
              accessibilityRole="menuitem">
              <Text style={styles.monthText}>{monthLabel(m)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The underlined tabs; on a phone they scroll sideways in one line. */
function Tabs({ tab, onTab, exceptions, phone }: { tab: string; onTab: (t: string) => void; exceptions: number; phone: boolean }) {
  const Line = phone ? ScrollView : View;
  return (
    <View style={styles.tabsWrap}>
      <Line {...(phone ? { horizontal: true, showsHorizontalScrollIndicator: false, contentContainerStyle: styles.tabsPhone } : { style: styles.tabs })} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t === tab;
          return (
            <Pressable key={t} style={[styles.tab, on && styles.tabOn]} onPress={() => onTab(t)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>
                {t}
              </Text>
              {t === EXCEPTIONS && exceptions ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{exceptions}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </Line>
    </View>
  );
}

const STEP: Readonly<Record<string, string>> = { created: 'Batch made from the ledger', matched: 'Bank deposit matched', escalated: 'Escalated to the provider', resolved: 'Difference resolved' };

/** What happened to the month's batches, newest first. */
function History({ data }: { data: ApiSettlements }) {
  return (
    <Card style={styles.history}>
      <Text style={styles.histTitle} accessibilityRole="header">
        History
      </Text>
      {data.history.length ? (
        data.history.map((s, i) => (
          <View key={`${s.reference}-${s.kind}-${i}`} style={[styles.step, i > 0 && styles.stepRule]}>
            <ProviderMark provider={s.provider} size={38} />
            <View style={styles.flex}>
              <Text style={styles.stepTitle}>{`${STEP[s.kind] ?? s.kind} · ${s.reference}`}</Text>
              <Text style={styles.stepSub}>{`${s.provider} · ${new Date(s.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${s.note ? ` · “${s.note}”` : ''}`}</Text>
            </View>
            {s.amount ? <Text style={styles.stepAmount}>{`UGX ${num(s.amount)}`}</Text> : null}
          </View>
        ))
      ) : (
        <Text style={styles.stepSub}>Nothing has happened to this month’s batches yet.</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  page: { gap: 22 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 16, zIndex: 2 },
  headPhone: { flexDirection: 'column', alignItems: 'stretch' },
  title: { fontWeight: '800', color: NAVY },
  titlePhone: { fontSize: 27, letterSpacing: -0.5 },
  sub: { marginTop: 2, fontSize: 15, color: BODY },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actionsPhone: { flexWrap: 'wrap' },
  monthWrap: { position: 'relative', zIndex: 3 },
  month: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  monthText: { fontSize: 15, fontWeight: '600', color: NAVY },
  menu: { position: 'absolute', top: 48, left: 0, right: 0, minWidth: 180, padding: 6, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  menuItem: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8 },
  menuOn: { backgroundColor: Maple.blueSoft },
  tabsWrap: { borderBottomWidth: 1, borderColor: LINE },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 30 },
  tabsPhone: { flexDirection: 'row', columnGap: 24 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14, borderBottomWidth: 3, borderColor: 'transparent', marginBottom: -1 },
  tabOn: { borderColor: Maple.blue },
  tabText: { fontSize: 16, fontWeight: '600', color: BODY },
  tabTextOn: { color: Maple.blue, fontWeight: '700' },
  badge: { minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.warningSoft },
  badgeText: { fontSize: 13, fontWeight: '800', color: Maple.warningText },
  cards: { flexDirection: 'row', alignItems: 'stretch', gap: 20 },
  cardsPhone: { flexDirection: 'column' },
  history: { gap: 4 },
  histTitle: { fontSize: 22, fontWeight: '800', color: NAVY, marginBottom: 10 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  stepRule: { borderTopWidth: 1, borderColor: LINE },
  stepTitle: { fontSize: 15.5, fontWeight: '700', color: NAVY },
  stepSub: { marginTop: 2, fontSize: 14, color: BODY },
  stepAmount: { fontSize: 15, fontWeight: '700', color: NAVY },
});
