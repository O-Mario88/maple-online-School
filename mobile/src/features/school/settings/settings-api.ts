/**
 * Settings' calls to the Go API (/api/v1/schools/{school}/settings/): the page, the activity log with its filters, a
 * permission switch, the System Settings, the people and log exports and removing a person; and, for the Users &
 * Roles table, inviting staff, changing a person's position or status and sending a password-reset link. Each answers
 * in the API's own words when it is refused, and reloads the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

type System = components['schemas']['SchoolSystemSettings'];

const LOAD_FAILED = 'Could not load your school’s settings.';
export const SEND_FAILED = 'That didn’t go through. Please try again.';

const key = (school: number) => ['school', school, 'settings'] as const;
const detailOf = (error: unknown): string => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useSchoolSettings(school: number) {
  return useQuery({
    queryKey: key(school),
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/settings/', { params: { path: { school } } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

/** The log's filters, as the API takes them. */
export interface LogFilter {
  kind?: 'records' | 'payments' | 'logins' | 'settings';
  user?: number;
  from?: string;
  to?: string;
}

export function useSchoolActivity(school: number, filter: LogFilter, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...key(school), 'activity', filter],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/settings/activity/', { params: { path: { school }, query: filter } });
      if (error || !data) throw new Error('Could not load the activity log.');
      return data;
    },
  });
}

/** An answer: the data, or why the API refused. */
export interface Answer<T> {
  data?: T;
  error?: string;
}

export interface SettingsActions {
  setSwitch: (position: string, permission: string, on: boolean) => Promise<Answer<unknown>>;
  saveSystem: (s: Omit<System, 'time_zone_label'>) => Promise<Answer<System>>;
  invite: (emails: string[], role: string) => Promise<Answer<{ invited: number; detail: string }>>;
  update: (membership: number, change: { role?: string; status?: 'active' | 'suspended' }) => Promise<Answer<unknown>>;
  remove: (membership: number) => Promise<Answer<unknown>>;
  resetLink: (email: string) => Promise<Answer<unknown>>;
  peopleCsv: () => Promise<Answer<ArrayBuffer>>;
  logCsv: (filter: LogFilter) => Promise<Answer<ArrayBuffer>>;
}

export function useSettingsActions(school: number): SettingsActions {
  const client = useQueryClient();
  return useMemo<SettingsActions>(() => {
    const done = async <T>(answer: Promise<{ data?: T; error?: unknown; response: Response }>, reload = true): Promise<Answer<T>> => {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok || data === undefined) return { error: detailOf(error) };
        if (reload) await client.invalidateQueries({ queryKey: key(school) });
        return { data };
      } catch {
        return { error: SEND_FAILED };
      }
    };
    const path = { path: { school } };
    return {
      setSwitch: (position, permission, on) => done(api.PUT('/api/v1/schools/{school}/settings/permissions/', { params: path, body: { position, permission, on } })),
      saveSystem: (s) => done(api.PUT('/api/v1/schools/{school}/settings/system/', { params: path, body: { ...s, time_zone_label: '' } })),
      invite: (emails, role) => done(api.POST('/api/v1/institutions/{id}/bulk_invite/', { params: { path: { id: school } }, body: { emails, role } })),
      update: (membership, change) => done(api.PATCH('/api/v1/institution-memberships/{id}/', { params: { path: { id: membership } }, body: change })),
      remove: (membership) => done(api.DELETE('/api/v1/schools/{school}/settings/people/{membership}/', { params: { path: { school, membership } } })),
      resetLink: (email) => done(api.POST('/api/v1/auth/forgot-password/', { body: { email } }), false),
      peopleCsv: () => done(api.GET('/api/v1/schools/{school}/settings/people.csv', { params: path, parseAs: 'arrayBuffer' }), false),
      logCsv: (filter) => done(api.GET('/api/v1/schools/{school}/settings/activity.csv', { params: { ...path, query: filter }, parseAs: 'arrayBuffer' }), false),
    };
  }, [client, school]);
}
