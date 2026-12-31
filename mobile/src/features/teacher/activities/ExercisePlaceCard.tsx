/**
 * Where an exercise goes: after a lesson, where the lesson page shows it once the video is over, or at the end of its
 * sub-topic. Each place says when it still has no exercise, so a teacher sees what is left to write.
 */
import { StyleSheet, View } from 'react-native';

import { Body, Card, ErrorText, Loading, Segmented } from '@/components/ui';
import { Space } from '@/constants/maple';
import { SelectBox } from '@/features/teacher/marking/marking-parts';

import { type ExerciseForm, type ExercisePlaces, type ExerciseSpot, lessonChoices, placedLesson, placesLine } from './exercise-form';
import { useExercisePlaces } from './exercises-api';

interface Props {
  form: ExerciseForm;
  /** The school it is for, where the teacher works in several. */
  school: number | null;
  /** The lesson a saved exercise follows, named even where this teacher's list doesn't have it. */
  savedLesson: { id: number; title: string } | null;
  set: (patch: Partial<ExerciseForm>) => void;
}

const SPOTS: readonly { value: ExerciseSpot; label: string }[] = [
  { value: 'lesson', label: 'After a lesson' },
  { value: 'topic', label: 'After a sub-topic' },
];

export function ExercisePlaceCard({ form, school, savedLesson, set }: Props) {
  const places = useExercisePlaces(form.classLevel, form.subject);
  const chosen = form.classLevel !== null && form.subject !== null;
  return (
    <Card title="Where it goes" icon="layers" subtitle="It is on the learners’ Exercises page either way.">
      <Segmented<ExerciseSpot> label="Where it goes" options={SPOTS} value={form.spot} onChange={(spot) => set({ spot, ...(spot === 'topic' ? { lesson: null } : {}) })} />
      {!chosen ? <Body muted>Choose the class and subject to see its lessons and sub-topics.</Body> : null}
      {chosen && places.isPending ? <Loading label="Loading the lessons and sub-topics" /> : null}
      <ErrorText message={places.error?.message} />
      {places.data ? (
        <View style={styles.stack}>
          <Body muted>{placesLine(places.data, school)}</Body>
          {form.spot === 'lesson' ? <LessonPick form={form} places={places.data} school={school} savedLesson={savedLesson} set={set} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

function LessonPick({ form, places, school, savedLesson, set }: Props & { places: ExercisePlaces }) {
  const options = lessonChoices(places, school, savedLesson);
  if (options.length === 0) return <Body muted>You have no lessons in this class and subject yet. Place the exercise after a sub-topic for now.</Body>;
  return <SelectBox showLabel label="Lesson it follows" icon="play" value={form.lesson === null ? '' : String(form.lesson)} options={options} onChange={(id) => set(placedLesson(form, places, Number(id)))} />;
}

const styles = StyleSheet.create({ stack: { gap: Space.sm } });
