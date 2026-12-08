/**
 * Maple Command › Finance › Corporate Expenses (/command/finance/expenses) on Maple's own bills, drawn like the
 * design: the year's figures, the spending trend and categories, the bills waiting for approval, what is still owed,
 * and every bill. Admins record, approve, reject and pay bills through the API, which keeps the rules (receipts from
 * UGX 500,000, two different approvers above UGX 10,000,000, never the person who recorded it). Nothing stores a
 * budget, recurring bills or an export, so those are left out.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { type FormAsk, FormModal, amount } from '@/features/command/finance/FinForm';
import { FinHead, FinPanel, FinStats, FinTabs, num, PhoneRow, RingLegend, short, ugx } from '@/features/command/finance/FinParts';
import { ComboChart } from '@/features/command/kit/CmdCharts';
import { OutlineBtn, PageStrip, PrimaryBtn } from '@/features/command/kit/CmdParts';
import { Pill } from '@/features/portal/PortalParts';
import { BODY, LINE, NAVY, TONES, type Tone } from '@/features/portal/tokens';
import { type Column, DataTable, PageHead, Search } from '@/features/school/kit/AdminKit';
import type { IconName } from '@/lib/icons';
import { toast } from '@/lib/toast';

import { type ExpenseActions, useExpenseActions, useMapleExpenses } from './expenses-api';
import { CATEGORIES, categoryTone, type ExpenseRow, expensesFromApi, type ExpensesView } from './expenses-data';

const PER_PAGE = 10;
const APPROVALS_SHOWN = 4;
const TABS = ['All Expenses', 'Accounts Payable', 'By Vendor', 'By Cost Centre'] as const;
const FILTERS = { category: ['All Categories', ...CATEGORIES], status: ['All Statuses', 'Pending', 'Approved', 'Paid', 'Rejected'] } as const;
const SUBTITLE = "Maple's own operating expenses, vendor bills, subscriptions, salaries and admin costs.";
const RECEIPT_YES = 'Yes – receipt or invoice attached';
const NO_BILLS = 'No bills recorded yet';

const cycle = (xs: readonly string[], v: string) => xs[(xs.indexOf(v) + 1) % xs.length];

function filtered(rows: readonly ExpenseRow[], tab: string, category: string, status: string, query: string): ExpenseRow[] {
  const q = query.trim().toLowerCase();
  const out = rows.filter(
    (e) =>
      (tab !== 'Accounts Payable' || e.open) &&
      (category === FILTERS.category[0] || e.category === category) &&
      (status === FILTERS.status[0] || e.status === status) &&
      (!q || `${e.ref} ${e.description} ${e.vendor} ${e.costCentre}`.toLowerCase().includes(q)),
  );
  if (tab === 'By Vendor') return out.sort((a, b) => a.vendor.localeCompare(b.vendor));
  if (tab === 'By Cost Centre') return out.sort((a, b) => a.costCentre.localeCompare(b.costCentre));
  return out;
}

/** The dialog for one bill: its details and trail, and what can be done to it now. */
function manageAsk(e: ExpenseRow, actions: ExpenseActions): FormAsk {
  const options = e.status === 'Pending' ? ['Approve', 'Reject'] : e.status === 'Approved' ? ['Pay now'] : [];
  const details = `${e.description}. ${ugx(e.amount)} • ${e.category} • cost centre ${e.costCentre} • due ${e.due} • receipt ${e.receipt ? 'attached' : 'not attached'} • ${e.approvals}. Status: ${e.status}.`;
  return {
    title: `${e.ref} • ${e.vendor}`,
    body: [details, ...e.history].join('\n'),
    fields: [
      ...(options.length ? [{ key: 'action', label: 'Action', kind: 'choice' as const, options }] : []),
      ...(e.status === 'Pending' ? [{ key: 'reason', label: 'Reason (for rejections)', kind: 'text' as const, placeholder: 'Duplicate of INV-4410' }] : []),
    ],
    confirm: options.length ? 'Apply' : 'Close',
    onSubmit: async (v) => {
      if (v.action === 'Approve') {
        const err = await actions.approve(e.ref);
        if (!err) toast(`${e.ref} approved.`);
        return err;
      }
      if (v.action === 'Reject') {
        const reason = (v.reason ?? '').trim();
        if (!reason) return 'Give the reason for rejecting it.';
        const err = await actions.reject(e.ref, reason);
        if (!err) toast(`${e.ref} rejected. The reason stays on its record.`);
        return err;
      }
      if (v.action === 'Pay now') {
        const err = await actions.pay(e.ref);
        if (!err) toast(`${e.vendor} paid ${ugx(e.amount)}.`);
        return err;
      }
      return undefined;
    },
  };
}

