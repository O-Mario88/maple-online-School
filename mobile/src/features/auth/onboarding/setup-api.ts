/**
 * The signed-in account's set-up for /get-started: its role and saved choices
 * (GET /api/v1/curriculum/setup/), each country's curriculum (/programmes/{country}/), and saving
 * (PUT /api/v1/curriculum/setup/).
 */
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

import { type SetupChoice, type Wizard, withTimeZone, wizardFromApi } from './wizard';

const SETUP_KEY = ['curriculum', 'setup'] as const;
const STALE_MS = 60_000;

/** Ready: the wizard, and whether the account has saved a set-up (the wizard opens on it). */
export type SetupState = { status: 'loading' } | { status: 'failed'; retry: () => void } | { status: 'ready'; wizard: Wizard; saved: boolean };

export function useSetupWizard(enabled: boolean): SetupState {
  const setup = useQuery({
    enabled,
    queryKey: SETUP_KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/curriculum/setup/');
      if (error || !data) throw new Error('Could not load your set-up.');
      return data;
    },
    staleTime: STALE_MS,
  });
  const codes = setup.data?.countries.map((c) => c.code) ?? [];
  const programmes = useQueries({
    queries: codes.map((country) => ({
      queryKey: ['curriculum', 'programme', country],
      queryFn: async () => {
        const { data, error } = await api.GET('/api/v1/curriculum/programmes/{country}/', { params: { path: { country } } });
        if (error || !data) throw new Error('Could not load the curriculum.');
        return data;
      },
      staleTime: STALE_MS,
    })),
  });
  const retry = () => {
    void setup.refetch();
    programmes.forEach((p) => void p.refetch());
  };
  if (setup.isError || programmes.some((p) => p.isError)) return { status: 'failed', retry };
  if (!setup.data || programmes.some((p) => !p.data)) return { status: 'loading' };
  return { status: 'ready', wizard: wizardFromApi(setup.data, programmes.flatMap((p) => (p.data ? [p.data] : []))), saved: setup.data.setup !== null };
}

/** Saves the set-up once per press (a PUT needs no Idempotency-Key) and refreshes what was read. */
export function useSaveSetup() {
  const client = useQueryClient();
  return useSubmit(
    async (body: SetupChoice) => {
      const { data, error } = await api.PUT('/api/v1/curriculum/setup/', { body: withTimeZone(body, deviceTimeZone()) });
      if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not save your set-up. Please try again.');
      return data;
    },
    (data) => client.setQueryData(SETUP_KEY, data),
  );
}

/** The device's IANA time zone, when its JavaScript engine names one. */
function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}
