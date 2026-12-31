/**
 * School admin › Recruitment & transitions in real builds: the design (RecruitmentViews) on the Go API, which alone
 * decides who a school may see, invite, offer a place and enrol.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { openPath } from '@/features/learner/exams/apply/documentFiles';
import { AdmissionsSchool, attempt, FAILED, useAdminPerson } from '@/features/school/exams/live';
import { api } from '@/lib/api/client';
import type { SchoolRef } from '@/lib/roles';
import { toast } from '@/lib/toast';

import type { RecruitmentInput } from './recruitment';
import { RECRUITMENT_TITLE, RecruitmentDesk, RecruitmentFrame, type RecruitmentLive, RecruitmentPhone } from './RecruitmentViews';

const pageKey = (school: number) => ['school', school, 'recruitment'] as const;

async function load(school: number): Promise<RecruitmentInput> {
  const { data, error } = await api.GET('/api/v1/schools/{school}/recruitment/', { params: { path: { school } } });
  if (error || !data) throw new Error(FAILED);
  return data;
}

function useActions(school: number): RecruitmentLive {
  const client = useQueryClient();
  return useMemo(() => {
    const refresh = () => client.invalidateQueries({ queryKey: pageKey(school) });
    const decide = (app: number, action: 'admit' | 'decline' | 'enrol', note = '') =>
      attempt(() => api.POST('/api/v1/schools/{school}/recruitment/applications/{app}/{action}/', { params: { path: { school, app, action } }, body: { note } }));
    /** One decision, then the page as it now stands, whether or not it went through. */
    const settle = async (refused: string, done: string) => {
      await refresh();
      if (!refused) toast(done);
      return refused;
    };
    return {
      invite: async (learners) => {
        const refused = await attempt(() => api.POST('/api/v1/schools/{school}/recruitment/invitations/', { params: { path: { school } }, body: { learners: [...learners] } }));
        return settle(refused, learners.length === 1 ? 'Invitation sent.' : `${learners.length} invitations sent.`);
      },
      offer: async (app) => settle(await decide(app, 'admit'), 'Place offered. The family has been told.'),
      decline: async (app, reason) => settle(await decide(app, 'decline', reason), 'The family has been told.'),
      enrol: async (apps) => {
        // One at a time, so a refusal says how many had already joined.
        let joined = 0;
        for (const app of apps) {
          const refused = await decide(app, 'enrol');
          if (refused) return settle(joined > 0 ? `${joined} of ${apps.length} confirmed. ${refused}` : refused, '');
          joined += 1;
        }
        return settle('', joined === 1 ? 'Enrolment confirmed.' : `${joined} enrolments confirmed.`);
      },
      openFile: (app, file) => {
        openPath(`/api/v1/schools/${school}/recruitment/applications/${app}/documents/${encodeURIComponent(file.key)}/`, file.name).catch((e: unknown) =>
          toast(e instanceof Error ? e.message : FAILED),
        );
      },
    };
  }, [client, school]);
}

function SchoolRecruitment({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useAdminPerson(school.id);
  const live = useActions(school.id);
  const { application } = useLocalSearchParams<{ application?: string }>();
  const page = useQuery({ queryKey: pageKey(school.id), queryFn: () => load(school.id) });
  if (page.data) {
    const a = { me, recruitment: { page: page.data } };
    const props = { a, live, application: Number(application) || undefined };
    return wide ? <RecruitmentDesk key={application} {...props} /> : <RecruitmentPhone key={application} {...props} />;
  }
  return (
    <RecruitmentFrame me={me} phone={!wide}>
      {page.isError ? (
        <>
          <ErrorText message="Could not load recruitment and transitions." />
          <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
        </>
      ) : (
        <Loading label="Loading recruitment and transitions" />
      )}
    </RecruitmentFrame>
  );
}

/** Real builds: the learners finding, applying to and joining the school the person runs admissions at. */
export function LiveRecruitment() {
  return (
    <AdmissionsSchool title={RECRUITMENT_TITLE} body="Your school’s leaders and registrar follow who wants to join it.">
      {(school) => <SchoolRecruitment key={school.id} school={school} />}
    </AdmissionsSchool>
  );
}
