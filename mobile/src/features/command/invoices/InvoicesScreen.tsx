/**
 * Maple Command › Finance › Invoices (/command/finance/invoices) on Maple's own invoices, drawn like the design: the
 * figures, the tabs and filters, every invoice, and the open one's details, items, payments and history. Admins raise
 * invoices (or save drafts), issue drafts, record payments received and issue credit notes through the API, which
 * keeps the rules (numbering, a guardian for a learner under 18, nothing above the balance, a reason for every credit
 * note). Nothing sends reminders, hosts a payment link or QR code, makes PDFs or bills on a schedule yet, so those are
 * left out.
 */
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { type FormAsk, FormModal, amount } from '@/features/command/finance/FinForm';
import { num, ugx } from '@/features/command/finance/FinParts';
import { CmdStat, CountTabs, DetailRow, KpiGrid, OutlineBtn, PageStrip, PrimaryBtn } from '@/features/command/kit/CmdParts';
import { CmdHead } from '@/features/command/kit/CommandFrame';
import { Card, Pill } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY, TONES, WHITE } from '@/features/portal/tokens';
import { type Column, DataTable, PageHead, Search } from '@/features/school/kit/AdminKit';
import { toast } from '@/lib/toast';

import { type InvoiceActions, useInvoiceActions, useMapleInvoices } from './invoices-api';
import { type InvoiceRow, type InvoicesView, inTab, invoicesFromApi, type TabKey } from './invoices-data';

const PER_PAGE = 12;
const SUBTITLE = 'What Maple bills institutions (schools) and independent learners: drafts, part payments with receipts, and credit notes.';
const NO_INVOICES = 'No invoices yet';
const TABS: readonly { label: string; key: TabKey }[] = [
  { label: 'All Invoices', key: 'all' },
  { label: 'Institutions (Schools)', key: 'Institution' },
  { label: 'Independent Students', key: 'Student' },
  { label: 'Drafts', key: 'Draft' },
  { label: 'Overdue', key: 'Overdue' },
];
const FILTERS = { type: ['All Types', 'Institution', 'Student'], status: ['All Statuses', 'Pending', 'Partially Paid', 'Paid', 'Overdue', 'Draft'] } as const;
const METHODS = ['Mobile Money (MoMo)', 'Airtel Money', 'Bank Transfer', 'Card (Flutterwave)', 'Cash'] as const;
const BILL = ['Institution (school)', 'Independent learner'] as const;
const TAX = ['No VAT (tuition is exempt)', 'VAT 18%'] as const;
const SAVE = ['Issue now', 'Save as draft'] as const;

const cycle = (xs: readonly string[], v: string) => xs[(xs.indexOf(v) + 1) % xs.length];

function paymentAsk(r: InvoiceRow, actions: InvoiceActions): FormAsk {
  return {
    title: `Record payment • ${r.number}`,
    body: `${r.customer} owes ${ugx(r.balance)}. This records money already received; the receipt is numbered for you.`,
    fields: [
      { key: 'amount', label: 'Amount received (UGX)', kind: 'number', placeholder: num(r.balance) },
      { key: 'method', label: 'Paid by', kind: 'choice', options: METHODS },
    ],
    confirm: 'Record Payment',
    onSubmit: async (v) => {
      const paid = amount(v.amount);
      if (!paid) return 'Enter the amount received.';
      const err = await actions.pay(r.number, { amount_ugx: paid, method: v.method as (typeof METHODS)[number] });
      if (!err) toast(`Payment of ${ugx(paid)} recorded on ${r.number}.`);
      return err;
    },
  };
}

