/**
 * School admin › Exam centre setup in real builds: the design (ExamCentreViews) on the school's own centre from the
 * Go API. Every change goes to the API and the page draws its answer; Maple does the verifying.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';

import { Button, EmptyState, ErrorText, Loading, useShell } from '@/components/ui';
import { downloadPath, openPath, pickFiles, postFile } from '@/features/learner/exams/apply/documentFiles';
import { fileProblem } from '@/features/learner/exams/apply/documentsStep';
import { AdmissionsSchool, attempt, FAILED, sayWhy, useAdminPerson } from '@/features/school/exams/live';
import { api } from '@/lib/api/client';
import type { SchoolRef } from '@/lib/roles';
import { toast } from '@/lib/toast';

import { type CentreDocument, visitTime } from './examCentre';
import { EXAM_CENTRE_TITLE, ExamCentreDesk, ExamCentreFrame, type ExamCentreLive, ExamCentrePhone } from './ExamCentreViews';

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
      upload: (d) => void send(d).catch(sayWhy),
      view: (d) => (d.file ? void openPath(`${files}${d.file.id}/file/`, d.file.name).catch(sayWhy) : undefined),
      download: (d) => (d.file ? void downloadPath(`${files}${d.file.id}/file/`, d.file.name).catch(sayWhy) : undefined),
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
  const person = useAdminPerson(school.id);
  const { page, live } = useExamCentre(school.id);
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
  return (
    <AdmissionsSchool title={EXAM_CENTRE_TITLE} body="Your school’s leaders and registrar keep its examination centre.">
      {(school) => <SchoolExamCentre key={school.id} school={school} />}
    </AdmissionsSchool>
  );
}
