/**
 * The school's books on the Go API: the chart of accounts (balances as at a day when asked), an account's month-end
 * trend, and the changes the Chart of Accounts page makes. Each change answers the problem to show, or nothing, and
 * refreshes the chart.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import type { BooksPeriod } from '@/features/school/accounting/BooksFrame';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import { bookPeriods, type BookTerm, importProblem, type ImportRow } from './books-design';
import { useTerms } from './timetable-queries';

type ApiType = components['schemas']['BooksAccountType'];
type EntryInput = components['schemas']['BooksEntryInput'];
type ApiEntry = components['schemas']['BooksEntry'];
type Problem = { detail?: string } | undefined;

const booksKey = (school: number) => ['school', school, 'books'] as const;
const problem = (error: Problem, fallback: string): string => error?.detail ?? fallback;

export function useBooksChart(school: number, asOf: string | null) {
  return useQuery({
    queryKey: [...booksKey(school), 'chart', asOf],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/books/accounts/', { params: { path: { school }, query: asOf ? { as_of: asOf } : {} } });
      if (error || !data) throw new Error(problem(error as Problem, 'Could not load the chart of accounts.'));
      return data;
    },
  });
}

export function useAccountTrend(school: number, id: number | null, year: number) {
  return useQuery({
    queryKey: [...booksKey(school), 'trend', id, year],
    enabled: id !== null,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/books/accounts/{id}/trend/', { params: { path: { school, id: id ?? 0 }, query: { year } } });
      if (error || !data) throw new Error(problem(error as Problem, 'Could not load the balance trend.'));
      return data;
    },
  });
}

export interface AccountInput {
  code: string;
  name: string;
  type: ApiType;
  sub: string;
  parent?: string;
  description?: string;
}

/** The chart's changes, each refreshing the school's books once the API has answered. */
export function useBooksActions(school: number) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: booksKey(school) });
  const done = async (error: unknown, fallback: string): Promise<string | undefined> => {
    if (error) return problem(error as Problem, fallback);
    await refresh();
    return undefined;
  };
  const path = { school };
  return {
    add: async (a: AccountInput) => {
      const { error } = await api.POST('/api/v1/schools/{school}/books/accounts/', { params: { path }, body: a });
      return done(error, 'The account could not be added.');
    },
    edit: async (id: number, a: { name?: string; sub?: string; parent?: string; description?: string; status?: 'active' | 'inactive' }) => {
      const { error } = await api.PATCH('/api/v1/schools/{school}/books/accounts/{id}/', { params: { path: { school, id } }, body: a });
      return done(error, 'The account could not be saved.');
    },
    remove: async (id: number) => {
      const { error } = await api.DELETE('/api/v1/schools/{school}/books/accounts/{id}/', { params: { path: { school, id } } });
      return done(error, 'The account could not be deleted.');
    },
    addGroup: async (type: ApiType, name: string) => {
      const { error } = await api.POST('/api/v1/schools/{school}/books/groups/', { params: { path }, body: { type, name } });
      return done(error, 'The sub-category could not be added.');
    },
    importRows: async (accounts: readonly ImportRow[]): Promise<{ added: number } | { error: string }> => {
      const { data, error } = await api.POST('/api/v1/schools/{school}/books/accounts/import/', { params: { path }, body: { accounts: [...accounts] } });
      if (!data) return { error: importProblem(error as Parameters<typeof importProblem>[0]) };
      await refresh();
      return { added: data.added };
    },
  };
}

/** The journal's changes: each answers the entry, or the problem to show, and refreshes the school's books. */
export function useEntryActions(school: number) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: booksKey(school) });
  const answer = async (out: { data?: ApiEntry; error?: unknown }, fallback: string): Promise<ApiEntry | { error: string }> => {
    if (!out.data) return { error: problem(out.error as Problem, fallback) };
    await refresh();
    return out.data;
  };
  const one = (id: number) => ({ params: { path: { school, id } } });
  return {
    create: async (e: EntryInput) => answer(await api.POST('/api/v1/schools/{school}/books/entries/', { params: { path: { school } }, body: e }), 'The entry could not be saved.'),
    edit: async (id: number, e: EntryInput) => answer(await api.PATCH('/api/v1/schools/{school}/books/entries/{id}/', { ...one(id), body: e }), 'The entry could not be saved.'),
    post: async (id: number) => answer(await api.POST('/api/v1/schools/{school}/books/entries/{id}/post/', one(id)), 'The entry could not be posted.'),
    reverse: async (id: number, date: string, reason: string) =>
      answer(await api.POST('/api/v1/schools/{school}/books/entries/{id}/reverse/', { ...one(id), body: { date, reason } }), 'The entry could not be reversed.'),
    importEntries: async (entries: readonly EntryInput[]): Promise<{ added: number } | { error: string }> => {
      const { data, error } = await api.POST('/api/v1/schools/{school}/books/entries/import/', { params: { path: { school } }, body: { entries: [...entries] } });
      if (!data) return { error: importProblem(error as Parameters<typeof importProblem>[0], 'The entries could not be imported.') };
      await refresh();
      return { added: data.added };
    },
    attachment: async (id: number, file: number): Promise<ArrayBuffer | { error: string }> => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/books/entries/{id}/files/{file}/', { params: { path: { school, id, file } }, parseAs: 'arrayBuffer' });
      return data ? (data as ArrayBuffer) : { error: problem(error as Problem, 'The attachment could not be opened.') };
    },
    pdf: async (id: number): Promise<ArrayBuffer | { error: string }> => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/books/entries/{id}/pdf/', { ...one(id), parseAs: 'arrayBuffer' });
      return data ? data : { error: problem(error as Problem, 'The PDF could not be made.') };
    },
  };
}