function creditAsk(r: InvoiceRow, actions: InvoiceActions): FormAsk {
  return {
    title: `Credit note • ${r.number}`,
    body: `A credit note takes an amount off what ${r.customer} owes (${ugx(r.balance)}). It always needs a reason.`,
    fields: [
      { key: 'amount', label: 'Amount (UGX)', kind: 'number', placeholder: '500000' },
      { key: 'reason', label: 'Reason', kind: 'text', placeholder: 'Five learners left in week one' },
    ],
    confirm: 'Issue Credit Note',
    onSubmit: async (v) => {
      const credit = amount(v.amount);
      const reason = (v.reason ?? '').trim();
      if (!credit) return 'Enter the amount to credit.';
      if (!reason) return 'Give a reason for the credit note.';
      const err = await actions.credit(r.number, { amount_ugx: credit, reason });
      if (!err) toast(`Credit note issued on ${r.number}.`);
      return err;
    },
  };
}

function createAsk(actions: InvoiceActions): FormAsk {
  return {
    title: 'Create invoice',
    body: 'Numbered for today and due in 14 days. A learner under 18 is billed to their parent or guardian.',
    fields: [
      { key: 'bill', label: 'Bill', kind: 'choice', options: BILL },
      { key: 'customer', label: 'Billed for (name)', kind: 'text', placeholder: 'Green Valley Academy' },
      { key: 'place', label: 'Town (for an institution)', kind: 'text', placeholder: 'Kampala' },
      { key: 'item', label: 'Item', kind: 'text', placeholder: 'Term 1 Tuition (Primary)' },
      { key: 'qty', label: 'Quantity', kind: 'number', initial: '1' },
      { key: 'price', label: 'Unit price (UGX)', kind: 'number', placeholder: '125000' },
      { key: 'age', label: 'Learner’s age', kind: 'number', placeholder: '15' },
      { key: 'guardian', label: 'Parent or guardian (under 18)', kind: 'text', placeholder: 'Sarah Namubiru' },
      { key: 'tax', label: 'Tax', kind: 'choice', options: TAX },
      { key: 'discount', label: 'Discount (UGX)', kind: 'number', placeholder: '0' },
      { key: 'save', label: 'Save', kind: 'choice', options: SAVE },
    ],
    confirm: 'Create Invoice',
    onSubmit: async (v) => {
      const learner = v.bill === BILL[1];
      const customer = (v.customer ?? '').trim();
      const item = (v.item ?? '').trim();
      const qty = Math.round(amount(v.qty));
      if (!customer) return 'Enter who the invoice is for.';
      if (!item || qty < 1 || !(v.price ?? '').trim()) return 'Give the item, its quantity and its price.';
      const age = learner ? Math.round(amount(v.age)) : 0;
      const err = await actions.raise({
        kind: learner ? 'Student' : 'Institution',
        customer,
        place: learner ? '' : (v.place ?? '').trim(),
        description: item,
        contact: '',
        draft: v.save === SAVE[1],
        discount_ugx: amount(v.discount),
        tax_pct: v.tax === TAX[1] ? 18 : 0,
        learner_age: age || undefined,
        guardian: learner ? (v.guardian ?? '').trim() : '',
        lines: [{ description: item, qty, unit_price_ugx: amount(v.price) }],
      });
      if (!err) toast(v.save === SAVE[1] ? 'Draft saved.' : 'Invoice created.');
      return err;
    },
  };
}

