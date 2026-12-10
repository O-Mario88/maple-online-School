/**
 * School admin › Accounting in real builds: the design's own overview (AccountingDesk on a desk, AccountingPhone on a
 * phone) on the school's books from the Go API. The headline figures, trend and balances are the chosen term's from the
 * ledger; approving a pending bill posts it to Accounts Payable and paying an approved one clears it from the bank;
 * Reconcile Transactions matches the chosen statement's lines to the books; each report tile downloads that report for
 * the term as a PDF. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { type AccountingData, AccountingDesk, type AccountingLive, AccountingPhone } from '@/features/school/admin/AccountingViews';
import { AdminDesk, AdminPhone, money, PageHead } from '@/features/school/kit/AdminKit';
import type { components } from '@/lib/api/schema';
import { useMe } from '@/lib/auth/auth-context';
import { financeSchools, type SchoolChoice } from '@/lib/finance/fees';
import { saveFile } from '@/lib/files/save-file';
import type { IconName } from '@/lib/icons';
import { useUnreadCount } from '@/lib/inbox/queries';
import type { Tone } from '@/features/portal/tokens';
import { adminMe } from '@/lib/school/admin-me';
import { balanceShares, designBill, journalRow, overviewStats, recentTransactions, reportKind, shortMoney, statementView, trendBars } from '@/lib/school/accounting-design';
import { useBooksBank, useBooksBills, useBooksChart, useBooksEntries, useBooksOverview, useBooksPeriod, useOverviewActions } from '@/lib/school/books-api';
import { kampalaDay } from '@/lib/school/books-design';
import { toast } from '@/lib/toast';

type ApiBill = components['schemas']['BooksBill'];
type ApiStatement = components['schemas']['BooksStatement'];

const TITLE = 'Accounting & Financial Management';
const CAMPUSES: readonly string[] = ['Main Campus'];
const TABS: readonly string[] = ['Overview', 'Chart of Accounts', 'Journal Entries', 'Accounts Payable', 'Bank Reconciliation', 'Financial Reports'];
const THIS_YEAR = 'This Year';
const LAST_YEAR = 'Last Year';
const RECENT = 5;
const PHONE_RECENT = 4;
/** Accounts Maple counts as the school's money: its banks, cash, mobile money and card settlements. */
const CASH_ROLES: ReadonlySet<string> = new Set(['cash', 'bank', 'mobile', 'card']);
const CHART_PAGE = '/admin/finance/chart-of-accounts';
const JOURNAL_PAGE = '/admin/finance/journal-entries';

const REPORT_TILES: readonly { title: string; body: string; icon: IconName; tone: Tone }[] = [
  { title: 'Trial Balance', body: 'All accounts summary', icon: 'doc', tone: 'blue' },
  { title: 'Income & Expenditure', body: 'Revenue and expense report', icon: 'megaphone', tone: 'purple' },
  { title: 'Balance Sheet', body: 'Assets, liabilities and equity', icon: 'doc', tone: 'green' },
  { title: 'General Ledger', body: 'Detailed account activity', icon: 'doc', tone: 'orange' },
  { title: 'Cash Flow Statement', body: 'Money in and out', icon: 'plus', tone: 'red' },
  { title: 'Budget vs Actual', body: 'Compare with budget', icon: 'doc', tone: 'blue' },
];

const PHONE_TILES: readonly { label: string; icon: IconName; tone: Tone }[] = [
  { label: 'Chart of Accounts', icon: 'plus', tone: 'blue' },
  { label: 'Journal Entries', icon: 'doc', tone: 'blue' },
  { label: 'Accounts Payable', icon: 'wallet', tone: 'purple' },
  { label: 'Bank Reconciliation', icon: 'campus', tone: 'green' },
  { label: 'Income & Expenditure', icon: 'chart', tone: 'orange' },
  { label: 'Trial Balance', icon: 'doc', tone: 'blue' },
  { label: 'Balance Sheet', icon: 'doc', tone: 'green' },
  { label: 'All Reports', icon: 'doc', tone: 'purple' },
];

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const ugx = (n: number) => `UGX ${money(n)}`;

/** The chosen bank account's statements, newest month first, and the one chosen. */
function useStatementChoice(statements: readonly ApiStatement[]) {
  const labels = useMemo(() => [...new Set(statements.map((s) => s.label))], [statements]);
  const [label, setLabel] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const account = label && labels.includes(label) ? label : (labels[0] ?? '');
  const ofAccount = statements.filter((s) => s.label === account).sort((x, y) => y.month.localeCompare(x.month));
  const chosen = ofAccount.find((s) => statementView(s).month === month) ?? ofAccount[0] ?? null;
  return {
    chosen,
    labels,
    account,
    months: ofAccount.map((s) => statementView(s).month),
    setAccount: (v: string) => {
      setLabel(v);
      setMonth(null);
    },
    setMonth,
  };
}

