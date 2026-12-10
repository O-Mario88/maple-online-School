/**
 * School admin › Accounting › Journal Entries in real builds: the design's own page (JournalDesk on a desk,
 * JournalPhone on a phone, each in the accounting frame) on the school's journal from the Go API. The tabs and KPIs
 * count the chosen term's entries, with the change since the term before; New Journal Entry, Edit, Copy, Post and
 * Reverse change the books; Import reads a spreadsheet of entries as drafts (on the web), Export saves the term's
 * entries as one, Download PDF saves the entry, and View in General Ledger opens its account in the chart. While the
 * page loads, or when it doesn't, the frame stays and says so.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import type { JournalLine } from '@/features/school/accounting/books';
import { BooksDesk } from '@/features/school/accounting/BooksFrame';
import { type JournalData, JournalDesk, type JournalLive, JournalPhone, type TabKey } from '@/features/school/accounting/JournalViews';
import { AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import type { components } from '@/lib/api/schema';
import { useMe } from '@/lib/auth/auth-context';
import { financeSchools, type SchoolChoice } from '@/lib/finance/fees';
import { saveCsv } from '@/lib/files/save-csv';
import { saveFile } from '@/lib/files/save-file';
import { useUnreadCount } from '@/lib/inbox/queries';
import { pickUpload } from '@/lib/pick-file';
import { adminMe } from '@/lib/school/admin-me';
import { useBooksChart, useBooksEntries, useBooksPeriod, useEntryActions } from '@/lib/school/books-api';
import { bookAccount, bookEntry, entriesFromCsv, journalActivity, journalCsv, kampalaDay, termChange } from '@/lib/school/books-design';
import { toast } from '@/lib/toast';
import type { BookEntry } from '@/mock/school-books';

type ApiCounts = components['schemas']['BooksEntryCounts'];
type ApiEntry = components['schemas']['BooksEntry'];

const TITLE = 'Journal Entries';
/** Maple keeps one campus per school; the picker names it as the design does. */
const CAMPUSES: readonly string[] = ['Main Campus'];
const GONE = 'This entry is no longer in the journal.';
const NO_COUNTS: ApiCounts = { all: 0, draft: 0, posted: 0, recurring: 0, reversing: 0 };

const tabCounts = (c: ApiCounts): Record<TabKey, number> => ({ all: c.all, Draft: c.draft, Posted: c.posted, Reversing: c.reversing, Recurring: c.recurring });
const apiLines = (lines: readonly JournalLine[]) => lines.map((l) => ({ account: l.account, debit_minor: l.debit, credit_minor: l.credit }));

