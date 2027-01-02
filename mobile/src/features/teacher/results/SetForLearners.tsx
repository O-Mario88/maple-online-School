/** On Students' Interventions: what the teacher set for these learners from their marked work, what needs the teacher first. */
import { ErrorText, Type } from '@/components/ui';

import { useSupport } from './results-api';
import { SupportLines } from './SupportLines';

export function SetForLearners({ learners }: { learners: readonly number[] }) {
  const read = useSupport([]);
  const lines = (read.data ?? []).filter((s) => s.learners.some((l) => learners.includes(l.id)));
  if (read.error) return <ErrorText message={read.error.message} />;
  if (lines.length === 0) return null;
  return (
    <>
      <Type role="label">Set from their work ({lines.length})</Type>
      <SupportLines lines={lines} />
    </>
  );
}
