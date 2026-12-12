import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ComboChart } from '@/features/command/kit/CmdCharts';
import { type Kpi, OutlineBtn, PageStrip, PrimaryBtn, RangeBox } from '@/features/command/kit/CmdParts';
import { expected, matchDeposit, type ReconStatus, reconStatus, reconSummary, resolveDifference, variance } from '@/features/command/logic/payments';
import type { SettlementsBooks } from '@/features/command/settlements/settlements-data';
import { Pill } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY, RED, TONES, type Tone, WHITE } from '@/features/portal/tokens';
import { type Column, DataTable, Search, useSelection } from '@/features/school/kit/AdminKit';
import type { IconName } from '@/lib/icons';
import { toast } from '@/lib/toast';
import type { BatchRow } from '@/mock/command-center/pf-payments';

import { amount, type FormAsk, FormModal } from './FinForm';
import { CheckList, FinDesk, type FinMe, FinHead, FinPanel, FinPhone, FinStats, FinTabs, num, PhoneRow, type Promo, ProviderBadge, RingLegend, ugx } from './FinKit';
import { Maple } from '@/constants/maple';

type D = SettlementsBooks;

/** The page's data: the sample's platform finance, or Maple's settlement batches from the API in real builds. */
export interface SettlementsData {
  platformFinance: { me: FinMe; payments: SettlementsBooks };
}

/** What the page's controls do in real builds; each answers with the API's refusal, if any. */
export interface SettlementsLive {
  sync: () => Promise<{ created?: number; error?: string }>;
  match: (b: BatchRow, deposit: number) => Promise<string | undefined>;
  resolve: (b: BatchRow, note: string) => Promise<string | undefined>;
  escalate: (b: BatchRow) => Promise<string | undefined>;
}
const PER_PAGE = 10;
const TABS = ['Overview', 'Provider Settlements', 'Reconciliation', 'Differences & Exceptions', 'Payout Batches', 'Refunds & Chargebacks', 'Bank Deposits', 'History'] as const;
const STATUS_TONE: Readonly<Record<ReconStatus, Tone>> = { Reconciled: 'green', Difference: 'orange', Investigate: 'red', 'Pending Match': 'blue' };
export const SETTLEMENTS_PROMO: Promo = { icon: 'building', color: Maple.blue, title: 'Settlement & Reconciliation', body: 'Match platform payments, fees, refunds and bank deposits.' };
const RANGES = ['Oct 1 – Oct 31, 2026', 'Sep 1 – Sep 30, 2026'];
const SAMPLE_TODAY = 'Oct 31, 2026';
export const SETTLEMENTS_SEARCH = 'Search settlements, batch ID, provider, reference or amount...';

/** Part of a whole as the page writes it, or 0% when there is no whole yet. */
const share = (n: number, of: number) => `${of ? ((n / of) * 100).toFixed(1) : '0.0'}%`;

