/** The workspace on the Go API. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { openPath, drawablePath, postFile } from '@/features/learner/exams/apply/documentFiles';
import { learnerAssetSource } from '@/features/learner/records-api';
import { api } from '@/lib/api/client';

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

export function useAssignmentWork(ref: string) {
  return useQuery({
    queryKey: workKey(ref),
    queryFn: async (): Promise<WorkPage> => {
      const { data, error } = await api.GET('/api/v1/learner/assignments/{ref}/work/', { params: { path: { ref } } });
      if (!data) throw failed(error, 'Could not open this assignment.');
      return { ...data, diagram: data.diagram ? learnerAssetSource(data.diagram) : null, graph: addressOf(data.graph) };
    },
  });
}

export function useWorkActions(ref: string): WorkActions {
  const client = useQueryClient();
  const { mutateAsync: save } = useMutation({
    mutationFn: async (draft: Draft) => {
      const { data, error } = await api.PUT('/api/v1/learner/assignments/{ref}/work/', { params: { path: { ref } }, body: draft });
      if (!data) throw failed(error, 'Could not save your work.');
    },
  });
  const { mutateAsync: submit } = useMutation({
    mutationFn: async (draft: Draft) => {
      const { data, error } = await api.POST('/api/v1/learner/assignments/{ref}/submit/', { params: { path: { ref } }, body: draft });
      if (!data) throw failed(error, 'Could not submit your work. Please try again.');
    },
  });
  return useMemo(() => {
    const path = `/api/v1/learner/assignments/${encodeURIComponent(ref)}/uploads/`;
    /** The files, checklist and list of assignments all follow what was changed. */
    const refresh = async () => {
      await Promise.all([client.invalidateQueries({ queryKey: workKey(ref) }), client.invalidateQueries({ queryKey: ['learner', 'work'] })]);
    };
    return {
      save: async (draft) => {
        await save(draft);
        await refresh();
      },
      submit: async (draft) => {
        await submit(draft);
        await refresh();
      },
      upload: async (kind, file, seconds) => {
        await postFile(path, { kind, ...(seconds === undefined ? {} : { duration_secs: String(Math.max(1, Math.round(seconds))) }) }, file);
        await refresh();
      },
      remove: async (upload) => {
        const { data, error } = await api.DELETE('/api/v1/learner/assignments/{ref}/uploads/{upload}/', { params: { path: { ref, upload } } });
        if (!data) throw failed(error, 'Could not remove that. Please try again.');
        await refresh();
      },
      open: ({ path: file, name }) => openPath(file, name),
      address: (upload) => drawablePath(upload.path, `work-${upload.id}.${upload.content_type.split('/')[1]?.split(';')[0] ?? 'bin'}`),
    };
  }, [client, ref, save, submit]);
}
