/**
 * Maple Command › Users & Growth › User Management in real builds: the design (UserManagementViews) on the Go API, which
 * masks every address, checks what an admin may do, and records each change and export with its reason.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import type { CmdMe } from '@/features/command/kit/CommandFrame';
import { api } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { schoolDay } from '@/lib/format/dates';
import { useUnreadCount } from '@/lib/inbox/queries';

import { changed, type UsersController } from './controller';
import { GrowthDesk, GrowthPhone } from './GrowthFrame';
import { UsersDesk, UsersPhone, USERS_TITLE } from './UserManagementViews';
import { type Action, type Days, DESK_ROWS, PHONE_ROWS, type Person, type Query, START_QUERY, type Summary, type UserPage } from './usersGrowth';

const KEY = ['command', 'users'] as const;
const FAILED = 'Something went wrong. Please try again.';
const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };
/** The most rows the API exports by hand-picked account. */
const MOST_PICKED = 200;

const why = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? FAILED;

async function readSummary(days: Days): Promise<Summary> {
  const { data, error } = await api.GET('/api/v1/command/users/summary/', { params: { query: { window: days } } });
  if (!data) throw new Error(why(error));
  return data;
}

/** The filters as the API takes them: "all" is left out. */
const filters = ({ q, role, context, status, country, plan, joined, sort, dir }: Query) => ({
  q: q || undefined,
  role: role || undefined,
  context: context || undefined,
  status: status || undefined,
  country: country || undefined,
  plan: plan || undefined,
  joined: joined || undefined,
  sort,
  dir,
});

async function readPage(query: Query, size: 5 | 8): Promise<UserPage> {
  const { data, error } = await api.GET('/api/v1/command/users/', { params: { query: { ...filters(query), page: query.page, size } } });
  if (!data) throw new Error(why(error));
  return data;
}

async function readPerson(id: number): Promise<Person> {
  const { data, error } = await api.GET('/api/v1/command/users/{id}/', { params: { path: { id } } });
  if (!data) throw new Error(why(error));
  return data;
}

const today = () => schoolDay(new Date());

/** The account to show: the one the address names, else the first in the list who isn't the admin reading it. */
function useOpened(page: UserPage | undefined, me: number | undefined): number | null {
  const { user } = useLocalSearchParams<{ user?: string }>();
  // Chosen once, so narrowing the list doesn't swap the open account.
  const [first, setFirst] = useState<number | null>(null);
  if (first === null && page && me !== undefined) {
    const start = page.results.find((r) => r.id !== me)?.id;
    if (start !== undefined) setFirst(start);
  }
  const named = Number(user);
  return Number.isInteger(named) && named > 0 ? named : first;
}

function useLiveUsers(rows: 5 | 8, me: number | undefined) {
  const client = useQueryClient();
  const router = useRouter();
  const [days, setDays] = useState<Days>('30d');
  const [query, set] = useState<Query>(START_QUERY);
  const setQuery = useCallback((q: Partial<Query>) => set((was) => changed(was, q)), []);
  const search = useCallback((q: string) => setQuery({ q }), [setQuery]);

  const summary = useQuery({ queryKey: [...KEY, 'summary', days], queryFn: () => readSummary(days), placeholderData: keepPreviousData });
  const page = useQuery({ queryKey: [...KEY, 'page', rows, query], queryFn: () => readPage(query, rows), placeholderData: keepPreviousData });
  const id = useOpened(page.data, me);
  const person = useQuery({ queryKey: [...KEY, 'person', id], queryFn: () => readPerson(id!), enabled: id !== null });
  const failed = [summary, page, person].filter((x) => x.isError);

  const act = useCallback(
    async (action: Action, reason: string) => {
      if (id === null) return FAILED;
      try {
        const { data, error } = await api.POST('/api/v1/command/users/{id}/{action}/', { params: { path: { id, action } }, body: { reason } });
        // Whether it was done or refused, the account may not be as the page had it.
        if (data) client.setQueryData([...KEY, 'person', id], data);
        await client.invalidateQueries({ queryKey: KEY });
        return data ? '' : why(error);
      } catch {
        return FAILED;
      }
    },
    [client, id],
  );
  const events = useCallback(async () => {
    if (id === null) return [];
    const { data, error } = await api.GET('/api/v1/command/users/{id}/events/', { params: { path: { id } } });
    if (!data) throw new Error(why(error));
    return data.results;
  }, [id]);
  const exportCsv = useCallback(
    async (reason: string, only: readonly number[]) => {
      if (only.length > MOST_PICKED) return `Choose ${MOST_PICKED} accounts or fewer, or export everything the filters show.`;
      try {
        const { data, error } = await api.POST('/api/v1/command/users/export/', { params: { query: only.length ? { ids: only.join(',') } : filters(query) }, body: { reason }, parseAs: 'text' });
        if (typeof data !== 'string') return why(error);
        await saveCsv(`maple-users-${today()}.csv`, data);
        return '';
      } catch {
        return FAILED;
      }
    },
    [query],
  );
  const openPerson = useCallback((user: number) => router.setParams({ user: String(user) }), [router]);

  const problem = failed.length ? (failed[0].error?.message ?? FAILED) : '';
  const retry = () => failed.forEach((x) => void x.refetch());
  const u: UsersController | null =
    summary.data && page.data
      ? { summary: summary.data, days, setDays, page: page.data, query, setQuery, search, loading: page.isPlaceholderData, person: person.data ?? null, openPerson, act, events, exportCsv, problem, retry }
      : null;
  return { u, days, setDays, problem, retry };
}

export function LiveUserManagement(_: { title?: string }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const { u, days, setDays, problem, retry } = useLiveUsers(wide ? DESK_ROWS : PHONE_ROWS, me.data?.id);
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  if (u) return wide ? <UsersDesk me={person} u={u} /> : <UsersPhone me={person} u={u} />;
  const Frame = wide ? GrowthDesk : GrowthPhone;
  return (
    <Frame me={person} page={USERS_TITLE} sample={null} days={days} onDays={setDays}>
      {problem ? (
        <>
          <ErrorText message={problem} />
          <Button label="Try again" icon="sync" variant="secondary" onPress={retry} />
        </>
      ) : (
        <Loading label="Loading the accounts" />
      )}
    </Frame>
  );
}