/** A large amount in the ring's centre: UGX 4.86B, UGX 12.40M. */
function shortUgx(n: number): string {
  if (n >= 1e9) return `UGX ${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `UGX ${(n / 1e6).toFixed(2)}M`;
  return ugx(n);
}

function useSettlements(d: D, live?: SettlementsLive) {
  const [kept, setList] = useState<readonly BatchRow[]>(d.batches);
  const list = live ? d.batches : kept;
  const [tab, setTab] = useState<string>(TABS[0]);
  const [provider, setProvider] = useState('All Providers');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [ask, setAsk] = useState<FormAsk | null>(null);
  const [synced, setSynced] = useState(false);
  const [log, setLog] = useState<readonly string[]>([]);
  const [selected, toggle] = useSelection();
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const inTab = (b: BatchRow) => (tab === 'Differences & Exceptions' || tab === 'Reconciliation' ? reconStatus(b) !== 'Reconciled' : tab === 'Bank Deposits' ? b.deposit !== null : true);
    return list.filter((b) => inTab(b) && (provider === 'All Providers' || b.provider === provider) && (!q || `${b.id} ${b.provider} ${b.period}`.toLowerCase().includes(q)));
  }, [list, tab, provider, query]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const p = Math.min(page, pages);
  const rows = shown.slice((p - 1) * PER_PAGE, p * PER_PAGE);
  const update = (b: BatchRow) => setList((prev) => prev.map((x) => (x.id === b.id ? b : x)));
  const note = (line: string) => setLog((l) => [`${d.today ?? SAMPLE_TODAY} • ${line}`, ...l]);

  const manage = (b: BatchRow) =>
    setAsk({
      title: b.id,
      body: `${b.provider} • ${b.period}. Expected ${ugx(expected(b))}; bank deposit ${b.deposit === null ? 'not matched yet' : ugx(b.deposit)}; variance ${ugx(variance(b))}.`,
      fields: [
        { key: 'action', label: 'Action', kind: 'choice', options: ['Match bank deposit', 'Resolve difference', 'Escalate to provider'] },
        { key: 'amount', label: 'Deposit amount (UGX, for matching)', kind: 'number', initial: b.deposit === null ? '' : String(b.deposit) },
        { key: 'note', label: 'Explanation (for resolving)', kind: 'text', placeholder: 'MTN late fee deducted at source' },
      ],
      confirm: 'Apply',
      onSubmit: async (v) => {
        if (v.action === 'Match bank deposit') {
          const n = amount(v.amount);
          if (!n) return 'Enter the amount that reached the bank.';
          const next = matchDeposit(b, n);
          if (live) {
            const err = await live.match(b, n);
            if (err) return err;
          } else update(next);
          note(`${b.id} matched to a deposit of ${ugx(n)}`);
          toast(reconStatus(next) === 'Reconciled' ? `${b.id} reconciled.` : `${b.id} matched with a variance of ${ugx(variance(next))}: ${reconStatus(next)}.`);
          return undefined;
        }
        if (v.action === 'Resolve difference') {
          const r = resolveDifference(b, v.note);
          if (r.error) return r.error;
          if (live) {
            const err = await live.resolve(b, v.note.trim());
            if (err) return err;
            note(`${b.id} resolved: ${v.note.trim()}`);
            toast(
              variance(b) < 0
                ? `${b.id} reconciled. Journal posted: Dr 5010 Payment Gateway Fees (${ugx(Math.abs(variance(b)))}).`
                : `${b.id} reconciled. ${ugx(variance(b))} stays in 2190 Unidentified Receipts for review.`,
            );
            return undefined;
          }
          update(r.batch);
          note(`${b.id} resolved: ${v.note.trim()}`);
          toast(`${b.id} reconciled. Journal posted: Dr ${r.entry?.[0].account}, Cr ${r.entry?.[1].account} (${ugx(Math.abs(variance(b)))}).`);
          return undefined;
        }
        if (variance(b) === 0 && b.deposit !== null) return `${b.id} has nothing to escalate.`;
        if (live) {
          const err = await live.escalate(b);
          if (err) return err;
        }
        note(`${b.id} escalated to ${b.provider}`);
        toast(`Ticket opened with ${b.provider} settlement support for ${b.id}. Replies land in Differences & Exceptions.`);
        return undefined;
      },
    });
  const upload = () => {
    const pending = list.filter((b) => b.deposit === null);
    setAsk({
      title: 'Upload bank statement',
      body: 'Each statement line is matched to a provider batch by amount and reference. Unmatched lines become exceptions.',
      fields: [
        { key: 'account', label: 'Bank account', kind: 'choice', options: d.bankAccounts },
        { key: 'batch', label: 'Batch to match', kind: 'choice', options: pending.length ? pending.map((b) => b.id) : ['No unmatched batches'] },
        { key: 'amount', label: 'Deposit on the statement (UGX)', kind: 'number', placeholder: '9250000' },
      ],
      confirm: 'Upload & Match',
      onSubmit: async (v) => {
        const b = pending.find((x) => x.id === v.batch);
        if (!b) return 'Every batch is already matched.';
        const n = amount(v.amount);
        if (!n) return 'Enter the deposit amount from the statement.';
        const next = matchDeposit(b, n);
        if (live) {
          const err = await live.match(b, n);
          if (err) return err;
        } else update(next);
        note(`Statement from ${v.account} matched to ${b.id}`);
        toast(`${b.id} ${reconStatus(next) === 'Reconciled' ? 'reconciled' : `matched with a ${ugx(variance(next))} variance`}.`);
        return undefined;
      },
    });
  };
  const sync = () => {
    if (live) {
      void live.sync().then((r) => {
        if (r.error) {
          toast(r.error);
          return;
        }
        setSynced(true);
        const made = r.created ?? 0;
        note(`Provider data synced: ${made} new batch${made === 1 ? '' : 'es'}`);
        toast(made ? `Synced: ${made} new settlement batch${made === 1 ? '' : 'es'} from the days before today.` : 'Synced: every day before today is already in a batch.');
      });
      return;
    }
    setSynced(true);
    note('Provider data synced: 6 providers, 24 batches');
    toast('Synced Stripe, Flutterwave, Paystack, MTN MoMo, Airtel Money and Pesapal. 24 batches are current.');
  };
  const now = reconSummary(list);
  const seed = reconSummary(d.batches);
  const t0 = d.settlementTotals;
  const exp = t0.expected;
  const deposits = t0.deposits + now.deposits - seed.deposits;
  const reconciled = t0.reconciled + now.reconciled - seed.reconciled;
  const unreconciled = Math.max(0, t0.unreconciled + now.unreconciled - seed.unreconciled);
  const exceptions = Math.max(0, t0.exceptions + now.exceptions - seed.exceptions);
  const pct = (n: number) => share(n, exp);
  const stats: readonly Kpi[] = [d.settlementStats[0], { ...d.settlementStats[1], value: ugx(deposits), caption: `${pct(deposits)} of expected` }, { ...d.settlementStats[2], value: ugx(reconciled), caption: pct(reconciled) }, { ...d.settlementStats[3], value: ugx(unreconciled) }, d.settlementStats[4], d.settlementStats[5]];
  const pick = (t: string) => {
    setTab(t);
    setPage(1);
  };
  return { d, list, rows, shown, tab, setTab: pick, provider, setProvider, query, setQuery, page: p, pages, setPage, ask, setAsk, manage, upload, sync, synced, log, stats, reconciled, exp, unreconciled, exceptions, selected, toggle, ranges: d.ranges ?? RANGES };
}
type U = ReturnType<typeof useSettlements>;

const money = (n: number) => num(n);

function cols(d: D): readonly Column<BatchRow>[] {
  return [
    { label: 'Settlement Batch', width: 118, render: (b) => <Text style={styles.linkCell} numberOfLines={1}>{b.id}</Text> },
    {
      label: 'Provider',
      width: 116,
      render: (b) => (
        <View style={styles.inline}>
          <ProviderBadge name={b.provider} color={d.providerColor[b.provider] ?? Maple.faint} size={20} />
          <Text style={styles.cellStrong} numberOfLines={1}>
            {b.provider}
          </Text>
        </View>
      ),
    },
    { label: 'Period', width: 92, render: (b) => <Text style={styles.cell} numberOfLines={1}>{b.period}</Text> },
    { label: 'Transactions', width: 70, align: 'center', render: (b) => <Text style={[styles.cell, styles.center]}>{num(b.transactions)}</Text> },
    { label: 'Gross Amount', flex: 1, align: 'right', render: (b) => <Text style={[styles.cell, styles.right]} numberOfLines={1}>{money(b.gross)}</Text> },
    { label: 'Provider Fees', width: 74, align: 'right', render: (b) => <Text style={[styles.cell, styles.right]} numberOfLines={1}>{money(b.fees)}</Text> },
    { label: 'Refunds', width: 66, align: 'right', render: (b) => <Text style={[styles.cell, styles.right]} numberOfLines={1}>{money(b.refunds)}</Text> },
    { label: 'Net (Expected)', flex: 1, align: 'right', render: (b) => <Text style={[styles.cell, styles.right]} numberOfLines={1}>{money(expected(b))}</Text> },
    { label: 'Deposit (Actual)', flex: 1, align: 'right', render: (b) => <Text style={[styles.cell, styles.right]} numberOfLines={1}>{b.deposit === null ? '—' : money(b.deposit)}</Text> },
    { label: 'Variance', width: 96, align: 'right', render: (b) => <Text style={[styles.cell, styles.right, variance(b) < 0 && styles.red]} numberOfLines={1}>{variance(b) ? `${variance(b) < 0 ? '−' : '+'}${num(Math.abs(variance(b)))}` : '0'}</Text> },
    { label: 'Status', width: 88, align: 'center', render: (b) => <Pill label={reconStatus(b)} tone={STATUS_TONE[reconStatus(b)]} size={10.5} /> },
  ];
}

/** The chart's top, in millions: the sample's 600, or room above the highest day in real builds. */
function chartTop(f: D['flow'], sample: boolean): number {
  if (sample) return 600;
  const high = Math.max(0, ...f.expected, ...f.deposit, ...f.reconciled);
  if (high <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(high));
  return Math.ceil((high * 1.1) / step) * step;
}

function Flow({ d, phone = false }: { d: D; phone?: boolean }) {
  const f = d.flow;
  const top = chartTop(f, !d.ranges);
  return (
    <FinPanel icon="chart" title="Settlement Flow" style={!phone && styles.flow}>
      <ComboChart
        labels={f.labels}
        bars={[
          { name: 'Expected Settlement', color: Maple.blue, values: f.expected },
          { name: 'Actual Bank Deposit', color: Maple.blueLine, values: f.deposit },
        ]}
        line={{ name: 'Reconciled Value', color: Maple.successText, values: f.reconciled, dots: true }}
        max={top}
        lineMax={top}
        rightAxis={false}
        every={phone ? 2 : 1}
        height={phone ? 190 : 176}
        format={(v) => (v ? (top < 10 ? `${v.toFixed(1)}M` : `${Math.round(v)}M`) : '0')}
      />
      <View style={styles.legend}>
        {(
          [
            ['Expected Settlement', Maple.blue],
            ['Actual Bank Deposit', Maple.blueLine],
            ['Reconciled Value', Maple.successText],
          ] as const
        ).map(([l, c]) => (
          <View key={l} style={styles.inline}>
            <View style={[styles.dot, { backgroundColor: c }]} />
            <Text style={styles.cell}>{l}</Text>
          </View>
        ))}
      </View>
    </FinPanel>
  );
}

function Status({ u, phone = false }: { u: U; phone?: boolean }) {
  const parts = u.d.reconParts;
  const rate = share(u.reconciled, u.exp).slice(0, -1);
  return (
    <FinPanel icon="layers" title="Reconciliation Status" style={!phone && styles.status}>
      <RingLegend phone={phone} size={150} center={`${rate}%`} caption="Reconciled" parts={parts.map((p) => ({ ...p, display: num(p.value) }))} />
      <View style={styles.variance}>
        <Icon name="check" size={16} color={TONES.green.solid} />
        <Text style={[styles.cell, styles.flex]}>Variance (Expected vs Actual):</Text>
        <Text style={styles.cellStrong}>{`${ugx(u.unreconciled)} (${share(u.unreconciled, u.exp)})`}</Text>
      </View>
    </FinPanel>
  );
}

function Progress({ u }: { u: U }) {
  const t = u.d.settlementTotals;
  return (
    <FinPanel icon="clipboard" title="Reconciliation Progress">
      <CheckList
        items={[
          { mark: 'ok', text: 'Imported provider settlements', right: `✓ ${u.d.providerCounts.length} providers${u.synced ? ' · just now' : ''}`, rightTone: 'green' },
          { mark: 'ok', text: 'Uploaded bank deposits', right: `✓ ${u.d.bankAccounts.length} bank accounts`, rightTone: 'green' },
          { mark: 'ok', text: 'Auto-matched transactions', right: `✓ ${num(t.autoMatched)} (${t.matchedPct}%)`, rightTone: 'green' },
          { mark: u.exceptions ? 'warn' : 'ok', text: 'Exceptions to review', right: `${u.exceptions} (${share(u.exceptions, u.d.ranges ? t.batches : t.autoMatched)})` },
        ]}
      />
      <PrimaryBtn label="Review Exceptions" icon="arrowRight" onPress={() => u.setTab('Differences & Exceptions')} />
    </FinPanel>
  );
}

function Differences({ u }: { u: U }) {
  const icons: Readonly<Record<string, IconName>> = { building: 'building', undo: 'undo', help: 'help' };
  return (
    <FinPanel icon="alert" title="Top Settlement Differences" onAll={() => u.setTab('Differences & Exceptions')}>
      {u.d.topDifferences.map((x, i) => (
        <View key={`${x.label}-${i}`} style={styles.diff}>
          <Icon name={icons[x.icon]} size={17} color={BLUE} />
          <Text style={[styles.td, styles.flex]}>{x.label}</Text>
          <Text style={[styles.td, styles.red, styles.bold]}>{ugx(x.amount)}</Text>
        </View>
      ))}
      {u.log.slice(0, 3).map((l) => (
        <Text key={l} style={styles.cell}>
          {l}
        </Text>
      ))}
    </FinPanel>
  );
}

function Breakdown({ u, phone = false }: { u: U; phone?: boolean }) {
  return (
    <FinPanel icon="poll" title="Settlement Breakdown (This Month)">
      <RingLegend phone={phone} size={150} center={shortUgx(u.d.settlementTotals.expected)} caption="Settlements" parts={u.d.breakdown.map((b) => ({ label: b.label, value: b.pct, color: b.color }))} />
    </FinPanel>
  );
}

function ProviderChips({ u }: { u: U }) {
  const chips = [{ label: 'All Providers', count: u.d.settlementTotals.batches }, ...u.d.providerCounts];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.chips}>
        {chips.map((c) => {
          const on = u.provider === c.label;
          return (
            <Pressable key={c.label} style={[styles.chip, on && styles.chipOn]} onPress={() => u.setProvider(c.label)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${c.label}, ${c.count}`}>
              {c.label !== 'All Providers' ? <ProviderBadge name={c.label} color={u.d.providerColor[c.label] ?? Maple.faint} size={20} /> : null}
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{`${c.label} (${c.count})`}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

