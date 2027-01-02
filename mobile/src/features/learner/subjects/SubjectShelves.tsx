/**
 * What each tab of a subject shows. Books, notes and worksheets are the main library's items for the
 * subject and class, opened in its reader; past papers are the past papers page's own papers of the class's
 * exam in the subject, opened in its exam simulator; videos are the class's recorded lessons (the lesson
 * player) and the library's videos, with the Video Lessons page a tap away; and the Topic Explorer lists the
 * curriculum's topics with what is on each, each opening its topic workspace; Exercises lists the subject's exercises
 * by topic, each opening where it is listed to be practised; Activities of Integration lists the
 * subject's activities, each opening where it is listed to be read, done and handed in; Project Work lists the
 * subject's projects, each opening where it is listed to be planned, carried out and reported on.
 */
import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, ErrorText, Grid, Loading, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { curriculumAlignmentLabel, parseBuilderConfig } from '@/features/teacher/assignments/assignment-builder-data';
import { SCHOOL_CHOICE_LABEL } from '@/lib/curriculum/topic-choice';
import { dueLabel } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';
import { useAssignments } from '@/lib/learning/queries';
import { mockData } from '@/lib/mock';

import { isDigitalBook, onTopic, plural, type PracticePaper, shelfOf, type ShelfKey, strandGroups, type SubjectPage, type SubjectResource, type TopicStatus, topicStatus } from './subject-library';
import { subjectSlug } from './subject-nav';
import { ActivityWorkspace } from './ActivityWorkspace';
import { firstTryNote } from './exercise';
import { ExerciseWorkspace } from './ExerciseWorkspace';
import { ProjectWorkspace } from './ProjectWorkspace';
import { ActivityRow, BookCard, ExerciseRow, FileTile, Heading, LessonRow, PaperRow, ProjectRow, ResourceRow, RowList } from './SubjectParts';
import { openResource, useSatPapers } from './subjects-api';
import { TopicWorkspace } from './TopicWorkspace';

export interface PapersState {
  papers: readonly PracticePaper[];
  pending: boolean;
  error: string | null;
}

interface ShelfProps {
  shelf: ShelfKey;
  page: SubjectPage;
  papers: PapersState;
  progress: ReadonlyMap<string, number>;
  topic: number | null;
  /** The exercise open in the address, when it is one of the subject's. */
  exercise: number | null;
  /** The Activity of Integration open in the address, when it is one of the subject's. */
  activity: number | null;
  /** The project open in the address, when it is one of the subject's. */
  project: number | null;
  /** The practical open in the address, when it is one of the subject's. */
  practical: number | null;
  /** The learner's curriculum, named on each digital book. */
  curriculum: string;
}

export function Shelf({ shelf, page, papers, progress, topic, exercise, activity, project, practical, curriculum }: ShelfProps) {
  const on = (key: ShelfKey) => page.resources.filter((r) => shelfOf(r.content_type) === key);
  switch (shelf) {
    case 'books':
      return <Books items={on('books')} progress={progress} curriculum={curriculum} />;
    case 'papers':
      return <Papers page={page} state={papers} />;
    case 'videos':
      return <Videos page={page} videos={on('videos')} progress={progress} />;
    case 'notes':
      return <Items title="Notes" icon="notes" items={on('notes')} progress={progress} empty="No notes for this subject yet." />;
    case 'worksheets':
      return <WorksheetsAndAssignments page={page} items={on('worksheets')} progress={progress} />;
    case 'topics':
      return <TopicExplorer page={page} topic={topic} exercise={exercise} progress={progress} />;
    case 'exercises':
      return <Exercises page={page} exercise={exercise} />;
    case 'activities':
      return <Activities page={page} activity={activity} />;
    case 'practicals':
      return <Practicals page={page} practical={practical} />;
    case 'projects':
      return <Projects page={page} project={project} />;
  }
}

function Projects({ page, project }: { page: SubjectPage; project: number | null }) {
  if (project !== null) return <ProjectWorkspace subjectKey={page.subject.key} project={project} />;
  return (
    <View style={st.stack}>
      <Heading icon="target" title={`Project Work (${page.projects.length})`} />
      <Type role="bodySecondary">Extended investigations you plan, carry out in milestones and report on, on your own or in a group. Your teacher approves your plan, follows each milestone and assesses your own part against the rubric.</Type>
      <RowList>
        {page.projects.map((p) => (
          <ProjectRow key={p.id} project={p} />
        ))}
      </RowList>
    </View>
  );
}

