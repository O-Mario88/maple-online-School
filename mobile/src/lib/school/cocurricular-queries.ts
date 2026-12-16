/** A school's co-curricular programme and its activities from the API (docs/curriculum-ncdc.md section 14, N8a). */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { useSubmit } from '@/lib/api/use-submit';

import {
  activityBody,
  type ActivityDraft,
  type CoDetail,
  type CoLearnerView,
  type CoPatronActivity,
  type CoProgramme,
  type CoUnrecorded,
} from './cocurricular';

const programmeKey = (school: number) => ['co-curricular', 'programme', school] as const;
const mineKey = ['co-curricular', 'mine'] as const;
const activityKey = (id: number) => ['co-curricular', 'activity', id] as const;
const learnerKey = ['co-curricular', 'learner'] as const;

const detailOf = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

/** The school's programme. Only its headteacher, deputy and director of studies may read it, so others never ask. */
export function useCoProgramme(school: number, enabled: boolean) {
  return useQuery({
    queryKey: programmeKey(school),
    enabled,
    queryFn: async (): Promise<CoProgramme> => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/co-curricular/', { params: { path: { school } } });
      if (error || !data) throw new Error(detailOf(error, "Could not load the school's co-curricular programme."));
      return data;
    },
  });
}

/** Adds an activity, or changes one when it has an id, then shows the programme the server returns. */
export function useSaveActivity(school: number) {
  const client = useQueryClient();
  return useSubmit(
    async ({ id, draft }: { id?: number; draft: ActivityDraft }): Promise<CoProgramme> => {
      const body = activityBody(draft);
      const { data, error } = id
        ? await api.PUT('/api/v1/schools/{school}/co-curricular/{activity}/', { params: { path: { school, activity: id } }, body })
        : await api.POST('/api/v1/schools/{school}/co-curricular/', { params: { path: { school } }, body });
      if (error || !data) throw new Error(detailOf(error, 'Could not save the activity. Please try again.'));
      return data;
    },
    (data) => {
      client.setQueryData(programmeKey(school), data);
      void client.invalidateQueries({ queryKey: mineKey });
    },
  );
}

/** Takes an activity off the programme; its records are kept. */
export function useArchiveActivity(school: number) {
  const client = useQueryClient();
  return useSubmit(
    async (id: number): Promise<CoProgramme> => {
      const { data, error } = await api.DELETE('/api/v1/schools/{school}/co-curricular/{activity}/', { params: { path: { school, activity: id } } });
      if (error || !data) throw new Error(detailOf(error, 'Could not take it off the programme. Please try again.'));
      return data;
    },
    (data) => {
      client.setQueryData(programmeKey(school), data);
      void client.invalidateQueries({ queryKey: mineKey });
    },
  );
}

/** The activities the person is patron of; none for anyone else. */
export function usePatronActivities(enabled = true) {
  return useQuery({
    queryKey: mineKey,
    enabled,
    queryFn: async (): Promise<CoPatronActivity[]> => {
      const { data, error } = await api.GET('/api/v1/teacher/co-curricular/');
      if (error || !data) throw new Error(detailOf(error, 'Could not load your co-curricular activities.'));
      return data.activities;
    },
  });
}

/** One activity as its patron keeps it, for a term (the active one when none is named). */
export function useCoActivity(id: number, term: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...activityKey(id), term ?? 0],
    enabled,
    queryFn: async (): Promise<CoDetail> => {
      const { data, error } = await api.GET('/api/v1/co-curricular/{activity}/', { params: { path: { activity: id }, query: term ? { term } : {} } });
      if (error || !data) throw new Error(detailOf(error, 'Could not load the activity.'));
      return data;
    },
  });
}

/** Every change a patron makes answers with the activity; it replaces what is shown, for the term it was made in. */
function useActivityChange<I>(id: number, send: (input: I) => Promise<{ data?: CoDetail; error?: unknown }>, fallback: string) {
  const client = useQueryClient();
  return useSubmit(
    async (input: I): Promise<CoDetail> => {
      const { data, error } = await send(input);
      if (error || !data) throw new Error(detailOf(error, fallback));
      return data;
    },
    (data) => {
      client.setQueryData([...activityKey(id), data.term_id ?? 0], data);
      void client.invalidateQueries({ queryKey: activityKey(id) });
      void client.invalidateQueries({ queryKey: mineKey });
    },
  );
}

export function useAddMember(id: number) {
  return useActivityChange(id, (learner: number) => api.POST('/api/v1/co-curricular/{activity}/members/', { params: { path: { activity: id } }, body: { learner_id: learner } }), 'Could not add the learner.');
}

