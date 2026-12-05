import { type Href, router } from 'expo-router';
import { Linking } from 'react-native';

import { Badge, Body, Button, Card, EmptyState, ErrorText, Grid, Loading, Row, Screen, Stat } from '@/components/ui';
import { useMe } from '@/lib/auth/auth-context';
import { dueLabel } from '@/lib/format/dates';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { studentWork } from '@/lib/learning/work';
import { lessonWhen, upcomingLessons } from '@/lib/lessons/lessons';
import { useLessons } from '@/lib/lessons/queries';
import { itemHref } from '@/lib/library/library';
import { API_URL } from '@/lib/api/client';
import { useAssignedReading, useContinue, useLibrary } from '@/lib/library/queries';
import { useNetFeed, useReact } from '@/lib/network/feed-queries';
import { mySubjects, termAverage } from '@/lib/reports/marks';
import { useMySubjectMarks, useReports } from '@/lib/reports/queries';
import { useClasses } from '@/lib/school/queries';
import { toast } from '@/lib/toast';
import { type LearnerProjectItem, projectLine, teamBadge } from '@/features/learner/subjects/project';
import { useLearnerProjects } from '@/features/learner/subjects/project-api';

async function openUrl(href: string | null) {
  if (!href) {
    toast('This item has no link yet.');
    return;
  }
  try {
    await Linking.openURL(href);
  } catch {
    toast('Could not open this on this device.');
  }
}

