/**
 * School Profile's calls to the Go API (/api/v1/schools/{school}/profile/): the page, saving a draft, publishing,
 * and sending results and gallery photos for Maple to check. Pictures are uploaded to /api/v1/media/ first. Each call
 * answers in the API's own words when it is refused, and reloads the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL, session } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { addFile } from '@/lib/form-file';
import type { PickedFile } from '@/lib/pick-file';

type ApiForm = components['schemas']['SchoolProfileForm'];

export interface Outcome {
  ok: boolean;
  detail: string;
}

export interface ResultsSent {
  exam: string;
  year: number;
  passRate: number;
  source: string;
  picture: PickedFile;
}

const LOAD_FAILED = 'Could not load your school profile.';
const SEND_FAILED = 'That didn’t go through. Please try again.';
const SENT = 'Sent to Maple. It appears on your profile once Maple has checked it.';

const key = (school: number) => ['school', school, 'profile'] as const;
const detailOf = (error: unknown): string => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useSchoolProfile(school: number) {
  return useQuery({
    queryKey: key(school),
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/profile/', { params: { path: { school } } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

/** Uploads a picture and answers its id, or why it was refused. */
export async function uploadPicture(picture: PickedFile): Promise<{ id?: string; detail?: string }> {
  const body = new FormData();
  addFile(body, 'file', picture.blob, picture.name);
  const res = await session.fetch(new Request(`${API_URL}/api/v1/media/`, { method: 'POST', body }));
  const out = (await res.json().catch(() => ({}))) as { id?: string; detail?: string };
  return res.ok && out.id ? { id: out.id } : { detail: out.detail ?? 'Could not upload that picture. Please try again.' };
}

export interface ProfileActions {
  save: (form: ApiForm) => Promise<Outcome>;
  publish: (form: ApiForm) => Promise<Outcome>;
  sendResults: (r: ResultsSent) => Promise<Outcome>;
  sendPhoto: (picture: PickedFile) => Promise<Outcome>;
}

export function useProfileActions(school: number): ProfileActions {
  const client = useQueryClient();
  return useMemo<ProfileActions>(() => {
    const path = { path: { school } };
    const run = async (call: () => Promise<{ error?: unknown; response: Response }>, done: string): Promise<Outcome> => {
      try {
        const { error, response } = await call();
        if (error || !response.ok) return { ok: false, detail: detailOf(error) };
        await client.invalidateQueries({ queryKey: key(school) });
        return { ok: true, detail: done };
      } catch {
        return { ok: false, detail: SEND_FAILED };
      }
    };
    const withPicture = async (picture: PickedFile, send: (media: string) => Promise<Outcome>): Promise<Outcome> => {
      try {
        const up = await uploadPicture(picture);
        return up.id ? await send(up.id) : { ok: false, detail: up.detail ?? SEND_FAILED };
      } catch {
        return { ok: false, detail: SEND_FAILED };
      }
    };
    return {
      save: (form) => run(() => api.PUT('/api/v1/schools/{school}/profile/', { params: path, body: form }), 'Draft saved.'),
      publish: (form) => run(() => api.POST('/api/v1/schools/{school}/profile/publish/', { params: path, body: form }), 'Published.'),
      sendResults: (r) =>
        withPicture(r.picture, (media) =>
          run(
            () =>
              api.POST('/api/v1/schools/{school}/profile/results/', {
                params: path,
                body: { exam: r.exam, year: r.year, pass_rate: r.passRate, source: r.source, media },
              }),
            SENT,
          ),
        ),
      sendPhoto: (picture) => withPicture(picture, (media) => run(() => api.POST('/api/v1/schools/{school}/profile/photos/', { params: path, body: { media } }), SENT)),
    };
  }, [client, school]);
}
