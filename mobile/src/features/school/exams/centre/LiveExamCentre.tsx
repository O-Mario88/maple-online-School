/**
 * School admin › Exam centre setup in real builds: the design (ExamCentreViews) on the school's own centre from the
 * Go API. Every change goes to the API and the page draws its answer; Maple does the verifying.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { downloadPath, openPath, pickFiles, postFile } from '@/features/learner/exams/apply/documentFiles';
import { fileProblem } from '@/features/learner/exams/apply/documentsStep';
import { api } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { admissionsSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { toast } from '@/lib/toast';

import { type CentreDocument, visitTime } from './examCentre';
import { EXAM_CENTRE_TITLE, ExamCentreDesk, ExamCentreFrame, type ExamCentreLive, ExamCentrePhone } from './ExamCentreViews';

const FAILED = 'That didn’t go through. Please try again.';
const NOBODY = { name: '', role: '', initial: '', notifications: 0 };

/** Runs a call to the API: nothing when it went through, or the API's own reason. */
async function attempt(call: () => Promise<{ error?: unknown; response: Response }>): Promise<string> {
  try {
    const { error, response } = await call();
    return response.ok ? '' : ((error as { detail?: string } | undefined)?.detail ?? FAILED);
  } catch {
    return FAILED;
  }
}

const reason = (e: unknown) => toast(e instanceof Error && e.message ? e.message : FAILED);

function useExamCentre(school: number) {
  const client = useQueryClient();
  const [pick, setPick] = useState<{ exam?: string; year?: number }>({});
  const page = useQuery({
    queryKey: ['school', school, 'exam-centre', pick],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/exam-centre/setup/', { params: { path: { school }, query: pick } });
      if (error || !data) throw new Error(FAILED);
      return data;
    },
  });
  const { data } = page;
  const live = useMemo<ExamCentreLive | null>(() => {
    if (!data) return null;
    const sitting = { exam: data.exam, year: data.year };
    const path = { school };
    const files = `/api/v1/schools/${school}/exam-centre/documents/`;
    const reload = () => client.invalidateQueries({ queryKey: ['school', school, 'exam-centre'] });
    const save = async (done: string, call: Parameters<typeof attempt>[0]) => {
      const refused = await attempt(call);
      if (!refused) {
        await reload();
        toast(done);
      }
      return refused;
    };
    const send = async (d: CentreDocument) => {
      const [file] = await pickFiles(false);
      if (!file) return;
      const problem = fileProblem(file);
      if (problem) throw new Error(problem);
      await postFile(files, { exam: sitting.exam, year: String(sitting.year), doc_key: d.key }, file);
      await reload();
      toast(`${d.label} sent. Maple checks it next.`);
    };
    return {
      choose: (exam, year) => setPick({ exam, ...(year ? { year } : {}) }),
      saveOffer: (v) =>
        save('Capacity and terms saved.', () =>
          api.PUT('/api/v1/schools/{school}/exam-centre/offers/', {
            params: { path },
            body: { ...sitting, rooms: v.rooms, room_capacity: v.roomCapacity, centre_charge_ugx: v.charge, register_by: v.registerBy, practical_subjects: data.offer?.practical_subjects ?? [] },
          }),
        ),
      saveVenue: (venue, { places, kind, ...details }) =>
        save(venue ? 'Sitting centre saved.' : 'Sitting centre added. Maple verifies it next.', () =>
          venue
            ? api.PUT('/api/v1/schools/{school}/exam-centre/venues/{venue}/', { params: { path: { school, venue: venue.id } }, body: { ...sitting, places, ...(venue.verified ? {} : details) } })
            : api.POST('/api/v1/schools/{school}/exam-centre/venues/', { params: { path }, body: { ...sitting, places, kind, ...details } }),
        ),
      saveVisit: (visit, v) =>
        save('Date proposed.', () =>
          api.PUT('/api/v1/schools/{school}/exam-centre/visits/', { params: { path }, body: { ...sitting, kind: visit.kind, starts_at: visitTime(v.day, v.time), ...(visit.venue === null ? {} : { venue: visit.venue }) } }),
        ),
      upload: (d) => void send(d).catch(reason),
      view: (d) => (d.file ? void openPath(`${files}${d.file.id}/file/`, d.file.name).catch(reason) : undefined),
      download: (d) => (d.file ? void downloadPath(`${files}${d.file.id}/file/`, d.file.name).catch(reason) : undefined),
      submit: async () => {
        const refused = await save('Sent to Maple for verification.', () => api.POST('/api/v1/schools/{school}/exam-centre/submissions/', { params: { path }, body: sitting }));
        if (refused) toast(refused);
      },
    };
  }, [data, school, client]);
  return { page, live };
}

function SchoolExamCentre({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const { page, live } = useExamCentre(school.id);
  const person = me.data ? { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined } : NOBODY;
  if (page.data?.centre && live) {
    const a = { me: person, examCentre: page.data };
    return wide ? <ExamCentreDesk a={a} live={live} /> : <ExamCentrePhone a={a} live={live} />;
  }
  return (
    <ExamCentreFrame me={person} phone={!wide}>
      {page.data ? (
        <>
          <EmptyState icon="school" title="Not an exam centre yet" body="Name the examinations your school is a centre for on your School Profile. Maple verifies it, then you set it up here." />
          <Button label="Open School Profile" onPress={() => router.push('/admin/school-profile' as Href)} />
        </>
      ) : page.isError ? (
        <>
          <ErrorText message="Could not load your exam centre." />
          <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
        </>
      ) : (
        <Loading label="Loading your exam centre" />
      )}
    </ExamCentreFrame>
  );
}

/** Real builds: the exam centre of the school the person runs admissions at. */
export function LiveExamCentre() {
  const me = useMe();
  const school = me.data ? admissionsSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={EXAM_CENTRE_TITLE}>
        <EmptyState icon="people" title="For school leaders and registrars" body="Your school’s leaders and registrar keep its examination centre." />
      </Screen>
    );
  }
  return school ? <SchoolExamCentre key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}
