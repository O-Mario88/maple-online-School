/** Academic Structure › the leadership parts in real builds: each read from the Go API, with the sheets they open. */
import { type ReactNode, useState } from 'react';

import { CounsellingSheet } from '@/features/school/live/CounsellingSheet';
import { DeliverySheet } from '@/features/school/live/DeliverySheet';
import { ProgrammeSheet } from '@/features/school/live/ProgrammeSheet';
import { useMe } from '@/lib/auth/auth-context';
import { useSchoolDelivery } from '@/lib/curriculum/delivery-queries';
import { coCurricularSchools } from '@/lib/roles';
import { useCoProgramme } from '@/lib/school/cocurricular-queries';
import { useCounselSummary } from '@/lib/school/counselling-queries';
import { useSchoolIntelligence } from '@/lib/school/intelligence';

import type { Leadership, LeadershipActions } from './leadership';

type Sheet = { classId: number } | 'programme' | 'counselling' | null;

/**
 * What the page draws under the structure for this school's leaders. The programme and the counselling counts are
 * read only by the headteacher, deputy and director of studies, as the API allows, so others never ask for them.
 */
export function useLiveLeadership(school: number): { leadership: Leadership; actions: LeadershipActions; sheets: ReactNode } {
  const me = useMe();
  const runsProgramme = coCurricularSchools(me.data?.memberships ?? []).some((s) => s.id === school);
  const delivery = useSchoolDelivery(school, true);
  const intelligence = useSchoolIntelligence(school);
  const programme = useCoProgramme(school, runsProgramme);
  const counselling = useCounselSummary(school, runsProgramme);
  const [sheet, setSheet] = useState<Sheet>(null);
  const close = () => setSheet(null);
  const parts = [
    { name: 'curriculum delivery', query: delivery },
    { name: 'the Academic Intelligence Centre', query: intelligence },
    { name: 'the co-curricular programme', query: programme },
    { name: 'the counselling counts', query: counselling },
  ];
  const failed = parts.filter((p) => p.query.isError);
  return {
    leadership: { delivery: delivery.data, intelligence: intelligence.data, programme: programme.data, counselling: counselling.data, failed: failed.map((p) => p.name) },
    actions: {
      openClass: (classId) => setSheet({ classId }),
      manageProgramme: () => setSheet('programme'),
      manageCounsellors: () => setSheet('counselling'),
      retry: () => failed.forEach((p) => void p.query.refetch()),
    },
    sheets: (
      <>
        <DeliverySheet visible={sheet !== null && typeof sheet === 'object'} onClose={close} school={school} classId={sheet !== null && typeof sheet === 'object' ? sheet.classId : 0} />
        {runsProgramme ? <ProgrammeSheet visible={sheet === 'programme'} onClose={close} school={school} /> : null}
        {runsProgramme ? <CounsellingSheet visible={sheet === 'counselling'} onClose={close} school={school} /> : null}
      </>
    ),
  };
}
