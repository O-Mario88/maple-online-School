/**
 * School Onboarding's calls to the Go API: the wizard page (/api/v1/schools/onboarding/), saving step one (which
 * creates the school for an account that has none), recording the curriculum, the finished roster step and the
 * chosen plan, and importing the school's classes from a file. Each call answers in the API's own words, and the
 * page is reloaded when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL, session } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { addFile } from '@/lib/form-file';
import type { PickedFile } from '@/lib/pick-file';

type ProfileForm = components['schemas']['SchoolOnboardingProfileForm'];
type Page = components['schemas']['SchoolOnboardingPage'];

export interface Outcome {
  ok: boolean;
  detail: string;
  page?: Page;
  /** How many classes an import created. */
  created?: number;
}

const LOAD_FAILED = 'Could not load your school’s onboarding.';
const SEND_FAILED = 'That didn’t go through. Please try again.';
const KEY = ['school', 'onboarding'] as const;

const detailOf = (body: unknown): string | undefined => (body as { detail?: string } | undefined)?.detail;

export function useOnboarding() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/onboarding/', {});
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export interface OnboardingActions {
  saveProfile: (form: ProfileForm) => Promise<Outcome>;
  chooseCurriculum: (school: number, curriculum: string) => Promise<Outcome>;
  finishImport: (school: number) => Promise<Outcome>;
  choosePlan: (school: number, plan: string) => Promise<Outcome>;
  importClasses: (school: number, file: PickedFile) => Promise<Outcome>;
}

interface ClassesResult {
  created?: number;
  detail?: string;
  skipped?: readonly { row: number; problem: string }[];
}

const SKIPPED_SHOWN = 3;

/** What the classes import did, naming the first rows it left out and why. */
export function classesDetail(r: ClassesResult): string {
  const skipped = r.skipped ?? [];
  const named = skipped.slice(0, SKIPPED_SHOWN).map((s) => `Row ${s.row}: ${s.problem}.`);
  const more = skipped.length > SKIPPED_SHOWN ? [`And ${skipped.length - SKIPPED_SHOWN} more.`] : [];
  return [r.detail ?? 'Classes imported.', ...named, ...more].join(' ');
}

interface Sent {
  data?: Page;
  error?: unknown;
  response: Response;
}

export function useOnboardingActions(): OnboardingActions {
  const client = useQueryClient();
  return useMemo<OnboardingActions>(() => {
    const run = async (call: () => Promise<Sent>, done: string): Promise<Outcome> => {
      try {
        const { data, error, response } = await call();
        if (error || !response.ok || !data) return { ok: false, detail: detailOf(error) ?? SEND_FAILED };
        client.setQueryData(KEY, data);
        return { ok: true, detail: data.detail ?? done, page: data };
      } catch {
        return { ok: false, detail: SEND_FAILED };
      }
    };
    const at = (school: number) => ({ params: { path: { school } } });
    return {
      saveProfile: (form) => run(() => api.POST('/api/v1/schools/onboarding/profile/', { body: form }), 'Saved.'),
      chooseCurriculum: (school, curriculum) =>
        run(
          () => api.PUT('/api/v1/schools/{school}/onboarding/curriculum/', { ...at(school), body: { curriculum: curriculum as 'uneb' } }),
          'Saved.',
        ),
      finishImport: (school) => run(() => api.PUT('/api/v1/schools/{school}/onboarding/import/', { ...at(school), body: {} }), 'Saved.'),
      choosePlan: (school, plan) => run(() => api.PUT('/api/v1/schools/{school}/onboarding/plan/', { ...at(school), body: { plan } }), 'Saved.'),
      importClasses: async (school, file) => {
        try {
          const form = new FormData();
          addFile(form, 'file', file.blob, file.name);
          const url = `${API_URL.replace(/\/+$/, '')}/api/v1/schools/${school}/onboarding/classes/`;
          const response = await session.fetch(new Request(url, { method: 'POST', body: form }));
          const body = (await response.json().catch(() => ({}))) as ClassesResult;
          if (!response.ok) return { ok: false, detail: body.detail ?? SEND_FAILED };
          await client.invalidateQueries({ queryKey: KEY });
          return { ok: true, detail: classesDetail(body), created: body.created ?? 0 };
        } catch {
          return { ok: false, detail: SEND_FAILED };
        }
      },
    };
  }, [client]);
}
