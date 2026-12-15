/**
 * Maple's institutions page, for its admins: the page (GET /api/v1/command/institutions/) and what an admin does on
 * it: move a school one stage on and add a school to the pipeline. Each answers with the API's refusal, if any, in
 * its own words, and reloads the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { COUNTRIES, type Stage } from '@/features/command/logic/institutions';
import type { NewSchool } from '@/features/command/views/InstitutionModals';
import type { InstitutionsLive } from '@/features/command/views/InstitutionsViews';
import { api } from '@/lib/api/client';

const KEY = ['command', 'institutions'] as const;
const LOAD_FAILED = 'Could not load the schools.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useInstitutionsPage() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/institutions/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export type InstitutionActions = Omit<InstitutionsLive, 'exportRows'>;

/** The school's town and country as the design writes a location ("Mbale, Uganda"), or nothing without a town. */
export const locationOf = (n: NewSchool) => (n.town ? `${n.town}, ${COUNTRIES[n.country] ?? n.country}` : '');

export function useInstitutionActions(): InstitutionActions {
  const client = useQueryClient();
  return useMemo<InstitutionActions>(
    () => ({
      advance: async (s) => {
        try {
          const { data, error, response } = await api.POST('/api/v1/command/institutions/{ref}/advance/', { params: { path: { ref: s.id } } });
          if (error || !response.ok || !data) return { error: problem(error) };
          await client.invalidateQueries({ queryKey: KEY });
          return { stage: data.school.stage as Stage };
        } catch {
          return { error: SEND_FAILED };
        }
      },
      add: async (n) => {
        try {
          const { data, error, response } = await api.POST('/api/v1/command/institutions/', {
            body: { name: n.name, city: locationOf(n), country_code: n.country, contact_email: n.email, plan: n.plan === 'Pro' ? 'Pro Plan' : n.plan },
          });
          if (error || !response.ok || !data) return problem(error);
          await client.invalidateQueries({ queryKey: KEY });
          return undefined;
        } catch {
          return SEND_FAILED;
        }
      },
    }),
    [client],
  );
}
