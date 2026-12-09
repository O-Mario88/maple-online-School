/**
 * School admin › School Growth in real builds: the design's own School Growth (GrowthDesk on a desk, GrowthPhone on a
 * phone, each in the school-admin frame) on the school's School Network figures from the Go API. The term picker
 * loads that term and Export Report saves the term's totals. While the page loads, or when it doesn't, the frame
 * stays and says so.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { type GrowthData, GrowthDesk, type GrowthLive, GrowthPhone } from '@/features/school/growth/GrowthViews';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { admissionsSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { useGrowthPage } from '@/lib/school/admissions-queries';
import { growthCsv, growthDesign } from '@/lib/school/growth-design';
import { toast } from '@/lib/toast';

const TITLE = 'School Growth';
const REPORT_FILE = 'school-growth-report.csv';

function SchoolGrowth({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const [term, setTerm] = useState<number | null>(null);
  const page = useGrowthPage(school.id, term);
  const design = useMemo(() => (page.data ? growthDesign(page.data, API_URL) : null), [page.data]);
  const person = me.data ? { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined } : { name: '', role: '', initial: '', notifications: 0 };

  const live = useMemo<GrowthLive | null>(() => {
    if (!design) return null;
    return {
      term: design.term,
      setTerm: (name) => setTerm(design.termIds[name] ?? null),
      exportReport: () => {
        const done = `School Growth report for ${design.term} exported: totals only, no visitor details.`;
        void saveCsv(REPORT_FILE, growthCsv(design))
          .then(() => toast(`${done} Saved as ${REPORT_FILE}.`))
          .catch(() => toast('Couldn’t save the report; please export again.'));
      },
    };
  }, [design]);

  if (design && live) {
    const a: GrowthData = { me: person, schoolGrowth: design.growth, admissionsHub: { campaigns: design.campaigns } };
    return wide ? <GrowthDesk a={a} live={live} /> : <GrowthPhone a={a} live={live} />;
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load School Growth." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : (
    <Loading label="Loading School Growth" />
  );
  return wide ? (
    <AdminDesk me={person} search="Search schools, learners, resources..." active="School Growth">
      <PageHead title={TITLE} subtitle="Your visibility, engagement, recommendations and admissions conversions on the Maple School Network." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Your School Network visibility and conversions." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: School Growth for the school the person leads. */
export function LiveGrowth() {
  const me = useMe();
  const school = me.data ? admissionsSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="chart" title="For school leaders and registrars" body="Your school's leaders follow how families find the school on the Maple School Network." />
      </Screen>
    );
  }
  return school ? <SchoolGrowth key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