export function LiveProgress() {
  const marks = useMySubjectMarks();
  const reports = useReports();
  const assignments = useAssignments();
  const submissions = useSubmissions();
  const grades = useGrades();

  const subjects = mySubjects(marks.data ?? []);
  const avg = termAverage(marks.data ?? []);
  const work = studentWork(assignments.data ?? [], submissions.data ?? [], grades.data ?? []);
  const doneCount = work.filter((w) => w.state === 'graded' || w.state === 'submitted').length;
  const publishedReports = (reports.data ?? []).filter((r) => r.is_published);

  return (
    <Screen title="My learning progress" subtitle="Your subject averages, completed assignments and published report cards">
      {marks.isPending || assignments.isPending ? <Loading label="Loading your progress" /> : null}
      <Grid min={180}>
        <Stat label="Term average" value={avg != null ? `${avg}%` : '—'} />
        <Stat label="Subjects tracked" value={String(subjects.length)} />
        <Stat label="Completed work" value={`${doneCount} / ${work.length}`} />
        <Stat label="Report cards" value={String(publishedReports.length)} />
      </Grid>
      <Card title="Subject performance" icon="chart">
        {subjects.length === 0 ? (
          <EmptyState icon="chart" title="No marks released yet" body="Your subject marks appear here as teachers grade your work." />
        ) : null}
        {subjects.map((s) => (
          <Row
            key={s.subject}
            icon="book"
            title={s.subject}
            detail={s.grade ? `Grade ${s.grade}` : 'Current term'}
            badge={<Badge label={`${Math.round(s.score)}%`} tone={s.score >= 70 ? 'good' : 'info'} />}
          />
        ))}
      </Card>
      <Card title="Published report cards" icon="clipboard">
        {publishedReports.length === 0 ? <Body muted>No published report cards yet.</Body> : null}
        {publishedReports.map((r) => (
          <Row
            key={r.id}
            icon="clipboard"
            title={r.term_name}
            detail={r.overall_grade_letter ? `Overall grade ${r.overall_grade_letter}` : 'View full report card'}
            onPress={() => router.push({ pathname: '/report/[id]', params: { id: String(r.id) } })}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LivePlan() {
  const now = new Date();
  const lessons = useLessons();
  const assignments = useAssignments();
  const submissions = useSubmissions();
  const grades = useGrades();
  const reading = useContinue(true);

  const work = studentWork(assignments.data ?? [], submissions.data ?? [], grades.data ?? []);
  const todo = work.filter((w) => w.state === 'todo');
  const planned = upcomingLessons(lessons.data ?? [], now).filter((l) => l.access_mode !== 'draft');

  return (
    <Screen title="My learning plan" subtitle="Your upcoming lessons, assignments due and reading in progress">
      {lessons.isPending || assignments.isPending ? <Loading label="Loading your learning plan" /> : null}
      <Card title="Assignments to complete" icon="clipboard">
        {todo.length === 0 ? <Body muted>You are all caught up on assignments.</Body> : null}
        {todo.map((w) => (
          <Row
            key={w.assessmentId}
            icon="clipboard"
            title={w.title}
            detail={dueLabel(w.dueAt, now) || 'Open assignment'}
            onPress={() => router.push({ pathname: '/learn/assignments/[id]', params: { id: String(w.assessmentId) } })}
          />
        ))}
      </Card>
      <Card title="Upcoming lessons" icon="calendar">
        {planned.length === 0 ? <Body muted>No upcoming lessons scheduled yet.</Body> : null}
        {planned.map((l) => (
          <Row
            key={l.id}
            icon="book"
            title={l.title}
            detail={[l.class_title, lessonWhen(l.scheduled_at)].filter(Boolean).join(' · ')}
            onPress={() => router.push({ pathname: '/learn/lesson', params: { id: String(l.id) } })}
          />
        ))}
      </Card>
      <Card title="Continue reading" icon="library">
        {(reading.data ?? []).length === 0 ? <Body muted>Open a book in the Digital Library to add it to your reading plan.</Body> : null}
        {(reading.data ?? []).map((b) => (
          <Row
            key={b.item}
            icon="book"
            title={b.title}
            detail={`${b.content_type} · ${b.completion_percentage}%`}
            onPress={() => void openUrl(itemHref(b, API_URL))}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LivePassport() {
  const me = useMe();
  const reports = useReports();
  const marks = useMySubjectMarks();
  const avg = termAverage(marks.data ?? []);
  const published = (reports.data ?? []).filter((r) => r.is_published);

  return (
    <Screen title="Learning Passport" subtitle="Verified school records and academic achievements">
      {me.isPending || reports.isPending ? <Loading label="Loading your Learning Passport" /> : null}
      <Card title={me.data?.full_name ?? 'Learner'} subtitle={me.data?.email ?? ''} icon="verified">
        <Row
          icon="school"
          title="Active school memberships"
          detail={me.data?.memberships.map((m) => m.institution_name).join(', ') || 'Independent learner'}
          badge={<Badge label={avg != null ? `${avg}% avg` : 'Verified'} tone="good" />}
        />
      </Card>
      <Card title="Verified school report cards" icon="check">
        {published.length === 0 ? <EmptyState icon="clipboard" title="No verified report cards yet" body="Published term report cards signed by your school appear here." /> : null}
        {published.map((r) => (
          <Row
            key={r.id}
            icon="clipboard"
            title={r.term_name}
            detail={r.overall_grade_letter ? `Overall grade: ${r.overall_grade_letter}` : 'Published'}
            badge={<Badge label="Verified" tone="good" />}
            onPress={() => router.push({ pathname: '/report/[id]', params: { id: String(r.id) } })}
          />
        ))}
      </Card>
    </Screen>
  );
}

/** Where a learner's projects stand, counted for the page's tiles. */
function projectCounts(projects: readonly LearnerProjectItem[]) {
  const count = (statuses: readonly string[]) => projects.filter((p) => statuses.includes(p.team_status)).length;
  return { toStart: count(['']), going: count(['planning', 'active']), waiting: count(['proposal_submitted', 'final_submitted']), assessed: count(['completed']) };
}

/**
 * The learner's projects (docs/curriculum-cbc.md §9, part 5b): every project of their subjects, each opening in its
 * subject's Project Work tab, then the class and school projects posted on the School Network.
 */
export function LiveProjects() {
  const mine = useLearnerProjects();
  const feed = useNetFeed('all');
  const react = useReact();
  const projects = mine.data ?? [];
  const posted = (feed.data ?? []).filter((p) => p.kind === 'project');
  const n = projectCounts(projects);

  return (
    <Screen title="Projects" subtitle="Real-world projects that build your NCDC competencies">
      {mine.isPending ? <Loading label="Loading your projects" /> : null}
      <ErrorText message={mine.error?.message} />
      {projects.length > 0 ? (
        <Grid min={140}>
          <Stat label="To start" value={String(n.toStart)} icon="target" />
          <Stat label="In progress" value={String(n.going)} icon="clock" tone="info" />
          <Stat label="With your teacher" value={String(n.waiting)} icon="send" tone="accent" />
          <Stat label="Assessed" value={String(n.assessed)} icon="check" tone="good" />
        </Grid>
      ) : null}
      <Card title="Your projects" icon="target" subtitle="Plan, carry out in milestones and report; your teacher assesses your own part">
        {mine.data && projects.length === 0 ? (
          <EmptyState icon="target" title="No projects yet" body="When a teacher sets a project for your class, it appears here and under its subject." />
        ) : null}
        {projects.map((p) => {
          const badge = teamBadge(p.team_status);
          return (
            <Row
              key={p.id}
              icon="target"
              title={p.title}
              detail={`${p.subject_name} · ${projectLine(p)}`}
              badge={badge ? <Badge label={badge.label} tone={badge.tone} /> : undefined}
              onPress={() => router.push({ pathname: '/learn/subjects/[key]', params: { key: p.subject_key, tab: 'projects', project: String(p.id) } })}
            />
          );
        })}
      </Card>
      <Card title="School Network projects" icon="folder" subtitle="Class and school projects your teachers post">
        {feed.isPending ? <Loading label="Loading posted projects" /> : null}
        {feed.isError ? <ErrorText message={feed.error.message} /> : null}
        {posted.length === 0 && !feed.isPending ? <Body muted>No projects posted on the School Network yet.</Body> : null}
        {posted.map((p) => (
          <Row
            key={p.id}
            icon="folder"
            title={p.title || p.subject || 'Class Project'}
            detail={`${p.author.name} · ${p.joins} joined`}
            badge={
              <Button
                label={p.joined ? 'Joined' : 'Join project'}
                compact
                variant={p.joined ? 'secondary' : 'primary'}
                onPress={() => react.mutate({ id: p.id, kind: 'join', on: !p.joined })}
              />
            }
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveSquads() {
  const classes = useClasses();
  const feed = useNetFeed('all');

  return (
    <Screen title="Study Squads" subtitle="Collaborate with classmates in your school and level spaces">
      {classes.isPending || feed.isPending ? <Loading label="Loading study spaces" /> : null}
      <Card title="Your class spaces" icon="people">
        {(classes.data ?? []).length === 0 ? <Body muted>Join a class to collaborate with classmates.</Body> : null}
        {(classes.data ?? []).map((c) => (
          <Row key={c.id} icon="people" title={c.title} detail={c.class_level_name} onPress={() => router.push('/network/learning' as Href)} />
        ))}
      </Card>
      <Card title="Recent class discussions" icon="chat">
        {(feed.data ?? []).slice(0, 6).map((p) => (
          <Row
            key={p.id}
            icon="chat"
            title={p.title || p.body.slice(0, 60)}
            detail={`${p.author.name} · ${p.comments} comments`}
            onPress={() => router.push('/network/learning' as Href)}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveShorts() {
  const library = useLibrary('');
  const assigned = useAssignedReading();
  const items = library.data ?? [];

  return (
    <Screen title="Revision Clips & Notes" subtitle="Quick revision resources from your teachers and library">
      {library.isPending ? <Loading label="Loading revision resources" /> : null}
      <Card title="Assigned by your teachers" icon="sparkle">
        {(assigned.data ?? []).length === 0 ? <Body muted>No assigned revision clips right now.</Body> : null}
        {(assigned.data ?? []).map((a) => (
          <Row key={a.id} icon="play" title={a.title} detail={[a.content_type, a.note].filter(Boolean).join(' · ')} onPress={() => void openUrl(itemHref(a, API_URL))} />
        ))}
      </Card>
      <Card title="Library revision items" icon="library">
        {items.slice(0, 10).map((it) => (
          <Row key={it.id} icon="book" title={it.title} detail={[it.subject, it.class_level_name].filter(Boolean).join(' · ')} onPress={() => void openUrl(itemHref(it, API_URL))} />
        ))}
      </Card>
    </Screen>
  );
}
