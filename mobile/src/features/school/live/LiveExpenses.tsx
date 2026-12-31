/**
 * School admin › Accounting › Expenses on the live Go API (`api/internal/schoolbooks/expenses.go`).
 *
 * Uses the school's own light frame (`BooksDesk` / `AdminPhone`), real chart-of-accounts expense &
 * paying accounts, status filtering, New Expense recording, Approve / Reject / Post to Ledger /
 * Repeat Monthly workflows, and live totals.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { BooksDesk, type BooksFrameData, BooksHead } from '@/features/school/accounting/BooksFrame';
import { AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { BLUE, BODY, GREEN, LINE, MUTED, NAVY, RED, SOFT, WHITE } from '@/features/portal/tokens';
import { useMe } from '@/lib/auth/auth-context';
import { financeSchools, type SchoolChoice } from '@/lib/finance/fees';
import { useUnreadCount } from '@/lib/inbox/queries';
import { adminMe } from '@/lib/school/admin-me';
import { useBooksChart, useBooksPeriod } from '@/lib/school/books-api';
import { toast } from '@/lib/toast';
import { Maple } from '@/constants/maple';

import {
  type SchoolExpense,
  useExpenseActions,
  useSchoolExpenses,
  useSchoolSuppliers,
} from './school-books-extended-api';

const TITLE = 'Expenses';
const SUBTITLE = 'Record operational spending, enforce approval thresholds, and post expenses to the ledger.';
const CAMPUSES: readonly string[] = ['Main Campus'];
const STATUS_FILTERS = ['All', 'Pending', 'Approved', 'Posted', 'Rejected', 'Draft'] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

const METHODS: readonly { key: SchoolExpense['method']; label: string }[] = [
  { key: 'bank', label: 'Bank' },
  { key: 'mobile_money', label: 'Mobile Money' },
  { key: 'cash', label: 'Cash' },
  { key: 'cheque', label: 'Cheque' },
  { key: 'card', label: 'Card' },
];

function ugx(n: number): string {
  return `UGX ${Math.round(n).toLocaleString('en-US')}`;
}

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function statusColors(status: string): { bg: string; text: string } {
  switch (status) {
    case 'posted':
      return { bg: Maple.successSoft, text: GREEN };
    case 'approved':
      return { bg: Maple.blueSoft, text: BLUE };
    case 'rejected':
      return { bg: Maple.errorSoft, text: RED };
    case 'pending':
      return { bg: Maple.warningSoft, text: Maple.warningText };
    default:
      return { bg: SOFT, text: MUTED };
  }
}

function SchoolExpensesView({ school, person }: { school: SchoolChoice; person: BooksFrameData['me'] }) {
  const { wide } = useShell();
  const { period, asOf } = useBooksPeriod(school.id);
  const expenses = useSchoolExpenses(school.id);
  const chart = useBooksChart(school.id, asOf);
  const suppliers = useSchoolSuppliers(school.id);
  const act = useExpenseActions(school.id);

  const [filter, setFilter] = useState<StatusFilter>('All');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);

  // Reject inline reason state
  const [rejectingId, setRejectingId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // New expense form state
  const [date, setDate] = useState(todayIso);
  const [accountCode, setAccountCode] = useState('');
  const [paidFromCode, setPaidFromCode] = useState('');
  const [payee, setPayee] = useState('');
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [method, setMethod] = useState<SchoolExpense['method']>('bank');
  const [department, setDepartment] = useState('');
  const [repeatMonthly, setRepeatMonthly] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const expenseAccounts = useMemo(
    () => (chart.data?.accounts ?? []).filter((a) => a.type === 'expense' && a.status === 'active'),
    [chart.data],
  );
  const payingAccounts = useMemo(
    () => (chart.data?.accounts ?? []).filter((a) => a.type === 'asset' && a.status === 'active' && (a.is_bank || a.code.startsWith('10'))),
    [chart.data],
  );

  const effectiveAccount = accountCode || expenseAccounts[0]?.code || '';
  const effectivePaidFrom = paidFromCode || payingAccounts[0]?.code || '';

  const rows = useMemo(() => expenses.data ?? [], [expenses.data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((x) => {
      if (filter !== 'All' && x.status.toLowerCase() !== filter.toLowerCase()) return false;
      if (!q) return true;
      return (
        x.number.toLowerCase().includes(q) ||
        x.payee.toLowerCase().includes(q) ||
        x.description.toLowerCase().includes(q) ||
        x.account_name.toLowerCase().includes(q) ||
        x.department.toLowerCase().includes(q)
      );
    });
  }, [rows, filter, search]);

  const summary = useMemo(() => {
    let totalPosted = 0;
    let totalPending = 0;
    let pendingCount = 0;
    let recurringCount = 0;
    for (const x of rows) {
      if (x.status === 'posted') totalPosted += x.amount_minor;
      if (x.status === 'pending' || x.status === 'approved') {
        totalPending += x.amount_minor;
        pendingCount += 1;
      }
      if (x.repeat === 'monthly') recurringCount += 1;
    }
    return { totalPosted, totalPending, pendingCount, recurringCount };
  }, [rows]);

  const frameData: BooksFrameData = useMemo(
    () => ({
      me: person,
      books: {
        years: period.years.length ? period.years : [''],
        terms: period.anyTerm.options.length ? period.anyTerm.options : [''],
        campuses: CAMPUSES,
      },
    }),
    [person, period.years, period.anyTerm.options],
  );

  const onCreate = async () => {
    setFormErr(null);
    const amountMinor = Number(amountText.replace(/[^0-9]/g, ''));
    if (!effectiveAccount) {
      setFormErr('Select an active expense category account from the Chart of Accounts.');
      return;
    }
    if (!effectivePaidFrom) {
      setFormErr('Select an active cash, bank, or Mobile Money account to pay from.');
      return;
    }
    if (!payee.trim()) {
      setFormErr('Enter the payee or supplier name.');
      return;
    }
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      setFormErr('Enter an amount above zero in UGX.');
      return;
    }
    try {
      const created = await act.create.mutateAsync({
        date: date.trim(),
        account: effectiveAccount,
        paid_from: effectivePaidFrom,
        payee: payee.trim(),
        description: description.trim() || `${payee.trim()} expense`,
        amount_minor: Math.round(amountMinor),
        method,
        department: department.trim(),
        campus: 'Main Campus',
        repeat: repeatMonthly ? 'monthly' : '',
        status: 'pending',
      });
      toast(`Expense ${created.number} recorded (${ugx(created.amount_minor)}).`);
      setPayee('');
      setDescription('');
      setAmountText('');
      setDepartment('');
      setRepeatMonthly(false);
      setShowForm(false);
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : 'Could not record expense.');
    }
  };

  const runAction = async (label: string, fn: () => Promise<SchoolExpense>) => {
    try {
      const updated = await fn();
      toast(`${updated.number}: ${label}.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : `Could not ${label.toLowerCase()}.`);
    }
  };

  const onConfirmReject = async (id: number) => {
    const clean = rejectReason.trim();
    if (clean.length < 5) {
      toast('Give a reason of at least 5 characters.');
      return;
    }
    try {
      const updated = await act.reject.mutateAsync({ id, reason: clean });
      toast(`${updated.number} sent back for revision.`);
      setRejectingId(null);
      setRejectReason('');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not return expense.');
    }
  };

  const content = expenses.isLoading ? (
    <Loading label="Loading school expenses" />
  ) : expenses.isError ? (
    <View style={styles.state}>
      <ErrorText message={expenses.error instanceof Error ? expenses.error.message : 'Could not load expenses.'} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void expenses.refetch()} />
    </View>
  ) : (
    <View style={styles.stack}>
      {/* KPI strip */}
      <View style={styles.kpiRow}>
        <View style={[styles.kpiCard, { borderLeftColor: GREEN }]}>
          <Text style={styles.kpiLabel}>Posted to Ledger</Text>
          <Text style={styles.kpiValue}>{ugx(summary.totalPosted)}</Text>
          <Text style={styles.kpiSub}>Booked operational spend</Text>
        </View>
        <View style={[styles.kpiCard, { borderLeftColor: Maple.warning }]}>
          <Text style={styles.kpiLabel}>Awaiting Approval / Post</Text>
          <Text style={styles.kpiValue}>{ugx(summary.totalPending)}</Text>
          <Text style={styles.kpiSub}>{summary.pendingCount} open items</Text>
        </View>
        <View style={[styles.kpiCard, { borderLeftColor: BLUE }]}>
          <Text style={styles.kpiLabel}>Total Recorded</Text>
          <Text style={styles.kpiValue}>{rows.length}</Text>
          <Text style={styles.kpiSub}>{summary.recurringCount} recurring monthly</Text>
        </View>
      </View>

      {/* New Expense Drawer / Card */}
      {showForm ? (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>Record New Expense</Text>
            <Button label="Close" variant="secondary" onPress={() => setShowForm(false)} />
          </View>

          <View style={styles.formGrid}>
            <View style={styles.field}>
              <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
              <TextInput style={styles.input} value={date} onChangeText={setDate} placeholder="2026-12-20" placeholderTextColor={MUTED} />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Amount (UGX)</Text>
              <TextInput style={styles.input} value={amountText} onChangeText={setAmountText} placeholder="e.g. 150000" placeholderTextColor={MUTED} keyboardType="numeric" />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Payee / Supplier</Text>
              <TextInput style={styles.input} value={payee} onChangeText={setPayee} placeholder="e.g. Kampala Stationery Ltd" placeholderTextColor={MUTED} />
              {(suppliers.data ?? []).length > 0 ? (
                <View style={styles.quickChips}>
                  {(suppliers.data ?? []).slice(0, 4).map((s) => (
                    <Pressable accessibilityRole="button" key={s.id} style={styles.smallChip} onPress={() => setPayee(s.name)}>
                      <Text style={styles.smallChipText}>{s.name}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Department (optional)</Text>
              <TextInput style={styles.input} value={department} onChangeText={setDepartment} placeholder="e.g. Science Labs" placeholderTextColor={MUTED} />
            </View>
          </View>

          <View style={styles.fieldFull}>
            <Text style={styles.label}>Description</Text>
            <TextInput style={styles.input} value={description} onChangeText={setDescription} placeholder="What was purchased or paid for?" placeholderTextColor={MUTED} />
          </View>

          <View style={styles.fieldFull}>
            <Text style={styles.label}>Expense Account</Text>
            <View style={styles.chipWrap}>
              {expenseAccounts.slice(0, 8).map((a) => {
                const on = effectiveAccount === a.code;
                return (
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={a.code} style={[styles.chip, on && styles.chipOn]} onPress={() => setAccountCode(a.code)}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>
                      {a.code} · {a.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldFull}>
            <Text style={styles.label}>Paid From Account</Text>
            <View style={styles.chipWrap}>
              {payingAccounts.slice(0, 6).map((a) => {
                const on = effectivePaidFrom === a.code;
                return (
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={a.code} style={[styles.chip, on && styles.chipOn]} onPress={() => setPaidFromCode(a.code)}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>
                      {a.code} · {a.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldFull}>
            <Text style={styles.label}>Payment Method</Text>
            <View style={styles.chipWrap}>
              {METHODS.map((m) => {
                const on = method === m.key;
                return (
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={m.key} style={[styles.chip, on && styles.chipOn]} onPress={() => setMethod(m.key)}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{m.label}</Text>
                  </Pressable>
                );
              })}
              <Pressable accessibilityRole="button" accessibilityState={{ selected: repeatMonthly }}
                style={[styles.chip, repeatMonthly && styles.chipOn]}
                onPress={() => setRepeatMonthly((v) => !v)}>
                <Text style={[styles.chipText, repeatMonthly && styles.chipTextOn]}>
                  {repeatMonthly ? '✓ Repeats Monthly' : 'One-off (tap for monthly)'}
                </Text>
              </Pressable>
            </View>
          </View>

          {formErr ? <ErrorText message={formErr} /> : null}

          <View style={styles.formActions}>
            <Button
              label={act.create.isPending ? 'Saving...' : 'Save Expense'}
              icon="check"
              onPress={() => void onCreate()}
              disabled={act.create.isPending}
            />
          </View>
        </View>
      ) : null}

      {/* Filter & Search bar */}
      <View style={styles.toolbar}>
        <View style={styles.chipWrap}>
          {STATUS_FILTERS.map((s) => {
            const on = filter === s;
            return (
              <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={s} style={[styles.filterPill, on && styles.filterPillOn]} onPress={() => setFilter(s)}>
                <Text style={[styles.filterText, on && styles.filterTextOn]}>{s}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.searchBox}>
          <Icon name="search" size={16} color={MUTED} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Filter by payee, number, or category..."
            placeholderTextColor={MUTED}
          />
        </View>
      </View>

      {/* Expenses List */}
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Text style={styles.cardTitle}>Expense Register ({filtered.length})</Text>
          {!showForm ? <Button label="Record Expense" icon="plus" onPress={() => setShowForm(true)} /> : null}
        </View>

        {filtered.length === 0 ? (
          <EmptyState
            icon="receipt"
            title={rows.length === 0 ? 'No school expenses recorded yet' : 'No matching expenses'}
            body={
              rows.length === 0
                ? 'Record operational expenses here to track approvals and post double-entry journals directly to your ledger.'
                : 'Try another status filter or search phrase.'
            }
          />
        ) : (
          <View style={styles.list}>
            {filtered.map((x) => {
              const badge = statusColors(x.status);
              const canApprove = x.status === 'pending';
              const canPost = x.status === 'approved' || (x.status === 'pending' && !x.needs_approval);
              const canReject = x.status === 'pending' || x.status === 'approved';
              return (
                <View key={x.id} style={styles.rowItem}>
                  <View style={styles.rowTop}>
                    <View style={styles.rowMain}>
                      <View style={styles.rowTitleLine}>
                        <Text style={styles.refCode}>{x.number}</Text>
                        <Text style={styles.rowTitle}>{x.payee}</Text>
                        <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                          <Text style={[styles.statusText, { color: badge.text }]}>{x.status}</Text>
                        </View>
                        {x.needs_approval && x.status === 'pending' ? (
                          <View style={[styles.statusBadge, { backgroundColor: Maple.warningSoft }]}>
                            <Text style={[styles.statusText, { color: Maple.warningText }]}>Approval required</Text>
                          </View>
                        ) : null}
                        {x.repeat === 'monthly' ? (
                          <View style={[styles.statusBadge, { backgroundColor: Maple.blueSoft }]}>
                            <Text style={[styles.statusText, { color: BLUE }]}>Monthly</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.rowDesc}>{x.description}</Text>
                      <Text style={styles.rowMeta}>
                        {x.date} · {x.account} {x.account_name} · Paid via {x.method.replace('_', ' ')} ({x.paid_from} {x.paid_from_name})
                        {x.department ? ` · ${x.department}` : ''}
                      </Text>
                      {x.rejection ? <Text style={styles.rejectNote}>Returned: {x.rejection}</Text> : null}
                    </View>
                    <View style={styles.rowRight}>
                      <Text style={styles.amount}>{ugx(x.amount_minor)}</Text>
                      <Text style={styles.rowMeta}>By {x.created_by || 'Staff'}</Text>
                    </View>
                  </View>

                  <View style={styles.actionRow}>
                    {canApprove ? (
                      <Button
                        label="Approve"
                        icon="check"
                        variant="secondary"
                        onPress={() => void runAction('approved', () => act.approve.mutateAsync(x.id))}
                      />
                    ) : null}
                    {canPost ? (
                      <Button
                        label="Post to Ledger"
                        icon="doc"
                        onPress={() => void runAction('posted to ledger', () => act.post.mutateAsync(x.id))}
                      />
                    ) : null}
                    {canReject ? (
                      <Button
                        label="Return"
                        variant="secondary"
                        onPress={() => {
                          setRejectingId(rejectingId === x.id ? null : x.id);
                          setRejectReason('');
                        }}
                      />
                    ) : null}
                    {x.repeat === 'monthly' ? (
                      <Button
                        label="Repeat Next Month"
                        icon="sync"
                        variant="secondary"
                        onPress={() => void runAction('copied to next month', () => act.repeat.mutateAsync(x.id))}
                      />
                    ) : null}
                  </View>

                  {rejectingId === x.id ? (
                    <View style={styles.rejectBox}>
                      <TextInput
                        style={[styles.input, { flex: 1 }]}
                        value={rejectReason}
                        onChangeText={setRejectReason}
                        placeholder="Reason for sending this expense back (min 5 chars)..."
                        placeholderTextColor={MUTED}
                      />
                      <Button label="Confirm Return" onPress={() => void onConfirmReject(x.id)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );

  return wide ? (
    <BooksDesk a={frameData} sub={TITLE} search="Search expenses, vendors, accounts, or payroll...">
      <BooksHead
        a={frameData}
        title={TITLE}
        subtitle={SUBTITLE}
        period={period}
        actions={
          <View style={styles.headActions}>
            <Button label="Refresh" icon="sync" variant="secondary" onPress={() => void expenses.refetch()} />
            <Button label={showForm ? 'Hide Form' : 'Record Expense'} icon="plus" onPress={() => setShowForm((v) => !v)} />
          </View>
        }
      />
      {content}
    </BooksDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead
        title={TITLE}
        subtitle="Operational expenses, approvals, and ledger posting."
        phone
        right={<Button label="New" icon="plus" onPress={() => setShowForm((v) => !v)} />}
      />
      {content}
    </AdminPhone>
  );
}

export function LiveExpenses() {
  const me = useMe();
  const unread = useUnreadCount();
  const school = me.data ? financeSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState
          icon="receipt"
          title="For the school's finance team"
          body="The school's director, headteacher, bursar and finance officers manage school expenses here."
        />
      </Screen>
    );
  }
  if (!school || !me.data) return <Loading label="Loading your school" />;
  const person = { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined };
  return <SchoolExpensesView key={school.id} school={school} person={person} />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 20 },
  stack: { gap: 16 },
  headActions: { flexDirection: 'row', gap: 10 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  kpiCard: {
    flex: 1,
    minWidth: 210,
    backgroundColor: WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    borderLeftWidth: 4,
    padding: 16,
    gap: 4,
  },
  kpiLabel: { fontSize: 12, fontWeight: '700', color: MUTED, textTransform: 'uppercase' },
  kpiValue: { fontSize: 22, fontWeight: '800', color: NAVY, fontVariant: ['tabular-nums'] },
  kpiSub: { fontSize: 12, color: BODY },
  card: {
    backgroundColor: WHITE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    padding: 16,
    gap: 14,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: NAVY },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { flex: 1, minWidth: 220, gap: 6 },
  fieldFull: { gap: 6 },
  label: { fontSize: 12, fontWeight: '700', color: NAVY },
  input: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: NAVY,
    backgroundColor: WHITE,
  },
  quickChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  smallChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: SOFT },
  smallChipText: { fontSize: 11, fontWeight: '600', color: BLUE },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  chipOn: { borderColor: BLUE, backgroundColor: Maple.blueSoft },
  chipText: { fontSize: 12, fontWeight: '600', color: BODY },
  chipTextOn: { color: BLUE, fontWeight: '700' },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end' },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  filterPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  filterPillOn: { backgroundColor: NAVY, borderColor: NAVY },
  filterText: { fontSize: 12, fontWeight: '700', color: BODY },
  filterTextOn: { color: WHITE },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    paddingHorizontal: 12,
    minWidth: 240,
    flex: 1,
    maxWidth: 360,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: NAVY },
  list: { gap: 12 },
  rowItem: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 10,
    padding: 14,
    gap: 10,
    backgroundColor: WHITE,
  },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  rowMain: { flex: 1, minWidth: 240, gap: 4 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  refCode: { fontSize: 12, fontWeight: '800', color: BLUE, fontVariant: ['tabular-nums'] },
  rowTitle: { fontSize: 15, fontWeight: '700', color: NAVY },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  statusText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  rowDesc: { fontSize: 14, color: BODY },
  rowMeta: { fontSize: 12, color: MUTED },
  rejectNote: { fontSize: 12, color: RED, fontWeight: '600', marginTop: 2 },
  rowRight: { alignItems: 'flex-end', gap: 2 },
  amount: { fontSize: 16, fontWeight: '800', color: NAVY, fontVariant: ['tabular-nums'] },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rejectBox: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 4 },
});
