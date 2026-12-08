/**
 * Maple Command › Finance › Corporate Payroll (/command/finance/payroll) on Maple's own staff, drawn like the design:
 * this month's figures, the cost breakdown, the monthly runs with their approvers, the statutory obligations and the
 * payroll register with each person's payslip and its check against the last approved run. Admins start, submit,
 * approve and pay runs and change salaries through the API, which keeps the rules (flagged pay reviewed before
 * submitting, two different approvers other than the preparer, rises above 20% named with their approver). Nothing
 * stores a whole-company headcount, a payroll calendar, statutory payments, journals, bonus runs or an export, so
 * those are left out; hiding salaries for screen sharing stays, as it only changes this screen.
 */
import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { type FormAsk, FormModal, amount } from '@/features/command/finance/FinForm';
import { FinHead, FinPanel, FinStats, FinTabs, num, PhoneRow, RingLegend, SumLine, ugx } from '@/features/command/finance/FinParts';
import { ComboChart } from '@/features/command/kit/CmdCharts';
import { OutlineBtn, PageStrip, PrimaryBtn } from '@/features/command/kit/CmdParts';
import { Pill } from '@/features/portal/PortalParts';
import { BLUE, BODY, LINE, NAVY, TONES } from '@/features/portal/tokens';
import { type Column, DataTable, PageHead, Search } from '@/features/school/kit/AdminKit';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import { type PayrollActions, useMaplePayroll, usePayrollActions } from './payroll-api';
import { nextPeriod, payrollFromApi, type PayrollView, periodLabel, type RunRow, type StaffRow } from './payroll-data';

const PER_PAGE = 10;
const TABS = ['All Employees', 'Earnings & Benefits', 'Deductions'] as const;
const EMPLOYMENT = ['All Employment Types', 'Permanent', 'Contract'] as const;
const SUBTITLE = "Maple's own staff salaries, deductions, payroll runs and approvals.";
const MASK = '••••••';
const NO_STAFF = 'No one is on the payroll yet';
const REVIEWED = 'Reviewed – changes are expected';
const NOT_REVIEWED = 'Not yet reviewed';
const VERB: Readonly<Record<RunRow['status'], string | undefined>> = { Draft: 'Submit', Pending: 'Approve', Approved: 'Pay', Paid: undefined };

const cycle = (xs: readonly string[], v: string) => xs[(xs.indexOf(v) + 1) % xs.length];

function submitAsk(run: RunRow, v: PayrollView, actions: PayrollActions): FormAsk {
  const checks = v.flagged.length ? v.flagged.join('; ') : 'no changes above 10%';
  return {
    title: `Run payroll • ${periodLabel(run.period)}`,
    body: `${num(run.staff)} on the payroll. Total cost ${ugx(run.cost)}, net pay ${ugx(run.net)}. Check against the last approved run: ${checks}. Submitting keeps everyone's pay on the run, with you as its preparer; two other admins then approve it.`,
    fields: [{ key: 'review', label: 'Variance reviewed', kind: 'choice', options: v.flagged.length ? [REVIEWED, NOT_REVIEWED] : ['No variances to review'] }],
    confirm: 'Submit for Approval',
    onSubmit: async (x) => {
      if (x.review === NOT_REVIEWED) return 'Review each flagged change before submitting the run.';
      const err = await actions.submit(run.period, true);
      if (!err) toast(`${run.label} sent for two approvals.`);
      return err;
    },
  };
}

function startAsk(next: string, actions: PayrollActions): FormAsk {
  return {
    title: 'Start a payroll run',
    body: 'The run starts as a draft counted from the staff as they are. Submit it when everyone’s pay is right.',
    fields: [{ key: 'period', label: 'Month (YYYY-MM)', kind: 'text', initial: next }],
    confirm: 'Start Run',
    onSubmit: async (x) => {
      const period = (x.period ?? '').trim();
      const err = await actions.start(period);
      if (!err) toast(`${periodLabel(period)} payroll started as a draft.`);
      return err;
    },
  };
}

