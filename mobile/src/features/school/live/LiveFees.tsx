import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { AddFeeSheet, InvoiceClassSheet, RecordPaymentSheet } from '@/features/finance/FeeSheets';
import { BursarySheet, InstallmentsSheet } from '@/features/finance/PlanSheets';
import { Card, CardHead, IconTile } from '@/features/portal/PortalParts';
import { boardText, type FeesAction, type FeesBoard, FeesBoardDesk, FeesBoardPhone } from '@/features/school/admin/FeesBoard';
import { ListRow, MiniBtn, SelectBox } from '@/features/school/kit/AdminKit';
import { useMe } from '@/lib/auth/auth-context';
import { financeSchools, formatMoney, formatMoneyCompact, type SchoolChoice } from '@/lib/finance/fees';
import { ALL_GRADES, chartCeiling, type FeeNames, type FeesOverview, feesOverview, feeStatementsCsv, type GradeGroup } from '@/lib/finance/fees-overview';
import { exportFileName } from '@/lib/finance/ledger';
import { type Bursary, type Installment, useBursaries, useFeeItems, useFeesBroughtForward, useInstallments, useSchoolInvoices, useSchoolPayments, useSendReminders } from '@/lib/finance/queries';
import { saveCsv } from '@/lib/files/save-csv';
import { monthDayYear, whenLabel } from '@/lib/format/dates';
import { useUnreadCount } from '@/lib/inbox/queries';
import { adminMe } from '@/lib/school/admin-me';
import { useClasses, useClassLevels } from '@/lib/school/queries';
import { termLabel, termShort } from '@/lib/school/term-names';
import { useTerms } from '@/lib/school/timetable-queries';
import type { Term } from '@/lib/school/types';
import { toast } from '@/lib/toast';

import { CollectionSheet, ReportList, ReportsSheet, StructuresSheet } from './FeesSheets';

type SheetName = 'fee' | 'invoice' | 'payment' | 'plan' | 'bursary' | 'collection' | 'structures' | 'reports';
const LEDGER = '/admin/finance/ledger' as never;
const TABS = ['Overview', 'Fee Structures', 'Scholarships & Bursaries', 'Payments', 'Arrears', 'Reports'] as const;
/** A school's one campus, as the design names it. */
const MAIN_CAMPUS = 'Main Campus';
const GROUPS: readonly string[] = [ALL_GRADES, 'Primary', 'Secondary'];
/** The design's colours for installments in order. */
const STEP_TONES = ['red', 'orange', 'purple', 'blue'] as const;

const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const yearOf = (t: Term) => t.start_date.slice(0, 4);
/**
 * Cash or bank received, in the desktop quick actions and the phone menu alike: one action, so the
 * phone can't lose it again (audit SC-018).
 */
const RECORD_PAYMENT = { desk: 'Record Manual Payment', phone: 'Record a payment', body: 'Cash or bank received', icon: 'wallet' } as const;

/** Fees & Finance for the school's finance staff: the designed page on the finance API. */
export function LiveFees() {
  const me = useMe();
  const [chosen, setChosen] = useState<number | null>(null);
  if (me.isPending) return <Loading label="Loading your schools" />;
  const schools = me.data ? financeSchools(me.data.memberships) : [];
  const school = schools.find((s) => s.id === chosen) ?? schools[0];
  if (!school || !me.data) {
    return (
      <Screen title="Fees & Finance" subtitle="Fee structures, collections and arrears">
        <EmptyState icon="wallet" title="Fees are run by the school's finance staff" body="The head teacher sees them here, and the bursar bills classes and records payments." />
      </Screen>
    );
  }
  return <SchoolFees key={school.id} school={school} schools={schools} onSchool={setChosen} person={me.data} />;
}

interface SchoolFeesProps {
  school: SchoolChoice;
  schools: readonly SchoolChoice[];
  onSchool: (id: number) => void;
  person: Parameters<typeof adminMe>[0];
}

