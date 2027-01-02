import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ComboChart } from '@/features/command/kit/CmdCharts';
import { CmdSelect, type Kpi, OutlineBtn, PageStrip, PhotoDot, PrimaryBtn, exportMenu } from '@/features/command/kit/CmdParts';
import { recordManual, refund, type TxnStatus, txnSummary } from '@/features/command/logic/payments';
import { sharePercent } from '@/features/command/logic/share';
import { Pill } from '@/features/portal/PortalParts';
import { BLUE, BODY, NAVY, TONES, type Tone } from '@/features/portal/tokens';
import { type Column, DataTable, Search, SelectBox, useChoice, useSelection } from '@/features/school/kit/AdminKit';
import { toast } from '@/lib/toast';
import type { TxnRow } from '@/mock/command-center/pf-payments';

import { amount, type FormAsk, FormModal } from './FinForm';
import { CheckList, FinDesk, FinHead, type FinMe, FinPanel, FinPhone, FinStats, FinTabs, num, PhoneRow, type Promo, ProviderBadge, RingLegend, short, ugx } from './FinKit';
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';

/** A payment as the page draws it: the sample's picture is a bundled image, a real one a link. A real payment also
 * carries its key, its day in Kampala and where it is kept (a school's own fees are handled on the school's page). */
export type TxnLine = Omit<TxnRow, 'avatar'> & { avatar?: number | string; key?: string; apiId?: number; day?: string; source?: 'maple' | 'school'; awaiting?: AwaitingRefund };

/** A refund one of Maple's admins asked for, waiting for a second admin to approve it before any money moves. */
export interface AwaitingRefund {
  id: number;
  amount: number;
  reason: string;
  by: string;
}

/** What the page draws: the sample's Payment Transactions Centre, or Maple's own from the API. A real page also knows
 * its window (the 31 days to today) and what its insights compare. */
export interface TxnsBooks {
  txns: readonly TxnLine[];
  txnStats: readonly Kpi[];
  txnTotals: { value: number; count: number; successful: number; pending: number; failed: number; refunded: number; refundedValue: number; chargebacks: number; chargebackValue: number };
  volume: { labels: readonly string[]; value: readonly number[]; count: readonly number[] };
  byProvider: readonly { label: string; value: number }[];
  providerColor: Readonly<Record<string, string>>;
  window?: { label: string; from: string; today: string };
  insight?: { successDelta: string; successUp: boolean; mrr: number; mrrDelta: string; mrrUp: boolean };
}

export interface TxnsData {
  platformFinance: { me: FinMe; payments: TxnsBooks };
}

/** What the API answered: its refusal, or the payment as it now stands. */
export interface TxnOutcome {
  error?: string;
  txn?: TxnLine;
}

/** A real build's controls: each goes to the API, which then answers with the page again. */
export interface TransactionsLive {
  record: (p: { reference: string; customer: string; amount: number; provider: string }) => Promise<TxnOutcome>;
  refund: (t: TxnLine, amount: number, reason: string) => Promise<TxnOutcome>;
  /** A second admin approves (the provider then sends it back) or rejects the refund waiting on a payment. */
  decideRefund: (t: TxnLine, approve: boolean) => Promise<TxnOutcome>;
  retry: (t: TxnLine) => Promise<TxnOutcome>;
  receipt: (t: TxnLine) => Promise<TxnOutcome>;
  exportRows: (rows: readonly TxnLine[]) => void;
}

type D = TxnsBooks;
const PER_PAGE = 10;
const TABS = ['Overview', 'All Transactions', 'Collections', 'Refunds', 'Chargebacks', 'Settlements', 'Reconciliation', 'Provider Reports'] as const;
const STATUS_TONE: Readonly<Record<TxnStatus, Tone>> = { Successful: 'green', Pending: 'orange', Failed: 'red', Refunded: 'purple', Chargeback: 'red' };
const AWAITING_2ND = 'Awaiting 2nd';
/** The status the page shows: a refund waiting for a second admin reads Awaiting 2nd. */
const statusPill = (t: TxnLine, size: number) =>
  t.awaiting ? <Pill label={AWAITING_2ND} tone="orange" size={size} /> : <Pill label={t.status} tone={STATUS_TONE[t.status]} size={size} />;