function runAsk(run: RunRow, actions: PayrollActions): FormAsk {
  if (run.status === 'Approved')
    return {
      title: `Pay ${run.label}`,
      body: `${run.who}. Total cost ${ugx(run.cost)}, net pay ${ugx(run.net)} to ${num(run.staff)} people.`,
      fields: [],
      confirm: 'Mark Paid',
      onSubmit: async () => {
        const err = await actions.pay(run.period);
        if (!err) toast(`${run.label} marked paid.`);
        return err;
      },
    };
  return {
    title: `Approve ${run.label}`,
    body: `${run.who}${run.approvals.length ? '' : ', no approvals yet'}. Total cost ${ugx(run.cost)}. Two different admins other than its preparer approve a run; you approve as yourself.`,
    fields: [],
    confirm: 'Approve',
    onSubmit: async () => {
      const err = await actions.approve(run.period);
      if (!err) toast(`${run.label} approved.`);
      return err;
    },
  };
}

function salaryAsk(p: StaffRow, effective: string, actions: PayrollActions): FormAsk {
  return {
    title: `Change salary • ${p.name}`,
    body: `Current gross ${ugx(p.gross)}. Every change is kept in the salary history; a rise above 20% needs the name of the Finance Director who approved it.`,
    fields: [
      { key: 'gross', label: 'New gross salary (UGX)', kind: 'number', initial: String(p.gross) },
      { key: 'effective', label: 'Effective (YYYY-MM-DD)', kind: 'text', initial: effective },
      { key: 'reason', label: 'Reason', kind: 'text', placeholder: 'Promotion to Lead Engineer' },
      { key: 'approved', label: 'Approved by (for rises above 20%)', kind: 'text', placeholder: 'Samuel Mugisha (CFO)' },
    ],
    confirm: 'Save Change',
    onSubmit: async (x) => {
      const err = await actions.salary(p.ref, { gross_ugx: amount(x.gross), effective_on: (x.effective ?? '').trim(), reason: (x.reason ?? '').trim(), approved_by: (x.approved ?? '').trim() });
      if (!err) toast(`${p.name}'s salary changed.`);
      return err;
    },
  };
}

function payslipBody(p: StaffRow): string {
  const less = [p.paye && `PAYE ${ugx(p.paye)}`, p.nssf && `NSSF ${ugx(p.nssf)}`, p.wht && `WHT ${ugx(p.wht)}`].filter(Boolean).join(' − ');
  const employer = p.nssfEmployer || p.benefits ? ` Maple adds NSSF ${ugx(p.nssfEmployer)} and benefits ${ugx(p.benefits)}.` : '';
  const head = `Confidential. ${p.ref}, ${p.department}, ${p.employment}. Gross ${ugx(p.gross)}${less ? ` − ${less}` : ''} = net ${ugx(p.net)}.${employer} Costs Maple ${ugx(p.cost)} a month.${p.flag ? ` Check: ${p.flag}.` : ''}`;
  return [head, 'Salary history:', ...(p.history.length ? p.history : ['No salary changes recorded.'])].join('\n');
}

