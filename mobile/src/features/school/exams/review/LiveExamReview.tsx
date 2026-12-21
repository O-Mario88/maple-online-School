/**
 * School admin › Application review in real builds: the design (ExamReviewViews) on the applications sent to the
 * school, from the Go API. Every decision goes to the API, which tells the candidate, and the page draws its answer.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { openPath } from '@/features/learner/exams/apply/documentFiles';
import { visitTime } from '@/features/school/exams/centre/examCentre';
import { ExamFrame } from '@/features/school/exams/ExamFrame';
import { AdmissionsSchool, attempt, FAILED, sayWhy, useAdminPerson } from '@/features/school/exams/live';
import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import type { SchoolRef } from '@/lib/roles';
import { toast } from '@/lib/toast';

import type { ReviewApplication, ReviewDocument } from './examReview';
import { EXAM_REVIEW_TITLE, ExamReviewDesk, type ExamReviewLive, ExamReviewPhone, FIRST_FILTERS } from './ExamReviewViews';
import type { ReviewFilters } from './ReviewQueueCard';

type Step = paths['/api/v1/schools/{school}/exam-applications/{app}/{action}/']['post'];
type Action = Step['parameters']['path']['action'];
type Decision = NonNullable<Step['requestBody']>['content']['application/json'];

/** The hour a correction is due by, on its day. */
const DUE_HOUR = '17:00';

/** The application a notice opened, "?application=27042". */
function linkedId(v: string | string[] | undefined): number | null {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function useExamReview(school: number) {
  const client = useQueryClient();
  const linked = linkedId(useLocalSearchParams<{ application?: string }>().application);
  const [filters, setFilters] = useState<ReviewFilters>(FIRST_FILTERS);
  // A notice pressed while the page is open brings its own application.
  const [opened, setOpened] = useState<{ link: number | null; id: number | null }>({ link: linked, id: linked });
  const picked = opened.link === linked ? opened.id : linked;
  const key = useMemo(() => ['school', school, 'exam-applications'], [school]);
  const queue = useQuery({
    queryKey: [...key, 'queue', filters],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/exam-applications/', { params: { path: { school }, query: filters } });
      if (error || !data) throw new Error(FAILED);
      return data;
    },
  });
  const listed = queue.data?.results.some((r) => r.id === picked) ?? false;
  const other = useQuery({
    queryKey: [...key, 'one', picked],
    enabled: picked !== null && !!queue.data && !listed,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/exam-applications/{app}/', { params: { path: { school, app: picked ?? 0 } } });
      if (error || !data) throw new Error('That application isn’t among the ones sent to your school.');
      return data;
    },
  });
  const live = useMemo<ExamReviewLive>(() => {
    const reload = () => client.invalidateQueries({ queryKey: key });
    const pick = (id: number | null) => setOpened({ link: linked, id });
    const decide = (app: number, action: Action, body: Decision) =>
      attempt(() => api.POST('/api/v1/schools/{school}/exam-applications/{app}/{action}/', { params: { path: { school, app, action } }, body }));
    const save = async (done: string, app: number, action: Action, body: Decision) => {
      const refused = await decide(app, action, body);
      if (refused) return refused;
      // The candidate stays open after leaving the list, to show what was decided.
      pick(app);
      await reload();
      toast(done);
      return '';
    };
    const view = async (app: ReviewApplication, d: ReviewDocument) => {
      if (!d.file) return;
      await openPath(`/api/v1/schools/${school}/exam-applications/${app.id}/documents/${d.file.id}/file/`, d.file.name);
      if (app.status !== 'submitted') return;
      // Reading what the candidate sent is what starts the review they are told of.
      if (!(await decide(app.id, 'review', {}))) await reload();
    };
    return {
      filters,
      filter: (f) => {
        pick(null);
        setFilters((now) => ({ ...now, page: 1, ...f }));
      },
      refresh: async () => {
        await reload();
      },
      picked,
      pick,
      other: other.data ?? null,
      view: (app, d) => void view(app, d).catch(sayWhy),
      correct: (app, c) => save('Sent back for correction. The candidate has been told.', app, 'return', { note: c.note, documents: c.documents, ...(c.due ? { correction_due: visitTime(c.due, DUE_HOUR) } : {}) }),
      decline: (app, reason) => save('Application declined. The candidate has been told.', app, 'reject', { note: reason }),
      invite: (app, { to }) => save(to === 'accept' ? 'Invited. The candidate can book a visit now.' : 'Put on the waiting list.', app, to, {}),
    };
  }, [client, key, school, filters, linked, picked, other.data]);
  return { queue, live, missing: picked !== null && !listed && other.isError };
}

function SchoolExamReview({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const person = useAdminPerson(school.id);
  const { queue, live, missing } = useExamReview(school.id);
  if (queue.data && !missing) {
    const a = { me: person, examReview: { queue: queue.data } };
    return wide ? <ExamReviewDesk a={a} live={live} /> : <ExamReviewPhone a={a} live={live} />;
  }
  return (
    <ExamFrame me={person} phone={!wide} here={EXAM_REVIEW_TITLE} subtitle="Review and verify the applications sent to your examination centre.">
      {missing ? (
        <>
          <ErrorText message="That application isn’t among the ones sent to your school." />
          <Button label="Open the queue" variant="secondary" onPress={() => live.pick(null)} />
        </>
      ) : queue.isError ? (
        <>
          <ErrorText message="Could not load the applications." />
          <Button label="Try again" icon="sync" variant="secondary" onPress={() => void queue.refetch()} />
        </>
      ) : (
        <Loading label="Loading the applications" />
      )}
    </ExamFrame>
  );
}

/** Real builds: the applications sent to the school the person runs admissions at. */
export function LiveExamReview() {
  return (
    <AdmissionsSchool title={EXAM_REVIEW_TITLE} body="Your school’s leaders and registrar review the applications sent to its examination centre.">
      {(school) => <SchoolExamReview key={school.id} school={school} />}
    </AdmissionsSchool>
  );
}
