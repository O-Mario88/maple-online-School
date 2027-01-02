/** The workspace on the Go API. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { drawablePath, postFile } from '@/features/learner/exams/apply/documentFiles';
import { openWorkFile } from '@/features/files/open-file';
import { learnerAssetSource } from '@/features/learner/records-api';
import { reviewKey } from '@/features/learner/review/review-live';
import { api } from '@/lib/api/client';
import { saveRefused } from '@/lib/work/changed-elsewhere';

import type { Draft, WorkActions, WorkPage } from './workspace';

const workKey = (ref: string) => ['learner', 'assignment-work', ref] as const;

/** The API's reason when it gave one, such as why work can't be handed in. */
function failed(error: unknown, otherwise: string): Error {
  const detail = (error as { detail?: string } | undefined)?.detail;
  return new Error(detail ?? otherwise);
}

const addressOf = (path: string): string => {
  const picture = path ? learnerAssetSource(path) : null;
  return picture && typeof picture === 'object' && 'uri' in picture ? (picture.uri ?? '') : '';
};

async function readWork(ref: string): Promise<WorkPage> {
  const { data, error } = await api.GET('/api/v1/learner/assignments/{ref}/work/', { params: { path: { ref } } });
  if (!data) throw failed(error, 'Could not open this assignment.');
  return { ...data, diagram: data.diagram ? learnerAssetSource(data.diagram) : null, graph: addressOf(data.graph) };
}

export function useAssignmentWork(ref: string) {
  return useQuery({ queryKey: workKey(ref), queryFn: () => readWork(ref) });
}

/** The version of the work a save or hand-in was written over. */
const over = (ref: string, version: string) => ({ path: { ref }, header: { 'If-Match': `"${version}"` } });

export function useWorkActions(ref: string): WorkActions {
  const client = useQueryClient();
  const { mutateAsync: save } = useMutation({
    mutationFn: async ({ draft, version }: { draft: Draft; version: string }) => {
      const { data, error } = await api.PUT('/api/v1/learner/assignments/{ref}/work/', { params: over(ref, version), body: draft });
      if (!data) throw saveRefused(error, 'Could not save your work.');
      return data.version;
    },
  });
  const { mutateAsync: submit } = useMutation({
    mutationFn: async ({ draft, version }: { draft: Draft; version: string }) => {
      const { data, error } = await api.POST('/api/v1/learner/assignments/{ref}/submit/', { params: over(ref, version), body: draft });
      if (!data) throw saveRefused(error, 'Could not submit your work. Please try again.');
    },
  });
  return useMemo(() => {
    const path = `/api/v1/learner/assignments/${encodeURIComponent(ref)}/uploads/`;
    /** The files, checklist and list of assignments all follow what was changed. */
    const refresh = async () => {
      void client.invalidateQueries({ queryKey: reviewKey(ref) });
      await Promise.all([client.invalidateQueries({ queryKey: workKey(ref) }), client.invalidateQueries({ queryKey: ['learner', 'work'] })]);
    };
    return {
      save: async (draft, version) => {
        const now = await save({ draft, version });
        await refresh();
        return now;
      },
      submit: async (draft, version) => {
        await submit({ draft, version });
        await refresh();
      },
      start: async () => {
        const { data, error } = await api.POST('/api/v1/learner/assignments/{ref}/start/', { params: { path: { ref } } });
        if (!data) throw failed(error, 'Could not start. Please try again.');
        await refresh();
      },
      readAgain: () => client.fetchQuery({ queryKey: workKey(ref), queryFn: () => readWork(ref), staleTime: 0 }),
      upload: async (kind, file, seconds) => {
        await postFile(path, { kind, ...(seconds === undefined ? {} : { duration_secs: String(Math.max(1, Math.round(seconds))) }) }, file);
        await refresh();
      },
      remove: async (upload) => {
        const { data, error } = await api.DELETE('/api/v1/learner/assignments/{ref}/uploads/{upload}/', { params: { path: { ref, upload } } });
        if (!data) throw failed(error, 'Could not remove that. Please try again.');
        await refresh();
      },
      open: openWorkFile,
      address: (upload) => drawablePath(upload.path, `work-${upload.id}.${upload.content_type.split('/')[1]?.split(';')[0] ?? 'bin'}`),
    };
  }, [client, ref, save, submit]);
}
