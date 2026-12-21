/**
 * School admin › Physical verification in real builds: the design (ExamVisitsViews) on the school's appointments from
 * the Go API. Every check is saved as it is made, and the API alone decides when a candidate is verified or registered.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { downloadPath, openPath, pickFiles, postFile } from '@/features/learner/exams/apply/documentFiles';
import { fileProblem } from '@/features/learner/exams/apply/documentsStep';
import { ExamFrame } from '@/features/school/exams/ExamFrame';
import { AdmissionsSchool, attempt, FAILED, sayWhy, useAdminPerson } from '@/features/school/exams/live';
import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import type { LocalFile } from '@/lib/network/feedback-media';
import type { SchoolRef } from '@/lib/roles';
import { toast } from '@/lib/toast';

import type { ExamVisitsInput } from './examVisits';
import { EXAM_VISITS_LINE, EXAM_VISITS_TITLE, ExamVisitsDesk, type ExamVisitsLive, ExamVisitsPhone } from './ExamVisitsViews';

type Checks = paths['/api/v1/schools/{school}/exam-applications/{app}/visit/']['put']['requestBody']['content']['application/json'];
type Step = paths['/api/v1/schools/{school}/exam-applications/{app}/{action}/']['post'];
type Action = Step['parameters']['path']['action'];
type Decision = NonNullable<Step['requestBody']>['content']['application/json'];

const originalsSeen = (d: ExamVisitsInput | undefined, app: number): string[] => d?.appointments.find((v) => v.application.id === app)?.visit.originals.flatMap((o) => (o.seen ? [o.key] : [])) ?? [];

function useExamVisits(school: number) {
  const client = useQueryClient();
  const [day, setDay] = useState('');
  const [picked, pick] = useState<number | null>(null);
  const key = useMemo(() => ['school', school, 'exam-visits', day], [school, day]);
  const visits = useQuery({
    queryKey: key,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/exam-visits/', { params: { path: { school }, query: day ? { day } : {} } });
      if (error || !data) throw new Error(FAILED);
      return data;
    },
  });
  // The originals ticked while an earlier tick is still being saved: they are sent one after another, each with all of them.
  const ticking = useRef(new Map<number, { keys: string[]; left: number; saved: Promise<unknown> }>());
  const live = useMemo<ExamVisitsLive>(() => {
    // The application's own review page, and the centre's places, follow what is decided here.
    const reload = () => Promise.all(['exam-visits', 'exam-applications', 'exam-centre'].map((k) => client.invalidateQueries({ queryKey: ['school', school, k] })));
    const save = async (done: string, call: Parameters<typeof attempt>[0]) => {
      const refused = await attempt(call);
      if (refused) return refused;
      await reload();
      if (done) toast(done);
      return '';
    };
    const said = async (saved: Promise<string>) => {
      const refused = await saved;
      if (refused) toast(refused);
    };
    const check = (app: number, body: Checks, done = '') => save(done, () => api.PUT('/api/v1/schools/{school}/exam-applications/{app}/visit/', { params: { path: { school, app } }, body }));
    const decide = (done: string, app: number, action: Action, body: Decision = {}) =>
      save(done, () => api.POST('/api/v1/schools/{school}/exam-applications/{app}/{action}/', { params: { path: { school, app, action } }, body }));
    const address = (app: number) => `/api/v1/schools/${school}/exam-applications/${app}`;
    const send = async (app: number, file: LocalFile) => {
      const problem = fileProblem(file);
      if (problem) throw new Error(problem);
      await postFile(`${address(app)}/evidence/`, {}, file);
      await reload();
      toast('Evidence added. Open it and check it next.');
    };
    const browse = async (app: number) => {
      const [file] = await pickFiles(false);
      if (file) await send(app, file);
    };
    return {
      day: (d) => {
        pick(null);
        setDay(d);
      },
      picked,
      pick,
      checkIn: (app, here) => said(check(app, { checked_in: here })),
      original: (app, name, seen) => {
        const held = ticking.current.get(app);
        const others = (held?.keys ?? originalsSeen(client.getQueryData<ExamVisitsInput>(key), app)).filter((k) => k !== name);
        const keys = seen ? [...others, name] : others;
        const saved = Promise.resolve(held?.saved)
          .then(() => said(check(app, { originals: keys })))
          .finally(() => {
            const now = ticking.current.get(app);
            if (now && now.left > 1) ticking.current.set(app, { ...now, left: now.left - 1 });
            else ticking.current.delete(app);
          });
        ticking.current.set(app, { keys, left: (held?.left ?? 0) + 1, saved });
        return saved;
      },
      identity: (app, matched) => said(check(app, { identity_matched: matched })),
      sign: (app, f) => check(app, { signature: f }, 'Signature saved.'),
      verify: (app) => said(decide('Marked verified. The candidate has been told it is not registration yet.', app, 'verified')),
      missed: (app) => decide('Recorded. The candidate can book another time.', app, 'missed'),
      open: (app, f) => void openPath(`${address(app)}/documents/${f.id}/file/`, f.name).catch(sayWhy),
      slip: (app, reference) => downloadPath(`${address(app)}/visit/slip/`, `${reference}-verification-slip.pdf`).catch(sayWhy),
      browse: (app) => void browse(app).catch(sayWhy),
      upload: (app, f) => void send(app, f).catch(sayWhy),
      evidence: (app, doc, d) =>
        save(d.status === 'accepted' ? 'Evidence verified.' : 'Evidence turned down. Add the right file.', () =>
          api.POST('/api/v1/schools/{school}/exam-applications/{app}/documents/{doc}/review/', { params: { path: { school, app, doc } }, body: d }),
        ),
      confirm: (app, f) =>
        decide('Official registration recorded. The candidate has been told.', app, 'confirm', {
          evidence_kind: f.kind,
          evidence_ref: f.ref,
          evidence_on: f.on,
          registration_centre: f.registration,
          sitting_centre: f.sitting,
        }),
      sent: (app) => said(decide('Recorded as sent to the board.', app, 'official_pending')),
      refused: (app, reason) => decide('Application closed. The candidate has been told.', app, 'unsuccessful', { note: reason }),
      addTimes: (t) =>
        save(`${t.visits} visit time${t.visits === 1 ? '' : 's'} added.`, () =>
          api.POST('/api/v1/schools/{school}/exam-centre/slots/', {
            params: { path: { school } },
            body: { starts_at: t.startsAt, ends_at: t.endsAt, minutes: t.minutes, places: t.places, location: t.location, office: t.office },
          }),
        ),
    };
  }, [client, key, school, picked]);
  return { visits, live };
}

function SchoolExamVisits({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const person = useAdminPerson(school.id);
  const { visits, live } = useExamVisits(school.id);
  if (visits.data) {
    const a = { me: person, examVisits: { day: visits.data } };
    return wide ? <ExamVisitsDesk a={a} live={live} /> : <ExamVisitsPhone a={a} live={live} />;
  }
  return (
    <ExamFrame me={person} phone={!wide} here={EXAM_VISITS_TITLE} subtitle={EXAM_VISITS_LINE}>
      {visits.isError ? (
        <>
          <ErrorText message="Could not load the appointments." />
          <Button label="Try again" icon="sync" variant="secondary" onPress={() => void visits.refetch()} />
        </>
      ) : (
        <Loading label="Loading the appointments" />
      )}
    </ExamFrame>
  );
}

/** Real builds: the visits at the examination centre the person runs admissions at. */
export function LiveExamVisits() {
  return (
    <AdmissionsSchool title={EXAM_VISITS_TITLE} body="Your school’s leaders and registrar check candidates in at its examination centre.">
      {(school) => <SchoolExamVisits key={school.id} school={school} />}
    </AdmissionsSchool>
  );
}