function SchoolAccounting({ school, person }: { school: SchoolChoice; person: AccountingData['me'] }) {
  const { wide } = useShell();
  const { period, term } = useBooksPeriod(school.id);
  const thisYear = Number(kampalaDay(new Date()).slice(0, 4));
  const [trendChoice, setTrendChoice] = useState(THIS_YEAR);
  const trendYear = trendChoice === LAST_YEAR ? thisYear - 1 : thisYear;
  const overview = useBooksOverview(school.id, term?.id ?? null, trendYear);
  const entries = useBooksEntries(school.id, term?.id ?? null);
  const chart = useBooksChart(school.id, null);
  const bills = useBooksBills(school.id);
  const bank = useBooksBank(school.id);
  const actions = useOverviewActions(school.id);
  const statements = useStatementChoice(bank.data ?? []);
  const termName = period.anyTerm.value || 'this term';

  const accounts = useMemo(() => chart.data?.accounts ?? [], [chart.data]);
  const names = useMemo(() => new Map(accounts.map((x) => [x.code, x.name])), [accounts]);
  const cash = useMemo(() => new Set(accounts.filter((x) => x.is_bank || CASH_ROLES.has(x.role)).map((x) => x.code)), [accounts]);
  const results = useMemo(() => entries.data?.results ?? [], [entries.data]);
  const billList = useMemo(() => bills.data ?? [], [bills.data]);
  const pending = billList.filter((x) => x.status === 'pending');
  const drafts = results.filter((e) => e.status === 'draft');
  const draftTotal = drafts.reduce((s, e) => s + e.lines.reduce((t, l) => t + l.debit_minor, 0), 0);
  const view = statements.chosen ? statementView(statements.chosen) : null;

  const download = async (title: string) => {
    const kind = reportKind(title);
    if (!kind) return;
    const out = await actions.report(kind, term?.id ?? null);
    if ('error' in out) return toast(out.error);
    const file = `${kind}-${termName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`;
    try {
      await saveFile(file, out, 'application/pdf');
      toast(`${title} for ${termName} was saved as ${file}.`);
    } catch {
      toast('Couldn’t save the report; please try again.');
    }
  };

  const moveBill = async (number: string) => {
    const bill: ApiBill | undefined = billList.find((x) => x.number === number);
    if (!bill) return toast('This bill is no longer on the books.');
    if (bill.status === 'draft') return toast(`${bill.vendor}'s bill is still a draft. It can be approved once it is submitted.`);
    if (bill.status === 'paid') return toast(`${bill.vendor} was paid ${ugx(bill.amount_minor)}.`);
    const approving = bill.status === 'pending';
    const out = approving ? await actions.approveBill(bill.id) : await actions.payBill(bill.id);
    if ('error' in out) return toast(out.error);
    toast(approving ? `${bill.vendor} bill approved: ${ugx(bill.amount_minor)} posted to ${bill.account_name} and Accounts Payable.` : `${bill.vendor} paid: ${ugx(bill.amount_minor)} cleared from Accounts Payable.`);
  };

  const reconcile = async () => {
    if (!statements.chosen) return toast('Load a bank statement to reconcile it against the books.');
    const out = await actions.reconcile(statements.chosen.id);
    if ('error' in out) return toast(out.error);
    const matched = `Matched ${plural(out.newly_matched, 'bank line')} to the books.`;
    toast(out.unmatched_lines ? `${matched} ${ugx(out.unreconciled_minor)} on ${plural(out.unmatched_lines, 'line')} isn't in the books yet; record it, then reconcile again.` : `${matched} The statement is fully reconciled.`);
  };

  const o = overview.data;
  const a = useMemo<AccountingData | null>(() => {
    if (!o) return null;
    const bars = trendBars(o.trend, new Date());
    const posted = results.filter((e) => e.status === 'posted');
    return {
      me: person,
      years: period.years,
      terms: period.terms,
      campuses: CAMPUSES,
      accounting: {
        tabs: [...TABS],
        stats: overviewStats(o.figures, o.previous, o.budget),
        trend: { labels: bars.labels, income: bars.income, expenses: bars.expenses },
        balances: balanceShares(o.balances),
        accounts: accounts.filter((x) => x.balance_minor !== 0).map((x) => ({ code: x.code, name: x.name, type: x.type.charAt(0).toUpperCase() + x.type.slice(1), balance: x.balance_minor })),
        journal: posted.slice(0, RECENT).map(journalRow),
        bills: billList.map(designBill),
        reports: [...REPORT_TILES],
        bank: {
          accounts: statements.labels,
          months: statements.months,
          bank: view?.bank ?? 0,
          book: view?.book ?? 0,
          unreconciled: view?.unreconciled ?? 0,
          pct: view?.pct ?? 0,
        },
        phoneTiles: [...PHONE_TILES],
        recent: recentTransactions(results, cash, names).slice(0, PHONE_RECENT),
        approvals: [
          { title: plural(pending.length, 'Vendor Bill'), body: `Total: ${ugx(pending.reduce((s, x) => s + x.amount_minor, 0))}`, icon: 'clock', tone: 'orange' },
          { title: plural(drafts.length, 'Journal Adjustment'), body: `Total: ${ugx(draftTotal)}`, icon: 'plus', tone: 'red' },
        ],
      },
    };
  }, [o, person, period.years, period.terms, accounts, results, billList, statements.labels, statements.months, view, cash, names, pending, drafts.length, draftTotal]);

  const tile = (label: string) => {
    if (label === 'Chart of Accounts') return router.push(CHART_PAGE);
    if (label === 'Journal Entries') return router.push(JOURNAL_PAGE);
    if (label === 'Accounts Payable') return toast(pending.length ? `${plural(pending.length, 'bill')} waiting for approval, ${ugx(pending.reduce((s, x) => s + x.amount_minor, 0))} in all.` : 'No bills are waiting for approval.');
    if (label === 'Bank Reconciliation') {
      return toast(view && statements.chosen ? `${statements.account}, ${view.month}: ${view.pct}% reconciled, ${ugx(view.unreconciled)} to review.` : 'No bank statements have been loaded yet.');
    }
    if (label === 'All Reports') return toast('Trial Balance, Income & Expenditure, Balance Sheet, General Ledger, Cash Flow Statement and Budget vs Actual download from Accounting on a computer.');
    void download(label);
  };

  const live: AccountingLive = {
    period,
    campuses: CAMPUSES,
    trend: { value: trendChoice, options: [THIS_YEAR, LAST_YEAR], set: setTrendChoice, max: o ? trendBars(o.trend, new Date()).max : 0 },
    totalAssets: shortMoney(o?.total_assets_minor ?? 0),
    moveBill: (id) => void moveBill(id),
    bank: {
      value: statements.account || 'No statements yet',
      options: statements.labels.length ? statements.labels : ['No statements yet'],
      set: statements.setAccount,
      month: view?.month ?? '-',
      months: statements.months.length ? statements.months : ['-'],
      setMonth: statements.setMonth,
      reconciled: view?.reconciled ?? false,
      reconcile: () => void reconcile(),
    },
    report: (title) => void download(title),
    addAccount: () => router.push(CHART_PAGE),
    newJournal: () => router.push(JOURNAL_PAGE),
    phone: {
      reports: () => void download('Income & Expenditure'),
      tile,
      transactions: () => router.push(JOURNAL_PAGE),
      approvals: () => toast(`${plural(pending.length, 'bill')} and ${drafts.length} draft ${drafts.length === 1 ? 'entry' : 'entries'} are waiting for you.`),
      adjustments: () => router.push(JOURNAL_PAGE),
    },
  };

  if (a) return wide ? <AccountingDesk a={a} live={live} /> : <AccountingPhone a={a} live={live} />;
  const body = overview.isError ? (
    <View style={styles.state}>
      <ErrorText message={overview.error instanceof Error ? overview.error.message : 'Could not load the accounting overview.'} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void overview.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the school's books" />
  );
  return wide ? (
    <AdminDesk me={person} search="Search accounts, transactions, vendors, or reports..." active="Accounting">
      <PageHead title={TITLE} subtitle="Complete accounting suite for your school – from daily transactions to statutory financial reports." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title="Accounting" subtitle="The school's books this term." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: the Accounting overview for the school whose books the person keeps. */
export function LiveAccounting() {
  const me = useMe();
  const unread = useUnreadCount();
  const school = me.data ? financeSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title="Accounting">
        <EmptyState icon="wallet" title="For the school's head, deputy and registrar" body="The people who keep a school's books see its accounts here." />
      </Screen>
    );
  }
  if (!school || !me.data) return <Loading label="Loading your schools" />;
  const person = { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined };
  return <SchoolAccounting key={school.id} school={school} person={person} />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