function usePage(v: InvoicesView) {
  const actions = useInvoiceActions();
  const [tab, setTab] = useState<string>(TABS[0].label);
  const [type, setType] = useState<string>(FILTERS.type[0]);
  const [status, setStatus] = useState<string>(FILTERS.status[0]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [openNo, setOpenNo] = useState<string | null | undefined>(undefined);
  const [ask, setAsk] = useState<FormAsk | null>(null);
  const shown = useMemo(() => {
    const key = TABS.find((t) => t.label === tab)?.key ?? 'all';
    const q = query.trim().toLowerCase();
    return v.rows.filter(
      (r) =>
        inTab(r, key) &&
        (type === FILTERS.type[0] || r.kind === type) &&
        (status === FILTERS.status[0] || r.status === status) &&
        (!q || `${r.number} ${r.customer} ${r.description} ${r.billedTo}`.toLowerCase().includes(q)),
    );
  }, [v.rows, tab, type, status, query]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const p = Math.min(page, pages);
  const reset = (set: (x: string) => void) => (x: string) => {
    set(x);
    setPage(1);
  };
  const open = openNo === undefined ? (v.rows[0] ?? null) : (v.rows.find((r) => r.number === openNo) ?? null);
  const issue = async (r: InvoiceRow) => {
    const err = await actions.issue(r.number);
    toast(err ?? `${r.number} issued. It falls due in 14 days.`);
  };
  return {
    v,
    shown,
    rows: shown.slice((p - 1) * PER_PAGE, p * PER_PAGE),
    tab,
    setTab: reset(setTab),
    type,
    setType: reset(setType),
    status,
    setStatus: reset(setStatus),
    query,
    setQuery: reset(setQuery),
    page: p,
    pages,
    setPage,
    open,
    setOpen: (r: InvoiceRow | null) => setOpenNo(r ? r.number : null),
    ask,
    close: () => setAsk(null),
    pay: (r: InvoiceRow) => setAsk(paymentAsk(r, actions)),
    credit: (r: InvoiceRow) => setAsk(creditAsk(r, actions)),
    create: () => setAsk(createAsk(actions)),
    issue: (r: InvoiceRow) => void issue(r),
  };
}
type U = ReturnType<typeof usePage>;

function TypePill({ kind }: { kind: InvoiceRow['kind'] }) {
  const school = kind === 'Institution';
  return <Pill label={school ? 'Institution' : 'Student'} tone={school ? 'blue' : 'purple'} icon={school ? 'building' : 'cap'} size={10.5} />;
}

const COLUMNS: readonly Column<InvoiceRow>[] = [
  { label: '#', width: 26, render: (r) => <Text style={s.cell}>{r.n}</Text> },
  { label: 'Invoice No.', width: 124, render: (r) => <Text style={s.cell} numberOfLines={1}>{r.number}</Text> },
  { label: 'Type', width: 90, render: (r) => <TypePill kind={r.kind} /> },
  {
    label: 'Customer',
    flex: 1.25,
    render: (r) => (
      <View>
        <Text style={s.cellStrong} numberOfLines={1}>{r.customer}</Text>
        <Text style={s.cellMuted} numberOfLines={1}>{r.where}</Text>
      </View>
    ),
  },
  { label: 'Issue Date', width: 84, render: (r) => <Text style={s.cell}>{r.issued}</Text> },
  { label: 'Due Date', width: 84, render: (r) => <Text style={s.cell}>{r.due}</Text> },
  { label: 'Amount (UGX)', width: 92, align: 'right', render: (r) => <Text style={[s.cellStrong, s.right]}>{num(r.total)}</Text> },
  { label: 'Status', width: 100, align: 'center', render: (r) => <Pill label={r.status} tone={r.tone} size={10.5} /> },
];

function SumRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.sumRow}>
      <Text style={[s.sumLabel, strong && s.sumStrong]}>{label}</Text>
      <Text style={[s.sumValue, strong && s.sumBig]}>{value}</Text>
    </View>
  );
}