/** Maple Command › Finance › Settlement Reconciliation on the desktop reference. */
export function SettlementsDesk({ c, live }: { c: SettlementsData; live?: SettlementsLive }) {
  const u = useSettlements(c.platformFinance.payments, live);
  const [range, setRange] = useState(u.ranges[0] ?? '');
  return (
    <FinDesk c={c} sub="Settlements" search={SETTLEMENTS_SEARCH} promo={SETTLEMENTS_PROMO}>
      <FinHead
        icon="layers"
        title="Settlement Reconciliation"
        subtitle="Match provider transactions, fees, refunds, chargebacks, payout batches and bank deposits."
        right={
          <>
            <RangeBox value={range} options={u.ranges} onChange={setRange} width={220} />
            <OutlineBtn label="Sync Provider Data" icon="sync" onPress={u.sync} />
            <OutlineBtn label="Upload Bank Statement" icon="upload" onPress={u.upload} />
          </>
        }
      />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} />
      <FinStats items={u.stats} />
      <View style={styles.row}>
        <Flow d={u.d} />
        <Status u={u} />
        <View style={styles.side}>
          <Progress u={u} />
        </View>
      </View>
      <View style={styles.row}>
        <View style={[styles.tableCard, styles.flex]}>
          <ProviderChips u={u} />
          <FinPanel icon="people" title={`Settlement Batches (${u.d.settlementTotals.batches})`} right={<Search placeholder="Search by batch ID, provider or reference..." value={u.query} onChange={u.setQuery} style={styles.search} />} style={styles.plain}>
            <DataTable columns={cols(u.d)} rows={u.rows} rowKey={(b) => b.id} check selected={u.selected} onToggle={u.toggle} compact menu onMenu={u.manage} onRowPress={u.manage} />
            <PageStrip label={`Showing 1 – ${u.rows.length} of ${u.d.settlementTotals.batches} settlement batches`} page={u.page} pages={u.pages} onPage={u.setPage} />
          </FinPanel>
        </View>
        <View style={styles.side}>
          <Differences u={u} />
          <Breakdown u={u} />
        </View>
      </View>
      <FormModal ask={u.ask} onClose={() => u.setAsk(null)} />
    </FinDesk>
  );
}