export function useRemoveMember(id: number) {
  return useActivityChange(id, (learner: number) => api.DELETE('/api/v1/co-curricular/{activity}/members/{learner}/', { params: { path: { activity: id, learner } } }), 'Could not take the learner off.');
}

export function useSetConsent(id: number) {
  return useActivityChange(
    id,
    ({ learner, consent }: { learner: number; consent: boolean }) => api.PUT('/api/v1/co-curricular/{activity}/members/{learner}/consent/', { params: { path: { activity: id, learner } }, body: { consent } }),
    'Could not record the consent.',
  );
}

export function useSaveMeeting(id: number) {
  return useActivityChange(
    id,
    ({ meeting, date, note, present }: { meeting?: number; date: string; note: string; present: number[] }) => {
      const body = { date, note: note.trim(), present_ids: present };
      return meeting
        ? api.PUT('/api/v1/co-curricular/{activity}/meetings/{meeting}/', { params: { path: { activity: id, meeting } }, body })
        : api.POST('/api/v1/co-curricular/{activity}/meetings/', { params: { path: { activity: id } }, body });
    },
    'Could not save the attendance.',
  );
}

/** The words come from the area's own options (recordProblem checks them), so they are the API's values. */
type RecordBody = paths['/api/v1/co-curricular/{activity}/records/{learner}/']['put']['requestBody']['content']['application/json'];

export interface RecordInput {
  learner: number;
  term: number;
  words: Readonly<Record<string, string>>;
  comment: string;
}

export function useSaveRecord(id: number) {
  return useActivityChange(
    id,
    ({ learner, term, words, comment }: RecordInput) =>
      api.PUT('/api/v1/co-curricular/{activity}/records/{learner}/', {
        params: { path: { activity: id, learner } },
        body: {
          term_id: term,
          attendance: words.attendance,
          participation: words.participation,
          interest: words.interest,
          teamwork: words.teamwork,
          initiative: words.initiative,
          leadership: words.leadership || null,
          skills: words.skills,
          conduct: words.conduct,
          comment: comment.trim(),
        } as RecordBody,
      }),
    'Could not save the record.',
  );
}

export function useAddTurn(id: number) {
  return useActivityChange(
    id,
    ({ date, duty, learners }: { date: string; duty: string; learners: number[] }) => api.POST('/api/v1/co-curricular/{activity}/turns/', { params: { path: { activity: id } }, body: { date, duty: duty.trim(), learner_ids: learners } }),
    'Could not add the turn.',
  );
}

export function useRemoveTurn(id: number) {
  return useActivityChange(id, (turn: number) => api.DELETE('/api/v1/co-curricular/{activity}/turns/{turn}/', { params: { path: { activity: id, turn } } }), 'Could not remove the turn.');
}

export interface VisitInput {
  site: string;
  visit_date: string;
  tasks: string;
  tools: string;
  safety_rules: string;
  reflection: string;
}

export function useSaveVisit(id: number) {
  return useActivityChange(id, (visit: VisitInput) => api.PUT('/api/v1/co-curricular/{activity}/visit/', { params: { path: { activity: id } }, body: visit }), 'Could not save the visit.');
}

/** The signed-in learner's record, or each approved child's for a parent (N8b); an empty list for anyone else. */
export function useLearnerCoCurricular(enabled = true) {
  return useQuery({
    queryKey: learnerKey,
    enabled,
    queryFn: async (): Promise<CoLearnerView> => {
      const { data, error } = await api.GET('/api/v1/learner/co-curricular/');
      if (error || !data) throw new Error(detailOf(error, 'Could not load the co-curricular record.'));
      return data;
    },
  });
}

/** A learner joins an activity open to their class; the record the server returns replaces what is shown. */
export function useJoinActivity() {
  const client = useQueryClient();
  return useSubmit(
    async (activity: number): Promise<CoLearnerView> => {
      const { data, error } = await api.POST('/api/v1/learner/co-curricular/{activity}/join/', { params: { path: { activity } } });
      if (error || !data) throw new Error(detailOf(error, 'Could not join the activity. Please try again.'));
      return data;
    },
    (data) => client.setQueryData(learnerKey, data),
  );
}

/** Before a term's report cards are published, the learners with a card and no co-curricular record (leaders only). */
export function useUnrecorded(school: number, term: number, enabled: boolean) {
  return useQuery({
    queryKey: ['co-curricular', 'unrecorded', school, term],
    enabled,
    queryFn: async (): Promise<CoUnrecorded> => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/co-curricular/unrecorded/', { params: { path: { school }, query: { term } } });
      if (error || !data) throw new Error(detailOf(error, 'Could not check the co-curricular records.'));
      return data;
    },
  });
}
