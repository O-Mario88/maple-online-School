/** Academic Structure › the leadership parts in real builds: each read from the Go API, with the sheets they open. */
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useState } from 'react';

import { ArrangementsSheet } from '@/features/school/live/ArrangementsSheet';
import { CounsellingSheet } from '@/features/school/live/CounsellingSheet';
import { DeliverySheet } from '@/features/school/live/DeliverySheet';
import { ProgrammeSheet } from '@/features/school/live/ProgrammeSheet';
import { useMe } from '@/lib/auth/auth-context';
import { useSchoolDelivery } from '@/lib/curriculum/delivery-queries';
import { accommodationSchools, coCurricularSchools } from '@/lib/roles';
import { alternativeNamed } from '@/lib/school/accommodations';
import { useSchoolAccommodations } from '@/lib/school/accommodations-queries';
import { useCoProgramme } from '@/lib/school/cocurricular-queries';
import { useCounselSummary } from '@/lib/school/counselling-queries';
import { useSchoolIntelligence } from '@/lib/school/intelligence';

import type { Leadership, LeadershipActions } from './leadership';
import type { StructureLive } from './structure';

type Sheet = { classId: number } | { arrange: number } | 'programme' | 'counselling' | null;

interface LiveLeadership {
  leadership: Leadership;
  actions: LeadershipActions;
  sheets: ReactNode;
  /** For a subject's form: the arrangements of a subject the school may arrange for a learner. */
  arrange: NonNullable<StructureLive['arrange']>;
}

/**
 * What the page draws under the structure for this school's leaders. The programme and the counselling counts are
 * read only by the headteacher, deputy and director of studies, as the API allows, so others never ask for them. So
 * is who an alternative subject is arranged for (General Science, Sign Language), which a subject's form opens.
 */
export function useLiveLeadership(school: number): LiveLeadership {
  const me = useMe();
  const runsProgramme = coCurricularSchools(me.data?.memberships ?? []).some((s) => s.id === school);
  const delivery = useSchoolDelivery(school, true);
  const intelligence = useSchoolIntelligence(school);
  const programme = useCoProgramme(school, runsProgramme);
  const counselling = useCounselSummary(school, runsProgramme);
  const arranges = accommodationSchools(me.data?.memberships ?? []).some((s) => s.id === school);
  const accommodations = useSchoolAccommodations(school, arranges);
  const [sheet, setSheet] = useState<Sheet>(null);
  // The school home's Learner arrangements row opens them straight away (?open=arrangements, audit A97).
  const { open } = useLocalSearchParams<{ open?: string }>();
  const asked = open === 'arrangements';
  const close = () => {
    setSheet(null);
    if (asked) router.setParams({ open: undefined });
  };
  const parts = [
    { name: 'curriculum delivery', query: delivery },
    { name: 'the Academic Intelligence Centre', query: intelligence },
    { name: 'the co-curricular programme', query: programme },
    { name: 'the counselling counts', query: counselling },
  ];
  const failed = parts.filter((p) => p.query.isError);
  const classId = sheet !== null && typeof sheet === 'object' && 'classId' in sheet ? sheet.classId : 0;
  const arranging = sheet !== null && typeof sheet === 'object' && 'arrange' in sheet ? sheet.arrange : undefined;
  return {
    leadership: { delivery: delivery.data, intelligence: intelligence.data, programme: programme.data, counselling: counselling.data, failed: failed.map((p) => p.name) },
    actions: {
      openClass: (classId) => setSheet({ classId }),
      manageProgramme: () => setSheet('programme'),
      manageCounsellors: () => setSheet('counselling'),
      retry: () => failed.forEach((p) => void p.query.refetch()),
    },
    arrange: (name) => {
      const alternative = arranges ? alternativeNamed(accommodations.data, name) : undefined;
      return alternative ? () => setSheet({ arrange: alternative.subject_id }) : undefined;
    },
    sheets: (
      <>
        <DeliverySheet visible={classId > 0} onClose={close} school={school} classId={classId} />
        {arranges ? <ArrangementsSheet key={arranging ?? 0} visible={arranging !== undefined || asked} onClose={close} school={school} subject={arranging} /> : null}
        {runsProgramme ? <ProgrammeSheet visible={sheet === 'programme'} onClose={close} school={school} /> : null}
        {runsProgramme ? <CounsellingSheet visible={sheet === 'counselling'} onClose={close} school={school} /> : null}
      </>
    ),
  };
}
