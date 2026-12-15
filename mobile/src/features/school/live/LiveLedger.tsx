/**
 * School admin › Student Ledger in real builds: the design's own page (LedgerDesk on a desk, LedgerPhone on a phone,
 * each in the school admin frame) on a learner's term ledger from the Go API. The search and the grade and class
 * pickers choose the learner, the year and term pickers the term. Adjust / Reverse waives part of the invoice or
 * reverses a payment, Add Transaction records money the bursar was handed, the exports save the ledger as a CSV or a
 * QuickBooks or Xero journal import, and Make Payment shares a payment link with the family. While the page loads,
 * or when it doesn't, the frame stays and says so.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { RecordPaymentSheet } from '@/features/finance/FeeSheets';
import { type LedgerData, LedgerDesk, type LedgerLive, LedgerPhone } from '@/features/school/admin/LedgerViews';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { financeSchools, formatMoney, type SchoolChoice } from '@/lib/finance/fees';
import { billedLearners } from '@/lib/finance/ledger';
import { fetchLedgerExport, type LedgerExport, type StudentLedger, useAdjustInvoice, useIssuePayLink, useReversePayment, useSchoolInvoices, useStudentLedger } from '@/lib/finance/queries';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { shareText } from '@/lib/save-text';
import { adminMe } from '@/lib/school/admin-me';
import { useBooksPeriod } from '@/lib/school/books-api';
import { classShort, ledgerDesign, ledgerPercent, ledgerTrendMax } from '@/lib/school/ledger-design';
import { useClasses } from '@/lib/school/queries';
import { monthDayYear } from '@/lib/format/dates';
import { toast } from '@/lib/toast';
import type { LedgerTx } from '@/mock/school-admin';

const TITLE = 'Student Ledger';
const ALL_GRADES = 'All Grades';
const ALL_CLASSES = 'All Classes';
const GRADES: readonly string[] = [ALL_GRADES, 'Primary', 'Secondary'];
const EXPORT_NAMES: Record<LedgerExport, string> = { csv: 'CSV', quickbooks: 'QuickBooks', xero: 'Xero' };
const GONE = 'That entry is no longer in the ledger.';

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Whether a class level falls under the design's grade picker ("Primary" or "Secondary"). */
const inGrade = (grade: string, level: string) => grade === ALL_GRADES || (grade === 'Primary' ? level.startsWith('Primary') : !level.startsWith('Primary'));

/** The last invoice the ledger shows: the one adjustments, payments and payment links go against. */
const openInvoice = (l: StudentLedger) => [...l.transactions].reverse().find((t) => t.type === 'Invoice' && t.invoice != null)?.invoice ?? null;

