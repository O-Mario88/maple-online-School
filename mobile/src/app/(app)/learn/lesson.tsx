import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { Button, EmptyState, ErrorText, Loading, Screen } from '@/components/ui';
import { useLessonPage } from '@/features/learner/lesson/lesson-api';
import { LessonBody } from '@/features/learner/lesson/LessonViews';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { mockData } from '@/lib/mock';
import { sampleLessonPage } from '@/mock/learner-lesson';

/** The lesson id in the link, if it is one. */
function lessonId(id: string | string[] | undefined): number | null {
  const n = typeof id === 'string' ? Number(id) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** A real build: the class lesson, its recording or live class, from the API. */
function LiveLessonPage({ id }: { id: number | null }) {
  const state = useLessonPage(id);
  if (state.status === 'loading') return <Loading label="Loading lesson" />;
  if (state.status === 'ready') {
    return (
      <Screen back title="Lesson">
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
        <EmptyState icon="book" title="Lesson not found" body="Choose a lesson from your classes or lessons list." />
      )}
    </Screen>
  );
}

/** The lesson player with its chapters, transcript and a quick check, where the lesson has them. */
export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveLessonPage id={lessonId(id)} />;
  return (
    <PreviewScreen back title="Lesson" width="narrow">
      {(m) => <LessonBody page={sampleLessonPage(m.learner, typeof id === 'string' ? id : undefined)} />}
    </PreviewScreen>
  );
}
