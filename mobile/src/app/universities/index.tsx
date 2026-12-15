import { type Href, router } from 'expo-router';
import { useMemo } from 'react';

import { DirectoryView } from '@/features/learner/careers/DirectoryViews';
import { DirectoryFrame, LiveDirectory } from '@/features/public/universities/DirectoryFrame';
import { useOptionalAccess } from '@/lib/access/access-context';
import { mockData } from '@/lib/mock';

const TITLE = 'Universities & Programs Directory | Maple';
const DESCRIPTION =
  "Verified universities, colleges, technical institutes and vocational providers in Uganda, with each program's accreditation, entry requirements, fees and scholarships.";

/** The University & Programs Directory (`/universities`): free for everyone, signed in or not. */
export default function UniversitiesScreen() {
  const mock = useMemo(() => mockData(), []);
  const access = useOptionalAccess();
  // Premium learners open Career Explorer; other learners see Premium; visitors see the plans.
  const careerPaths = () => router.push((access?.hasFeature('careerCompass') ? '/learn/careers?tab=explorer' : access ? '/plans?need=premium' : '/pricing') as Href);
  // A real build draws the institutions Maple published. Saves aren't kept anywhere yet, so none is offered.
  if (!mock)
    return (
      <LiveDirectory title={TITLE} description={DESCRIPTION}>
        {(cc, phone) => <DirectoryView cc={cc} phone={phone} onCareerPaths={careerPaths} canSave={false} />}
      </LiveDirectory>
    );
  return (
    <DirectoryFrame title={TITLE} description={DESCRIPTION}>
      {(phone) => <DirectoryView cc={mock.learner.careerCompass} phone={phone} onCareerPaths={careerPaths} />}
    </DirectoryFrame>
  );
}
