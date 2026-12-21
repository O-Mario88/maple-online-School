/** School admin › Lessons in real builds: the page (LessonsViews) on the Go API, for the school's leaders. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { FAILED, useAdminPerson } from '@/features/school/exams/live';
import { api, API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useSchoolDelivery } from '@/lib/curriculum/delivery-queries';
import { csv } from '@/lib/files/csv';
import { saveCsv } from '@/lib/files/save-csv';
import { leaderSchools, type SchoolRef } from '@/lib/roles';
import { toast } from '@/lib/toast';

import { attendeeRows, type LessonInput, type LessonsInput, reportRows } from './lessons';
import { NO_FILTERS } from './LessonsTables';
import { LessonDates, LESSONS_TITLE, LessonsBody, type LessonsChoice, LessonsFrame, type LessonsLive, MAX_BACK } from './LessonsViews';

const PAGE_SIZE = 20;
const REPORT_PAGE = 500;
/** The page follows lessons as they start and end. */
const REFRESH_MS = 60_000;

/** A month shows how lessons are going even on a Monday morning. */
const START: LessonsChoice = { period: 'month', back: 0, filters: NO_FILTERS, page: 1, open: 0 };

async function loadLessons(school: number, choice: LessonsChoice, size: number): Promise<LessonsInput> {
  const { teacher, classId, state } = choice.filters;
  const { data, error } = await api.GET('/api/v1/schools/{school}/lessons/', {
    params: {
      path: { school },
      query: { period: choice.period, back: choice.back, page: choice.page, page_size: size, ...(teacher && { teacher }), ...(classId && { class: classId }), ...(state && { state }) },
    },
  });
  if (error || !data) throw new Error(error?.detail ?? FAILED);
  // Photographs come as paths on the API.
  return { ...data, teachers: data.teachers.map((t) => ({ ...t, photo_url: t.photo_url.startsWith('/') ? `${API_URL}${t.photo_url}` : t.photo_url })) };
}

/** Every lesson of the dates and filters shown, page after page. */
async function allLessons(school: number, choice: LessonsChoice, page = 1): Promise<LessonInput[]> {
  const { lessons, count } = await loadLessons(school, { ...choice, page }, REPORT_PAGE);
  return page * REPORT_PAGE >= count ? lessons : [...lessons, ...(await allLessons(school, choice, page + 1))];
}

function useDetail(school: number, lesson: number): LessonsLive['detail'] {
  const { data, isError, refetch } = useQuery({
    queryKey: ['school', school, 'lesson', lesson],
    enabled: lesson > 0,
    queryFn: async () => {
      const { data: found, error } = await api.GET('/api/v1/schools/{school}/lessons/{session}/', { params: { path: { school, session: lesson } } });
      if (error || !found) throw new Error(FAILED);
      return attendeeRows(found.learners);
    },
  });
  return { learners: data ?? null, failed: isError, retry: () => void refetch() };
}

function useReport(school: number, choice: LessonsChoice, page: LessonsInput | undefined) {
  const [saving, setSaving] = useState(false);
  const save = useCallback(async () => {
    if (!page) return;
    setSaving(true);
    try {
      await saveCsv(`lessons-${page.start}-to-${page.end}.csv`, csv(reportRows(await allLessons(school, choice))));
      toast('Lessons report saved.');
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : FAILED);
    } finally {
      setSaving(false);
    }
  }, [school, choice, page]);
  return { save: () => void save(), saving };
}

function SchoolLessons({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useAdminPerson(school.id);
  const [choice, setChoice] = useState(START);
  const choose = useCallback((next: Partial<LessonsChoice>) => setChoice((was) => ({ ...was, ...next })), []);
  const asked = { ...choice, open: 0 };
  const page = useQuery({ queryKey: ['school', school.id, 'lessons', asked], queryFn: () => loadLessons(school.id, asked, PAGE_SIZE), placeholderData: keepPreviousData, refetchInterval: REFRESH_MS });
  const delivery = useSchoolDelivery(school.id, true);
  const detail = useDetail(school.id, choice.open);
  const report = useReport(school.id, asked, page.data);
  if (page.data && !page.isError) {
    return <LessonsBody me={me} input={page.data} delivery={delivery.data} live={{ choice, choose, maxBack: MAX_BACK, detail, ...report }} phone={!wide} />;
  }
  return (
    <LessonsFrame me={me} phone={!wide}>
      <LessonDates choice={choice} dates="" choose={choose} room={wide ? 'wide' : 'phone'} />
      {page.isError ? (
        <>
          <ErrorText message={page.error.message} />
          <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
        </>
      ) : (
        <Loading label="Loading your school’s lessons" />
      )}
    </LessonsFrame>
  );
}

/** Real builds: the lessons of the school the person leads. */
export function LiveLessons() {
  const me = useMe();
  const school = me.data ? leaderSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={LESSONS_TITLE}>
        <EmptyState icon="play" title="For school leaders" body="Your school’s leaders follow how its lessons are going." />
      </Screen>
    );
  }
  return school ? <SchoolLessons key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}