function Exercises({ page, exercise }: { page: SubjectPage; exercise: number | null }) {
  if (exercise !== null) return <ExerciseWorkspace subjectKey={page.subject.key} exercise={exercise} />;
  return (
    <View style={st.stack}>
      <Heading icon="edit" title={`Exercises (${page.exercises.length})`} />
      <Type role="bodySecondary">Short practice on one learning outcome at a time. Maple marks your answers as soon as you check your work, and shows what was expected and why. {firstTryNote(page.subject.key)}</Type>
      <RowList>
        {page.exercises.map((e) => (
          <ExerciseRow key={e.id} exercise={e} />
        ))}
      </RowList>
    </View>
  );
}

function Practicals({ page, practical }: { page: SubjectPage; practical: number | null }) {
  if (practical !== null) return <ActivityWorkspace subjectKey={page.subject.key} activity={practical} practical />;
  return (
    <View style={st.stack}>
      <Heading icon="flask" title={`Practicals (${page.practicals.length})`} />
      <Type role="bodySecondary">Hands-on work you carry out safely and record: what you observed, your data, your analysis and your conclusion. A teacher who saw you do it verifies it and assesses your record against the rubric.</Type>
      <RowList>
        {page.practicals.map((p) => (
          <ActivityRow key={p.id} activity={p} practical />
        ))}
      </RowList>
    </View>
  );
}

function Activities({ page, activity }: { page: SubjectPage; activity: number | null }) {
  if (activity !== null) return <ActivityWorkspace subjectKey={page.subject.key} activity={activity} />;
  return (
    <View style={st.stack}>
      <Heading icon="bulb" title={`Activities of Integration (${page.activities.length})`} />
      <Type role="bodySecondary">Real situations that bring together what you have learnt. Read the situation, work through the steps and hand in your evidence; your teacher assesses it against the rubric.</Type>
      <RowList>
        {page.activities.map((a) => (
          <ActivityRow key={a.id} activity={a} />
        ))}
      </RowList>
    </View>
  );
}

const progressOf = (progress: ReadonlyMap<string, number>, id: string) => progress.get(id) ?? null;

function Books({ items, progress, curriculum }: { items: readonly SubjectResource[]; progress: ReadonlyMap<string, number>; curriculum: string }) {
  const books = items.filter((r) => isDigitalBook(r.content_type));
  const files = items.filter((r) => !isDigitalBook(r.content_type));
  if (items.length === 0) return <Type role="bodySecondary">No books for this subject yet. When your teachers and Maple add them to the library, they appear here.</Type>;
  return (
    <View style={st.stack}>
      {books.length > 0 ? (
        <View style={st.stack}>
          <Heading icon="book" title={`Digital Books (${books.length})`} />
          {books.map((b) => (
            <BookCard key={b.id} book={b} percent={progressOf(progress, b.id)} curriculum={curriculum} />
          ))}
        </View>
      ) : null}
      {files.length > 0 ? (
        <View style={st.stack}>
          <Heading icon="layers" title={`Other Book Resources (${files.length})`} />
          <Grid min={220}>
            {files.map((f) => (
              <FileTile key={f.id} item={f} />
            ))}
          </Grid>
        </View>
      ) : null}
    </View>
  );
}

function Papers({ page, state }: { page: SubjectPage; state: PapersState }) {
  const sat = useSatPapers();
  const s = page.subject;
  const all = <Button label="All past papers" variant="secondary" size="compact" icon="doc" onPress={() => openResource({ kind: 'papers' })} />;
  if (state.pending) return <Loading label="Loading past papers" />;
  if (state.error) return <ErrorText message={state.error} />;
  if (state.papers.length === 0) {
    return (
      <View style={st.stack}>
        <Type role="bodySecondary">{s.level.board ? `No ${s.name} past papers for ${s.level.name} yet.` : `Maple has no past papers for ${s.level.name} yet.`}</Type>
        <View style={st.row}>{all}</View>
      </View>
    );
  }
  return (
    <View style={st.stack}>
      <Heading icon="doc" title={`Past Papers (${state.papers.length})`} action={all} />
      <RowList>
        {state.papers.map((p) => (
          <PaperRow key={p.id} paper={p} sat={sat.has(p.id)} />
        ))}
      </RowList>
    </View>
  );
}

