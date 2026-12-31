/** The past papers a teacher uploads for their learners, and taking one off the Past Papers page. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { postFile } from '@/features/learner/exams/apply/documentFiles';
import { TEACHER_LIBRARY_KEY } from '@/features/teacher/library/library-api';
import { api } from '@/lib/api/client';
import type { LocalFile } from '@/lib/network/feedback-media';

import { paperFields, type PaperUpload, type UploadedPaper } from './paper-upload';

const KEY = ['teacher', 'past-papers'] as const;

export function useUploadedPapers() {
  return useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<UploadedPaper[]> => {
      const { data, error } = await api.GET('/api/v1/teacher/past-papers/');
      if (error || !data) throw new Error(error?.detail ?? 'Could not load the papers you added.');
      return data.results;
    },
  });
}

export function usePaperUploads() {
  const client = useQueryClient();
  const refresh = () => Promise.all([KEY, TEACHER_LIBRARY_KEY].map((queryKey) => client.invalidateQueries({ queryKey })));
  const add = useMutation({
    mutationFn: ({ title, paper, file }: { title: string; paper: PaperUpload; file: LocalFile }) => postFile('/api/v1/teacher/library/files/', { title, content_type: 'mock_exam', ...paperFields(paper) }, file),
    onSuccess: refresh,
  });
  const takeOff = useMutation({
    mutationFn: async (id: number) => {
      const { error } = await api.DELETE('/api/v1/teacher/past-papers/{id}/', { params: { path: { id } } });
      if (error) throw new Error(error.detail ?? 'Could not take that paper off.');
    },
    onSuccess: refresh,
  });
  return { add, takeOff };
}