/** A term's journal entries with the tabs' counts and last term's; the term under way when none is named. */
export function useBooksEntries(school: number, term: number | null) {
  return useQuery({
    queryKey: [...booksKey(school), 'entries', term],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/books/entries/', { params: { path: { school }, query: term ? { term } : {} } });
      if (error || !data) throw new Error(problem(error as Problem, 'Could not load the journal entries.'));
      return data;
    },
  });
}

/**
 * The Academic Year and Term pickers on the school's own terms: they open on the term under way; choosing a year
 * opens its latest term. Gives the term chosen and the day its balances stand at.
 */
export function useBooksPeriod(school: number): { period: BooksPeriod; term: BookTerm | null; asOf: string | null; ready: boolean } {
  const terms = useTerms();
  const periods = useMemo(() => bookPeriods((terms.data ?? []).filter((t) => t.institution === school), new Date()), [terms.data, school]);
  const [chosen, setChosen] = useState<number | null>(null);
  const all = periods.years.flatMap((y) => periods.terms(y).map((t) => ({ year: y, t })));
  const pick = all.find((x) => x.t.id === chosen) ?? all.find((x) => x.t.id === periods.term?.id) ?? null;
  const year = pick?.year ?? periods.year;
  const inYear = periods.terms(year);
  const withYear = (x: { year: string; t: BookTerm }) => `${x.t.label}, ${x.year}`;
  const period: BooksPeriod = {
    year,
    years: periods.years,
    setYear: (y) => setChosen(periods.terms(y).at(-1)?.id ?? null),
    term: pick?.t.label ?? '',
    terms: inYear.map((t) => t.label),
    setTerm: (label) => setChosen(inYear.find((t) => t.label === label)?.id ?? null),
    anyTerm: {
      value: pick ? withYear(pick) : '',
      options: all.map(withYear),
      set: (v) => setChosen(all.find((x) => withYear(x) === v)?.t.id ?? null),
    },
  };
  return { period, term: pick?.t ?? null, asOf: pick ? periods.asOf(pick.t) : null, ready: !terms.isLoading };
}

/** The Accounting overview's figures for a term (the one under way when none is named) and its trend's year. */
export function useBooksOverview(school: number, term: number | null, year: number | null) {
  return useQuery({
    queryKey: [...booksKey(school), 'overview', term, year],
    queryFn: async () => {
      const query = { ...(term ? { term } : {}), ...(year ? { year } : {}) };
      const { data, error } = await api.GET('/api/v1/schools/{school}/books/overview/', { params: { path: { school }, query } });
      if (error || !data) throw new Error(problem(error as Problem, 'Could not load the accounting overview.'));
      return data;
    },
  });
}

/** The school's vendor bills, newest first. */
export function useBooksBills(school: number) {
  return useQuery({
    queryKey: [...booksKey(school), 'bills'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/books/bills/', { params: { path: { school } } });
      if (error || !data) throw new Error(problem(error as Problem, 'Could not load the vendor bills.'));
      return data.results;
    },
  });
}

/** The school's bank statements with how much of each is reconciled. */
export function useBooksBank(school: number) {
  return useQuery({
    queryKey: [...booksKey(school), 'bank'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/books/bank/', { params: { path: { school } } });
      if (error || !data) throw new Error(problem(error as Problem, 'Could not load the bank statements.'));
      return data.results;
    },
  });
}

type ReportKind = 'trial-balance' | 'income-expenditure' | 'balance-sheet' | 'general-ledger' | 'cash-flow' | 'budget-vs-actual';

/** The overview's changes: approving and paying bills, reconciling a statement, and a report's PDF. */
export function useOverviewActions(school: number) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: booksKey(school) });
  const one = (id: number) => ({ params: { path: { school, id } } });
  const answer = async <T,>(out: { data?: T; error?: unknown }, fallback: string): Promise<T | { error: string }> => {
    if (!out.data) return { error: problem(out.error as Problem, fallback) };
    await refresh();
    return out.data;
  };
  return {
    approveBill: async (id: number) => answer(await api.POST('/api/v1/schools/{school}/books/bills/{id}/approve/', one(id)), 'The bill could not be approved.'),
    payBill: async (id: number) => answer(await api.POST('/api/v1/schools/{school}/books/bills/{id}/pay/', one(id)), 'The bill could not be paid.'),
    reconcile: async (id: number) => answer(await api.POST('/api/v1/schools/{school}/books/bank/statements/{id}/reconcile/', one(id)), 'The statement could not be reconciled.'),
    report: async (kind: ReportKind, term: number | null): Promise<ArrayBuffer | { error: string }> => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/books/reports/{kind}/', {
        params: { path: { school, kind }, query: term ? { term, format: 'pdf' } : { format: 'pdf' } },
        parseAs: 'arrayBuffer',
      });
      return data ? (data as ArrayBuffer) : { error: problem(error as Problem, 'The report could not be made.') };
    },
  };
}
