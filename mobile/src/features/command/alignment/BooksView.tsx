/**
 * Curriculum review › Development › Books (docs/curriculum-ncdc.md, N6a): each subject's learner's book and teacher's
 * guide for the class, a chapter per topic in planner order sized by its share of the periods. A chapter opens its plan
 * (competency, subtopics and outcomes) and, when nobody has started it, a sheet to ask a teacher for it; one being
 * written opens its task. A platform admin can change a book's length.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Banner, Body, Button, Card, Chip, ChipRow, EmptyState, ErrorText, Field, Loading, Row, Segmented } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Spacing } from '@/constants/theme';
import {
  BOOK_LABELS,
  bookLine,
  chapterBrief,
  chapterDetail,
  chapterGap,
  chapterTone,
  CHAPTER_STATUS_LABELS,
  pagesFromLabel,
  pagesProblem,
  type BookChapter,
  type BookKind,
  type BookPagesFrom,
  type BookPlan,
  type BookPlanSubject,
  type ChapterInBook,
  type ChapterStatus,
} from '@/lib/curriculum/books';
import { useBookPlan, useBookPlans, useSetBookPages } from '@/lib/curriculum/content-queries';

import { AssignTaskForm } from './AssignTaskForm';

const BOOK_OPTIONS: readonly { value: BookKind; label: string }[] = [
  { value: 'learners_book', label: BOOK_LABELS.learners_book },
  { value: 'teachers_guide', label: BOOK_LABELS.teachers_guide },
];

interface BooksViewProps {
  classId: number;
  onOpenTask: (id: number) => void;
}

export function BooksView({ classId, onOpenTask }: BooksViewProps) {
  const plans = useBookPlans(classId);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const data = plans.data?.class.id === classId ? plans.data : undefined;
  if (plans.isError) return <Banner tone="danger" title="Could not load the book plans" body={plans.error.message} />;
  if (!data) return <Loading label="Planning the books" />;
  const subject = data.subjects.find((s) => s.id === subjectId);
  if (subject) {
    return <SubjectBooks classId={classId} className={data.class.name} subjectId={subject.id} onBack={() => setSubjectId(null)} onOpenTask={onOpenTask} />;
  }
  return (
    <View style={styles.stack}>
      <Body muted>
        {data.rule === 'specification'
          ? `${data.class.name} books follow NCDC’s Textbook Specification: the learner’s book takes its printed length, and each chapter is a topic of ${data.curriculum.short_name} sized by its periods.`
          : `${data.class.name} books follow Maple’s own rule: a chapter per topic of ${data.curriculum.short_name}, sized by its periods, in a book of Maple’s default length until one is set.`}
      </Body>
      <Card title={`${data.class.name} books`} subtitle="Open a subject for its chapters" icon="book">
        {data.subjects.length === 0 ? <EmptyState icon="book" title="No subjects" body="The class takes no subjects yet." /> : null}
        {data.subjects.map((s) => (
          <Row
            key={s.id}
            icon="book"
            title={s.name}
            detail={subjectBooksLine(s)}
            badge={<SubjectBadge subject={s} />}
            onPress={() => setSubjectId(s.id)}
            accessibilityHint="Opens the subject's books"
          />
        ))}
      </Card>
    </View>
  );
}

function subjectBooksLine(subject: BookPlanSubject): string {
  return subject.books.map((b) => `${BOOK_LABELS[b.book]}: ${bookLine(b)}`).join(' · ');
}

function SubjectBadge({ subject }: { subject: BookPlanSubject }) {
  const chapters = subject.books.reduce((n, b) => n + b.chapters, 0);
  const approved = subject.books.reduce((n, b) => n + b.approved, 0);
  if (chapters === 0) return <Badge label="No topics" />;
  return <Badge label={`${approved}/${chapters} approved`} tone={approved === chapters ? 'good' : approved ? 'info' : 'neutral'} />;
}

interface SubjectBooksProps {
  classId: number;
  className: string;
  subjectId: number;
  onBack: () => void;
  onOpenTask: (id: number) => void;
}

/** A subject's two books: one at a time, its length and its chapters. */
function SubjectBooks({ classId, className, subjectId, onBack, onOpenTask }: SubjectBooksProps) {
  const plan = useBookPlan(classId, subjectId);
  const [book, setBook] = useState<BookKind>('learners_book');
  const [open, setOpen] = useState<number | null>(null);
  const [sizing, setSizing] = useState(false);
  const back = (
    <View style={styles.back}>
      <Button label="All Subjects" icon="chevronLeft" variant="tertiary" compact onPress={onBack} />
    </View>
  );
  if (plan.isError || !plan.data) {
    return (
      <View style={styles.stack}>
        {back}
        {plan.isError ? <Banner tone="danger" title="Could not load the book plan" body={plan.error.message} /> : <Loading label="Planning the chapters" />}
      </View>
    );
  }
  const data = plan.data;
  const extent = data.books.find((b) => b.book === book);
  const chapter = data.chapters.find((c) => c.topic.id === open);
  return (
    <View style={styles.stack}>
      {back}
      <Segmented label="Book" options={BOOK_OPTIONS} value={book} onChange={setBook} />
      <Card
        title={`${className} ${data.subject.name} ${BOOK_LABELS[book]}`}
        subtitle={extent ? `${extent.pages} pages · ${pagesFromLabel(extent.pages_from)} · ${data.chapters.length} chapters over ${data.periods} periods` : undefined}
        icon="book"
        action={extent ? <Button label="Set Length" icon="edit" variant="tertiary" compact onPress={() => setSizing(true)} /> : undefined}>
        {data.chapters.length === 0 ? <EmptyState icon="map" title="No topics yet" body={`${data.subject.name} has no topics in ${data.curriculum.short_name} for ${className}.`} /> : null}
        {data.chapters.map((c) => {
          const place = placeIn(c, book);
          return (
            <Row
              key={c.topic.id}
              title={`${c.number}. ${c.topic.name}`}
              detail={chapterDetail(c, place)}
              badge={<Badge label={CHAPTER_STATUS_LABELS[place.status]} tone={chapterTone(place.status)} />}
              onPress={() => setOpen(c.topic.id)}
              accessibilityHint="Opens the chapter's plan"
            />
          );
        })}
      </Card>
      {chapter ? (
        <ChapterSheet
          classId={classId}
          className={className}
          plan={data}
          chapter={chapter}
          place={placeIn(chapter, book)}
          onClose={() => setOpen(null)}
          onOpenTask={(id) => {
            setOpen(null);
            onOpenTask(id);
          }}
        />
      ) : null}
      {sizing && extent ? (
        <PagesSheet classId={classId} subjectId={subjectId} book={book} pages={extent.pages} from={extent.pages_from} onClose={() => setSizing(false)} />
      ) : null}
    </View>
  );
}

