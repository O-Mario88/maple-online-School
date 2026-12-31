import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { Button, EmptyState, ErrorText, Loading, Screen } from '@/components/ui';
import { useClassPanels } from '@/features/learner/lesson/ClassQuestions';
import { useLessonPage } from '@/features/learner/lesson/lesson-api';
import { type LessonPage, secondsNamed } from '@/features/learner/lesson/lesson-data';
import { useTeacherLessonPage } from '@/features/learner/lesson/teacher-lesson-api';
import { LessonBody } from '@/features/learner/lesson/LessonViews';
import { useCountOpened, useRecheckPlan } from '@/lib/access/access-context';
import { DESIGN_DATA, mockData } from '@/lib/mock';

/** The lesson id in the link, if it is one. */
function lessonId(id: string | string[] | undefined): number | null {
  const n = typeof id === 'string' ? Number(id) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** The lesson with what its live class is asked. */
function ClassLesson({ page, id }: { page: LessonPage; id: number }) {
  const asked = useClassPanels(id, page.play.kind === 'live' ? page.play.start : null);
  return <LessonBody page={page} asked={asked} />;
}

/** A real build: the class lesson, its recording or live class, from the API. */
function LiveLessonPage({ id, startAt }: { id: number | null; startAt?: number }) {
  const state = useLessonPage(id, startAt);
  // Only a lesson with something to watch: a live class is counted by the week as it is joined, and one with no video yet uses nothing.
  const watches = state.status === 'ready' && state.page.play.kind !== 'live' && state.page.play.kind !== 'none';
  useCountOpened('/learn/lesson', watches ? state.id : null);
  useRecheckPlan(state.status === 'plan');
  if (state.status === 'loading') return <Loading label="Loading lesson" />;
  if (state.status === 'ready') {
    return (
      <Screen width="wide">
        <ClassLesson page={state.page} id={state.id} />
      </Screen>
    );
  }
  return (
    <Screen back title="Lesson">
      {state.status === 'failed' ? (
        <>
          <ErrorText message="Could not load the lesson." />
          <Button label="Try again" variant="secondary" onPress={state.retry} />
        </>
      ) : state.status === 'plan' ? (
        <EmptyState icon="book" title="This lesson isn’t open to you" body={state.why} />
      ) : (
        <EmptyState icon="book" title="Lesson not found" body="Choose a lesson from your classes or lessons list." />
      )}
    </Screen>
  );
}

/** A real build: a lesson of a course a teacher published. */
function LiveTeacherLesson({ id, startAt }: { id: number; startAt?: number }) {
  const state = useTeacherLessonPage(id, startAt);
  useCountOpened('/learn/lesson', state.status === 'ready' && state.page.play.kind !== 'none' ? id : null);
  useRecheckPlan(state.status === 'closed' && state.plan);
  if (state.status === 'loading') return <Loading label="Loading lesson" />;
  if (state.status === 'ready') {
    return (
      <Screen width="wide">
        <LessonBody page={state.page} />
      </Screen>
    );
  }
  return (
    <Screen back title="Lesson">
      {state.status === 'failed' ? (
        <>
          <ErrorText message="Could not load the lesson." />
          <Button label="Try again" variant="secondary" onPress={state.retry} />
        </>
      ) : (
        <EmptyState icon="book" title="This lesson isn’t open to you" body={state.why} />
      )}
    </Screen>
  );
}

/** The lesson: its video, details and next lesson, with chapters, notes, progress and a quick check where it has them. */
export default function LessonScreen() {
  const { id, t, course } = useLocalSearchParams<{ id: string; t?: string; course?: string }>();
  const mock = useMemo(() => mockData(), []);
  const lesson = lessonId(id);
  if ((!DESIGN_DATA || !mock) && lessonId(course) !== null && lesson !== null) return <LiveTeacherLesson key={lesson} id={lesson} startAt={secondsNamed(t)} />;
  if (!DESIGN_DATA || !mock) return <LiveLessonPage key={lesson ?? ''} id={lesson} startAt={secondsNamed(t)} />;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- design sample only; stripped from live builds
  const { sampleLessonPage } = require('@/mock/learner-lesson') as typeof import('@/mock/learner-lesson');
  return (
    <Screen width="wide">
      <LessonBody page={sampleLessonPage(mock.learner, typeof id === 'string' ? id : undefined)} />
    </Screen>
  );
}
