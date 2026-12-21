/** The Lessons page's sample, answering its dates and filters in the design build as the API does in real ones. */
import { useCallback, useState } from 'react';

import type { MockData } from '@/mock';
import { csv } from '@/lib/files/csv';
import { saveCsv } from '@/lib/files/save-csv';
import { toast } from '@/lib/toast';

import { attendeeRows, type LessonsInput, reportRows } from './lessons';
import { NO_FILTERS } from './LessonsTables';
import type { LessonsChoice, LessonsLive } from './LessonsViews';

type SampleLessons = MockData['schoolAdmin']['lessons'];

/** The sample's current day, week, month or term, with the list narrowed as asked. */
function shown(sample: SampleLessons, choice: LessonsChoice): LessonsInput {
  const { teacher, classId, state } = choice.filters;
  const page = sample.pages[choice.period];
  const lessons = page.lessons.filter((l) => (!teacher || l.teacher.id === teacher) && (!classId || l.class.id === classId) && (!state || l.state === state));
  const first = (choice.page - 1) * page.page_size;
  return { ...page, lessons: lessons.slice(first, first + page.page_size), count: lessons.length, page: choice.page };
}

export function useSampleLessons(sample: SampleLessons): { input: LessonsInput; live: LessonsLive } {
  const [choice, setChoice] = useState<LessonsChoice>({ period: 'month', back: 0, filters: NO_FILTERS, page: 1, open: 0 });
  const choose = useCallback((next: Partial<LessonsChoice>) => setChoice((was) => ({ ...was, ...next })), []);
  const input = shown(sample, choice);
  const save = () => {
    saveCsv('lessons.csv', csv(reportRows(sample.pages[choice.period].lessons))).catch(() => toast('Could not save the report.'));
  };
  const detail = { learners: attendeeRows(sample.learners), failed: false, retry: () => undefined };
  return { input, live: { choice, choose, maxBack: 0, detail, save, saving: false } };
}