function SchoolFees({ school, schools, onSchool, person }: SchoolFeesProps) {
  const { wide } = useShell();
  const items = useFeeItems(school.id);
  const invoices = useSchoolInvoices(school.id);
  const payments = useSchoolPayments(school.id);
  const plan = useInstallments(school.id);
  const bursaries = useBursaries(school.id);
  const classes = useClasses();
  const levels = useClassLevels();
  const terms = useTerms();
  const unread = useUnreadCount();
  const remind = useSendReminders();
  const [termId, setTermId] = useState<number | null>(null);
  const [planTerm, setPlanTerm] = useState<number | null>(null);
  const [group, setGroup] = useState<GradeGroup | null>(null);
  const [grade, setGrade] = useState(ALL_GRADES);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [feeFor, setFeeFor] = useState<number | null>(null);
  const [bursaryFor, setBursaryFor] = useState<number | null>(null);
  const [reminded, setReminded] = useState<ReadonlySet<string>>(new Set());
  const schoolTerms = (terms.data ?? []).filter((t) => t.institution === school.id).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const term = schoolTerms.find((t) => t.id === termId) ?? schoolTerms.find((t) => t.is_active) ?? schoolTerms[schoolTerms.length - 1] ?? null;
  const forward = useFeesBroughtForward(school.id, term?.id ?? null);

  const failed = items.error ?? invoices.error ?? payments.error ?? plan.error ?? bursaries.error ?? forward.error;
  if (failed) {
    return (
      <Screen title="Fees & Finance" subtitle={school.name}>
        <ErrorText message={failed.message} />
        <Button label="Try again" onPress={() => Promise.all([items.refetch(), invoices.refetch(), payments.refetch(), plan.refetch(), bursaries.refetch(), forward.refetch()])} />
      </Screen>
    );
  }
  if (!items.data || !invoices.data || !payments.data || !plan.data || !bursaries.data || (term && !forward.data)) return <Loading label="Loading the school's fees" />;

  const names: FeeNames = { levels: levels.data, terms: schoolTerms, classes: (classes.data ?? []).map((c) => ({ id: c.id, title: c.title, class_level_name: c.class_level_name })) };
  const base = { items: items.data, invoices: invoices.data, payments: payments.data, installments: plan.data, names, forward: forward.data, trendEnd: term?.end_date ?? null };
  const overview = feesOverview({ ...base, filter: { term: term?.id ?? null } });
  const statusView = group ? feesOverview({ ...base, filter: { term: term?.id ?? null, group } }) : overview;
  const shownPlanTerm = planTerm ?? term?.id ?? null;
  const open = (name: SheetName) => setSheet(name);

  const sendReminders = async () => {
    const sent = await remind.submit(school.id);
    if (sent.status === 'failed') return toast(sent.error.message);
    if (sent.status !== 'done') return;
    const r = sent.value;
    setReminded(new Set(overview.arrears.map((a) => String(a.student))));
    toast(r.reminded === 0 ? 'Every family in arrears already had a reminder today.' : `Reminded ${plural(r.reminded, 'family', 'families')} in the app.${r.skipped ? ` ${r.skipped} already had one today.` : ''}`);
  };
  const statements = () => saveCsv(exportFileName(school.name, new Date(), 'statements'), feeStatementsCsv(overview.invoices)).catch((e: Error) => toast(e.message));

  const board = liveBoard({
    overview,
    statusView,
    school,
    names,
    me: { ...adminMe(person, school.id, unread.data ?? 0), avatar: undefined },
    invoiceCount: overview.invoices.length,
    plan: plan.data.filter((p) => p.term === shownPlanTerm),
    bursaries: bursaries.data,
    reminded,
    pickers: { schools, school, onSchool, terms: schoolTerms, term, setTerm: setTermId, planTerm: shownPlanTerm, setPlanTerm, group, setGroup, grade, setGrade },
    open,
    openInvoice: (fee) => {
      setFeeFor(fee);
      open('invoice');
    },
    openBursary: (id) => {
      setBursaryFor(id);
      open('bursary');
    },
    remind: { label: 'Send Reminders', icon: 'chat', tone: 'green', onPress: sendReminders, busy: remind.busy },
    statements,
  });
  const close = () => setSheet(null);
  return (
    <>
      {wide ? <FeesBoardDesk board={board} /> : <FeesBoardPhone board={board} />}
      <AddFeeSheet school={school} visible={sheet === 'fee'} onClose={close} />
      <InvoiceClassSheet key={`invoice-${feeFor ?? 0}`} school={school} fee={feeFor} visible={sheet === 'invoice'} onClose={close} />
      <RecordPaymentSheet school={school} invoices={invoices.data} visible={sheet === 'payment'} onClose={close} />
      <InstallmentsSheet key={`plan-${shownPlanTerm ?? 0}`} school={school} terms={schoolTerms} plan={plan.data} term={shownPlanTerm} visible={sheet === 'plan'} onClose={close} />
      <BursarySheet school={school} bursaries={bursaries.data} invoices={invoices.data} bursary={bursaryFor} visible={sheet === 'bursary'} onClose={close} />
      <CollectionSheet overview={overview} visible={sheet === 'collection'} onClose={close} />
      <StructuresSheet overview={overview} visible={sheet === 'structures'} onClose={close} onAdd={() => open('fee')} onInvoice={() => open('invoice')} />
      <ReportsSheet overview={overview} names={names} school={school} visible={sheet === 'reports'} onClose={close} />
    </>
  );
}

