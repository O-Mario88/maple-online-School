import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { adaptDirectory } from '@/features/learner/exams/directory/directory';
import { DirectoryDesk, DirectoryPhone } from '@/features/learner/exams/directory/DirectoryViews';
import { LiveDirectory } from '@/features/learner/exams/directory/LiveDirectory';
import { mockData } from '@/lib/mock';

/** The verified exam centres of every country Maple registers candidates in. */
export default function ExamDirectoryScreen() {
  const { wide } = useShell();
  const mock = useMemo(() => mockData(), []);
  // Real builds run on the API; design builds keep the sample.
  if (!mock) return <LiveDirectory />;
  const page = adaptDirectory(mock.learner.examRegistration.directory);
  return wide ? <DirectoryDesk page={page} /> : <DirectoryPhone page={page} />;
}