/** The phone version: tiles, reconciliation status and progress, the chart and batch cards. */
export function SettlementsPhone({ c, live }: { c: SettlementsData; live?: SettlementsLive }) {
  const u = useSettlements(c.platformFinance.payments, live);
  return (
    <FinPhone c={c} title="Settlements" subtitle="Match provider batches, fees, refunds and bank deposits.">
      <FinStats items={u.stats} phone title="Settlement Metrics" />
      <View style={styles.inline}>
        <PrimaryBtn label="Upload Statement" icon="upload" onPress={u.upload} style={styles.flex} />
        <OutlineBtn label="Sync" icon="sync" onPress={u.sync} />
      </View>
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} phone />
      <Status u={u} phone />
      <Progress u={u} />
      <Flow d={u.d} phone />
      <ProviderChips u={u} />
      {u.rows.map((b) => (
        <PhoneRow
          key={b.id}
          lead={<ProviderBadge name={b.provider} color={u.d.providerColor[b.provider] ?? Maple.faint} size={36} />}
          title={b.id}
          sub={`${b.provider} • ${b.period} • expected ${ugx(expected(b))}${variance(b) ? ` • variance ${ugx(variance(b))}` : ''}`}
          pill={<Pill label={reconStatus(b)} tone={STATUS_TONE[reconStatus(b)]} size={11} />}
          onPress={() => u.manage(b)}
        />
      ))}
      <Differences u={u} />
      <Breakdown u={u} phone />
      <FormModal ask={u.ask} onClose={() => u.setAsk(null)} />
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stack: { gap: 12 },
  side: { width: 340, gap: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  flow: { flex: 1.1 },
  status: { flex: 1 },
  tableCard: { gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  plain: { padding: 0, borderWidth: 0 },
  search: { width: 300 },
  cell: { fontSize: 10.5, color: BODY },
  cellStrong: { flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: NAVY },
  linkCell: { fontSize: 11, fontWeight: '600', color: BLUE },
  td: { fontSize: 12.5, color: NAVY },
  bold: { fontWeight: '800' },
  red: { color: RED },
  right: { textAlign: 'right' },
  center: { textAlign: 'center' },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  variance: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: LINE },
  diff: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 36, paddingHorizontal: 14, borderRadius: 9, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  chipOn: { borderColor: BLUE, backgroundColor: BLUE },
  chipText: { fontSize: 13, fontWeight: '600', color: NAVY },
  chipTextOn: { color: WHITE },
});
