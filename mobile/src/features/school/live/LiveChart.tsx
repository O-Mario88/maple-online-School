/**
 * School admin › Accounting › Chart of Accounts in real builds: the design's own page (ChartDesk on a desk,
 * ChartPhone on a phone, each in the accounting frame) on the school's books from the Go API. Balances stand at the
 * chosen term's close, or today while it runs; the account opens on the one the school's fees go to. Add Account,
 * Edit Account, Make Inactive, Delete Account and Add Category change the chart; Import reads a spreadsheet of
 * accounts (on the web), Export saves the chart as one, and the trend shows the account's month-end balances for the
 * chosen year or the one before. While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import type { AccountType } from '@/features/school/accounting/books';
import { BooksDesk } from '@/features/school/accounting/BooksFrame';
import type { AccountDraft } from '@/features/school/accounting/BooksModals';
import { type ChartData, ChartDesk, type ChartLive, ChartPhone, TYPE_LOOK } from '@/features/school/accounting/ChartViews';
import { AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { useMe } from '@/lib/auth/auth-context';
import { financeSchools, type SchoolChoice } from '@/lib/finance/fees';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { pickUpload } from '@/lib/pick-file';
import { adminMe } from '@/lib/school/admin-me';
import { useAccountTrend, useBooksActions, useBooksChart, useBooksEntries, useBooksPeriod } from '@/lib/school/books-api';
import { accountActivity, accountsDelta, accountsFromCsv, bookAccount, bookEntry, chartCsv, kampalaDay, trendSeries } from '@/lib/school/books-design';
import { toast } from '@/lib/toast';
import type { BookAccount } from '@/mock/school-books';

const TITLE = 'Chart of Accounts';
const SPANS: readonly string[] = ['This Year', 'Last Year'];
/** Maple keeps one campus per school; the picker names it as the design does. */
const CAMPUSES: readonly string[] = ['Main Campus'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FEE_INCOME = 'fee_income';
const GONE = 'This account is no longer in the chart.';

const apiType = (t: AccountType) => t.toLowerCase() as Lowercase<AccountType>;
const typeOf = (t: string): AccountType => (t.charAt(0).toUpperCase() + t.slice(1)) as AccountType;

type ChartRow = { id: number; code: string; balance_minor: number; created_by: string; is_bank: boolean };

function exportChart(accounts: readonly BookAccount[], byCode: ReadonlyMap<string, ChartRow>, day: string) {
  const file = `chart-of-accounts-${day}.csv`;
  const sorted = [...accounts].sort((p, q) => p.code.localeCompare(q.code));
  void saveCsv(file, chartCsv(sorted, (x) => byCode.get(x.code)?.balance_minor ?? 0))
    .then(() => toast(`The chart of accounts was saved as ${file}.`))
    .catch(() => toast('Couldn’t save the chart; please try again.'));
}

function SchoolChart({ school, person }: { school: SchoolChoice; person: ChartData['me'] }) {
  const { wide } = useShell();
  const { period, term, asOf } = useBooksPeriod(school.id);
  const chart = useBooksChart(school.id, asOf);
  const entries = useBooksEntries(school.id, term?.id ?? null);
  const actions = useBooksActions(school.id);
  // View in General Ledger on a journal entry opens its account here (?account=).
  const asked = useLocalSearchParams<{ account?: string }>().account;
  const [open, setOpen] = useState<string | null | undefined>(asked || undefined);
  const [span, setSpan] = useState(SPANS[0]);

  const rows = useMemo(() => chart.data?.accounts ?? [], [chart.data]);
  const byCode = useMemo(() => new Map<string, ChartRow>(rows.map((a) => [a.code, a])), [rows]);
  const accounts = useMemo(() => rows.map(bookAccount), [rows]);
  const featured = rows.find((a) => a.role === FEE_INCOME)?.code ?? rows[0]?.code ?? null;
  const openCode = open === undefined ? featured : open;
  const year = Number(period.year || new Date().getFullYear()) - (span === SPANS[1] ? 1 : 0);
  const trend = useAccountTrend(school.id, openCode ? (byCode.get(openCode)?.id ?? null) : null, year);

  const a = useMemo<ChartData>(
    () => ({
      me: person,
      books: {
        accounts,
        entries: (entries.data?.results ?? []).map(bookEntry),
        featuredAccount: featured ?? '',
        bankCodes: rows.filter((x) => x.is_bank).map((x) => x.code),
        balanceTrend: { labels: MONTHS, values: MONTHS.map(() => 0) },
        years: period.years.length ? period.years : [''],
        terms: period.anyTerm.options.length ? period.anyTerm.options : [''],
        campuses: CAMPUSES,
      },
    }),
    [person, accounts, entries.data, featured, rows, period.years, period.anyTerm.options],
  );

  const save = async (d: AccountDraft, editing: BookAccount | null): Promise<string | undefined> => {
    if (editing) {
      const id = byCode.get(editing.code)?.id;
      if (!id) return GONE;
      const problem = await actions.edit(id, { name: d.name.trim(), sub: d.sub, parent: d.parent ?? '', description: d.description ?? '' });
      if (!problem) toast(`${editing.code} ${d.name.trim()} saved.`);
      return problem;
    }
    const problem = await actions.add({ code: d.code, name: d.name.trim(), type: apiType(d.type), sub: d.sub, parent: d.parent, description: d.description });
    if (!problem) toast(`${d.code} ${d.name.trim()} added under ${d.type} › ${d.sub}.`);
    return problem;
  };

  const importAccounts = async () => {
    if (!pickUpload) {
      toast('Import a spreadsheet of accounts from Maple on the web.');
      return;
    }
    const file = await pickUpload('.csv,text/csv');
    if (!file) return;
    const read = accountsFromCsv(await file.blob.text());
    if ('error' in read) {
      toast(read.error);
      return;
    }
    const done = await actions.importRows(read.accounts);
    toast('error' in done ? done.error : `${done.added} accounts imported from ${file.name}.`);
  };

  const live: ChartLive | null = chart.data
    ? {
        balance: (code) => byCode.get(code)?.balance_minor ?? 0,
        createdBy: (code) => byCode.get(code)?.created_by ?? '',
        isBank: (code) => byCode.get(code)?.is_bank ?? false,
        groups: chart.data.groups.map((g) => ({ type: typeOf(g.type), name: g.name })),
        activity: (code) => accountActivity(chart.data?.activity ?? [], code),
        delta: accountsDelta(rows, new Date()),
        open: openCode,
        setOpen,
        trend: trend.data ? trendSeries(trend.data) : null,
        span,
        spans: SPANS,
        setSpan,
        save,
        setStatus: async (acc, next) => {
          const id = byCode.get(acc.code)?.id;
          const problem = id ? await actions.edit(id, { status: next === 'Active' ? 'active' : 'inactive' }) : GONE;
          toast(problem ?? (next === 'Active' ? `${acc.code} is active again.` : `${acc.code} is inactive. It keeps its history but takes no new entries.`));
        },
        remove: async (acc) => {
          const id = byCode.get(acc.code)?.id;
          const problem = id ? await actions.remove(id) : GONE;
          if (!problem) setOpen(null);
          toast(problem ?? `${acc.code} ${acc.name} deleted.`);
        },
        addGroup: async (type, name) => {
          const problem = await actions.addGroup(apiType(type), name);
          toast(problem ?? `Sub-category "${name}" added under ${TYPE_LOOK[type].plural}. Add accounts to it.`);
        },
        importAccounts: () => void importAccounts(),
        exportAccounts: () => exportChart(accounts, byCode, asOf ?? kampalaDay(new Date())),
        period,
      }
    : null;

  if (live) return wide ? <ChartDesk a={a} live={live} /> : <ChartPhone a={a} live={live} />;
  const body = chart.isError ? (
    <View style={styles.state}>
      <ErrorText message={chart.error instanceof Error ? chart.error.message : 'Could not load the chart of accounts.'} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void chart.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the chart of accounts" />
  );
  return wide ? (
    <BooksDesk a={a} sub={TITLE} search="Search accounts, transactions, vendors, or reports...">
      <PageHead title={TITLE} subtitle="Manage your school's chart of accounts for accurate financial reporting and compliance." />
      {body}
    </BooksDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Your accounts by type, with balances." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: the Chart of Accounts for the school whose books the person keeps. */
export function LiveChart() {
  const me = useMe();
  const unread = useUnreadCount();
  const school = me.data ? financeSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="wallet" title="For the school's head, deputy and registrar" body="The people who keep a school's books see its chart of accounts here." />
      </Screen>
    );
  }
  if (!school || !me.data) return <Loading label="Loading your schools" />;
  const person = { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined };
  return <SchoolChart key={school.id} school={school} person={person} />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