function recordAsk(costCentres: readonly string[], actions: ExpenseActions): FormAsk {
  return {
    title: 'Record expense',
    body: 'A bill from UGX 500,000 needs its receipt or invoice. Bills above UGX 10,000,000 need two different approvers, and whoever records a bill cannot approve it.',
    fields: [
      { key: 'description', label: 'Description', kind: 'text', placeholder: 'Team offsite – venue' },
      { key: 'vendor', label: 'Vendor', kind: 'text', placeholder: 'Amazon Web Services' },
      { key: 'category', label: 'Category', kind: 'choice', options: CATEGORIES },
      costCentres.length ? { key: 'costCentre', label: 'Cost centre', kind: 'choice', options: costCentres } : { key: 'costCentre', label: 'Cost centre', kind: 'text', placeholder: 'Technology' },
      { key: 'amount', label: 'Amount (UGX)', kind: 'number', placeholder: '9600000' },
      { key: 'due', label: 'Due date (YYYY-MM-DD)', kind: 'text', placeholder: '2026-12-31' },
      { key: 'receipt', label: 'Receipt / invoice attached', kind: 'choice', options: ['No', RECEIPT_YES] },
    ],
    confirm: 'Record Expense',
    onSubmit: async (v) => {
      const err = await actions.record({
        description: (v.description ?? '').trim(),
        vendor: (v.vendor ?? '').trim(),
        category: v.category as (typeof CATEGORIES)[number],
        cost_centre: (v.costCentre ?? '').trim(),
        amount_ugx: amount(v.amount),
        due_on: (v.due ?? '').trim(),
        receipt: v.receipt === RECEIPT_YES,
      });
      if (!err) toast('Bill recorded. It waits for approval.');
      return err;
    },
  };
}

