/**
 * Asking a teacher to fill a gap (docs/curriculum-cbc.md, 7b): one of the teachers Maple approved for the subject, the
 * outcomes the gap leaves uncovered (all of them to start with), a brief and an optional due date. The teacher is told,
 * and answers with a Maple-wide library item that waits for Maple's academic review like any other.
 */
import { useState } from 'react';

import { Body, Chip, ChipRow, ErrorText, Field, Loading, Section } from '@/components/ui';
import { SheetButton } from '@/components/ui/Sheet';
import { BOOK_LABELS, type BookKind } from '@/lib/curriculum/books';
import { MAX_BRIEF, levelsLabel, taskProblem, todayISO, type ContentGap, type ContentTaskKind } from '@/lib/curriculum/content';
import { useAssignTask, useQualifiedTeachers } from '@/lib/curriculum/content-queries';
import { KIND_LABELS } from '@/lib/curriculum/coverage';

interface AssignTaskFormProps {
  classId: number;
  subjectId: number;
  subjectName: string;
  gap: ContentGap;
  /** Set when the task asks a chapter of one of the subject's books (N6a). */
  book?: BookKind;
  /** The chapter plan the brief starts from. */
  starterBrief?: string;
  onDone: () => void;
}

export function AssignTaskForm({ classId, subjectId, subjectName, gap, book, starterBrief = '', onDone }: AssignTaskFormProps) {
  const teachers = useQualifiedTeachers(classId, subjectId);
  const assign = useAssignTask();
  const [teacher, setTeacher] = useState<number | null>(null);
  const [outcomes, setOutcomes] = useState<number[]>(gap.outcomes.map((o) => o.id));
  const [brief, setBrief] = useState(starterBrief);
  const [due, setDue] = useState('');
  const problem = taskProblem({ teacher, outcomes, brief, due, gapHasOutcomes: gap.outcomes.length > 0, today: todayISO() });
  const toggle = (id: number) => setOutcomes((now) => (now.includes(id) ? now.filter((o) => o !== id) : [...now, id]));
  const chosen = teachers.data?.find((t) => t.id === teacher);

  const save = () =>
    assign
      .mutateAsync({
        class_level_id: classId,
        subject_id: subjectId,
        topic_id: gap.topic_id,
        kind: gap.kind as ContentTaskKind,
        ...(book ? { book } : {}),
        outcome_ids: outcomes,
        brief: brief.trim(),
        ...(due.trim() ? { due_on: due.trim() } : {}),
        assignee_id: teacher ?? 0,
      })
      .then(onDone, () => undefined);

  return (
    <Section
      title="Assign to a Teacher"
      description={
        book
          ? `Ask a teacher Maple approved to teach ${subjectName} to write the ${BOOK_LABELS[book]} chapter on ${gap.topic_name}. What they send waits for Maple’s academic review before it joins the book.`
          : `Ask a teacher Maple approved to teach ${subjectName} for ${KIND_LABELS[gap.kind].toLowerCase()} on ${gap.topic_name}. What they send waits for Maple’s academic review; nothing is published to fill a gap without it.`
      }
    >
      {teachers.isPending ? <Loading label="Finding teachers" /> : null}
      <ErrorText message={teachers.error?.message} />
      {teachers.data?.length === 0 ? (
        <Body muted>No teacher Maple approved lists {subjectName} on their application yet, so nobody can be asked for this.</Body>
      ) : null}
      {teachers.data?.length ? (
        <ChipRow>
          {teachers.data.map((t) => (
            <Chip key={t.id} label={`${t.name}${t.open_tasks ? ` (${t.open_tasks} open)` : ''}`} selected={t.id === teacher} onPress={() => setTeacher(t.id)} />
          ))}
        </ChipRow>
      ) : null}
      {chosen ? <Body muted>Teaches {levelsLabel(chosen.levels)}.</Body> : null}
      {gap.outcomes.length ? (
        <>
          <Body>Outcomes to cover</Body>
          <ChipRow>
            {gap.outcomes.map((o) => (
              <Chip key={o.id} label={`${o.code ? `${o.code} ` : ''}${o.description}`} selected={outcomes.includes(o.id)} onPress={() => toggle(o.id)} />
            ))}
          </ChipRow>
        </>
      ) : null}
      <Field
        label="Brief"
        hint="What to write, for whom and anything to include, such as worked examples or local contexts."
        value={brief}
        onChangeText={setBrief}
        multiline
        maxLength={MAX_BRIEF}
      />
      <Field label="Due date (optional)" hint="YYYY-MM-DD" value={due} onChangeText={setDue} autoCorrect={false} placeholder="2026-12-20" />
      <ErrorText message={assign.error?.message} />
      <SheetButton label="Assign Task" primary disabled={problem !== null || assign.isPending} busyLabel="Assigning…" onPress={save} />
      {problem && teacher !== null ? <Body muted>{problem}</Body> : null}
    </Section>
  );
}
