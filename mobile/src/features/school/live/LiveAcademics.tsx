import { useQueries } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { EmptyState, ErrorText, Screen, useShell } from '@/components/ui';
import {
  ACADEMICS_NAV,
  ACADEMICS_QUICK_ACTIONS,
  ACADEMICS_SECTIONS,
  ACADEMICS_TABLES,
  ACADEMICS_TABS,
  academicsAction,
  CO_CURRICULAR_SECTION,
  CO_CURRICULAR_TAB,
  CO_CURRICULAR_TABLE,
  COUNSELLING_SECTION,
  COUNSELLING_TAB,
  COUNSELLING_TABLE,
  DELIVERY_CLASS_TABLE,
  DELIVERY_SECTION,
  DELIVERY_SUBJECT_TABLE,
  DELIVERY_TAB,
  type AcademicsPage,
} from '@/features/school/academics/academicsShape';
import { AdminAcademicsDesk, AdminAcademicsPhone, type AcademicsActions } from '@/features/school/academics/AdminAcademicsViews';
import { BLUE } from '@/features/portal/tokens';
import { api } from '@/lib/api/client';
import { deliveryClassNamed, deliveryClassRows, deliverySubjectRows } from '@/lib/curriculum/delivery';
import { useSchoolDelivery } from '@/lib/curriculum/delivery-queries';
import { useMe } from '@/lib/auth/auth-context';
import { useProgramme } from '@/lib/curriculum/queries';
import { useUnreadCount } from '@/lib/inbox/queries';
import { accommodationSchools, coCurricularSchools, leaderSchools, type SchoolRef } from '@/lib/roles';
import { alternativeNamed } from '@/lib/school/accommodations';
import { useSchoolAccommodations } from '@/lib/school/accommodations-queries';
import { academicsData, type AcademicsKey } from '@/lib/school/academics-live';
import { programmeRows } from '@/lib/school/cocurricular';
import { useCoProgramme } from '@/lib/school/cocurricular-queries';
import { counsellorRows } from '@/lib/school/counselling';
import { useCounselSummary } from '@/lib/school/counselling-queries';
import { adminMe, countryName } from '@/lib/school/admin-me';
import { useClasses, useClassLevels, useSchools } from '@/lib/school/queries';
import { rosterGroups } from '@/lib/school/roster';
import { useSchoolOfferings } from '@/lib/school/offerings-queries';
import { useMembers } from '@/lib/school/roster-queries';
import { useTerms } from '@/lib/school/timetable-queries';

import { AddGradeSheet, AddTermSheet } from './AcademicsForms';
import { ArrangementsSheet } from './ArrangementsSheet';
import { CounsellingSheet } from './CounsellingSheet';
import { DeliverySheet } from './DeliverySheet';
import { OfferingsSheet } from './OfferingsSheet';
import { ProgrammeSheet } from './ProgrammeSheet';

const LEVEL_NAMES: Readonly<Record<string, string>> = { primary: 'Primary', secondary: 'Secondary', nursery: 'Nursery' };
type Sheet = 'term' | 'grade' | 'matrix' | 'arrangements' | 'programme' | 'counselling' | 'delivery' | null;