function usePage(v: ExpensesView) {
  const actions = useExpenseActions();
  const [tab, setTab] = useState<string>(TABS[0]);
  const [category, setCategory] = useState<string>(FILTERS.category[0]);
  const [status, setStatus] = useState<string>(FILTERS.status[0]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [ask, setAsk] = useState<FormAsk | null>(null);
  const shown = useMemo(() => filtered(v.rows, tab, category, status, query), [v.rows, tab, category, status, query]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const p = Math.min(page, pages);
  const reset = <T,>(set: (x: T) => void) => (x: T) => {
    set(x);
    setPage(1);
  };
  return {
    v,
    shown,
    rows: shown.slice((p - 1) * PER_PAGE, p * PER_PAGE),
    open: v.rows.filter((e) => e.open),
    tab,
    setTab: reset(setTab),
    category,
    setCategory: reset(setCategory),
    status,
    setStatus: reset(setStatus),
    query,
    setQuery: reset(setQuery),
    page: p,
    pages,
    setPage,
    ask,
    close: () => setAsk(null),
    manage: (e: ExpenseRow) => setAsk(manageAsk(e, actions)),
    record: () => setAsk(recordAsk(v.costCentres, actions)),
  };
}
type U = ReturnType<typeof usePage>;

const COLUMNS: readonly Column<ExpenseRow>[] = [
  { label: 'Date', width: 92, render: (e) => <Text style={s.cell} numberOfLines={1}>{e.date}</Text> },
  { label: 'Expense / Description', flex: 1, render: (e) => <Text style={s.cellStrong} numberOfLines={1}>{e.description}</Text> },
  { label: 'Category', width: 150, align: 'center', render: (e) => <Pill label={e.category} tone={categoryTone(e.category)} size={9.5} /> },
  { label: 'Vendor', width: 130, render: (e) => <Text style={s.cell} numberOfLines={1}>{e.vendor}</Text> },
  { label: 'Cost Centre', width: 110, render: (e) => <Text style={s.cell} numberOfLines={1}>{e.costCentre}</Text> },
  { label: 'Amount (UGX)', width: 100, align: 'right', render: (e) => <Text style={[s.cellStrong, s.right]} numberOfLines={1}>{num(e.amount)}</Text> },
  {
    label: 'Receipt',
    width: 60,
    align: 'center',
    render: (e) => (
      <View style={s.center} accessible accessibilityRole="image" accessibilityLabel={e.receipt ? 'Receipt attached' : 'No receipt'}>
        <Icon name={e.receipt ? 'check' : 'close'} size={14} color={e.receipt ? TONES.green.solid : TONES.grey.solid} />
      </View>
    ),
  },
  { label: 'Status', width: 84, align: 'center', render: (e) => <Pill label={e.status} tone={e.tone} size={10} /> },
];

function Trend({ v, phone = false }: { v: ExpensesView; phone?: boolean }) {
  const top = Math.max(10, Math.ceil((Math.max(0, ...v.trend.values) * 1.2) / 10) * 10);
  return (
    <FinPanel icon="chart" title="Expense Trend (last 12 months)" style={!phone && s.trend}>
      <ComboChart labels={v.trend.labels} bars={[{ name: 'Expenses', color: Maple.blue, values: v.trend.values }]} max={top} rightAxis={false} every={phone ? 2 : 1} barWidth={phone ? 12 : 22} height={phone ? 190 : 160} format={(n) => (n ? `${Math.round(n)}M` : '0')} />
    </FinPanel>
  );
}

function ByCategory({ v, phone = false }: { v: ExpensesView; phone?: boolean }) {
  const total = v.categories.reduce((sum, c) => sum + c.value, 0);
  return (
    <FinPanel icon="poll" title="Expenses by Category (this year)" style={!phone && s.flex}>
      {v.categories.length ? <RingLegend phone={phone} compact size={140} center={short(total)} caption="Total Expenses" parts={v.categories} /> : <Text style={s.cell}>No spending recorded this year.</Text>}
    </FinPanel>
  );
}

function Approvals({ u }: { u: U }) {
  return (
    <FinPanel icon="clipboard" title={`Payment Approvals (${u.open.length})`}>
      {u.open.slice(0, APPROVALS_SHOWN).map((e) => {
        const verb = e.status === 'Approved' ? 'Pay' : 'Review';
        return (
          <View key={e.ref} style={s.line}>
            <Icon name="calendar" size={18} color={TONES.blue.solid} />
            <View style={s.flex}>
              <Text style={s.tdStrong} numberOfLines={1}>{e.vendor}</Text>
              <Text style={s.cell} numberOfLines={2}>{`${e.description} • ${e.approvals}`}</Text>
            </View>
            <Text style={s.td}>{ugx(e.amount)}</Text>
            <OutlineBtn small label={verb} spoken={`${verb} ${e.ref}`} onPress={() => u.manage(e)} />
          </View>
        );
      })}
      {u.open.length ? null : <Text style={s.cell}>Nothing waiting for approval.</Text>}
    </FinPanel>
  );
}

function ApSummary({ v }: { v: ExpensesView }) {
  const tiles: readonly { label: string; value: number; tone: Tone; icon: IconName }[] = [
    { label: 'Total Payables', value: v.ap.total, tone: 'blue', icon: 'database' },
    { label: 'Overdue', value: v.ap.overdue, tone: 'red', icon: 'alert' },
    { label: '≤ 7 Days', value: v.ap.dueWeek, tone: 'orange', icon: 'clock' },
    { label: '8 – 30 Days', value: v.ap.dueMonth, tone: 'blue', icon: 'calendar' },
  ];
  return (
    <FinPanel icon="doc" title="Accounts Payable Summary">
      <View style={s.tiles}>
        {tiles.map((x) => (
          <View key={x.label} style={[s.tile, { backgroundColor: TONES[x.tone].soft }]} accessible accessibilityLabel={`${x.label}: ${ugx(x.value)}`}>
            <Icon name={x.icon} size={18} color={TONES[x.tone].solid} />
            <Text style={s.tileLabel} numberOfLines={1}>{x.label}</Text>
            <Text style={[s.tileValue, x.tone === 'red' && { color: TONES.red.text }]} numberOfLines={1}>{`${(x.value / 1e6).toFixed(1)}M`}</Text>
          </View>
        ))}
      </View>
    </FinPanel>
  );
}

function Filters({ u }: { u: U }) {
  return (
    <View style={s.inline}>
      <OutlineBtn small chevron label={u.category} onPress={() => u.setCategory(cycle(FILTERS.category, u.category))} />
      <OutlineBtn small chevron label={u.status} onPress={() => u.setStatus(cycle(FILTERS.status, u.status))} />
      <Search placeholder="Search by expense, vendor or cost centre..." value={u.query} onChange={u.setQuery} style={s.search} />
    </View>
  );
}

function Bills({ u }: { u: U }) {
  if (!u.v.rows.length) return <EmptyState icon="wallet" title={NO_BILLS} />;
  return (
    <>
      <DataTable columns={COLUMNS} rows={u.rows} rowKey={(e) => e.ref} compact menu onMenu={u.manage} />
      {u.rows.length ? null : <Text style={s.cell}>No bills match these filters.</Text>}
      <PageStrip label={`Showing ${u.rows.length} of ${num(u.shown.length)} bills`} page={u.page} pages={u.pages} onPage={u.setPage} />
    </>
  );
}

function Desk({ u }: { u: U }) {
  return (
    <View style={s.page}>
      <FinHead icon="wallet" title="Corporate Expenses & Accounts Payable" subtitle={SUBTITLE} right={<PrimaryBtn label="Record Expense" icon="plus" onPress={u.record} />} />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} />
      <FinStats items={u.v.kpis} />
      <View style={s.row}>
        <Trend v={u.v} />
        <ByCategory v={u.v} />
        <View style={s.side}>
          <Approvals u={u} />
        </View>
      </View>
      <View style={s.row}>
        <FinPanel icon="calendar" title={`Recent Expenses (${num(u.shown.length)})`} right={<Filters u={u} />} style={s.flex}>
          <Bills u={u} />
        </FinPanel>
        <View style={s.side}>
          <ApSummary v={u.v} />
        </View>
      </View>
    </View>
  );
}

function Phone({ u, title }: { u: U; title: string }) {
  return (
    <View style={s.phone}>
      <PageHead title={title} subtitle={SUBTITLE} phone />
      <FinStats items={u.v.kpis} phone title="Expenses at a Glance" />
      <PrimaryBtn label="Record Expense" icon="plus" onPress={u.record} />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} phone />
      <ApSummary v={u.v} />
      <Approvals u={u} />
      {u.v.rows.length ? null : <EmptyState icon="wallet" title={NO_BILLS} />}
      {u.rows.map((e) => (
        <PhoneRow key={e.ref} lead={<Icon name="doc" size={26} color={NAVY} />} title={e.description} sub={`${e.date} • ${e.vendor} • ${e.costCentre} • ${ugx(e.amount)}`} pill={<Pill label={e.status} tone={e.tone} size={11} />} onPress={() => u.manage(e)} />
      ))}
      {u.pages > 1 ? <PageStrip label={`Showing ${u.rows.length} of ${num(u.shown.length)} bills`} page={u.page} pages={u.pages} onPage={u.setPage} /> : null}
      <ByCategory v={u.v} phone />
      <Trend v={u.v} phone />
    </View>
  );
}