function Videos({ page, videos, progress }: { page: SubjectPage; videos: readonly SubjectResource[]; progress: ReadonlyMap<string, number> }) {
  const names = new Map(page.topics.map((t) => [t.id, t.name]));
  const s = page.subject;
  const hub = s.lessons > 0 ? <Button label="Open Video Lessons" variant="secondary" size="compact" icon="video" onPress={() => openResource({ kind: 'videos', subject: s.name })} /> : undefined;
  if (page.lessons.length === 0 && videos.length === 0) return <Type role="bodySecondary">No video lessons for this subject yet.</Type>;
  return (
    <View style={st.stack}>
      {page.lessons.length > 0 ? (
        <View style={st.stack}>
          <Heading icon="play" title={`Recorded Lessons (${page.lessons.length})`} />
          {hub ? <View style={st.row}>{hub}</View> : null}
          <RowList>
            {page.lessons.map((l) => (
              <LessonRow key={l.id} lesson={l} topic={l.topic === null ? undefined : names.get(l.topic)} />
            ))}
          </RowList>
        </View>
      ) : null}
      {videos.length > 0 ? <Items title="Videos" icon="video" items={videos} progress={progress} empty="" /> : null}
    </View>
  );
}

interface SubjectAssignmentRow {
  id: string;
  title: string;
  detail: string;
  badge: string;
  tone: 'warning' | 'info' | 'neutral' | 'good';
  href: Href;
}

function WorksheetsAndAssignments({ page, items, progress }: { page: SubjectPage; items: readonly SubjectResource[]; progress: ReadonlyMap<string, number> }) {
  const mock = mockData();
  return (
    <View style={st.stack}>
      {mock ? (
        <MockSubjectAssignments subjectName={page.subject.name} />
      ) : (
        <LiveSubjectAssignments subjectName={page.subject.name} classId={page.subject.class} />
      )}
      <Items
        title="Worksheets"
        icon="list"
        items={items}
        progress={progress}
        empty="No worksheets for this subject yet."
      />
    </View>
  );
}

function MockSubjectAssignments({ subjectName }: { subjectName: string }) {
  const mock = mockData();
  const wanted = subjectSlug(subjectName);
  const rows: SubjectAssignmentRow[] = (mock?.learner.assignments ?? [])
    .filter((a) => subjectSlug(a.subject) === wanted)
    .map((a) => ({
      id: a.id,
      title: a.title,
      detail: `${a.subject} · ${a.due}`,
      badge: a.state === 'graded' && 'score' in a ? `${a.score}/${a.max}` : a.state === 'due' ? 'Due' : a.state === 'draft' ? 'Draft' : a.state === 'submitted' ? 'Submitted' : 'Marked',
      tone: a.state === 'graded' ? 'good' : a.state === 'due' ? 'warning' : a.state === 'draft' ? 'info' : 'neutral',
      href: (a.state === 'graded'
        ? { pathname: '/learn/assignments/[id]/feedback', params: { id: a.id } }
        : { pathname: '/learn/assignments/[id]', params: { id: a.id } }) as Href,
    }));
  return <AssignmentSection rows={rows} />;
}

function LiveSubjectAssignments({ subjectName, classId }: { subjectName: string; classId: number | null }) {
  const assignments = useAssignments();
  const wanted = subjectSlug(subjectName);
  const rows: SubjectAssignmentRow[] = (assignments.data ?? [])
    .filter((a) => {
      if (classId !== null && a.target_group === classId) return true;
      const cfg = parseBuilderConfig((a as { builder_config?: unknown }).builder_config);
      if (cfg.curriculum?.subject_name && subjectSlug(cfg.curriculum.subject_name) === wanted) return true;
      const text = `${a.title} ${a.instructions ?? ''}`.toLowerCase();
      return text.includes(wanted.replace(/-/g, ' ')) || text.includes(subjectName.toLowerCase());
    })
    .map((a) => {
      const cfg = parseBuilderConfig((a as { builder_config?: unknown }).builder_config);
      const aligned = curriculumAlignmentLabel(cfg.curriculum);
      const due = a.due_at ? dueLabel(a.due_at) : null;
      return {
        id: String(a.id),
        title: a.title,
        detail: [aligned, due].filter(Boolean).join(' · ') || 'Class assignment',
        badge: a.max_score ? `${a.max_score} marks` : 'Open',
        tone: 'info',
        href: { pathname: '/learn/assignments/[id]', params: { id: String(a.id) } } as Href,
      };
    });
  return <AssignmentSection rows={rows} />;
}

