import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';

import { Badge, Body, Button, Card, Chip, ChipRow, EmptyState, ErrorText, Loading, Row, Screen } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { projectLine, teamBadge } from '@/features/learner/subjects/project';
import { useLearnerProjects } from '@/features/learner/subjects/project-api';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { curriculumAlignmentLabel, parseBuilderConfig } from '@/features/teacher/assignments/assignment-builder-data';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { studentWork, type WorkItem, type WorkState } from '@/lib/learning/work';
import { dueLabel, isOverdue } from '@/lib/format/dates';
import { mockData } from '@/lib/mock';
import type { AssignmentState } from '@/mock/learner';

type LiveFilter = WorkState | 'all' | 'projects';

const LIVE_FILTERS: { value: LiveFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'todo', label: 'To do' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'graded', label: 'Marked' },
  { value: 'projects', label: 'Project Work' },
];
const LIVE_TONE = { todo: 'warning', submitted: 'neutral', graded: 'good' } as const;
const LIVE_LABEL = { todo: 'To do', submitted: 'Submitted', graded: 'Marked' } as const;
/** How many projects show under All; Project Work shows every one. */
const PROJECTS_UNDER_ALL = 4;

/** One piece of class work: the curriculum its teacher aligned it to, then its due date and marks or feedback. */
function WorkRow({ w, aligned }: { w: WorkItem; aligned: string | undefined }) {
  const standing =
    w.state === 'graded' && w.feedback
      ? w.feedback
      : [w.state === 'todo' ? dueLabel(w.dueAt) : null, `Out of ${w.maxScore} marks`].filter(Boolean).join(' · ');
  return (
    <Row
      icon="clipboard"
      title={w.title}
      detail={[aligned, standing].filter(Boolean).join(' · ')}
      badge={
        w.state === 'todo' && isOverdue(w.dueAt) ? (
          <Badge label="Overdue" tone="danger" />
        ) : (
          <Badge label={w.state === 'graded' ? `${w.score}/${w.maxScore}` : LIVE_LABEL[w.state]} tone={LIVE_TONE[w.state]} />
        )
      }
      onPress={() =>
        router.push(
          w.state === 'graded'
            ? { pathname: '/learn/assignments/[id]/feedback', params: { id: String(w.assessmentId) } }
            : { pathname: '/learn/assignments/[id]', params: { id: String(w.assessmentId) } },
        )
      }
    />
  );
}

/** The learner's projects across their subjects; each opens in its subject's Projects. */
function ProjectWork({ all }: { all: boolean }) {
  const projects = useLearnerProjects();
  const rows = projects.data ?? [];
  if (projects.isPending) return all ? null : <Loading label="Loading your projects" />;
  if (projects.error) return <ErrorText message={projects.error.message} />;
  if (rows.length === 0) {
    return all ? null : <EmptyState icon="target" title="No projects yet" body="When a teacher sets a project for your class, it appears here and under its subject." />;
  }
  return (
    <Card
      title="Project Work"
      icon="target"
      subtitle="Plan, carry out in milestones and report; your teacher assesses your own part"
      action={all ? <Button label="All Projects" variant="secondary" compact onPress={() => router.push('/learn/projects' as Href)} /> : undefined}>
      {rows.slice(0, all ? PROJECTS_UNDER_ALL : rows.length).map((p) => {
        const badge = teamBadge(p.team_status);
        return (
          <Row
            key={`${p.subject_key}-${p.id}`}
            icon="target"
            title={p.title}
            detail={`${p.subject_name} · ${projectLine(p)}`}
            badge={badge ? <Badge label={badge.label} tone={badge.tone} /> : undefined}
            onPress={() => router.push({ pathname: '/learn/subjects/[key]', params: { key: p.subject_key, tab: 'projects', project: String(p.id) } })}
          />
        );
      })}
    </Card>
  );
}

/** The learner's subjects, where each topic's activities, practicals and exercises are; or the way to choose them. */
function YourSubjects() {
  const library = useSubjectLibrary();
  const ctx = library.data?.context;
  const subjects = library.data?.subjects ?? [];
  if (ctx && !ctx.ready) {
    return (
      <Card title="Choose your class and subjects" icon="map" action={<Button label="Set up learning" compact onPress={() => router.push('/get-started' as Href)} />}>
        <Body muted>Pick your class (P4–S6) and subjects, and their activities, practicals and exercises open from here.</Body>
      </Card>
    );
  }
  if (subjects.length === 0) return null;
  return (
    <Card
      title="Activities and exercises in your subjects"
      icon="book"
      subtitle="Each subject holds its topics’ Activities of Integration, practicals and exercises"
      action={<Button label="Subject Library" variant="secondary" compact onPress={() => router.push('/learn/subjects' as Href)} />}>
      {subjects.map((sub) => (
        <Row
          key={sub.key}
          icon="book"
          title={sub.name}
          detail={`${sub.level.name} · ${sub.topics} topics · ${sub.resources} resources`}
          onPress={() => router.push({ pathname: '/learn/subjects/[key]', params: { key: sub.key } })}
        />
      ))}
    </Card>
  );
}