function usePage(v: PayrollView, next: string) {
  const actions = usePayrollActions();
  const [tab, setTab] = useState<string>(TABS[0]);
  const [employment, setEmployment] = useState<string>(EMPLOYMENT[0]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [masked, setMasked] = useState(false);
  const [ask, setAsk] = useState<FormAsk | null>(null);
  // A dialog that opens once the current one closes (the payslip's "Change salary").
  const after = useRef<FormAsk | null>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = v.staff.filter((p) => (employment === EMPLOYMENT[0] || p.employment === employment) && (!q || `${p.name} ${p.ref} ${p.department}`.toLowerCase().includes(q)));
    if (tab === 'Deductions') return [...rows].sort((a, b) => b.deductions - a.deductions);
    if (tab === 'Earnings & Benefits') return [...rows].sort((a, b) => b.gross - a.gross);
    return rows;
  }, [v.staff, employment, query, tab]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const p = Math.min(page, pages);
  const reset = <T,>(set: (x: T) => void) => (x: T) => {
    set(x);
    setPage(1);
  };
  const payslip = (s: StaffRow) =>
    setAsk({
      title: `Payslip • ${s.name}`,
      body: payslipBody(s),
      fields: [{ key: 'action', label: 'Action', kind: 'choice', options: ['Close', 'Change salary'] }],
      confirm: 'Continue',
      onSubmit: (x) => {
        if (x.action === 'Change salary') after.current = salaryAsk(s, `${next}-01`, actions);
        return undefined;
      },
    });
  return {
    v,
    shown,
    rows: shown.slice((p - 1) * PER_PAGE, p * PER_PAGE),
    tab,
    setTab: reset(setTab),
    employment,
    setEmployment: reset(setEmployment),
    query,
    setQuery: reset(setQuery),
    page: p,
    pages,
    setPage,
    masked,
    toggleMask: () => setMasked((m) => !m),
    ask,
    close: () => {
      setAsk(after.current);
      after.current = null;
    },
    payslip,
    runPayroll: () => setAsk(v.draft ? submitAsk(v.draft, v, actions) : startAsk(next, actions)),
    openRun: (r: RunRow) => setAsk(r.status === 'Draft' ? submitAsk(r, v, actions) : runAsk(r, actions)),
  };
}
type U = ReturnType<typeof usePage>;

function Avatar({ p, size }: { p: StaffRow; size: number }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (!p.photo) {
    return (
      <View style={[s.noPhoto, box]}>
        <Icon name="people" size={size * 0.5} color={BLUE} />
      </View>
    );
  }
  return <Image decorative source={p.photo} style={box} contentFit="cover" accessibilityIgnoresInvertColors />;
}

function columns(u: U): readonly Column<StaffRow>[] {
  const money = (n: number, strong = false) => <Text style={[strong ? s.cellStrong : s.cell, s.right]} numberOfLines={1}>{u.masked ? MASK : num(n)}</Text>;
  return [
    {
      label: 'Employee',
      flex: 1,
      render: (p) => (
        <View style={s.inline}>
          <Avatar p={p} size={26} />
          <View style={s.flex}>
            <Text style={s.cellStrong} numberOfLines={1}>{p.name}</Text>
            <Text style={s.cell} numberOfLines={1}>{p.ref}</Text>
          </View>
        </View>
      ),
    },
    { label: 'Department', width: 124, align: 'center', render: (p) => <Pill label={p.department} tone={p.departmentTone} size={9.5} /> },
    { label: 'Gross (UGX)', width: 84, align: 'right', render: (p) => money(p.gross) },
    { label: 'Deductions', width: 80, align: 'right', render: (p) => money(p.deductions) },
    { label: 'Net Pay (UGX)', width: 86, align: 'right', render: (p) => money(p.net, true) },
    { label: 'Employer Cost', width: 86, align: 'right', render: (p) => money(p.cost) },
    { label: 'Check', width: 64, align: 'center', render: (p) => <Pill label={p.check} tone={p.checkTone} size={10} /> },
  ];
}

function Trend({ v, phone = false }: { v: PayrollView; phone?: boolean }) {
  const top = Math.max(10, Math.ceil((Math.max(0, ...v.trend.cost) * 1.2) / 10) * 10);
  return (
    <FinPanel icon="chart" title="Payroll Trend (by run)" style={!phone && s.trend}>
      {v.trend.labels.length ? (
        <ComboChart labels={v.trend.labels} bars={[{ name: 'Net Pay', color: Maple.blue, values: v.trend.net }]} line={{ name: 'Total Payroll Cost', color: Maple.blue, values: v.trend.cost, dots: true }} max={top} lineMax={top} rightAxis={false} every={1} barWidth={phone ? 12 : 24} height={phone ? 190 : 160} format={(n) => (n ? `${Math.round(n)}M` : '0')} />
      ) : (
        <Text style={s.cell}>No payroll runs yet.</Text>
      )}
    </FinPanel>
  );
}

