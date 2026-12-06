import { router, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components/ui';
import { ProgrammeView } from '@/features/curriculum/ProgrammeView';
import { SchemeEditor } from '@/features/curriculum/SchemeEditor';
import { SchemesOfWork } from '@/features/curriculum/SchemesOfWork';

/** A scheme id from the address, or null for anything that is not one. */
function schemeId(param: string | string[] | undefined): number | null {
  const value = Array.isArray(param) ? param[0] : param;
  return value && /^\d{1,12}$/.test(value) ? Number(value) : null;
}

/**
 * The Uganda national curriculum every Maple school starts from. A school's teachers and leaders also find their
 * schemes of work here (6d); ?scheme= opens one in place.
 */
export default function CurriculumScreen() {
  const params = useLocalSearchParams<{ scheme?: string }>();
  const scheme = schemeId(params.scheme);
  if (scheme != null) {
    return (
      <Screen width="wide" eyebrow="Curriculum" title="Scheme of Work" subtitle="A term of one class and subject, week by week, from the verified curriculum.">
        <SchemeEditor id={scheme} onBack={() => router.setParams({ scheme: undefined })} />
      </Screen>
    );
  }
  return (
    <Screen
      width="wide"
      eyebrow="Uganda · NCDC"
      title="Curriculum"
      subtitle="Every level, class and subject a Maple school starts with, and the rules for choosing them.">
      <SchemesOfWork onOpen={(id) => router.setParams({ scheme: String(id) })} />
      <ProgrammeView country="UG" />
    </Screen>
  );
}