function ItemsTable({ r }: { r: InvoiceRow }) {
  const t = r.totals;
  return (
    <View style={s.items}>
      <View style={[s.itemRow, s.itemHead]}>
        <Text style={[s.th, s.numCol]}>#</Text>
        <Text style={[s.th, s.flex]}>Description</Text>
        <Text style={[s.th, s.qty]}>Qty</Text>
        <Text style={[s.th, s.money]}>Unit Price (UGX)</Text>
        <Text style={[s.th, s.money]}>Total (UGX)</Text>
      </View>
      {r.lines.map((l, n) => (
        <View key={`${n}-${l.description}`} style={s.itemRow}>
          <Text style={[s.td, s.numCol]}>{n + 1}</Text>
          <Text style={[s.td, s.flex]}>{l.description}</Text>
          <Text style={[s.td, s.qty]}>{num(l.qty)}</Text>
          <Text style={[s.td, s.money]}>{num(l.unit_price_ugx)}</Text>
          <Text style={[s.td, s.money]}>{num(l.qty * l.unit_price_ugx)}</Text>
        </View>
      ))}
      <View style={s.sums}>
        <SumRow label="Subtotal" value={num(t.subtotal_ugx)} />
        {t.discount_ugx ? <SumRow label="Discount" value={`−${num(t.discount_ugx)}`} /> : null}
        <SumRow label={`Tax (${r.taxPct}%)`} value={num(t.tax_ugx)} />
        <SumRow label="Total Amount" value={ugx(t.total_ugx)} strong />
        {t.paid_ugx ? <SumRow label="Paid" value={`−${num(t.paid_ugx)}`} /> : null}
        {t.credited_ugx ? <SumRow label="Credit notes" value={`−${num(t.credited_ugx)}`} /> : null}
        {t.paid_ugx || t.credited_ugx ? <SumRow label="Balance Due" value={ugx(t.balance_ugx)} strong /> : null}
      </View>
    </View>
  );
}

function Details({ u, onClose }: { u: U; onClose?: () => void }) {
  const r = u.open;
  const [tab, setTab] = useState('Details');
  if (!r)
    return (
      <Card style={s.panel}>
        <Text style={s.small}>Pick an invoice to see it.</Text>
      </Card>
    );
  const tabs = ['Details', `Items (${r.lines.length})`, `Payments (${r.payments.length})`, `Activity (${r.history.length})`];
  const minor = r.billedTo.endsWith('(parent or guardian)');
  return (
    <>
      <Card style={s.panel}>
        <View style={s.inline}>
          <Text style={[s.panelTitle, s.flex]}>Invoice Details</Text>
          {onClose ? (
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close details" hitSlop={8}>
              <Icon name="close" size={18} color={BODY} />
            </Pressable>
          ) : null}
        </View>
        <View style={s.inline}>
          <View style={[s.docIcon, { backgroundColor: TONES.blue.soft }]}>
            <Icon name="receipt" size={22} color={BLUE} />
          </View>
          <View style={s.flex}>
            <Text style={s.number}>{r.number}</Text>
            <Text style={s.small}>{r.kind === 'Institution' ? 'Institution Invoice' : 'Independent Learner Invoice'}</Text>
          </View>
          <Pill label={r.status} tone={r.tone} size={11} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <CountTabs tabs={tabs.map((label) => ({ label }))} active={tabs.find((l) => l.startsWith(tab)) ?? tabs[0]} onChange={(l) => setTab(l.split(' (')[0])} size={12.5} dense style={s.noWrap} />
        </ScrollView>
        {tab === 'Details' ? (
          <>
            <View style={s.custCard}>
              <Icon name={r.kind === 'Institution' ? 'building' : 'person'} size={22} color={BLUE} />
              <View style={s.flex}>
                <Text style={s.custName}>{r.customer}</Text>
                <Text style={s.small}>{r.kind === 'Institution' ? `${r.where || 'Uganda'}` : 'Independent learner'}</Text>
              </View>
            </View>
            <DetailRow label="Invoice Number" value={r.number} />
            <DetailRow label="Issue Date" value={r.issued} />
            <DetailRow label="Due Date" value={r.due} />
            <DetailRow label="Payment Terms" value="Net 14" />
            <DetailRow label={minor ? 'Billed To' : 'Billing Contact'} value={r.billedTo} />
            <DetailRow label="Currency" value="UGX" />
            <DetailRow label="Balance" value={ugx(r.balance)} />
            {r.notes ? <DetailRow label="Notes" value={r.notes} /> : null}
          </>
        ) : null}
        {tab === 'Items' ? <ItemsTable r={r} /> : null}
        {tab === 'Payments' ? (
          <View style={s.block}>
            {r.payments.map((x) => (
              <Text key={x} style={s.small}>{x}</Text>
            ))}
            {r.payments.length ? null : <Text style={s.small}>No payments yet.</Text>}
            {!r.draft && r.balance > 0 ? <OutlineBtn label="Issue Credit Note" icon="undo" small onPress={() => u.credit(r)} /> : null}
          </View>
        ) : null}
        {tab === 'Activity' ? (
          <View style={s.block}>
            {r.history.map((x, n) => (
              <Text key={`${n}-${x}`} style={s.small}>{x}</Text>
            ))}
          </View>
        ) : null}
      </Card>
      <Card style={s.panel}>
        <Text style={s.panelTitle}>Invoice Items</Text>
        <ItemsTable r={r} />
        {r.draft ? <PrimaryBtn label="Issue Invoice" icon="send" onPress={() => u.issue(r)} /> : null}
        {!r.draft && r.balance > 0 ? <PrimaryBtn label="Record Payment" icon="wallet" tone="green" onPress={() => u.pay(r)} /> : null}
      </Card>
    </>
  );
}