function placeIn(chapter: BookChapter, book: BookKind): ChapterInBook {
  return chapter.books.find((b) => b.book === book) ?? { book, pages: 0, status: 'not_started', items: [], task: null };
}

interface ChapterSheetProps {
  classId: number;
  className: string;
  plan: BookPlan;
  chapter: BookChapter;
  place: ChapterInBook;
  onClose: () => void;
  onOpenTask: (id: number) => void;
}

/** A chapter's plan in one book; one not started can be asked of a teacher. */
function ChapterSheet({ classId, className, plan, chapter, place, onClose, onOpenTask }: ChapterSheetProps) {
  const [assigning, setAssigning] = useState(false);
  const title = `Chapter ${chapter.number} · ${chapter.topic.name}`;
  const task = place.task;
  return (
    <Sheet visible title={title} onClose={onClose}>
      {assigning ? (
        <AssignTaskForm
          classId={classId}
          subjectId={plan.subject.id}
          subjectName={plan.subject.name}
          gap={chapterGap(chapter)}
          book={place.book}
          starterBrief={chapterBrief(className, plan.subject.name, chapter, place)}
          onDone={onClose}
        />
      ) : (
        <View style={styles.sheet}>
          <ChipRow>
            <Chip label={BOOK_LABELS[place.book]} selected />
            <Chip label={CHAPTER_STATUS_LABELS[place.status]} />
          </ChipRow>
          <Body muted>{chapterDetail(chapter, place)}</Body>
          {chapter.competency ? <Body>Competency: {chapter.competency}</Body> : null}
          {chapter.subtopics.length ? <Body>Subtopics: {chapter.subtopics.join('; ')}</Body> : null}
          {chapter.outcomes.length ? (
            <Card title="Learning outcomes" icon="check">
              {chapter.outcomes.map((o) => (
                <Row key={o.id} title={o.code ? `${o.code}. ${o.description}` : o.description} />
              ))}
            </Card>
          ) : null}
          {place.items.length ? (
            <Card title="In the library" icon="layers">
              {place.items.map((i) => {
                const status = i.status as ChapterStatus;
                return <Row key={i.id} title={i.title} badge={<Badge label={CHAPTER_STATUS_LABELS[status] ?? i.status} tone={chapterTone(status)} />} />;
              })}
            </Card>
          ) : null}
          {task ? <SheetButton label="Open Task" primary onPress={() => onOpenTask(task.id)} /> : null}
          {place.status === 'not_started' ? <SheetButton label="Assign Chapter" primary onPress={() => setAssigning(true)} /> : null}
        </View>
      )}
    </Sheet>
  );
}

interface PagesSheetProps {
  classId: number;
  subjectId: number;
  book: BookKind;
  pages: number;
  from: BookPagesFrom;
  onClose: () => void;
}

/** Setting a book's length; clearing the field goes back to the specification's or Maple's default. */
function PagesSheet({ classId, subjectId, book, pages, from, onClose }: PagesSheetProps) {
  const set = useSetBookPages(classId, subjectId);
  const [text, setText] = useState(from === 'set' ? String(pages) : '');
  const problem = pagesProblem(text);
  const save = () => set.mutateAsync({ book, pages: text.trim() ? Number(text.trim()) : 0 }).then(onClose, () => undefined);
  return (
    <Sheet visible title={`${BOOK_LABELS[book]} Length`} onClose={onClose}>
      <View style={styles.sheet}>
        <Body muted>
          Now {pages} pages ({pagesFromLabel(from).toLowerCase()}). Chapters share the pages by their topics’ periods. Leave the field empty to go back to
          the specification’s length, or Maple’s default of 160.
        </Body>
        <Field label="Pages" hint="16 to 800" value={text} onChangeText={setText} keyboardType="number-pad" placeholder={String(pages)} />
        <ErrorText message={problem ?? set.error?.message} />
        <SheetButton label="Save Length" primary disabled={problem !== null || set.isPending} busyLabel="Saving…" onPress={save} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  sheet: { gap: Spacing.three },
  back: { alignItems: 'flex-start' },
});