function Loaded({ v, title, wide }: { v: ExpensesView; title: string; wide: boolean }) {
  const u = usePage(v);
  return (
    <>
      {wide ? <Desk u={u} /> : <Phone u={u} title={title} />}
      <FormModal ask={u.ask} onClose={u.close} />
    </>
  );
}

/** The live page for a real build; `title` names the route it opened from. */
export function LiveExpenses({ title = 'Corporate Expenses' }: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleExpenses();
  const view = useMemo(() => (q.data ? expensesFromApi(q.data) : undefined), [q.data]);
  let body = <Loading label="Loading Maple’s expenses" />;
  if (view) body = <Loaded v={view} title={title} wide={wide} />;
  else if (q.isError)
    body = (
      <View style={s.phone}>
        <ErrorText message="Could not load Maple’s expenses." />
        <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
      </View>
    );
  return <Screen width="wide">{body}</Screen>;
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  page: { gap: 12 },
  phone: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  side: { width: 384, gap: 12 },
  trend: { flex: 0.9 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  search: { width: 230 },
  cell: { fontSize: 10.5, color: BODY },
  cellStrong: { flexShrink: 1, fontSize: 11, fontWeight: '700', color: NAVY },
  td: { fontSize: 11.5, color: NAVY },
  tdStrong: { fontSize: 11.5, fontWeight: '800', color: NAVY },
  right: { textAlign: 'right' },
  center: { alignItems: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: LINE },
  tiles: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: 12 },
  tileLabel: { fontSize: 10, fontWeight: '600', color: BODY },
  tileValue: { fontSize: 14, fontWeight: '800', color: NAVY },
});