/** The same list on the real API: every published assignment, with where the learner stands on each and the
 * curriculum its teacher aligned it to, beside the learner's projects and subjects. */
function LiveAssignments() {
  const [filter, setFilter] = useState<LiveFilter>('all');
  const assignments = useAssignments();
  const submissions = useSubmissions();
  const grades = useGrades();
  const projects = useLearnerProjects();
  const error = assignments.error ?? submissions.error ?? grades.error;
  const pending = assignments.isPending || submissions.isPending || grades.isPending;
  const aligned = useMemo(() => {
    const labels = new Map<number, string>();
    for (const a of assignments.data ?? []) {
      const label = curriculumAlignmentLabel(parseBuilderConfig((a as { builder_config?: unknown }).builder_config).curriculum);
      if (label) labels.set(a.id, label);
    }
    return labels;
  }, [assignments.data]);
  const work = studentWork(assignments.data ?? [], submissions.data ?? [], grades.data ?? []);
  const rows = work.filter((w) => filter === 'all' || w.state === filter);
  const projectCount = projects.data?.length ?? 0;
  return (
    <Screen title="Assignments" subtitle="Everything your teachers have set for you" width="wide">
      <ChipRow>
        {LIVE_FILTERS.map((f) => (
          <Chip
            key={f.value}
            label={f.value === 'projects' && projectCount > 0 ? `${f.label} (${projectCount})` : f.label}
            selected={f.value === filter}
            onPress={() => setFilter(f.value)}
          />
        ))}
      </ChipRow>
      {filter === 'projects' ? (
        <ProjectWork all={false} />
      ) : (
        <>
          {pending ? <Loading label="Loading your assignments" /> : null}
          <ErrorText message={error?.message} />
          {!pending && !error && rows.length === 0 ? <EmptyState icon="clipboard" title="Nothing here" body="New work from your teachers appears here." /> : null}
          {rows.length > 0 ? (
            <Card title="Class assignments" icon="clipboard">
              {rows.map((w) => (
                <WorkRow key={w.assessmentId} w={w} aligned={aligned.get(w.assessmentId)} />
              ))}
            </Card>
          ) : null}
          {filter === 'all' ? <ProjectWork all /> : null}
        </>
      )}
      <YourSubjects />
    </Screen>
  );
}

const FILTERS: { value: AssignmentState | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'due', label: 'Due soon' },
  { value: 'draft', label: 'Offline drafts' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'graded', label: 'Marked' },
];

const TONE = { due: 'warning', draft: 'info', submitted: 'neutral', graded: 'good' } as const;
const LABEL = { due: 'Due', draft: 'Draft', submitted: 'Submitted', graded: 'Marked' } as const;

/** Inventory 26: everything set for the learner. Each opens its workspace, or its feedback once marked. */
export default function AssignmentsScreen() {
  const design = useMemo(() => mockData() != null, []);
  return design ? <DesignAssignments /> : <LiveAssignments />;
}

function DesignAssignments() {
  const [filter, setFilter] = useState<AssignmentState | 'all'>('all');
  return (
    <PreviewScreen title="Assignments" subtitle="Everything set for you, with drafts saved offline">
      {(m) => {
        const rows = m.learner.assignments.filter((a) => filter === 'all' || a.state === filter);
        return (
          <>
            <ChipRow>
              {FILTERS.map((f) => (
                <Chip key={f.value} label={f.label} selected={f.value === filter} onPress={() => setFilter(f.value)} />
              ))}
            </ChipRow>
            <Card>
              {rows.map((a) => (
                <Row
                  key={a.id}
                  icon="clipboard"
                  title={a.title}
                  detail={`${a.subject} · ${a.due}`}
                  badge={<Badge label={a.state === 'graded' && 'score' in a ? `${a.score}/${a.max}` : LABEL[a.state]} tone={TONE[a.state]} />}
                  onPress={() => router.push(a.state === 'graded' ? { pathname: '/learn/assignments/[id]/feedback', params: { id: a.id } } : { pathname: '/learn/assignments/[id]', params: { id: a.id } })}
                />
              ))}
            </Card>
          </>
        );
      }}
    </PreviewScreen>
  );
}