const TYPE_TONE: Readonly<Record<string, Tone>> = { Subscription: 'purple', 'Learner Plan': 'blue', 'Subject Purchase': 'purple', 'School Fee': 'blue', 'Manual Payment': 'green' };
export const TRANSACTIONS_PROMO: Promo = { icon: 'wallet', color: Maple.blue, title: 'Payment Operations', body: 'Track, reconcile and manage all payments across providers.' };
const PROVIDER_COLORS = [Maple.blue, Maple.warning, Palette.sky600c, Maple.warning, Maple.blue, Maple.successText, Maple.faint];
const CURRENCY = ['UGX (All)', 'UGX', 'KES', 'USD'];
export const TRANSACTIONS_SEARCH = 'Search by transaction ID, student, parent, school, amount or reference...';
const SAMPLE_RANGE = 'Oct 1 – Oct 31, 2026';
const SAMPLE_MRR = 468_750_000;
const SAVED_VIEWS = ['Failed this week', 'Large school payments', 'Mobile Money only'] as const;
const SCHOOL_FEES = 'A school’s own fee payments are refunded, retried and receipted on that school’s Fees page.';
const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
const daysBefore = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);

function useTxns(d: D, live?: TransactionsLive) {
  const [kept, setList] = useState<readonly TxnLine[]>(d.txns);
  const list = live ? d.txns : kept;
  const first = d.window?.label ?? SAMPLE_RANGE;
  const [tab, setTab] = useState<string>(TABS[0]);
  const [query, setQuery] = useState('');
  const [range, setRange, ranges] = useChoice([first, 'Last 7 Days', 'Today']);
  const [provider, setProvider, providers] = useChoice(['All Providers', 'Stripe', 'Flutterwave', 'Paystack', 'Pesapal', 'Mobile Money', 'Airtel Money', 'Bank Transfer']);
  const [type, setType, types] = useChoice(['All Types', 'Subscription', 'Learner Plan', 'Subject Purchase', 'School Fee', 'Manual Payment']);
  const [customer, setCustomer, customers] = useChoice(['All Customers', 'Institution', 'Learner', 'Parent']);
  const [status, setStatus, statuses] = useChoice(['All Statuses', 'Successful', 'Pending', 'Failed', 'Refunded', 'Chargeback']);
  const [currency, setCurrency] = useChoice(CURRENCY);
  const [page, setPage] = useState(1);
  const [ask, setAsk] = useState<FormAsk | null>(null);
  const [selected, toggle] = useSelection();
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const inTab = (t: TxnLine) => (tab === 'Collections' ? t.status === 'Successful' : tab === 'Refunds' ? t.refunded > 0 : tab === 'Chargebacks' ? t.status === 'Chargeback' : true);
    const w = d.window;
    const sampleRecent = (t: TxnLine) => range === first || (range === 'Today' ? t.at.startsWith('Oct 31') : /Oct (2[5-9]|3[01])/.test(t.at));
    const liveRecent = (t: TxnLine, today: string, from: string) =>
      (t.day ?? '') >= (range === first ? from : range === 'Today' ? today : daysBefore(today, WEEK_DAYS - 1));
    const recent = (t: TxnLine) => (w ? liveRecent(t, w.today, w.from) : sampleRecent(t));
    return list.filter(
      (t) =>
        inTab(t) &&
        recent(t) &&
        (provider === 'All Providers' || t.provider === provider) &&
        (type === 'All Types' || t.type === type) &&
        (customer === 'All Customers' || t.kind === customer) &&
        (status === 'All Statuses' || t.status === status) &&
        (!q || `${t.id} ${t.customer} ${t.ref} ${t.amount}`.toLowerCase().includes(q)),
    );
  }, [list, tab, query, range, provider, type, customer, status, first, d.window]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const p = Math.min(page, pages);
  const rows = shown.slice((p - 1) * PER_PAGE, p * PER_PAGE);
  const update = (t: TxnLine) => setList((prev) => prev.map((x) => (x.id === t.id ? t : x)));

  const manageLive = async (t: TxnLine, v: Readonly<Record<string, string>>, act: TransactionsLive): Promise<string | undefined> => {
    if (t.source === 'school') return SCHOOL_FEES;
    if (v.action === 'Approve refund' || v.action === 'Reject refund') {
      const approve = v.action === 'Approve refund';
      const out = await act.decideRefund(t, approve);
      if (out.error) return out.error;
      toast(approve ? `${ugx(t.awaiting?.amount ?? 0)} refunded to ${t.customer} through ${t.provider}.` : `Refund of ${ugx(t.awaiting?.amount ?? 0)} to ${t.customer} rejected.`);
      return undefined;
    }
    if (v.action === 'Refund') {
      const r = refund(t, amount(v.amount), v.reason);
      if (r.error) return r.error;
      const out = await act.refund(t, amount(v.amount), v.reason.trim());
      if (out.error) return out.error;
      toast(`Refund of ${ugx(amount(v.amount))} to ${t.customer} is awaiting a second admin's approval.`);
      return undefined;
    }
    if (v.action === 'Retry payment') {
      if (t.status !== 'Failed') return 'Only failed payments can be retried.';
      const out = await act.retry(t);
      if (out.error) return out.error;
      toast(`Retry sent to ${t.provider}. ${t.customer} gets a payment prompt; it counts once ${t.provider} confirms.`);
      return undefined;
    }
    const out = await act.receipt(t);
    if (out.error) return out.error;
    toast(`Receipt for ${t.id} emailed to ${t.customer.replace(/\.$/, '')}.`);
    return undefined;
  };
  const manage = (t: TxnLine) =>
    setAsk({
      title: t.id,
      body:
        `${t.customer} • ${t.type} via ${t.provider} • ${ugx(t.amount)} • ${t.status}${t.refunded ? ` • refunded ${ugx(t.refunded)}` : ''}` +
        (t.awaiting ? ` • ${AWAITING_2ND}: refund of ${ugx(t.awaiting.amount)} asked by ${t.awaiting.by} (${t.awaiting.reason})` : ''),
      fields: [
        { key: 'action', label: 'Action', kind: 'choice', options: t.awaiting ? ['Approve refund', 'Reject refund', 'Send receipt'] : ['Refund', 'Retry payment', 'Send receipt'] },
        { key: 'amount', label: 'Refund amount (UGX)', kind: 'number', initial: String(t.amount - t.refunded) },
        { key: 'reason', label: 'Reason', kind: 'text', placeholder: 'Duplicate charge' },
      ],
      confirm: 'Apply',
      onSubmit: (v) => {
        if (live) return manageLive(t, v, live);
        if (v.action === 'Refund') {
          const r = refund(t, amount(v.amount), v.reason);
          if (r.error) return r.error;
          update(r.txn);
          toast(`${ugx(amount(v.amount))} refunded to ${t.customer} via ${t.provider}. Deferred revenue and bank entries posted.`);
          return undefined;
        }
        if (v.action === 'Retry payment') {
          if (t.status !== 'Failed') return 'Only failed payments can be retried.';
          update({ ...t, status: 'Pending' });
          toast(`Retry sent to ${t.provider}. ${t.customer} gets a payment prompt.`);
          return undefined;
        }
        toast(`Receipt for ${t.id} sent to ${t.customer}.`);
        return undefined;
      },
    });
  const manual = () =>
    setAsk({
      title: 'Record manual payment',
      body: 'For money received outside the gateways, such as a bank deposit or cash at the office. It is matched against the bank statement later.',
      fields: [
        { key: 'reference', label: 'Reference', kind: 'text', placeholder: 'BNK-20261031-118' },
        { key: 'customer', label: 'Received from', kind: 'text', placeholder: 'Hope Primary School' },
        { key: 'amount', label: 'Amount (UGX)', kind: 'number', placeholder: '2500000' },
        { key: 'provider', label: 'Method', kind: 'choice', options: ['Bank Transfer', 'Cash', 'Mobile Money', 'Cheque'] },
      ],
      confirm: 'Record Payment',
      onSubmit: async (v) => {
        if (live) {
          const r = recordManual(list, { reference: v.reference, customer: v.customer, amount: amount(v.amount), provider: v.provider, at: '' });
          if (r.error) return r.error;
          const out = await live.record({ reference: v.reference.trim(), customer: v.customer.trim(), amount: amount(v.amount), provider: v.provider });
          if (out.error) return out.error;
          toast(`${ugx(amount(v.amount))} from ${v.customer.trim()} recorded.`);
          return undefined;
        }
        const r = recordManual(list, { reference: v.reference, customer: v.customer, amount: amount(v.amount), provider: v.provider, at: 'Oct 31, 2026, 10:30 AM' });
        if (r.error) return r.error;
        const row = r.list[0];
        setList([{ ...row, ref: 'Manual', kind: 'Institution', settlement: '—', currency: 'UGX' }, ...list]);
        toast(`${ugx(row.amount)} from ${row.customer} recorded. Auto Accountant posted Dr Bank, Cr Accounts Receivable.`);
        return undefined;
      },
    });
  const counted = txnSummary(list);
  const seed = txnSummary(d.txns);
  const t0 = d.txnTotals;
  const count = t0.count + counted.count - seed.count;
  const ok = t0.successful + counted.successful - seed.successful;
  const pct = (n: number) => sharePercent(n, count);
  const failed = t0.failed + counted.failed - seed.failed;
  const pending = t0.pending + counted.pending - seed.pending;
  const stats: readonly Kpi[] = [
    { ...d.txnStats[0], value: ugx(t0.value + counted.value - seed.value) },
    { ...d.txnStats[1], value: num(ok), caption: pct(ok) },
    { ...d.txnStats[2], value: num(pending), caption: pct(pending) },
    { ...d.txnStats[3], value: num(failed), caption: pct(failed) },
    { ...d.txnStats[4], value: num(t0.refunded + counted.refunded - seed.refunded), caption: ugx(t0.refundedValue + counted.refundedValue - seed.refundedValue) },
    { ...d.txnStats[5], value: num(t0.chargebacks + counted.chargebacks - seed.chargebacks), caption: ugx(t0.chargebackValue + counted.chargebackValue - seed.chargebackValue) },
  ];
  const exportAll = () => (live ? live.exportRows(shown) : exportMenu('Transactions'));
  const savedViews = () =>
    setAsk({
      title: 'Saved Views',
      body: 'Open a saved set of filters.',
      fields: [{ key: 'view', label: 'View', kind: 'choice', options: [...SAVED_VIEWS] }],
      confirm: 'Open View',
      onSubmit: (v) => {
        clear();
        if (v.view === 'Failed this week') {
          setStatus('Failed');
          setRange('Last 7 Days');
        } else if (v.view === 'Large school payments') setCustomer('Institution');
        else setProvider('Mobile Money');
        setPage(1);
        toast(`${v.view} opened.`);
        return undefined;
      },
    });
  const pick = (t: string) => {
    if (t === 'Settlements' || t === 'Reconciliation') return router.push('/command/finance/settlements' as never);
    if (t === 'Provider Reports') return router.push('/command/finance/integrations' as never);
    setTab(t);
    setPage(1);
  };
  function clear() {
    setProvider('All Providers');
    setType('All Types');
    setCustomer('All Customers');
    setStatus('All Statuses');
    setRange(first);
    setQuery('');
  }
  return { d, rows, shown, tab, setTab: pick, query, setQuery, range, setRange, ranges, provider, setProvider, providers, type, setType, types, customer, setCustomer, customers, status, setStatus, statuses, currency, setCurrency, page: p, pages, setPage, ask, setAsk, manage, manual, stats, clear, selected, toggle, ok, count, failed, exportAll, savedViews };
}
type U = ReturnType<typeof useTxns>;

