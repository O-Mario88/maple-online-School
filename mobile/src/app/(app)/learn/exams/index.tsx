import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { adaptExamHome } from '@/features/learner/exams/examHome';
import { ExamHomeDesk, ExamHomePhone } from '@/features/learner/exams/ExamHomeViews';
import { LiveExamHome } from '@/features/learner/exams/LiveExamHome';
import { mockData } from '@/lib/mock';

/** National exam registration: find a verified exam centre, carry on with the application, and the saved schools. */
export default function ExamRegistrationScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const page = useMemo(() => (mock ? adaptExamHome(mock.learner.examRegistration.home) : undefined), [mock]);
  // Real builds run on the API; design builds keep the sample.
  if (!page) return <LiveExamHome />;
  return wide ? <ExamHomeDesk page={page} /> : <ExamHomePhone page={page} />;
}
