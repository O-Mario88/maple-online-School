/**
 * School admin › Admissions in real builds: the design's own Admissions & Leads (AdmissionsDesk on a desk,
 * AdmissionsPhone on a phone, each in the school-admin frame) on the school's admissions from the Go API. The term
 * picker loads that term; moving an inquiry, exporting and scheduling a campaign go to the API. While the page loads,
 * or when it doesn't, the frame stays and says so.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { AdmissionsDesk, type AdmissionsLive, AdmissionsPhone } from '@/features/school/admissions/AdmissionsViews';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { useUnreadCount } from '@/lib/inbox/queries';
import { admissionsSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { admissionsCsv, admissionsDesign } from '@/lib/school/admissions-design';
import { useAdmissionsActions, useAdmissionsPage } from '@/lib/school/admissions-queries';
import { toast } from '@/lib/toast';

const TITLE = 'Admissions & Leads';
const SEARCH = 'Search inquiries, applications or campaigns...';
const EXPORT_FILE = 'admissions-inquiries.csv';

function SchoolAdmissions({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const [term, setTerm] = useState<number | null>(null);
  const page = useAdmissionsPage(school.id, term);
  const act = useAdmissionsActions(school.id);
  const design = useMemo(() => (page.data ? admissionsDesign(page.data, API_URL) : null), [page.data]);
  const person = me.data ? { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined } : { name: '', role: '', initial: '', notifications: 0 };

  const live = useMemo<AdmissionsLive | null>(() => {
    if (!design || !page.data) return null;
    const shown = page.data.term;
    return {
      term: design.term,
      setTerm: (name) => setTerm(design.termIds[name] ?? null),
      move: (i) => {
        if (i.id === undefined) return;
        void act.advance(i.id).then((r) => toast(r.detail));
      },
      exportInquiries: async (purpose) => {
        const { outcome, rows } = await act.exportInquiries(purpose, shown);
        if (!outcome.ok) {
          toast(outcome.detail);
          return false;
        }
        await saveCsv(EXPORT_FILE, admissionsCsv(rows))
          .then(() => toast(`${outcome.detail} Saved as ${EXPORT_FILE}.`))
          .catch(() => toast(`${outcome.detail} Couldn’t save the file; please export again.`));
        return true;
      },
      createCampaign: async ({ title, sub }) => {
        const r = await act.createCampaign(title, sub);
        toast(r.detail);
        return r.ok;
      },
    };
  }, [design, page.data, act]);

  if (design && live) {
    const a = { me: person, admissionsHub: design.hub, schoolGrowth: design.growth };
    return wide ? <AdmissionsDesk a={a} live={live} /> : <AdmissionsPhone a={a} live={live} />;
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load admissions." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : (
    <Loading label="Loading admissions" />
  );
  return wide ? (
    <AdminDesk me={person} search={SEARCH} active="Admissions">
      <PageHead title={TITLE} subtitle="Manage inquiries, applications, enrolments and admissions campaigns." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title={TITLE} subtitle="Inquiries, applications, enrolments and campaigns." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: Admissions & Leads for the school the person runs admissions at. */
export function LiveAdmissions() {
  const me = useMe();
  const school = me.data ? admissionsSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="people" title="For school leaders and registrars" body="Your school's leaders and registrar follow up its admissions inquiries." />
      </Screen>
    );
  }
  return school ? <SchoolAdmissions key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
