/**
 * Guidance & Counselling live Go API hooks (`api/internal/counselling/`).
 *
 * Strict privacy boundary enforced by the Go API:
 * - Guide (`GET /api/v1/counselling/guide/`): staff only.
 * - Sessions (`GET/POST /api/v1/counselling/`, `PUT /api/v1/counselling/{id}/`): strictly private
 *   to the authoring counsellor.
 * - School summary (`GET /api/v1/schools/{school}/counselling/`): aggregate counts and anonymous
 *   due follow-ups for headteacher/deputy/DOS only; never includes learner names or notes.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof body?.detail === 'string' && body.detail.trim() ? body.detail : fallback;
    throw new Error(detail);
  }
  return body as T;
}

export interface GuideSection {
  key: string;
  title: string;
  pages: string;
  points: string[];
}

export interface CounsellingGuide {
  title: string;
  source: string;
  sections: GuideSection[];
}

export interface NamedPerson {
  id: number;
  name: string;
}

export interface CounselSchool {
  id: number;
  name: string;
  learners: NamedPerson[];
}

export interface CounselSession {
  id: number;
  school_id: number;
  school_name: string;
  held_on: string;
  style: 'individual' | 'group';
  area: 'academic' | 'career' | 'psychosocial';
  learners: NamedPerson[];
  notes_agreed: boolean;
  notes: string;
  plan: string;
  referral: string;
  follow_up_on: string | null;
  closed_at: string | null;
}

export interface MyCounselling {
  schools: CounselSchool[];
  sessions: CounselSession[];
}

export interface CreateSessionInput {
  school_id: number;
  held_on?: string | null;
  style: 'individual' | 'group';
  area: 'academic' | 'career' | 'psychosocial';
  learner_ids: number[];
  notes_agreed: boolean;
  notes: string;
  plan: string;
  referral: string;
  follow_up_on?: string | null;
}

export interface UpdateSessionInput {
  plan: string;
  referral: string;
  follow_up_on?: string | null;
  closed: boolean;
}

export interface SchoolCounsellingSummary {
  school_id: number;
  school_name: string;
  term: { id: number; name: string; start: string; end: string } | null;
  sessions: number;
  individual: number;
  group: number;
  academic: number;
  career: number;
  psychosocial: number;
  referred: number;
  follow_ups: { counsellor: string; due_on: string; sessions: number; overdue: boolean }[];
  counsellors: { id: number; name: string; by_role: boolean }[];
  nameable: NamedPerson[];
}

const GUIDE_KEY = ['counselling', 'guide'] as const;
const MINE_KEY = ['counselling', 'mine'] as const;
const schoolKey = (school: number) => ['counselling', 'school', school] as const;

export function useCounsellingGuide() {
  return useQuery({
    queryKey: GUIDE_KEY,
    queryFn: async () => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/counselling/guide/`, { method: 'GET' }));
      return readJson<CounsellingGuide>(res, 'Could not load the staff counselling guide.');
    },
  });
}

export function useMyCounselling() {
  return useQuery({
    queryKey: MINE_KEY,
    queryFn: async () => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/counselling/`, { method: 'GET' }));
      return readJson<MyCounselling>(res, 'Could not load your counselling workspace.');
    },
  });
}

export function useSchoolCounsellingSummary(school: number | null) {
  return useQuery({
    queryKey: schoolKey(school ?? 0),
    enabled: school !== null,
    retry: false,
    queryFn: async () => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/schools/${school}/counselling/`, { method: 'GET' }),
      );
      if (res.status === 403 || res.status === 404) return null;
      return readJson<SchoolCounsellingSummary>(res, 'Could not load school counselling summary.');
    },
  });
}

export function useCounsellingActions(school: number | null) {
  const qc = useQueryClient();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: MINE_KEY });
    if (school !== null) void qc.invalidateQueries({ queryKey: schoolKey(school) });
  };

  const createSession = useMutation({
    mutationFn: async (input: CreateSessionInput) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/counselling/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }),
      );
      return readJson<MyCounselling>(res, 'Could not record counselling session.');
    },
    onSuccess: refresh,
  });

  const updateSession = useMutation({
    mutationFn: async ({ id, patch }: { id: number; patch: UpdateSessionInput }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/counselling/${id}/`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }),
      );
      return readJson<MyCounselling>(res, 'Could not update counselling session.');
    },
    onSuccess: refresh,
  });

  const nameCounsellor = useMutation({
    mutationFn: async (userId: number) => {
      if (school === null) throw new Error('No school selected.');
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/schools/${school}/counselling/counsellors/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: userId }),
        }),
      );
      return readJson<SchoolCounsellingSummary>(res, 'Could not designate counsellor.');
    },
    onSuccess: refresh,
  });

  const unnameCounsellor = useMutation({
    mutationFn: async (userId: number) => {
      if (school === null) throw new Error('No school selected.');
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/schools/${school}/counselling/counsellors/${userId}/`, {
          method: 'DELETE',
        }),
      );
      return readJson<SchoolCounsellingSummary>(res, 'Could not remove counsellor designation.');
    },
    onSuccess: refresh,
  });

  return { createSession, updateSession, nameCounsellor, unnameCounsellor };
}