function Customer({ t }: { t: TxnLine }) {
  return (
    <View style={styles.inline}>
      {t.avatar ? (
        <PhotoDot source={t.avatar} size={24} />
      ) : (
        <View style={styles.crest}>
          <Icon name="building" size={13} color={TONES.green.solid} />
        </View>
      )}
      <View style={styles.flex}>
        <Text style={styles.cellStrong} numberOfLines={1}>
          {t.customer}
        </Text>
        <Text style={styles.cell} numberOfLines={1}>
          {t.ref}
        </Text>
      </View>
    </View>
  );
}

function cols(d: D): readonly Column<TxnLine>[] {
  return [
    { label: 'Date & Time ↓', width: 136, render: (t) => <Text style={styles.cell} numberOfLines={1}>{t.at}</Text> },
    { label: 'Transaction ID', width: 98, render: (t) => <Text style={styles.cell} numberOfLines={1}>{t.id}</Text> },
    { label: 'Customer', flex: 1.4, render: (t) => <Customer t={t} /> },
    { label: 'Type', width: 112, render: (t) => <Pill label={t.type} tone={TYPE_TONE[t.type] ?? 'blue'} size={10.5} /> },
    {
      label: 'Provider',
      width: 122,
      render: (t) => (
        <View style={styles.inline}>
          <ProviderBadge name={t.provider} color={d.providerColor[t.provider] ?? Maple.faint} size={20} />
          <Text style={styles.cellStrong} numberOfLines={1}>
            {t.provider}
          </Text>
        </View>
      ),
    },
    { label: 'Amount', width: 102, align: 'right', render: (t) => <Text style={[styles.cellStrong, styles.right]} numberOfLines={1}>{ugx(t.amount)}</Text> },
    { label: 'Status', width: 90, align: 'center', render: (t) => statusPill(t, 10.5) },
    { label: 'Settlement', width: 78, align: 'center', render: (t) => <Text style={[styles.cell, styles.center]}>{t.settlement}</Text> },
  ];
}