/** The designed Academics page on the school's real data. */
function SchoolAcademics({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const schools = useSchools();
  const terms = useTerms();
  const classes = useClasses();
  const levels = useClassLevels();
  const members = useMembers();
  const detail = schools.data?.find((s) => s.id === school.id);
  const programme = useProgramme(detail?.country_code ?? 'UG');
  // The subject matrix only refines the Subjects table, so the page doesn't wait for it.
  const offerings = useSchoolOfferings(school.id);
  // Who an alternative is arranged for is read only by those who decide it (phase 6b); nobody else asks.
  const arranges = accommodationSchools(me.data?.memberships ?? []).some((s) => s.id === school.id);
  const accommodations = useSchoolAccommodations(school.id, arranges);
  // The co-curricular programme (N8a) is run by the same three roles; the page gains its part only for them.
  const runsProgramme = coCurricularSchools(me.data?.memberships ?? []).some((s) => s.id === school.id);
  const coProgramme = useCoProgramme(school.id, runsProgramme);
  // So do they see the school's counselling counts and name who counsels (N8c); never what was said or with whom.
  const counselling = useCounselSummary(school.id, runsProgramme);
  // Every leader reads how the curriculum is being delivered, class by class and subject by subject (7e).
  const delivery = useSchoolDelivery(school.id, true);
  const schoolClasses = (classes.data ?? []).filter((c) => c.institution === school.id);
  const rosters = useQueries({
    queries: schoolClasses.map((c) => ({
      queryKey: ['roster', c.id],
      queryFn: async () => {
        const { data, error } = await api.GET('/api/v1/classes/{id}/roster/', { params: { path: { id: c.id } } });
        if (error || !data) throw new Error(error?.detail ?? 'Could not load the class list.');
        return data;
      },
    })),
  });
  const [sheet, setSheet] = useState<Sheet>(null);
  const [arrangeFor, setArrangeFor] = useState<number | undefined>(undefined);
  const [deliveryClass, setDeliveryClass] = useState(0);
  const openArrangements = (subject?: number) => {
    setArrangeFor(subject);
    setSheet('arrangements');
  };

  const core = [me, schools, terms, classes, levels, members];
  if (core.some((q) => q.isPending)) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={BLUE} size="large" accessibilityLabel="Loading the academic set-up" />
      </View>
    );
  }
  const failed = core.find((q) => q.error)?.error;
  if (failed || !me.data) return <ErrorText message={failed?.message ?? 'Could not load your account.'} />;

  const groups = rosterGroups(members.data ?? [], school.id, '');
  const data = academicsData({
    school: { name: school.name, country: countryName(detail?.country_code ?? ''), level: LEVEL_NAMES[detail?.school_level ?? ''] ?? detail?.school_level ?? '' },
    learners: groups.learners.filter((m) => m.status === 'active').length,
    terms: (terms.data ?? []).filter((t) => t.institution === school.id),
    classes: schoolClasses,
    levels: levels.data ?? [],
    classLearners: new Map(schoolClasses.map((c, i) => [c.id, rosters[i]?.data?.students.length ?? 0])),
    programme: programme.data ?? null,
    offerings: offerings.data ?? null,
  });
  const page: AcademicsPage = {
    me: adminMe(me.data, school.id, unread.data ?? 0),
    school: school.name,
    matrices: data.matrices,
    nav: ACADEMICS_NAV,
    sections: [
      ...ACADEMICS_SECTIONS.map((s) => ({ ...s, count: data.counts[s.key as AcademicsKey] ?? 0 })),
      ...(runsProgramme ? [{ ...CO_CURRICULAR_SECTION, count: coProgramme.data?.activities.length ?? 0 }] : []),
      ...(runsProgramme ? [{ ...COUNSELLING_SECTION, count: counselling.data?.sessions ?? 0 }] : []),
      { ...DELIVERY_SECTION, count: delivery.data?.classes.length ?? 0 },
    ],
    tabs: runsProgramme ? [...ACADEMICS_TABS, CO_CURRICULAR_TAB, COUNSELLING_TAB, DELIVERY_TAB] : [...ACADEMICS_TABS, DELIVERY_TAB],
    quickActions: ACADEMICS_QUICK_ACTIONS,
    tables: [
      ...ACADEMICS_TABLES.map((t) => ({ ...t, rows: data.rows[t.key as AcademicsKey] ?? [] })),
      ...(runsProgramme ? [{ ...CO_CURRICULAR_TABLE, rows: coProgramme.data ? programmeRows(coProgramme.data) : [] }] : []),
      ...(runsProgramme ? [{ ...COUNSELLING_TABLE, rows: counselling.data ? counsellorRows(counselling.data) : [] }] : []),
      { ...DELIVERY_CLASS_TABLE, rows: delivery.data ? deliveryClassRows(delivery.data) : [] },
      { ...DELIVERY_SUBJECT_TABLE, rows: delivery.data ? deliverySubjectRows(delivery.data) : [] },
    ],
  };

  // A General Science or Sign Language row's options open its arrangements, for those who may see them.
  const rowAlternative = (action: string) => (action.startsWith('Edit ') ? alternativeNamed(accommodations.data, action.slice('Edit '.length)) : undefined);
  // A class row's options open that class's delivery.
  const rowClass = (action: string) => (action.startsWith('Edit ') ? deliveryClassNamed(delivery.data, action.slice('Edit '.length)) : undefined);
  const act: AcademicsActions = {
    onAction: (action) => {
      const alternative = rowAlternative(action);
      if (alternative) return openArrangements(alternative.subject_id);
      const classId = rowClass(action);
      if (classId) {
        setDeliveryClass(classId);
        return setSheet('delivery');
      }
      const target = academicsAction(action);
      if (target === 'curriculum') router.push('/curriculum');
      else if (target === 'programme' || target === 'counselling') setSheet(runsProgramme ? target : null);
      else if (target) setSheet(target);
    },
    // Buttons the API has no form for yet are drawn disabled instead of answering with a toast.
    isAvailable: (action) => {
      const target = academicsAction(action);
      const leadsOnly = target === 'programme' || target === 'counselling';
      return (leadsOnly ? runsProgramme : target !== null) || rowAlternative(action) !== undefined || rowClass(action) !== undefined;
    },
  };

  return (
    <>
      {wide ? <AdminAcademicsDesk a={page} act={act} /> : <AdminAcademicsPhone a={page} act={act} />}
      <AddTermSheet visible={sheet === 'term'} onClose={() => setSheet(null)} school={school.id} />
      <OfferingsSheet visible={sheet === 'matrix'} onClose={() => setSheet(null)} school={school.id} onArrangements={(accommodations.data?.alternatives.length ?? 0) > 0 ? () => openArrangements() : undefined} />
      {runsProgramme ? <ProgrammeSheet visible={sheet === 'programme'} onClose={() => setSheet(null)} school={school.id} /> : null}
      {runsProgramme ? <CounsellingSheet visible={sheet === 'counselling'} onClose={() => setSheet(null)} school={school.id} /> : null}
      <DeliverySheet visible={sheet === 'delivery'} onClose={() => setSheet(null)} school={school.id} classId={deliveryClass} />
      {arranges ? <ArrangementsSheet key={arrangeFor ?? 0} visible={sheet === 'arrangements'} onClose={() => setSheet(null)} school={school.id} subject={arrangeFor} /> : null}
      <AddGradeSheet
        visible={sheet === 'grade'}
        onClose={() => setSheet(null)}
        school={school.id}
        levels={levels.data ?? []}
        teachers={groups.staff.filter((m) => m.status === 'active')}
      />
    </>
  );
}

/** Real builds: the designed Academics page for the school the person leads. */
export function LiveAcademics() {
  const me = useMe();
  const school = me.data ? leaderSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title="Academics">
        <EmptyState icon="map" title="For school leaders" body="Your school's leaders set up classes and terms." />
      </Screen>
    );
  }
  return school ? <SchoolAcademics key={school.id} school={school} /> : null;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48 },
});
