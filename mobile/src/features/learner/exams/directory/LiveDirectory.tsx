/** The International Exam Centre Directory in the real app: the approved design (DirectoryViews) on the Go API. */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { useShell } from '@/components/ui';
import { api, API_URL } from '@/lib/api/client';

import { Waiting } from '../apply/applicationData';
import { why } from '../centres/LiveCentres';
import { adaptDirectory, type DirectoryInput } from './directory';
import { DirectoryDesk, type DirectoryLive, DirectoryPhone } from './DirectoryViews';

const LIVE: DirectoryLive = {
  onHome: () => router.push('/learn'),
  onDiscover: () => router.push('/learn/exams/centres'),
  onDetails: (centre) => router.push({ pathname: '/learn/exams/schools/[slug]', params: { slug: centre.slug } }),
};

export function LiveDirectory() {
  const { wide } = useShell();
  const directory = useQuery({
    queryKey: ['national-exams', 'directory'],
    queryFn: async (): Promise<DirectoryInput> => {
      const { data, error } = await api.GET('/api/v1/national-exams/directory/');
      if (error || !data) throw new Error(why(error, 'Could not load the directory.'));
      return data;
    },
  });
  if (!directory.data) return <Waiting label="Loading the directory" error={directory.error?.message} />;
  const page = adaptDirectory(directory.data, API_URL);
  return wide ? <DirectoryDesk page={page} live={LIVE} /> : <DirectoryPhone page={page} live={LIVE} />;
}