function Filters({ u }: { u: U }) {
  return (
    <View style={styles.filters}>
      <SelectBox label="Date Range" value={u.range} options={u.ranges} onChange={u.setRange} width={202} />
      <SelectBox label="Provider" value={u.provider} options={u.providers} onChange={u.setProvider} width={122} />
      <SelectBox label="Payment Type" value={u.type} options={u.types} onChange={u.setType} width={118} />
      <SelectBox label="Customer Type" value={u.customer} options={u.customers} onChange={u.setCustomer} width={142} />
      <SelectBox label="Status" value={u.status} options={u.statuses} onChange={u.setStatus} width={118} />
      <SelectBox label="Currency" value={u.currency} options={CURRENCY} onChange={u.setCurrency} width={96} />
      <Pressable onPress={u.clear} accessibilityRole="button" accessibilityLabel="Clear filters">
        <Text style={styles.link}>Clear Filters</Text>
      </Pressable>
      <OutlineBtn label="Saved Views" chevron small onPress={u.savedViews} />
    </View>
  );
}

function Volume({ d, phone = false }: { d: D; phone?: boolean }) {
  const [mode, setMode, modes] = useChoice(['Value (UGX)', 'Count']);
  return (
    <FinPanel icon="chart" title="Transaction Volume & Value" right={<CmdSelect value={mode} options={modes} onChange={setMode} width={122} label="Show" />}>
      <ComboChart
        labels={d.volume.labels}
        bars={[{ name: 'Transaction Value (UGX)', color: Maple.blue, values: mode === 'Count' ? d.volume.count.map((c) => c / 2) : d.volume.value }]}
        line={{ name: 'Transaction Count', color: Maple.blue, values: d.volume.count, dots: true }}
        max={500}
        lineMax={1000}
        height={phone ? 190 : 170}
        format={(v) => (v ? `${Math.round(v)}M` : '0')}
        lineFormat={(v) => num(v)}
      />
      <View style={styles.legend}>
        <View style={styles.inline}>
          <View style={[styles.dot, { backgroundColor: Maple.blue }]} />
          <Text style={styles.cell}>Transaction Value (UGX)</Text>
        </View>
        <View style={styles.inline}>
          <View style={[styles.dot, { backgroundColor: Maple.blue }]} />
          <Text style={styles.cell}>Transaction Count</Text>
        </View>
      </View>
    </FinPanel>
  );
}