function SchoolJournal({ school, person }: { school: SchoolChoice; person: JournalData['me'] }) {
  const { wide } = useShell();
  const { period, term } = useBooksPeriod(school.id);
  const entries = useBooksEntries(school.id, term?.id ?? null);
  const chart = useBooksChart(school.id, null);
  const actions = useEntryActions(school.id);
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const today = kampalaDay(new Date());

  const results = useMemo(() => entries.data?.results ?? [], [entries.data]);
  const byNumber = useMemo(() => new Map<string, ApiEntry>(results.map((e) => [e.number, e])), [results]);
  const accounts = useMemo(() => (chart.data?.accounts ?? []).map(bookAccount), [chart.data]);
  const names = useMemo(() => new Map(accounts.map((x) => [x.code, x.name])), [accounts]);
  const counts = useMemo(() => tabCounts(entries.data?.counts ?? NO_COUNTS), [entries.data]);

  const a = useMemo<JournalData>(
    () => ({
      me: person,
      books: {
        accounts,
        entries: results.map(bookEntry),
        entryTotals: counts,
        today,
        years: period.years.length ? period.years : [''],
        terms: period.anyTerm.options.length ? period.anyTerm.options : [''],
        campuses: CAMPUSES,
      },
    }),
    [person, accounts, results, counts, today, period.years, period.anyTerm.options],
  );

  const idOf = (e: BookEntry) => byNumber.get(e.id)?.id;

  const save: JournalLive['save'] = async (d, editing) => {
    const body = { date: editing?.date ?? today, description: d.description.trim(), notes: editing && editing.notes !== editing.description ? editing.notes : undefined, lines: apiLines(d.lines) };
    const id = editing ? idOf(editing) : undefined;
    if (editing && !id) return GONE;
    const saved = id ? await actions.edit(id, body) : await actions.create(body);
    if ('error' in saved) return saved.error;
    if (d.post) {
      const posted = await actions.post(saved.id);
      if ('error' in posted) {
        setOpen(saved.number);
        toast(`${saved.number} saved as a draft. ${posted.error}`);
        return undefined;
      }
    }
    setOpen(saved.number);
    toast(d.post ? `${saved.number} posted to the general ledger.` : `${saved.number} saved as a draft.`);
    return undefined;
  };

  const importEntries = async () => {
    if (!pickUpload) {
      toast('Import a spreadsheet of journal entries from Maple on the web.');
      return;
    }
    const file = await pickUpload('.csv,text/csv');
    if (!file) return;
    const read = entriesFromCsv(await file.blob.text());
    if ('error' in read) {
      toast(read.error);
      return;
    }
    const done = await actions.importEntries(read.entries);
    toast('error' in done ? done.error : `${done.added} entries imported from ${file.name} as drafts. Post each once it balances.`);
  };

  const exportEntries = () => {
    const file = `journal-entries-${term ? term.label.toLowerCase().replace(/\s+/g, '-') : 'all'}-${today}.csv`;
    void saveCsv(file, journalCsv(results, (code) => names.get(code) ?? ''))
      .then(() => toast(`The term's journal entries were saved as ${file}.`))
      .catch(() => toast('Couldn’t save the journal entries; please try again.'));
  };

  const downloadPdf = async (e: BookEntry) => {
    const id = idOf(e);
    const out = id ? await actions.pdf(id) : { error: GONE };
    if ('error' in out) return toast(out.error);
    try {
      await saveFile(`${e.id}.pdf`, out, 'application/pdf');
      toast(`${e.id}.pdf was saved.`);
    } catch {
      toast('Couldn’t save the PDF; please try again.');
    }
  };

  const openAttachment = async (e: BookEntry, name: string) => {
    const entry = byNumber.get(e.id);
    const file = entry?.attachments.find((f) => f.name === name);
    const out = entry && file ? await actions.attachment(entry.id, file.id) : { error: GONE };
    if ('error' in out) return toast(out.error);
    const type = name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
    try {
      await saveFile(name, out, type);
      toast(`${name} was saved.`);
    } catch {
      toast('Couldn’t save the attachment; please try again.');
    }
  };

  const previous = entries.data?.previous ?? undefined;
  const live: JournalLive | null = entries.data
    ? {
        counts,
        changes: {
          all: termChange(counts.all, previous?.all),
          Posted: termChange(counts.Posted, previous?.posted),
          Draft: termChange(counts.Draft, previous?.draft),
          Reversing: termChange(counts.Reversing, previous?.reversing),
        },
        open: open === undefined ? (results[0]?.number ?? null) : open,
        setOpen,
        activity: journalActivity(results),
        nextId: entries.data.next,
        save,
        post: async (e) => {
          const id = idOf(e);
          const out = id ? await actions.post(id) : { error: GONE };
          toast('error' in out ? out.error : `${e.id} posted. Debits and credits are equal.`);
        },
        reverse: async (e, reason) => {
          const id = idOf(e);
          const out = id ? await actions.reverse(id, today, reason) : { error: GONE };
          if ('error' in out) return toast(out.error);
          setOpen(out.number);
          toast(`${out.number} reverses ${e.id}.`);
        },
        importEntries: () => void importEntries(),
        exportEntries,
        downloadPdf: (e) => void downloadPdf(e),
        openAttachment: (e, name) => void openAttachment(e, name),
        viewLedger: (e) => router.push({ pathname: '/admin/finance/chart-of-accounts', params: { account: e.lines[0]?.account ?? '' } }),
        period,
      }
    : null;

  if (live) return wide ? <JournalDesk a={a} live={live} /> : <JournalPhone a={a} live={live} />;
  const body = entries.isError ? (
    <View style={styles.state}>
      <ErrorText message={entries.error instanceof Error ? entries.error.message : 'Could not load the journal entries.'} />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void entries.refetch()} />
    </View>
  ) : (
    <Loading label="Loading the journal entries" />
  );
  return wide ? (
    <BooksDesk a={a} sub={TITLE} search="Search accounts, transactions, vendors, or reports...">
      <PageHead title={TITLE} subtitle="Record, review, and manage all financial transactions for your school." />
      {body}
    </BooksDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Every transaction, debits equal to credits." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: the Journal Entries for the school whose books the person keeps. */
export function LiveJournal() {
  const me = useMe();
  const unread = useUnreadCount();
  const school = me.data ? financeSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="wallet" title="For the school's head, deputy and registrar" body="The people who keep a school's books see its journal entries here." />
      </Screen>
    );
  }
  if (!school || !me.data) return <Loading label="Loading your schools" />;
  const person = { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined };
  return <SchoolJournal key={school.id} school={school} person={person} />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