function SchoolLedger({ school, person }: { school: SchoolChoice; person: LedgerData['me'] }) {
  const { wide } = useShell();
  const { period, term } = useBooksPeriod(school.id);
  const invoices = useSchoolInvoices(school.id);
  const classes = useClasses();
  const adjust = useAdjustInvoice();
  const reverse = useReversePayment();
  const payLink = useIssuePayLink();
  const [query, setQuery] = useState('');
  const [grade, setGrade] = useState(ALL_GRADES);
  const [cls, setCls] = useState(ALL_CLASSES);
  const [paying, setPaying] = useState(false);

  const homeClasses = useMemo(() => (classes.data ?? []).filter((c) => c.institution === school.id && c.subject == null), [classes.data, school.id]);
  const classById = useMemo(() => new Map(homeClasses.map((c) => [c.id, c])), [homeClasses]);
  const classOptions = [ALL_CLASSES, ...homeClasses.filter((c) => inGrade(grade, c.class_level_name)).map((c) => c.title)];
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return billedLearners(invoices.data ?? []).filter((l) => {
      const c = l.cls != null ? classById.get(l.cls) : undefined;
      if (grade !== ALL_GRADES && !(c && inGrade(grade, c.class_level_name))) return false;
      if (cls !== ALL_CLASSES && c?.title !== cls) return false;
      return !q || l.name.toLowerCase().includes(q);
    });
  }, [invoices.data, classById, grade, cls, query]);
  const student = candidates[0]?.student ?? null;
  const ledger = useStudentLedger(school.id, student, term?.id ?? null);

  const page = useMemo(() => (ledger.data ? ledgerDesign(ledger.data, API_URL) : null), [ledger.data]);

  const exportAs = (l: StudentLedger, format: LedgerExport) => {
    const file = `${slug(l.student.name)}-ledger-${slug(l.term.name)}${format === 'csv' ? '' : `-${format}`}.csv`;
    void fetchLedgerExport(school.id, l.student.id, l.term.id, format)
      .then((text) => saveCsv(file, text))
      .then(() => toast(format === 'csv' ? `The ledger was saved as ${file}.` : `The ledger's journal was saved as ${file}, ready to import into ${EXPORT_NAMES[format]}.`))
      .catch((e: unknown) => toast(e instanceof Error ? e.message : 'Couldn’t export the ledger; please try again.'));
  };

  const post = async (l: StudentLedger, kind: 'Reversal' | 'Adjustment', ref: string, amount: number, reason: string): Promise<string | undefined> => {
    if (kind === 'Reversal') {
      const payment = l.transactions.find((t) => t.type === 'Payment' && t.reference === ref)?.payment;
      if (!payment) return GONE;
      const r = await reverse.submit({ payment, reason });
      if (r.status === 'failed') return r.error.message;
      if (r.status === 'done') toast(`${ref} reversed. The original payment stays in the ledger and ${formatMoney(amount, l.currency)} is owed again.`);
      return undefined;
    }
    const invoice = openInvoice(l);
    if (!invoice) return 'This learner has no invoice this term to adjust.';
    const r = await adjust.submit({ invoice, amount_minor: amount, reason });
    if (r.status === 'failed') return r.error.message;
    if (r.status === 'done') toast(`Adjustment ${r.value.reference} posted: ${formatMoney(amount, l.currency)} waived. The family has been told.`);
    return undefined;
  };

  const describe = (l: StudentLedger, t: LedgerTx) => {
    const x = l.transactions[t.n - 1];
    const inv = x?.invoice != null ? invoices.data?.find((i) => i.id === x.invoice)?.number : undefined;
    toast(t.type === 'Balance' ? `What was owed when ${l.term.name} began.` : `${t.ref}: ${t.desc}${inv && inv !== t.ref ? ` on ${inv}` : ''}, ${t.date}, by ${t.by}.`);
  };

  const makePayment = (l: StudentLedger) => {
    const invoice = openInvoice(l);
    const owed = formatMoney(l.totals.outstanding_minor, l.currency);
    if (!invoice || l.totals.outstanding_minor <= 0) return toast(`${l.student.name} owes nothing this term.`);
    void payLink.submit(invoice).then((r) => {
      if (r.status === 'failed') return toast(r.error.message);
      if (r.status !== 'done') return;
      const origin = Platform.OS === 'web' ? ((globalThis as unknown as { location?: { origin?: string } }).location?.origin ?? '') : '';
      shareText(`Pay ${l.student.name}'s school fees (${owed}) with Maple: ${origin}${r.value.path}`);
      toast(`A payment link for ${owed} is ready to send to the family. It lasts two weeks.`);
    });
  };

  const termTrend = (l: StudentLedger, trend: LedgerData['ledger']['trend']) => {
    const from = l.trend.findIndex((m) => m.month >= l.term.start.slice(0, 7));
    const at = from < 0 ? trend.labels.length : from;
    return { labels: trend.labels.slice(at), payments: trend.payments.slice(at), outstanding: trend.outstanding.slice(at) };
  };

  const l = ledger.data;
  const live: LedgerLive | null =
    l && page
      ? {
          period,
          search: { value: query, set: setQuery },
          grade: { value: grade, options: GRADES, set: (v) => (setGrade(v), setCls(ALL_CLASSES)) },
          cls: { value: cls, options: classOptions, set: setCls },
          breakdownTitle: `Fee Breakdown (${l.term.name})`,
          classShort: classShort(l.student.class),
          pct: {
            paid: ledgerPercent(page.totals.paid, page.totals.fees),
            outstanding: ledgerPercent(page.totals.outstanding, page.totals.fees),
            adjusted: ledgerPercent(page.totals.adjusted, page.totals.fees),
          },
          trendMax: ledgerTrendMax(page.trend),
          termTrend: termTrend(l, page.trend),
          // The ledger holds the term's postings, so the one range is the term's.
          ranges: [`${monthDayYear(l.term.start)} – ${monthDayYear(l.term.end)}`],
          inRange: () => true,
          post: (kind, ref, amount, reason) => post(l, kind, ref, amount, reason),
          addPayment: () => setPaying(true),
          exportAs: (format) => exportAs(l, format),
          describe: (t) => describe(l, t),
          makePayment: () => makePayment(l),
          back: () => (router.canGoBack() ? router.back() : router.replace('/admin/finance/fees')),
        }
      : null;

  if (page && live && l) {
    const a: LedgerData = { me: person, years: period.years, terms: period.terms, ledger: page };
    return (
      <>
        {wide ? <LedgerDesk a={a} live={live} /> : <LedgerPhone a={a} live={live} />}
        <RecordPaymentSheet school={school} invoices={invoices.data ?? []} invoice={openInvoice(l) ?? undefined} visible={paying} onClose={() => setPaying(false)} />
      </>
    );
  }

  const failed = invoices.error ?? ledger.error;
  const filtered = query !== '' || grade !== ALL_GRADES || cls !== ALL_CLASSES;
  const body = failed ? (
    <View style={styles.state}>
      <ErrorText message={failed.message} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void (invoices.error ? invoices.refetch() : ledger.refetch())} />
    </View>
  ) : invoices.data && student == null ? (
    <EmptyState icon="wallet" title="No learner to show" body={filtered ? 'No billed learner matches the search.' : 'Bill a class from Fees & Finance and each learner’s ledger shows here.'} />
  ) : (
    <Loading label="Loading the ledger" />
  );
  return wide ? (
    <AdminDesk me={person} search="Search students, payments, invoices, or reference numbers..." active={TITLE}>
      <PageHead title="Student Fee Ledger" subtitle="View detailed ledger, payments, invoices and reconciliation for each student." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="View payments, balance and transactions." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: the Student Ledger of the school whose fees the person runs. */
export function LiveLedger() {
  const me = useMe();
  const unread = useUnreadCount();
  const school = me.data ? financeSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="wallet" title="For the school's head, deputy and registrar" body="The people who run a school's fees see each learner's ledger here." />
      </Screen>
    );
  }
  if (!school || !me.data) return <Loading label="Loading your schools" />;
  const person = { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined };
  return <SchoolLedger key={school.id} school={school} person={person} />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