function Providers({ u, phone = false }: { u: U; phone?: boolean }) {
  const total = u.d.byProvider.reduce((s, p) => s + p.value, 0);
  return (
    <FinPanel icon="layers" title="Payments by Provider">
      <RingLegend phone={phone} compact={!phone} size={112} center={short(total).replace('UGX ', 'UGX\n')} caption="Total Value" parts={u.d.byProvider.map((p, i) => ({ label: p.label, value: p.value, color: PROVIDER_COLORS[i], display: num(p.value) }))} />
    </FinPanel>
  );
}

function Insights({ u }: { u: U }) {
  const i = u.d.insight;
  return (
    <FinPanel icon="sparkle" title="Quick Insights">
      <CheckList
        items={[
          { mark: 'ok', text: `${sharePercent(u.ok, u.count)} payment success rate`, right: i ? `${i.successUp ? '↑ +' : '↓ −'}${i.successDelta} pp` : '↑ +1.6 pp', rightTone: !i || i.successUp ? 'green' : 'red' },
          { mark: 'ok', text: `MRR from subscriptions: ${ugx(i ? i.mrr : SAMPLE_MRR)}`, right: i ? `${i.mrrUp ? '↑ +' : '↓ −'}${i.mrrDelta}%` : '↑ +8.4%', rightTone: !i || i.mrrUp ? 'green' : 'red' },
          { mark: 'fail', text: `${u.failed} failed payments need follow-up` },
          { mark: 'fail', text: `${u.stats[5].value} chargebacks under review` },
          { mark: 'fail', text: `${u.stats[4].value} refunds processed (${u.stats[4].caption})` },
        ]}
      />
    </FinPanel>
  );
}