interface Pickers {
  schools: readonly SchoolChoice[];
  school: SchoolChoice;
  onSchool: (id: number) => void;
  terms: readonly Term[];
  term: Term | null;
  setTerm: (id: number) => void;
  planTerm: number | null;
  setPlanTerm: (id: number) => void;
  group: GradeGroup | null;
  setGroup: (g: GradeGroup | null) => void;
  grade: string;
  setGrade: (g: string) => void;
}

interface LiveBoardInput {
  overview: FeesOverview;
  statusView: FeesOverview;
  school: SchoolChoice;
  names: FeeNames;
  me: FeesBoard['me'];
  invoiceCount: number;
  plan: readonly Installment[];
  bursaries: readonly Bursary[];
  reminded: ReadonlySet<string>;
  pickers: Pickers;
  open: (sheet: SheetName) => void;
  openInvoice: (fee: number) => void;
  openBursary: (id: number | null) => void;
  remind: FeesAction;
  statements: () => void;
}

/** The pickers the design shows, each narrowing the page to real records. */
function pickerBoxes(p: Pickers) {
  // The pickers name a term "Term 3, 2026"; beside the year, just "Term 3".
  const termNames = p.terms.map((t) => termLabel(t.name));
  const termNamed = (label: string) => p.terms.find((t) => termLabel(t.name) === label);
  const pick = (label: string, set: (id: number) => void) => {
    const t = termNamed(label);
    if (t) set(t.id);
  };
  const years = [...new Set(p.terms.map(yearOf))];
  const year = p.term ? yearOf(p.term) : (years[years.length - 1] ?? String(new Date().getFullYear()));
  const yearTerms = p.terms.filter((t) => yearOf(t) === year);
  const shortNamed = (label: string) => yearTerms.find((t) => termShort(t.name) === label);
  const termBox = (width?: number) =>
    termNames.length ? <SelectBox value={p.term ? termLabel(p.term.name) : termNames[0]} options={termNames} onChange={(n) => pick(n, p.setTerm)} width={width} /> : undefined;
  // Maple keeps one campus per school: the school on show is its main campus, and the person's other schools are named.
  const campus = (s: SchoolChoice) => (s.id === p.school.id ? MAIN_CAMPUS : s.name);
  return {
    head: (
      <>
        <SelectBox label="Academic Year" value={year} options={years.length ? years : [year]} onChange={(y) => p.terms.find((t) => yearOf(t) === y) && p.setTerm((p.terms.find((t) => yearOf(t) === y) as Term).id)} />
        <SelectBox
          label="Term"
          value={p.term ? termShort(p.term.name) : 'No term'}
          options={yearTerms.length ? yearTerms.map((t) => termShort(t.name)) : ['No term']}
          onChange={(n) => shortNamed(n) && p.setTerm((shortNamed(n) as Term).id)}
        />
        <SelectBox label="Campus" value={campus(p.school)} options={p.schools.map(campus)} onChange={(n) => p.onSchool(p.schools.find((s) => campus(s) === n)?.id ?? p.school.id)} />
      </>
    ),
    trend: termBox(140),
    phone: termBox(),
    status: <SelectBox value={p.group ?? ALL_GRADES} options={GROUPS} onChange={(g) => p.setGroup(g === ALL_GRADES ? null : (g as GradeGroup))} width={124} />,
    plan: termNames.length ? (
      <SelectBox value={termLabel(p.terms.find((t) => t.id === p.planTerm)?.name ?? p.terms[0].name)} options={termNames} onChange={(n) => pick(n, p.setPlanTerm)} width={136} />
    ) : undefined,
  };
}