function Filters({ u }: { u: U }) {
  return (
    <View style={s.inline}>
      <Search placeholder="Search invoices..." value={u.query} onChange={u.setQuery} style={s.flex} />
      <OutlineBtn small chevron label={u.type} onPress={() => u.setType(cycle(FILTERS.type, u.type))} />
      <OutlineBtn small chevron label={u.status} onPress={() => u.setStatus(cycle(FILTERS.status, u.status))} />
    </View>
  );
}

const tabsOf = (u: U, tone?: 'red') => TABS.map((t) => ({ label: t.label, count: u.v.counts[t.key], tone }));
const pageLabel = (u: U) => `Showing ${u.rows.length} of ${num(u.shown.length)} invoices`;

function Desk({ u }: { u: U }) {
  return (
    <View style={s.page}>
      <CmdHead icon="receipt" section="Finance" title="Invoices" subtitle={SUBTITLE} right={<PrimaryBtn label="Create Invoice" icon="plus" onPress={u.create} />} />
      <View style={s.kpis}>
        {u.v.kpis.map((k) => (
          <CmdStat key={k.label} k={k} style={s.flex} />
        ))}
      </View>
      <View style={s.row}>
        <Card style={[s.tableCard, s.flex]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <CountTabs tabs={tabsOf(u, 'red')} active={u.tab} onChange={u.setTab} size={12.5} dense style={s.noWrap} />
          </ScrollView>
          <Filters u={u} />
          {u.v.rows.length ? (
            <DataTable columns={COLUMNS} rows={u.rows} rowKey={(r) => r.number} compact menu onMenu={u.setOpen} onRowPress={u.setOpen} activeKey={u.open?.number} />
          ) : (
            <EmptyState icon="receipt" title={NO_INVOICES} />
          )}
          {u.v.rows.length && !u.rows.length ? <Text style={s.small}>No invoices match these filters.</Text> : null}
          <PageStrip label={pageLabel(u)} page={u.page} pages={u.pages} onPage={u.setPage} />
        </Card>
        {u.v.rows.length ? (
          <View style={s.side}>
            <Details u={u} onClose={() => u.setOpen(null)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Phone({ u, title }: { u: U; title: string }) {
  const [detail, setDetail] = useState(false);
  if (detail && u.open)
    return (
      <View style={s.page}>
        <PageHead title={u.open.number} subtitle={u.open.customer} phone onBack={() => setDetail(false)} />
        <Details u={u} />
      </View>
    );
  return (
    <View style={s.page}>
      <PageHead title={title} subtitle={SUBTITLE} phone />
      <KpiGrid items={u.v.kpis} title="Invoices at a Glance" subtitle="Counted from the invoices Maple has issued." />
      <PrimaryBtn label="Create Invoice" icon="plus" onPress={u.create} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <CountTabs tabs={tabsOf(u)} active={u.tab} onChange={u.setTab} size={13} style={s.noWrap} />
      </ScrollView>
      <Search placeholder="Search invoices..." value={u.query} onChange={u.setQuery} />
      {u.v.rows.length ? null : <EmptyState icon="receipt" title={NO_INVOICES} />}
      {u.rows.map((r) => (
        <Pressable
          key={r.number}
          style={s.card}
          onPress={() => {
            u.setOpen(r);
            setDetail(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${r.number}, ${r.customer}, ${r.status}`}>
          <View style={s.inline}>
            <Text style={[s.custName, s.flex]}>{r.customer}</Text>
            <Pill label={r.status} tone={r.tone} size={11} />
          </View>
          <Text style={s.small}>{`${r.number} • ${r.description}`}</Text>
          <View style={s.inline}>
            <TypePill kind={r.kind} />
            <Text style={[s.small, s.flex]}>{`Due ${r.due}`}</Text>
            <Text style={s.cardAmount}>{ugx(r.total)}</Text>
          </View>
        </Pressable>
      ))}
      {u.v.rows.length && !u.rows.length ? <Text style={s.small}>No invoices match.</Text> : null}
      {u.pages > 1 ? <PageStrip label={pageLabel(u)} page={u.page} pages={u.pages} onPage={u.setPage} /> : null}
    </View>
  );
}

function Loaded({ v, title, wide }: { v: InvoicesView; title: string; wide: boolean }) {
  const u = usePage(v);
  return (
    <>
      {wide ? <Desk u={u} /> : <Phone u={u} title={title} />}
      <FormModal ask={u.ask} onClose={u.close} />
    </>
  );
}

/** The live page for a real build; `title` names the route it opened from. */
export function LiveInvoices({ title = 'Invoices' }: { title?: string }) {
  const { wide } = useShell();
  const q = useMapleInvoices();
  const view = useMemo(() => (q.data ? invoicesFromApi(q.data) : undefined), [q.data]);
  let body = <Loading label="Loading Maple’s invoices" />;
  if (view) body = <Loaded v={view} title={title} wide={wide} />;
  else if (q.isError)
    body = (
      <View style={s.page}>
        <ErrorText message="Could not load Maple’s invoices." />
        <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
      </View>
    );
  return <Screen width="wide">{body}</Screen>;
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  page: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  kpis: { flexDirection: 'row', gap: 12 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noWrap: { flexWrap: 'nowrap' },
  block: { gap: 6 },
  small: { fontSize: 12, lineHeight: 18, color: BODY },
  cell: { fontSize: 11, color: NAVY },
  cellStrong: { fontSize: 11, fontWeight: '700', color: NAVY },
  cellMuted: { fontSize: 10.5, color: BODY },
  right: { textAlign: 'right' },
  tableCard: { gap: 10, padding: 12 },
  side: { width: 360, gap: 14 },
  panel: { gap: 10, padding: 14 },
  panelTitle: { fontSize: 15.5, fontWeight: '800', color: NAVY },
  docIcon: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  number: { fontSize: 15, fontWeight: '800', color: NAVY },
  custCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: LINE },
  custName: { fontSize: 13.5, fontWeight: '700', color: NAVY },
  items: { borderRadius: 10, borderWidth: 1, borderColor: LINE, overflow: 'hidden' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderBottomWidth: 1, borderColor: LINE },
  itemHead: { backgroundColor: Maple.blueSoft },
  th: { fontSize: 11, fontWeight: '600', color: NAVY },
  td: { fontSize: 11.5, color: NAVY },
  numCol: { width: 14 },
  qty: { width: 36, textAlign: 'right' },
  money: { width: 80, textAlign: 'right' },
  sums: { gap: 4, padding: 10, alignItems: 'flex-end' },
  sumRow: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  sumLabel: { width: 110, fontSize: 12, color: BODY },
  sumStrong: { fontWeight: '700', color: NAVY },
  sumValue: { minWidth: 110, textAlign: 'right', fontSize: 12, color: NAVY },
  sumBig: { fontSize: 15, fontWeight: '800' },
  card: { gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  cardAmount: { fontSize: 13.5, fontWeight: '800', color: NAVY },
});
