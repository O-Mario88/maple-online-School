/** What the User Management page runs on, from the API in real builds and from the sample in design builds. */
import { useCallback, useMemo, useState } from 'react';

import type { CommandData } from '@/features/command/kit/CommandRoute';

import { type Action, type Days, type Person, type Query, samplePage, samplePerson, START_QUERY, type Summary, type UserEvent, type UserPage } from './usersGrowth';

export interface UsersController {
  summary: Summary;
  days: Days;
  setDays: (d: Days) => void;
  page: UserPage;
  query: Query;
  /** Narrows, sorts or turns the page. Anything but a page number starts again at the first. */
  setQuery: (q: Partial<Query>) => void;
  search: (q: string) => void;
  /** The page is being read again. */
  loading: boolean;
  person: Person | null;
  /** What couldn't be read just now, or ''; the page still shows what it had. */
  problem: string;
  retry: () => void;
  openPerson: (id: number) => void;
  /** Does it, and answers '' or why it couldn't be done. */
  act: (action: Action, reason: string) => Promise<string>;
  /** Everything that happened to the open account. */
  events: () => Promise<readonly UserEvent[]>;
  /** Saves the accounts as filtered, or only those chosen, and answers '' or why not. */
  exportCsv: (reason: string, only: readonly number[]) => Promise<string>;
}

/** The query as it stands after a change: only a page number keeps the place in the list. */
export const changed = (was: Query, q: Partial<Query>): Query => ({ ...was, page: 1, ...q });

const DESIGN_ONLY = 'This is the design build. Accounts change only in the real app.';

export function useSampleUsers(c: CommandData, rows: number): UsersController {
  const g = c.usersGrowth;
  const [days, setDays] = useState<Days>('30d');
  const [query, set] = useState<Query>(START_QUERY);
  const [id, openPerson] = useState(g.person.id);
  const setQuery = useCallback((q: Partial<Query>) => set((was) => changed(was, q)), []);
  const search = useCallback((q: string) => setQuery({ q }), [setQuery]);
  const person = samplePerson(g, id);
  return useMemo(
    () => ({
      summary: g.summary,
      days,
      setDays,
      page: samplePage(g, query, rows),
      query,
      setQuery,
      search,
      loading: false,
      problem: '',
      retry: () => undefined,
      person,
      openPerson,
      act: async () => DESIGN_ONLY,
      events: async () => person?.events ?? [],
      exportCsv: async () => DESIGN_ONLY,
    }),
    [g, days, query, rows, setQuery, search, person],
  );
}
