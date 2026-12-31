/**
 * School admin › Report Cards' calls to the Go API: the class's marks page in a subject (with its terms, classes,
 * subjects, counts, sign-offs and activity), one learner's card, and the page's actions (enter or moderate a mark,
 * import a subject's marks from a spreadsheet, download them, sign a step, publish the class's cards, download a card's
 * PDF). Each answers in the API's own words and reloads the page when it went through.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { Step } from './report-cards-data';

export const SEND_FAILED = 'That didn’t go through. Please try again.';
const key = (school: number) => ['school', school, 'report-cards'] as const;
const detailOf = (error: unknown): string => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export interface Answer<T> {
  data?: T;
  error?: string;
}

export interface PageQuery {
  term?: number;
  class?: number;
  subject?: number;
}

/** Added to what a save says when a changed mark took the class’s approvals back. */
export const REOPENED = ' The approvals for this class are needed again.';

/** Which marks an action is about: a class's subject in a term. */
export interface Where {
  term: number;
  class: number;
  subject: number;
}

/** The card's new edition, and the learner's place in class before and after. */
export type Corrected = components['schemas']['ReportCardCorrected'];

export interface ReportCardsActions {
  saveMark: (where: Where, mark: { student: number; mark: number; comment?: string }) => Promise<Answer<{ reopened: boolean }>>;
  moderate: (where: Where, change: { student: number; mark: number; reason: string }) => Promise<Answer<{ reopened: boolean }>>;
  /** What a corrected mark would do to the published card, before it is published. */
  previewCorrection: (where: Where, change: { student: number; mark: number }) => Promise<Answer<Corrected>>;
  /** Changes a mark on a published card, which Maple signs again as its next edition. */
  correct: (where: Where, change: { student: number; mark: number; reason: string }) => Promise<Answer<Corrected>>;
  importCsv: (where: Where, csv: string) => Promise<Answer<{ saved: number; reopened: boolean }>>;
  exportCsv: (where: Where) => Promise<Answer<string>>;
  signOff: (where: { term: number; class: number }, step: Step) => Promise<Answer<unknown>>;
  publish: (where: { term: number; class: number }) => Promise<Answer<{ published: number }>>;
  pdf: (where: { term: number; class: number }, student: number) => Promise<Answer<ArrayBuffer>>;
}

export function useReportCardsPage(school: number, query: PageQuery) {
  return useQuery({
    queryKey: [...key(school), 'page', query],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/report-cards/', { params: { path: { school }, query } });
      if (error || !data) throw new Error('Could not load your school’s report cards.');
      return data;
    },
  });
}

/** A learner's card for the term: as it stands before publishing, as issued after. */
export function useReportCard(school: number, where: { term: number; class: number } | null, student: number | null) {
  return useQuery({
    queryKey: [...key(school), 'card', where, student],
    enabled: where !== null && student !== null,
    queryFn: async (): Promise<components['schemas']['SchoolReportCard']> => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/report-cards/cards/{student}/', {
        params: { path: { school, student: student ?? 0 }, query: { term: where?.term ?? 0, class: where?.class ?? 0 } },
      });
      if (error || !data) throw new Error('Could not load the report card.');
      return data;
    },
  });
}

export function useReportCardsActions(school: number): ReportCardsActions {
  const client = useQueryClient();
  return useMemo<ReportCardsActions>(() => {
    const done = async <T>(answer: Promise<{ data?: T; error?: unknown; response: Response }>, reload = true): Promise<Answer<T>> => {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok) return { error: detailOf(error) };
        if (reload) await client.invalidateQueries({ queryKey: key(school) });
        return { data: (data ?? null) as T };
      } catch {
        return { error: SEND_FAILED };
      }
    };
    const path = { school };
    return {
      saveMark: (where, mark) => done(api.PUT('/api/v1/schools/{school}/report-cards/marks/', { params: { path }, body: { ...where, marks: [mark] } })),
      moderate: (where, change) => done(api.POST('/api/v1/schools/{school}/report-cards/moderations/', { params: { path }, body: { ...where, ...change } })),
      previewCorrection: (where, change) => done(api.POST('/api/v1/schools/{school}/report-cards/corrections/', { params: { path }, body: { ...where, ...change, preview: true } }), false),
      correct: (where, change) => done(api.POST('/api/v1/schools/{school}/report-cards/corrections/', { params: { path }, body: { ...where, ...change } })),
      importCsv: (where, csv) => done(api.POST('/api/v1/schools/{school}/report-cards/marks/import/', { params: { path }, body: { ...where, csv } })),
      exportCsv: (where) => done<string>(api.GET('/api/v1/schools/{school}/report-cards/marks.csv', { params: { path, query: where }, parseAs: 'text' }) as never, false),
      signOff: (where, step) => done(api.POST('/api/v1/schools/{school}/report-cards/signoffs/', { params: { path }, body: { ...where, step } })),
      publish: (where) => done(api.POST('/api/v1/schools/{school}/report-cards/publish/', { params: { path }, body: where })),
      pdf: (where, student) =>
        done<ArrayBuffer>(
          api.GET('/api/v1/schools/{school}/report-cards/cards/{student}.pdf', { params: { path: { school, student }, query: where }, parseAs: 'arrayBuffer' }) as never,
          false,
        ),
    };
  }, [client, school]);
}