/** Maple Command › Finance › Payment Transactions Centre on the desktop reference. */
export function TransactionsDesk({ c, live }: { c: TxnsData; live?: TransactionsLive }) {
  const u = useTxns(c.platformFinance.payments, live);
  return (
    <FinDesk c={c} sub="Transactions" search={TRANSACTIONS_SEARCH} promo={TRANSACTIONS_PROMO}>
      <FinHead
        title="Payment Transactions Centre"
        subtitle="All payment events across Stripe, Flutterwave, Paystack, Mobile Money, Pesapal, banks and more."
        right={
          <>
            <OutlineBtn label="Reconcile" icon="sync" onPress={() => router.push('/command/finance/settlements' as never)} />
            <OutlineBtn label="Export" icon="download" chevron onPress={u.exportAll} />
            <OutlineBtn label="Reports" icon="chart" chevron onPress={() => router.push('/command/finance/reports' as never)} />
            <PrimaryBtn label="Record Manual Payment" icon="plus" onPress={u.manual} />
          </>
        }
      />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} />
      <View style={styles.row}>
        <View style={[styles.flex, styles.stack]}>
          <FinStats items={u.stats} />
          <View style={styles.box}>
            <Filters u={u} />
          </View>
          <FinPanel icon="layers" title={`Transactions (${num(u.count)})`} right={<Search placeholder="Search transactions..." value={u.query} onChange={u.setQuery} style={styles.search} />}>
            <DataTable columns={cols(u.d)} rows={u.rows} rowKey={(t) => t.key ?? t.id} check selected={u.selected} onToggle={u.toggle} compact menu onMenu={u.manage} onRowPress={u.manage} />
            <PageStrip label={`Showing 1 – ${u.rows.length} of ${num(u.count)} transactions`} page={u.page} pages={u.pages} onPage={u.setPage} />
          </FinPanel>
        </View>
        <View style={styles.side}>
          <Volume d={u.d} />
          <Providers u={u} />
          <Insights u={u} />
        </View>
      </View>
      <FormModal ask={u.ask} onClose={() => u.setAsk(null)} />
    </FinDesk>
  );
}

/** The phone version: tiles, the chart, the provider split and transaction cards. */
export function TransactionsPhone({ c, live }: { c: TxnsData; live?: TransactionsLive }) {
  const u = useTxns(c.platformFinance.payments, live);
  const d = u.d;
  return (
    <FinPhone c={c} title="Transactions" subtitle="Every payment across Stripe, Flutterwave, Paystack, Mobile Money, Pesapal and banks.">
      <FinStats items={u.stats} phone title="Payment Metrics" />
      <PrimaryBtn label="Record Manual Payment" icon="plus" onPress={u.manual} />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} phone />
      <Search placeholder="Search transactions..." value={u.query} onChange={u.setQuery} />
      {u.rows.map((t) => (
        <PhoneRow
          key={t.key ?? t.id}
          lead={<ProviderBadge name={t.provider} color={d.providerColor[t.provider] ?? Maple.faint} size={36} />}
          title={t.customer}
          sub={`${t.id} • ${t.type} • ${t.at}`}
          right={ugx(t.amount)}
          pill={statusPill(t, 11)}
          onPress={() => u.manage(t)}
        />
      ))}
      {!u.rows.length ? <Text style={styles.cell}>No transactions match.</Text> : null}
      <Volume d={d} phone />
      <Providers u={u} phone />
      <Insights u={u} />
      <FormModal ask={u.ask} onClose={() => u.setAsk(null)} />
    </FinPhone>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stack: { gap: 12 },
  // Accounting's rail of right-hand cards is 360 wide.
  side: { width: 360, gap: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  box: { padding: 12, borderRadius: 14, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  filters: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  link: { paddingBottom: 12, fontSize: 13, fontWeight: '600', color: BLUE },
  search: { width: 360 },
  cell: { fontSize: 11, color: BODY },
  cellStrong: { flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: NAVY },
  right: { textAlign: 'right' },
  center: { textAlign: 'center' },
  crest: { width: 24, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: TONES.green.soft },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 18 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
