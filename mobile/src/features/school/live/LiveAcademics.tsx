import { useQueries } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { EmptyState, ErrorText, Screen, useShell } from '@/components/ui';
import { ACADEMICS_NAV, ACADEMICS_QUICK_ACTIONS, ACADEMICS_SECTIONS, ACADEMICS_TABLES, ACADEMICS_TABS, academicsAction, type AcademicsPage } from '@/features/school/academics/academicsShape';
import { AdminAcademicsDesk, AdminAcademicsPhone, type AcademicsActions } from '@/features/school/academics/AdminAcademicsViews';
import { BLUE } from '@/features/portal/tokens';
import { api } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useProgramme } from '@/lib/curriculum/queries';
import { useUnreadCount } from '@/lib/inbox/queries';
import { accommodationSchools, leaderSchools, type SchoolRef } from '@/lib/roles';
import { alternativeNamed } from '@/lib/school/accommodations';
import { useSchoolAccommodations } from '@/lib/school/accommodations-queries';
import { academicsData, type AcademicsKey } from '@/lib/school/academics-live';
import { adminMe, countryName } from '@/lib/school/admin-me';
import { useClasses, useClassLevels, useSchools } from '@/lib/school/queries';
import { rosterGroups } from '@/lib/school/roster';
import { useSchoolOfferings } from '@/lib/school/offerings-queries';
import { useMembers } from '@/lib/school/roster-queries';
import { useTerms } from '@/lib/school/timetable-queries';

import { AddGradeSheet, AddTermSheet } from './AcademicsForms';
import { ArrangementsSheet } from './ArrangementsSheet';
import { OfferingsSheet } from './OfferingsSheet';

const LEVEL_NAMES: Readonly<Record<string, string>> = { primary: 'Primary', secondary: 'Secondary', nursery: 'Nursery' };
type Sheet = 'term' | 'grade' | 'matrix' | 'arrangements' | null;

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
    sections: ACADEMICS_SECTIONS.map((s) => ({ ...s, count: data.counts[s.key as AcademicsKey] ?? 0 })),
    tabs: ACADEMICS_TABS,
    quickActions: ACADEMICS_QUICK_ACTIONS,
    tables: ACADEMICS_TABLES.map((t) => ({ ...t, rows: data.rows[t.key as AcademicsKey] ?? [] })),
  };

  // A General Science or Sign Language row's options open its arrangements, for those who may see them.
  const rowAlternative = (action: string) => (action.startsWith('Edit ') ? alternativeNamed(accommodations.data, action.slice('Edit '.length)) : undefined);
  const act: AcademicsActions = {
    onAction: (action) => {
      const alternative = rowAlternative(action);
      if (alternative) return openArrangements(alternative.subject_id);
      const target = academicsAction(action);
      if (target === 'curriculum') router.push('/curriculum');
      else if (target) setSheet(target);
    },
    // Buttons the API has no form for yet are drawn disabled instead of answering with a toast.
    isAvailable: (action) => academicsAction(action) !== null || rowAlternative(action) !== undefined,
  };

  return (
    <>
      {wide ? <AdminAcademicsDesk a={page} act={act} /> : <AdminAcademicsPhone a={page} act={act} />}
      <AddTermSheet visible={sheet === 'term'} onClose={() => setSheet(null)} school={school.id} />
      <OfferingsSheet visible={sheet === 'matrix'} onClose={() => setSheet(null)} school={school.id} onArrangements={(accommodations.data?.alternatives.length ?? 0) > 0 ? () => openArrangements() : undefined} />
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