function Breakdown({ v, phone = false }: { v: PayrollView; phone?: boolean }) {
  return (
    <FinPanel icon="poll" title="Payroll Cost Breakdown (this month)" style={!phone && s.flex}>
      <RingLegend phone={phone} compact={!phone} size={phone ? 150 : 128} center={`UGX ${(v.cost / 1e6).toFixed(1)}M`} caption="Total Cost" parts={v.breakdown} />
    </FinPanel>
  );
}

function Runs({ u }: { u: U }) {
  return (
    <FinPanel icon="check" title="Payroll Runs & Approvals">
      {u.v.runs.map((r) => {
        const verb = VERB[r.status];
        return (
          <View key={r.period} style={s.line}>
            <Icon name={r.status === 'Approved' || r.status === 'Paid' ? 'check' : r.status === 'Pending' ? 'clock' : 'calendar'} size={17} color={TONES[r.tone].solid} />
            <View style={s.flex}>
              <Text style={s.td} numberOfLines={1}>{r.label}</Text>
              <Text style={s.cell}>{`${ugx(r.cost)} • ${r.who}`}</Text>
            </View>
            <Pill label={r.status} tone={r.tone} size={10} />
            {verb ? <OutlineBtn small label={verb} spoken={`${verb} ${r.label}`} onPress={() => u.openRun(r)} /> : null}
          </View>
        );
      })}
      {u.v.runs.length ? null : <Text style={s.cell}>No payroll runs yet. Run Payroll starts one.</Text>}
    </FinPanel>
  );
}

function Statutory({ v }: { v: PayrollView }) {
  const rows = [
    ['NSSF (Employer & Employee)', v.statutory.nssf],
    ['PAYE (Income Tax)', v.statutory.paye],
    ['WHT (Contract Staff, 6%)', v.statutory.wht],
  ] as const;
  return (
    <FinPanel icon="building" title="Statutory Obligations (this month)">
      {rows.map(([label, value]) => (
        <View key={label} style={s.line}>
          <Text style={[s.td, s.flex]}>{label}</Text>
          <Text style={s.td}>{ugx(value)}</Text>
        </View>
      ))}
      <SumLine icon="layers" tone="orange" strong label="Total Statutory Obligations" value={ugx(v.statutory.total)} />
    </FinPanel>
  );
}

function Filters({ u }: { u: U }) {
  return (
    <View style={s.inline}>
      <OutlineBtn small chevron label={u.employment} onPress={() => u.setEmployment(cycle(EMPLOYMENT, u.employment))} />
      <Pressable style={s.mask} onPress={u.toggleMask} accessibilityRole="switch" accessibilityState={{ checked: u.masked }} accessibilityLabel="Hide salaries">
        <Icon name={u.masked ? 'eyeOff' : 'eye'} size={14} color={BLUE} />
        <Text style={s.maskText}>{u.masked ? 'Show Salaries' : 'Hide Salaries'}</Text>
      </Pressable>
      <Search placeholder="Search by name, staff ID or department..." value={u.query} onChange={u.setQuery} style={s.search} />
    </View>
  );
}

function Register({ u }: { u: U }) {
  if (!u.v.staff.length) return <EmptyState icon="people" title={NO_STAFF} />;
  return (
    <>
      <DataTable columns={columns(u)} rows={u.rows} rowKey={(p) => p.ref} compact menu onMenu={u.payslip} />
      {u.rows.length ? null : <Text style={s.cell}>No one matches these filters.</Text>}
      <PageStrip label={`Showing ${u.rows.length} of ${num(u.shown.length)} employees`} page={u.page} pages={u.pages} onPage={u.setPage} />
    </>
  );
}

