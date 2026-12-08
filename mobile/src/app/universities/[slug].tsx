import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { UniversityProfile } from '@/features/learner/careers/UniversityProfile';
import type { CC } from '@/features/learner/careers/useCompass';
import { DirectoryFrame, LiveDirectory } from '@/features/public/universities/DirectoryFrame';
import { mockData } from '@/lib/mock';

const nameIn = (cc: CC, id: string) => cc.universities.find((u) => u.id === id)?.name ?? 'Institution';
const titleOf = (name: string) => `${name} | Maple Universities & Programs`;
const descriptionOf = (name: string) => `Programs, accreditation, entry requirements and open days at ${name}.`;

/** One institution's profile (`/universities/:slug`), free for everyone; `?view=programs` opens its programs. */
export default function UniversityScreen() {
  const mock = useMemo(() => mockData(), []);
  const { slug, view } = useLocalSearchParams<{ slug: string; view?: string }>();
  const id = String(slug);
  const start = typeof view === 'string' ? view : undefined;
  // A real build draws the institution Maple published. Saves aren't kept anywhere yet, so none is offered.
  if (!mock)
    return (
      <LiveDirectory title={(cc) => titleOf(nameIn(cc, id))} description="Programs, accreditation, entry requirements and open days.">
        {(cc, phone) => <UniversityProfile cc={cc} id={id} phone={phone} start={start} canSave={false} />}
      </LiveDirectory>
    );
  const cc = mock.learner.careerCompass;
  const name = nameIn(cc, id);
  return (
    <DirectoryFrame title={titleOf(name)} description={descriptionOf(name)}>
      {(phone) => <UniversityProfile cc={cc} id={id} phone={phone} start={start} />}
    </DirectoryFrame>
  );
}
