import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';

import { Badge, Body, Button, Card, Chip, ChipRow, EmptyState, ErrorText, Loading, Row, Screen } from '@/components/ui';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { projectLine, teamBadge } from '@/features/learner/subjects/project';
import { useLearnerProjects } from '@/features/learner/subjects/project-api';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { useLearnerWork } from '@/features/learner/assignments/work-api';
import type { WorkRow, WorkState } from '@/features/learner/assignments/work-data';
import { mockData } from '@/lib/mock';

/** How many projects show under All; All Projects opens every one. */
const PROJECTS_UNDER_ALL = 4;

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

const FILTERS: { value: WorkState | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'due', label: 'Due soon' },
  { value: 'draft', label: 'Offline drafts' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'graded', label: 'Marked' },
];

const TONE = { due: 'warning', draft: 'info', submitted: 'neutral', graded: 'good' } as const;
const LABEL = { due: 'Due', draft: 'Draft', submitted: 'Submitted', graded: 'Marked' } as const;

const open = (w: WorkRow) =>
  router.push(w.state === 'graded' ? { pathname: '/learn/assignments/[id]/feedback', params: { id: w.id } } : { pathname: '/learn/assignments/[id]', params: { id: w.id } });

/** The design's list: everything set for the learner under its filters, each opening its workspace, or its feedback once marked. */
function WorkList({ rows }: { rows: readonly WorkRow[] }) {
  const [filter, setFilter] = useState<WorkState | 'all'>('all');
  const shown = rows.filter((w) => filter === 'all' || w.state === filter);
  return (
    <>
      <ChipRow>
        {FILTERS.map((f) => (
          <Chip key={f.value} label={f.label} selected={f.value === filter} onPress={() => setFilter(f.value)} />
        ))}
      </ChipRow>
      {shown.length === 0 ? (
        <EmptyState icon="clipboard" title="Nothing here" body="New work from your teachers appears here." />
      ) : (
        <Card>
          {shown.map((w) => (
            <Row
              key={w.id}
              icon="clipboard"
              title={w.title}
              detail={`${w.subject} · ${w.due}`}
              badge={<Badge label={w.state === 'graded' && w.score !== undefined ? `${w.score}/${w.max}` : LABEL[w.state]} tone={TONE[w.state]} />}
              onPress={() => open(w)}
            />
          ))}
        </Card>
      )}
    </>
  );
}

const TITLE = 'Assignments';
const SUBTITLE = 'Everything set for you, with drafts saved offline';

/** The list on the real API (GET /api/v1/learner/work/), with the learner's projects and subjects under it. */
function LiveAssignments() {
  const work = useLearnerWork();
  return (
    <Screen title={TITLE} subtitle={SUBTITLE} width="wide">
      {work.isPending ? <Loading label="Loading your assignments" /> : null}
      <ErrorText message={work.error?.message} />
      {work.data ? <WorkList rows={work.data} /> : null}
      <ProjectWork all />
      <YourSubjects />
    </Screen>
  );
}

/** Inventory 26: everything set for the learner. Each opens its workspace, or its feedback once marked. */
export default function AssignmentsScreen() {
  const design = useMemo(() => mockData() != null, []);
  return design ? <DesignAssignments /> : <LiveAssignments />;
}

function DesignAssignments() {
  return (
    <PreviewScreen title={TITLE} subtitle={SUBTITLE}>
      {(m) => <WorkList rows={m.learner.assignments as readonly WorkRow[]} />}
    </PreviewScreen>
  );
}
