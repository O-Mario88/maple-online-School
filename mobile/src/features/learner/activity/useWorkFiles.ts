/**
 * The files a learner puts with the boxes of their work, kept by the Go API: choosing one, photographing pages one
 * after another, opening one and taking one out. A file is added to the work as this device last read it, never by
 * reading the work again: what the learner is writing, and the revision it is saved against, stay as they are.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { pickFiles, postFile } from '@/features/learner/exams/apply/documentFiles';
import { openWorkFile } from '@/features/files/open-file';
import type { LearnerActivity } from '@/features/learner/subjects/activity';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { LocalFile } from '@/lib/network/feedback-media';

import type { ActivityActions, WorkFile } from './activity-page';

type ApiFile = components['schemas']['ActivityFile'];

const MAX_BYTES = 15 * 1024 * 1024;
const TOO_LARGE = 'Files can be up to 15 MB.';
const NOT_ADDED = 'That file was not added. Check your connection and try again.';
const NOT_REMOVED = 'That file was not removed. Check your connection and try again.';

/** What a learner may put with their work, as the Go API takes it. */
const FILE_TYPES = [
  'image/jpeg',
  'image/png',
  'application/pdf',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

/** The camera open on a box of the work. */
export interface WorkCamera {
  readonly where: string;
  /** Files already with the box. */
  readonly pages: number;
  /** Keeps a page: true, or why it was not kept. */
  readonly onPage: (page: LocalFile) => Promise<true | string>;
  readonly close: () => void;
}

interface WorkFiles extends Pick<ActivityActions, 'removeFile'> {
  readonly attach: NonNullable<ActivityActions['attach']>;
  readonly openFile: (file: WorkFile) => Promise<void>;
  readonly camera: WorkCamera | null;
}

/** startWork starts work that has not been started; a file goes only with work there is. */
export function useWorkFiles(key: string, activity: number, startWork: () => Promise<unknown>): WorkFiles {
  const client = useQueryClient();
  const [shooting, setShooting] = useState<{ readonly where: string; readonly pages: number } | null>(null);

  const change = useCallback(
    (next: (files: readonly ApiFile[]) => ApiFile[]) => {
      client.setQueryData<LearnerActivity>(['learner', 'subjects', key, 'activities', activity], (now) => (now?.attempt ? { ...now, attempt: { ...now.attempt, files: next(now.attempt.files) } } : now));
    },
    [client, key, activity],
  );

  const send = useCallback(
    async (where: string, file: LocalFile) => {
      if ((file.size ?? 0) > MAX_BYTES) throw new Error(TOO_LARGE);
      const now = client.getQueryData<LearnerActivity>(['learner', 'subjects', key, 'activities', activity]);
      if (!now?.attempt) await startWork();
      const kept = (await postFile(`/api/v1/learner/subjects/${key}/activities/${activity}/attempt/files/`, { place: where }, file)) as ApiFile;
      // One sent again after a lost answer is the file already kept.
      change((files) => [...files.filter((f) => f.id !== kept.id), kept]);
    },
    [client, key, activity, startWork, change],
  );

  const attach = useCallback<WorkFiles['attach']>(
    async (where, from, sending) => {
      if (from === 'camera') {
        const files = client.getQueryData<LearnerActivity>(['learner', 'subjects', key, 'activities', activity])?.attempt?.files ?? [];
        setShooting({ where, pages: files.filter((f) => f.place === where).length });
        return;
      }
      const [file] = await pickFiles(false, FILE_TYPES);
      if (!file) return;
      sending();
      await send(where, file);
    },
    [client, key, activity, send],
  );

  const removeFile = useCallback(
    async (id: number) => {
      const { error } = await api.DELETE('/api/v1/learner/subjects/{key}/activities/{activity}/attempt/files/{file}/', { params: { path: { key, activity, file: id } } });
      if (error) throw new Error((error as { detail?: string }).detail ?? NOT_REMOVED);
      change((files) => files.filter((f) => f.id !== id));
    },
    [key, activity, change],
  );

  const openFile = useCallback(
    (file: WorkFile) => {
      const now = client.getQueryData<LearnerActivity>(['learner', 'subjects', key, 'activities', activity]);
      return openWorkFile({ path: file.path, name: file.name }, { among: (now?.attempt?.files ?? []).map((f) => ({ path: f.path, name: f.name, addedAt: f.added_at })), about: now?.activity.title });
    },
    [client, key, activity],
  );

  const camera = useMemo<WorkCamera | null>(() => {
    if (!shooting) return null;
    return {
      ...shooting,
      onPage: async (page) => {
        try {
          await send(shooting.where, page);
        } catch (e) {
          return e instanceof Error && e.message ? e.message : NOT_ADDED;
        }
        setShooting((now) => now && { ...now, pages: now.pages + 1 });
        return true;
      },
      close: () => setShooting(null),
    };
  }, [shooting, send]);

  return { attach, removeFile, openFile, camera };
}
