/**
 * Marking's Exercises segment (docs/curriculum-cbc.md phase 5d): exercises mark themselves, so nothing waits here.
 * The teacher's exercises are listed with how learners are doing on each, those where a learner's latest checked try
 * shows a gap on the outcome first, each opening in Create Assignment.
 */
import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Badge, type BadgeTone, Banner, Button, Card, EmptyState, ErrorText, Loading, Row, useShell } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { DIFFICULTY_LABELS, exerciseUsage, type ExerciseRow } from './exercise-form';
import { ResultsButton } from '../results/ResultsButton';
import { exerciseKey } from '../results/results-place';
import { useStaffExercises } from './exercises-api';

const WRITE = '/teach/assignments/new?type=exercise';

const STATUS: Readonly<Record<ExerciseRow['status'], { label: string; tone: BadgeTone }>> = {
  draft: { label: 'Draft', tone: 'neutral' },
  published: { label: 'Published', tone: 'good' },
  archived: { label: 'Archived', tone: 'warning' },
};

export function ExerciseOverview() {
  const mine = useStaffExercises();
  const { wide } = useShell();
  const rows = [...(mine.data ?? [])].sort((a, b) => Number(b.gaps > 0) - Number(a.gaps > 0));
  const gaps = rows.reduce((n, r) => n + r.gaps, 0);
  const write = <Button label="Write an Exercise" icon="plus" compact onPress={() => router.push(WRITE as Href)} />;
  return (
    <>
      {gaps > 0 ? (
        <Banner
          tone="warning"
          title={gaps === 1 ? 'One learner has a gap on an outcome' : `${gaps} learners have a gap on an outcome`}
          body="Their latest checked try scored under half the marks. Exercises with a gap are listed first."
        />
      ) : null}
      {/* On a phone the button sits under the title, which would otherwise be squeezed beside it. */}
      <Card
        title="Your exercises"
        subtitle="Short practice on one learning outcome. Maple marks answers with one right answer; learners check written answers against your model answer."
        icon="edit"
        action={wide ? write : undefined}>
        {wide ? null : <View style={styles.start}>{write}</View>}
        {mine.isPending ? <Loading label="Loading your exercises" /> : null}
        <ErrorText message={mine.error?.message} />
        {mine.data && rows.length === 0 ? <EmptyState icon="edit" title="No exercises yet" body="Write one for a topic: its learning outcome, a difficulty and the questions." /> : null}
        {rows.map((e) => {
          const s = STATUS[e.status];
          const where = [e.class_name, e.subject_name, e.topic_name, DIFFICULTY_LABELS[e.difficulty]].join(' · ');
          const row = (
            <Row
              key={e.id}
              icon="edit"
              title={e.title}
              detail={`${where}\n${exerciseUsage(e)}`}
              badge={e.gaps > 0 && e.status !== 'draft' ? <Badge label={`${e.gaps} with a gap`} tone="warning" /> : <Badge label={s.label} tone={s.tone} />}
              onPress={() => router.push(`${WRITE}&exercise=${e.id}` as Href)}
            />
          );
          if (e.attempts === 0) return row;
          return (
            <View key={e.id}>
              {row}
              <View style={[styles.start, wide && styles.underWords]}>
                <ResultsButton tab="exercises" work={exerciseKey(e.id)} title={e.title} />
              </View>
            </View>
          );
        })}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  start: { alignItems: 'flex-start', marginBottom: Spacing.two },
  /** Past the row's icon, in line with its words. */
  underWords: { marginLeft: 48 },
});