/** The school's fees from the API as the designed board's figures; every button does what it says. */
function liveBoard(x: LiveBoardInput): FeesBoard {
  const { overview: o, school, pickers: p } = x;
  const money = (n: number) => formatMoney(n, o.currency);
  const compact = (n: number) => formatMoneyCompact(n, o.currency);
  const total = (n: number) => formatMoneyCompact(n, o.currency, 1);
  const count = (n: number) => n.toLocaleString('en-US');
  const boxes = pickerBoxes(p);
  const grades = [ALL_GRADES, ...new Set(o.structures.map((s) => s.grade))];
  const structures = o.structures.filter((s) => p.grade === ALL_GRADES || s.grade === p.grade);
  const recordPayment = () => x.open('payment');
  const trendMax = Math.max(0, ...o.trend.map((t) => t.collected + t.outstanding));
  const covers = (b: Bursary) => `${b.percent}% ${b.applies_to === 'tuition' ? 'tuition' : 'all fees'}`;
  return {
    me: x.me,
    subtitle: 'Manage fee structures, collections, arrears and financial reports.',
    stats: [
      { value: money(o.collected), short: total(o.collected), label: 'Total Collected', phoneLabel: 'Collected', sub: `${pct(o.collected, o.billed)}% of target`, subTone: 'green', icon: 'wallet', tone: 'green', progress: o.collectedShare },
      { value: money(o.outstanding), short: total(o.outstanding), label: 'Outstanding', phoneLabel: 'Outstanding', sub: `${pct(o.outstanding, o.billed)}% of target`, subTone: 'red', icon: 'doc', tone: 'red', progress: o.billed ? o.outstanding / o.billed : 0 },
      { value: count(o.status.arrears), short: count(o.status.arrears), label: 'Students with Arrears', phoneLabel: 'With Arrears', sub: `${pct(o.status.arrears, o.learners)}%`, subTone: 'orange', icon: 'person', tone: 'orange', progress: o.learners ? o.status.arrears / o.learners : 0 },
      { value: count(o.learners), short: count(o.learners), label: 'Total Students', phoneLabel: 'Students', sub: `${o.learners ? 100 : 0}%`, subTone: 'blue', icon: 'people', tone: 'blue', progress: o.learners ? 1 : 0 },
    ],
    tabs: TABS,
    headRight: boxes.head,
    trend: {
      labels: o.trend.map((t) => t.label),
      series: [
        { name: 'Collected', color: Maple.successText, values: o.trend.map((t) => t.collected) },
        { name: 'Outstanding', color: Maple.error, values: o.trend.map((t) => t.outstanding) },
      ],
      max: chartCeiling(trendMax),
      format: (n) => (n ? compact(n) : '0'),
      right: boxes.trend,
    },
    // "Partially paid" is everyone who still owes but isn't behind the plan.
    status: { ...x.statusView.status, labels: ['Paid in Full', 'Partially Paid', 'In Arrears'], right: boxes.status },
    quick: [
      { label: 'Configure Fee Structures', icon: 'settings', tone: 'blue', tab: 'Fee Structures' },
      { label: 'Manage Scholarships', icon: 'cap', tone: 'blue', tab: 'Scholarships & Bursaries' },
      { label: 'Set Installment Deadlines', icon: 'calendar', tone: 'blue', onPress: () => x.open('plan') },
      { ...x.remind, label: 'Send Arrears Reminders' },
      { label: RECORD_PAYMENT.desk, icon: RECORD_PAYMENT.icon, tone: 'blue', onPress: recordPayment },
      { label: 'Generate Fee Statements', icon: 'doc', tone: 'blue', onPress: x.statements },
    ],
    structures: {
      // Fees are charged by the term, whichever term an item is for (the term picker narrows the list to it).
      rows: structures.map((s, i) => ({ key: String(s.id), n: i + 1, item: s.name, grade: s.grade, amount: s.amount, freq: 'Termly', to: s.to })),
      right: <SelectBox label="Grade Level" value={p.grade} options={grades} onChange={p.setGrade} />,
      addFee: () => x.open('fee'),
      onMenu: (row) => x.openInvoice(Number(row.key)),
      empty: 'No fee items yet. Add tuition, lunch and the rest, then invoice each class.',
    },
    schedule: {
      title: 'Installment Schedule',
      rows: x.plan.map((s, i) => ({ key: String(s.id), n: i + 1, title: s.title, due: `Due: ${monthDayYear(s.due_date)}`, pct: `${s.percent}%`, tone: STEP_TONES[i % STEP_TONES.length], onPress: () => x.open('plan') })),
      right: boxes.plan,
      empty: 'No installment plan for this term yet. Set the deadlines to spread its fees over the term.',
    },
    gradeLabel: 'Class',
    payments: {
      rows: o.payments.map((pay, i) => ({ key: String(pay.id), n: i + 1, date: monthDayYear(pay.at), name: pay.name, grade: pay.cls, amount: pay.amount, method: pay.method, ref: pay.receipt ?? '–', when: whenLabel(pay.at) })),
      empty: 'No payments yet. Record cash or a bank deposit, or families pay by mobile money in the app.',
    },
    arrears: {
      rows: o.arrears.map((a, i) => ({ key: String(a.student), n: i + 1, name: a.name, grade: a.cls, amount: a.amount, days: a.days, level: a.level })),
      reminded: x.reminded,
      remind: x.remind,
      empty: 'Nobody is behind. Learners appear here once a share of their fees falls due unpaid.',
    },
    otherTab: (tab) => (
      <Card style={styles.block}>
        <CardHead
          title={tab}
          subtitle={tab === 'Reports' ? 'Collections, arrears and ledgers, ready to export.' : 'Financial support awarded this term.'}
          right={tab === 'Reports' ? undefined : <MiniBtn label="New Bursary" icon="plus" onPress={() => x.openBursary(null)} />}
        />
        {tab === 'Reports' ? <ReportList overview={o} names={x.names} school={school} /> : null}
        {tab !== 'Reports' && x.bursaries.length === 0 ? <Text style={boardText.strong}>No bursaries yet. Set one up to waive part of a learner’s fees.</Text> : null}
        {tab !== 'Reports'
          ? x.bursaries.map((b, i) => (
              <ListRow
                key={b.id}
                last={i === x.bursaries.length - 1}
                lead={<IconTile icon="cap" tone="green" size={40} radius={10} />}
                title={b.name}
                body={`${covers(b)}  •  ${plural(b.learners, 'learner')}`}
                right={<Text style={boardText.strong}>{money(b.budget_minor)}</Text>}
                onPress={() => x.openBursary(b.id)}
              />
            ))
          : null}
      </Card>
    ),
    phone: {
      right: boxes.phone,
      main: { label: 'View Collection Details', onPress: () => x.open('collection') },
      // The design's menu, then recording a payment (audit SC-018), which the design's menu lacks.
      menu: [
        { title: 'Fee Structures', body: 'Set tuition, boarding, exams, etc.', icon: 'settings', tone: 'blue', onPress: () => x.open('structures') },
        { title: 'Scholarships & Bursaries', body: 'Manage student financial support', icon: 'cap', tone: 'green', onPress: () => x.openBursary(null) },
        { title: 'Installment Schedules', body: 'Set payment deadlines', icon: 'calendar', tone: 'purple', onPress: () => x.open('plan') },
        { title: 'Payment Records', body: 'View and manage all payments', icon: 'wallet', tone: 'orange', onPress: () => router.push(LEDGER) },
        { title: 'Automated Reminders', body: 'In-app reminders to families in arrears', icon: 'chat', tone: 'blue', onPress: () => (o.arrears.length ? x.remind.onPress?.() : toast('Nobody is behind on their fees.')) },
        { title: 'Reports', body: 'Collections, arrears, ledgers', icon: 'chart', tone: 'blue', onPress: () => x.open('reports') },
        { title: RECORD_PAYMENT.phone, body: RECORD_PAYMENT.body, icon: RECORD_PAYMENT.icon, tone: 'blue', onPress: recordPayment },
      ],
      onAllPayments: () => router.push(LEDGER),
    },
  };
}

const styles = StyleSheet.create({
  block: { gap: 12, padding: 16 },
});