function Desk({ u }: { u: U }) {
  return (
    <View style={s.page}>
      <FinHead icon="people" title="Corporate Payroll" subtitle={SUBTITLE} right={<PrimaryBtn label="Run Payroll" icon="plus" onPress={u.runPayroll} />} />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} />
      <FinStats items={u.v.kpis} />
      <View style={s.row}>
        <Trend v={u.v} />
        <Breakdown v={u.v} />
        <View style={s.side}>
          <Runs u={u} />
        </View>
      </View>
      <View style={s.row}>
        <FinPanel icon="people" title={`Payroll Register (${num(u.v.staff.length)} Employees)`} right={<Filters u={u} />} style={s.flex}>
          <Register u={u} />
        </FinPanel>
        <View style={s.side}>
          <Statutory v={u.v} />
        </View>
      </View>
    </View>
  );
}

function Phone({ u, title }: { u: U; title: string }) {
  return (
    <View style={s.page}>
      <PageHead title={title} subtitle={SUBTITLE} phone />
      <FinStats items={u.v.kpis} phone title="Payroll at a Glance" />
      <PrimaryBtn label="Run Payroll" icon="plus" onPress={u.runPayroll} />
      <FinTabs tabs={TABS} active={u.tab} onChange={u.setTab} phone />
      <Runs u={u} />
      <Statutory v={u.v} />
      {u.v.staff.length ? null : <EmptyState icon="people" title={NO_STAFF} />}
      {u.rows.map((p) => (
        <PhoneRow key={p.ref} lead={<Avatar p={p} size={38} />} title={p.name} sub={`${p.ref} • ${p.department} • ${p.employment} • net ${u.masked ? MASK : ugx(p.net)}`} pill={<Pill label={p.check} tone={p.checkTone} size={11} />} onPress={() => u.payslip(p)} />
      ))}
      {u.pages > 1 ? <PageStrip label={`Showing ${u.rows.length} of ${num(u.shown.length)} employees`} page={u.page} pages={u.pages} onPage={u.setPage} /> : null}
      <Breakdown v={u.v} phone />
      <Trend v={u.v} phone />
    </View>
  );
}

function Loaded({ v, next, title, wide }: { v: PayrollView; next: string; title: string; wide: boolean }) {
  const u = usePage(v, next);
  return (
    <>
      {wide ? <Desk u={u} /> : <Phone u={u} title={title} />}
      <FormModal ask={u.ask} onClose={u.close} />
    </>
  );
}

/** The live page for a real build; `title` names the route it opened from. */
export function LivePayroll({ title = 'Corporate Payroll' }: { title?: string }) {
  const { wide } = useShell();
  const q = useMaplePayroll();
  const view = useMemo(() => (q.data ? payrollFromApi(q.data, API_URL) : undefined), [q.data]);
  let body = <Loading label="Loading Maple’s payroll" />;
  if (view && q.data) body = <Loaded v={view} next={nextPeriod(q.data)} title={title} wide={wide} />;
  else if (q.isError)
    body = (
      <View style={s.page}>
        <ErrorText message="Could not load Maple’s payroll." />
        <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
      </View>
    );
  return <Screen width="wide">{body}</Screen>;
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  page: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  side: { width: 384, gap: 12 },
  trend: { flex: 1.1 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  search: { width: 210 },
  cell: { fontSize: 10.5, color: BODY },
  cellStrong: { flexShrink: 1, fontSize: 11, fontWeight: '700', color: NAVY },
  td: { fontSize: 11.5, color: NAVY },
  right: { textAlign: 'right' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: LINE },
  noPhoto: { alignItems: 'center', justifyContent: 'center', backgroundColor: TONES.blue.soft },
  mask: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: LINE },
  maskText: { fontSize: 11.5, fontWeight: '700', color: BLUE },
});
