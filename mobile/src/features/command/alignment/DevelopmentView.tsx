/**
 * Curriculum review's Development view (docs/curriculum-cbc.md, 7b; specification §58): the gaps the coverage matrix
 * finds in a class of the level, subject by subject, and the tasks that fill them. A gap a teacher can write opens a
 * sheet to assign it; one a teacher is working on opens its task. Exercises, activities and past-paper questions are
 * listed but written by Maple's admins. Its Books view plans each subject's learner's book and teacher's guide, a chapter
 * per topic (docs/curriculum-ncdc.md, N6a).
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Banner, Body, Button, Card, Chip, ChipRow, EmptyState, Loading, Row, Segmented } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Spacing } from '@/constants/theme';
import {
  gapDetail,
  openTasksFirst,
  STAGE_LABELS,
  stageTone,
  subjectGapLine,
  taskLine,
  taskTitle,
  type ContentGap,
  type ContentQueueSubject,
  type ContentTask,
} from '@/lib/curriculum/content';
import { useContentQueue, useContentTasks } from '@/lib/curriculum/content-queries';
import { coverageTone, KIND_LABELS, levelClasses, STATUS_LABELS } from '@/lib/curriculum/coverage';
import type { Programme } from '@/lib/curriculum/programme';

import { AssignTaskForm } from './AssignTaskForm';
import { BooksView } from './BooksView';
import { TaskSheet } from './TaskSheet';

type DevelopmentMode = 'gaps' | 'books';

const MODES: readonly { value: DevelopmentMode; label: string }[] = [
  { value: 'gaps', label: 'Gaps' },
  { value: 'books', label: 'Books' },
];

interface DevelopmentViewProps {
  programme: Programme | undefined;
  level: number;
}

export function DevelopmentView({ programme, level }: DevelopmentViewProps) {
  const classes = levelClasses(programme, level);
  const [chosen, setChosen] = useState<number | null>(null);
  const classId = chosen !== null && classes.some((c) => c.id === chosen) ? chosen : (classes[0]?.id ?? null);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [openTask, setOpenTask] = useState<number | null>(null);
  const [mode, setMode] = useState<DevelopmentMode>('gaps');
  const queue = useContentQueue(mode === 'gaps' ? classId : null);
  const tasks = useContentTasks(classId, classId !== null);

  if (classes.length === 0) {
    return <EmptyState icon="map" title="No classes in this level" body="A level needs its classes before its gaps can be found." />;
  }
  const data = queue.data?.class.id === classId ? queue.data : undefined;
  const subject = data?.subjects.find((s) => s.id === subjectId);
  const task = tasks.data?.find((t) => t.id === openTask);
  return (
    <View style={styles.stack}>
      <ChipRow>
        {classes.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            selected={c.id === classId}
            onPress={() => {
              setChosen(c.id);
              setSubjectId(null);
            }}
          />
        ))}
      </ChipRow>
      <Segmented label="Development view" options={MODES} value={mode} onChange={setMode} />
      {mode === 'books' && classId !== null ? <BooksView key={classId} classId={classId} onOpenTask={setOpenTask} /> : null}
      {mode === 'gaps' && queue.isError ? <Banner tone="danger" title="Could not load the gaps" body={queue.error.message} /> : null}
      {mode === 'gaps' && !data && queue.isFetching ? <Loading label="Finding the gaps" /> : null}
      {mode === 'gaps' && data && classId !== null && subject ? (
        <SubjectGaps classId={classId} className={data.class.name} subject={subject} tasks={tasks.data ?? []} onBack={() => setSubjectId(null)} onOpenTask={setOpenTask} />
      ) : null}
      {mode === 'gaps' && data && !subject ? (
        <>
          <Body muted>
            Gaps are found in {data.class.name}’s coverage against {data.curriculum.short_name}: a kind of resource missing, partly covered or needing
            an update on a topic, with the outcomes it leaves. A teacher Maple approved for the subject can be asked to fill one; what they send
            waits for Maple’s academic review before any learner sees it.
          </Body>
          <Card title={`${data.class.name} gaps`} subtitle="Open a subject for its gaps by topic" icon="clipboard">
            {data.subjects.map((s) => (
              <Row
                key={s.id}
                icon="book"
                title={s.name}
                detail={subjectGapLine(s)}
                badge={s.topics === 0 ? <Badge label="No topics yet" tone="neutral" /> : s.gaps.length ? undefined : <Badge label="Covered" tone="good" />}
                onPress={() => setSubjectId(s.id)}
                accessibilityHint="Opens the subject's gaps"
              />
            ))}
          </Card>
          <TaskList tasks={tasks.data ?? []} loading={tasks.isPending} error={tasks.error?.message} onOpen={setOpenTask} />
        </>
      ) : null}
      {task ? <TaskSheet task={task} onClose={() => setOpenTask(null)} /> : null}
    </View>
  );
}

interface SubjectGapsProps {
  classId: number;
  className: string;
  subject: ContentQueueSubject;
  tasks: ContentTask[];
  onBack: () => void;
  onOpenTask: (id: number) => void;
}

/** A subject's gaps, topic by topic, then its tasks. */
function SubjectGaps({ classId, className, subject, tasks, onBack, onOpenTask }: SubjectGapsProps) {
  const [assigning, setAssigning] = useState<ContentGap | null>(null);
  const topics = [...new Map(subject.gaps.map((g) => [g.topic_id, g.topic_name])).entries()];
  const press = (gap: ContentGap) => {
    if (gap.task) onOpenTask(gap.task.id);
    else if (gap.assignable) setAssigning(gap);
  };
  return (
    <View style={styles.stack}>
      <View style={styles.back}>
        <Button label="All Subjects" icon="chevronLeft" variant="tertiary" compact onPress={onBack} />
      </View>
      <Body muted>
        {subject.name} · {className}: {subjectGapLine(subject)}.
      </Body>
      {subject.topics === 0 ? (
        <EmptyState icon="map" title="No topics recorded yet" body={`Gaps in ${subject.name} can be found once its topics are recorded.`} />
      ) : topics.length === 0 ? (
        <EmptyState icon="check" title="No gaps" body={`Maple covers every applicable kind of resource for ${subject.name}.`} />
      ) : null}
      {topics.map(([id, name]) => (
        <Card key={id} title={name} icon="map">
          {subject.gaps
            .filter((g) => g.topic_id === id)
            .map((g) => (
              <Row
                key={g.kind}
                title={KIND_LABELS[g.kind]}
                detail={gapDetail(g)}
                badge={g.task ? <Badge label={STAGE_LABELS[g.task.stage]} tone={stageTone(g.task.stage)} /> : <Badge label={STATUS_LABELS[g.status]} tone={coverageTone(g.status)} />}
                onPress={g.task || g.assignable ? () => press(g) : undefined}
                accessibilityHint={g.task ? 'Opens the task' : g.assignable ? 'Assigns it to a teacher' : undefined}
              />
            ))}
        </Card>
      ))}
      <TaskList tasks={tasks.filter((t) => t.subject.id === subject.id)} loading={false} onOpen={onOpenTask} />
      {assigning ? (
        <Sheet visible title={`${KIND_LABELS[assigning.kind]} · ${assigning.topic_name}`} onClose={() => setAssigning(null)}>
          <AssignTaskForm classId={classId} subjectId={subject.id} subjectName={subject.name} gap={assigning} onDone={() => setAssigning(null)} />
        </Sheet>
      ) : null}
    </View>
  );
}

interface TaskListProps {
  tasks: ContentTask[];
  loading: boolean;
  error?: string;
  onOpen: (id: number) => void;
}

function TaskList({ tasks, loading, error, onOpen }: TaskListProps) {
  if (loading) return <Loading label="Loading the tasks" />;
  if (error) return <Banner tone="danger" title="Could not load the tasks" body={error} />;
  return (
    <Card title="Tasks" subtitle="Open ones first; each follows its item through Maple’s academic review" icon="list">
      {tasks.length === 0 ? <EmptyState icon="clipboard" title="No tasks yet" body="Assign a gap to a teacher and it shows here." /> : null}
      {openTasksFirst(tasks).map((t) => (
        <Row
          key={t.id}
          title={taskTitle(t)}
          detail={taskLine(t)}
          badge={<Badge label={STAGE_LABELS[t.stage]} tone={stageTone(t.stage)} />}
          onPress={() => onOpen(t.id)}
          accessibilityHint="Opens the task"
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  back: { alignItems: 'flex-start' },
});