function AssignmentSection({ rows }: { rows: readonly SubjectAssignmentRow[] }) {
  if (rows.length === 0) return null;
  return (
    <View style={st.stack}>
      <Heading
        icon="clipboard"
        title={`Assignments (${rows.length})`}
        action={<Button label="All assignments" variant="secondary" size="compact" icon="clipboard" onPress={() => router.push('/learn/assignments' as Href)} />}
      />
      <RowList>
        {rows.map((a) => (
          <Tap
            key={a.id}
            role="link"
            label={`${a.title}, ${a.detail}`}
            onPress={() => router.push(a.href)}
            style={st.topic}
            hoverStyle={st.hover}>
            <View style={st.number}>
              <Icon name="clipboard" size={IconSize.inline} color={Maple.blueText} />
            </View>
            <View style={st.grow}>
              <Type role="label">{a.title}</Type>
              <Type role="meta">{a.detail}</Type>
            </View>
            <Badge label={a.badge} tone={a.tone} />
            <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
          </Tap>
        ))}
      </RowList>
    </View>
  );
}

interface ItemsProps {
  title: string;
  icon: IconName;
  items: readonly SubjectResource[];
  progress: ReadonlyMap<string, number>;
  empty: string;
}

function Items({ title, icon, items, progress, empty }: ItemsProps) {
  if (items.length === 0) return empty ? <Type role="bodySecondary">{empty}</Type> : null;
  return (
    <View style={st.stack}>
      <Heading icon={icon} title={`${title} (${items.length})`} />
      <RowList>
        {items.map((r) => (
          <ResourceRow key={r.id} id={r.id} title={r.title} contentType={r.content_type} detail={r.topic_name} percent={progressOf(progress, r.id)} />
        ))}
      </RowList>
    </View>
  );
}

const STATUS_LABEL: Readonly<Record<TopicStatus, string>> = { done: 'lessons attended', partial: 'in progress', none: 'not started' };

/** Where the learner is on a topic: a green tick when done, a part-filled ring in progress, an empty ring before. Its row's hint says it in words. */
export function StatusMark({ status }: { status: TopicStatus }) {
  return (
    <View style={[st.mark, status === 'done' && st.markDone, status === 'partial' && st.markPartial]}>
      {status === 'done' ? <Icon name="check" size={IconSize.inline - 4} color={Maple.white} /> : null}
    </View>
  );
}

export const statusLabel = (status: TopicStatus) => STATUS_LABEL[status];

function TopicExplorer({ page, topic, exercise, progress }: { page: SubjectPage; topic: number | null; exercise: number | null; progress: ReadonlyMap<string, number> }) {
  if (page.topics.length === 0) return <Type role="bodySecondary">The curriculum lists no topics for this subject and class yet.</Type>;
  if (topic !== null) {
    const name = page.topics.find((t) => t.id === topic)?.name ?? '';
    return <TopicWorkspace subjectKey={page.subject.key} topic={topic} name={name} exercise={exercise} progress={progress} />;
  }
  // A subject in strands (CRE and IRE, or CAPE's three) lists each strand under its name, numbered as the book does.
  return (
    <View style={st.stack}>
      {strandGroups(page.topics).map((group) => (
        <View key={group.strand} style={st.stack}>
          {group.strand ? <Heading icon="layers" title={group.strand} action={<Type role="meta">{plural(group.topics.length, 'topic', 'topics')}</Type>} /> : null}
          <RowList>
            {group.topics.map(({ topic: t, number }) => {
              const on = onTopic(page, t.id);
              const count = on.lessons.length + on.resources.length;
              const status = topicStatus(page, t.id);
              return (
                <Tap key={t.id} role="link" hint={statusLabel(status)} onPress={() => router.setParams({ topic: String(t.id) })} style={st.topic} hoverStyle={st.hover}>
                  <View style={st.number}>
                    <Type role="label">{String(number)}</Type>
                  </View>
                  <View style={st.grow}>
                    <Type role="label">{t.name}</Type>
                    <Type role="meta">{[count === 0 ? 'Nothing added yet' : plural(count, 'item', 'items'), t.school_choice ? SCHOOL_CHOICE_LABEL : ''].filter(Boolean).join(' · ')}</Type>
                  </View>
                  <StatusMark status={status} />
                  <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
                </Tap>
              );
            })}
          </RowList>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  stack: { gap: Space.md },
  row: { flexDirection: 'row' },
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  topic: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.sm, paddingHorizontal: Space.md, borderBottomWidth: 1, borderBottomColor: Maple.border },
  hover: { backgroundColor: Maple.blueSoft },
  number: { width: 32, height: 32, borderRadius: Radii.control, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 22, height: 22, borderRadius: Radii.pill, borderWidth: 2, borderColor: Maple.border, alignItems: 'center', justifyContent: 'center' },
  markDone: { backgroundColor: Maple.success, borderColor: Maple.success },
  markPartial: { borderColor: Maple.blue, borderBottomColor: Maple.blueLine, borderLeftColor: Maple.blueLine },
});
