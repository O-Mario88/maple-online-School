import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';

import { Badge, Body, Button, Card, Chip, ChipRow, EmptyState, ErrorText, Field, Grid, Loading, Row, Screen, Stat } from '@/components/ui';
import { CareerRequestForm } from '@/features/learner/careers/CareerRequests';
import { useAuth, useMe } from '@/lib/auth/auth-context';
import type { CareerRequestKind } from '@/lib/careers/requests';
import { formatMoney } from '@/lib/finance/fees';
import { useInvoices } from '@/lib/finance/queries';
import { dueLabel } from '@/lib/format/dates';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { studentWork } from '@/lib/learning/work';
import { lessonWhen, upcomingLessons } from '@/lib/lessons/lessons';
import { useLessons, useLiveSessions, useOpenLiveRoom } from '@/lib/lessons/queries';
import { itemHref, MEDIA_URL } from '@/lib/library/library';
import { useAssignedReading, useContinue, useLibrary, useRecordProgress } from '@/lib/library/queries';
import { useNetFeed, useReact } from '@/lib/network/feed-queries';
import { mySubjects, termAverage } from '@/lib/reports/marks';
import { useMySubjectMarks, useReports } from '@/lib/reports/queries';
import { useClasses } from '@/lib/school/queries';
import { toast } from '@/lib/toast';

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

export function LiveVideoLessons({ subject }: { subject?: string }) {
  const lessons = useLessons();
  const sessions = useLiveSessions();
  const room = useOpenLiveRoom();
  const list = (lessons.data ?? []).filter((l) => l.access_mode !== 'draft' && (!subject || l.class_title.toLowerCase().includes(subject.toLowerCase())));
  return (
    <Screen title="Video lessons" subtitle="Lessons and recorded sessions from your classes">
      {lessons.isPending ? <Loading label="Loading lessons" /> : null}
      {lessons.isError ? <ErrorText message={lessons.error.message} /> : null}
      <Card title="Published lessons" icon="play">
        {list.length === 0 && !lessons.isPending ? (
          <EmptyState icon="play" title="No lessons published yet" body="When your teachers publish lessons for your classes, they appear here." />
        ) : null}
        {list.map((l) => (
          <Row
            key={l.id}
            icon="play"
            title={l.title}
            detail={[l.class_title, lessonWhen(l.scheduled_at)].filter(Boolean).join(' · ')}
            onPress={() => router.push({ pathname: '/learn/lesson', params: { id: String(l.id) } })}
          />
        ))}
      </Card>
      <Card title="Recorded & live sessions" icon="live">
        {(sessions.data ?? []).length === 0 ? <Body muted>No recorded sessions yet.</Body> : null}
        {(sessions.data ?? []).map((s) => (
          <Row
            key={s.id}
            icon="live"
            title={s.title}
            detail={`${s.subject} · ${s.duration_minutes} min`}
            badge={<Badge label={s.status} tone={s.status === 'scheduled' ? 'good' : 'neutral'} />}
            onPress={() => void (s.replay_url ? openUrl(s.replay_url) : room.open(s.id))}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveLessonDetail({ id }: { id?: string }) {
  const lessons = useLessons();
  const sessions = useLiveSessions();
  const room = useOpenLiveRoom();
  const numId = id ? Number(id) : NaN;
  const list = lessons.data ?? [];
  const lesson = (Number.isFinite(numId) ? list.find((l) => l.id === numId) : undefined) ?? list[0];
  const session = lesson ? (sessions.data ?? []).find((s) => s.lesson === lesson.id) : undefined;
  return (
    <Screen back title={lesson?.title ?? 'Lesson'} subtitle={lesson?.class_title ?? 'Class lesson'}>
      {lessons.isPending ? <Loading label="Loading lesson" /> : null}
      {lessons.isError ? <ErrorText message={lessons.error.message} /> : null}
      {!lesson && !lessons.isPending ? (
        <EmptyState icon="book" title="Lesson not found" body="Choose a lesson from your classes or lessons list." />
      ) : null}
      {lesson ? (
        <>
          <Card title="Lesson overview" subtitle={lessonWhen(lesson.scheduled_at) || 'Self-paced'} icon="book">
            <Body>{lesson.topic_name ? `Topic: ${lesson.topic_name}` : 'Review the lesson notes and complete any linked class assignments.'}</Body>
            {session ? (
              <Button
                label={session.replay_url ? 'Watch recording' : 'Open live session'}
                icon="play"
                onPress={() => void (session.replay_url ? openUrl(session.replay_url) : room.open(session.id))}
              />
            ) : null}
          </Card>
          <Card title="More lessons in your classes" icon="list">
            {list.slice(0, 6).map((l) => (
              <Row
                key={l.id}
                icon="book"
                title={l.title}
                detail={l.class_title}
                onPress={() => router.push({ pathname: '/learn/lesson', params: { id: String(l.id) } })}
              />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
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
            onPress={() => void openUrl(itemHref(b, MEDIA_URL))}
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

const CAREER_KINDS: readonly { key: CareerRequestKind; label: string; intro: string; placeholder: string }[] = [
  { key: 'event', label: 'Request career event', intro: 'Ask Maple’s career team to host a talk, workshop or university guidance session.', placeholder: 'Which career topic or university talk would help you?' },
  { key: 'community', label: 'Request career club', intro: 'Suggest a career community or mentorship group for learners with similar goals.', placeholder: 'Which career field or study community would you like to join?' },
];

export function LiveCareerCompass() {
  const [kind, setKind] = useState<CareerRequestKind>('event');
  const marks = useMySubjectMarks();
  const subjects = mySubjects(marks.data ?? []);
  const active = CAREER_KINDS.find((k) => k.key === kind) ?? CAREER_KINDS[0];

  return (
    <Screen title="Career Compass" subtitle="Subject strengths and direct support from Maple’s career team">
      <Card title="Your strongest subjects" icon="chart">
        {subjects.length === 0 ? <Body muted>Complete assessments in your classes to see your subject strengths here.</Body> : null}
        {subjects.slice(0, 4).map((s) => (
          <Row key={s.subject} icon="star" title={s.subject} badge={<Badge label={`${Math.round(s.score)}%`} tone="good" />} />
        ))}
      </Card>
      <Card title="Ask Maple’s career team" icon="cap">
        <ChipRow>
          {CAREER_KINDS.map((k) => (
            <Chip key={k.key} label={k.label} selected={k.key === kind} onPress={() => setKind(k.key)} />
          ))}
        </ChipRow>
        <CareerRequestForm
          kind={active.key}
          intro={active.intro}
          placeholder={active.placeholder}
          sentToast="Your request was sent to Maple’s career team."
        />
      </Card>
    </Screen>
  );
}

export function LiveExplore() {
  const [q, setQ] = useState('');
  const classes = useClasses();
  const lessons = useLessons();
  const library = useLibrary(q);

  return (
    <Screen title="Explore" subtitle="Browse your classes, lessons and digital library resources">
      <Field label="Search resources" value={q} onChangeText={setQ} placeholder="Search by topic, title or subject..." />
      <Card title="Your classes" icon="school">
        {(classes.data ?? []).length === 0 ? <Body muted>You are not enrolled in a class yet.</Body> : null}
        {(classes.data ?? []).map((c) => (
          <Row
            key={c.id}
            icon="book"
            title={c.title}
            detail={c.class_level_name}
            onPress={() => router.push({ pathname: '/learn/course', params: { id: String(c.id) } })}
          />
        ))}
      </Card>
      <Card title="Lessons" icon="play">
        {(lessons.data ?? []).slice(0, 8).map((l) => (
          <Row
            key={l.id}
            icon="play"
            title={l.title}
            detail={l.class_title}
            onPress={() => router.push({ pathname: '/learn/lesson', params: { id: String(l.id) } })}
          />
        ))}
      </Card>
      <Card title="Library resources" icon="library">
        {(library.data ?? []).slice(0, 10).map((it) => (
          <Row
            key={it.id}
            icon="book"
            title={it.title}
            detail={[it.subject, it.class_level_name].filter(Boolean).join(' · ')}
            onPress={() => router.push({ pathname: '/learn/library/[id]', params: { id: String(it.id) } })}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveCourse({ id }: { id?: string }) {
  const classes = useClasses();
  const lessons = useLessons();
  const assignments = useAssignments();
  const numId = id ? Number(id) : NaN;
  const cls = (Number.isFinite(numId) ? (classes.data ?? []).find((c) => c.id === numId) : undefined) ?? (classes.data ?? [])[0];
  const classLessons = (lessons.data ?? []).filter((l) => !cls || l.parent_class === cls.id);
  const classAssignments = assignments.data ?? [];

  return (
    <Screen back title={cls?.title ?? 'Class'} subtitle={cls?.class_level_name ?? 'Lessons and assignments'}>
      {classes.isPending ? <Loading label="Loading class" /> : null}
      <Card title="Lessons" icon="play">
        {classLessons.length === 0 ? <Body muted>No lessons published for this class yet.</Body> : null}
        {classLessons.map((l) => (
          <Row
            key={l.id}
            icon="play"
            title={l.title}
            detail={lessonWhen(l.scheduled_at) || l.class_title}
            onPress={() => router.push({ pathname: '/learn/lesson', params: { id: String(l.id) } })}
          />
        ))}
      </Card>
      <Card title="Assignments" icon="clipboard">
        {classAssignments.length === 0 ? <Body muted>No assignments yet.</Body> : null}
        {classAssignments.map((a) => (
          <Row
            key={a.id}
            icon="clipboard"
            title={a.title}
            detail={`${a.type} · ${a.max_score} marks`}
            onPress={() => router.push({ pathname: '/learn/assignments/[id]', params: { id: String(a.id) } })}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveProjects() {
  const feed = useNetFeed('all');
  const react = useReact();
  const projects = (feed.data ?? []).filter((p) => p.kind === 'project');

  return (
    <Screen title="Projects" subtitle="Interdisciplinary and class projects on the School Network">
      {feed.isPending ? <Loading label="Loading projects" /> : null}
      {feed.isError ? <ErrorText message={feed.error.message} /> : null}
      <Card title="Active projects" icon="folder">
        {projects.length === 0 && !feed.isPending ? (
          <EmptyState icon="folder" title="No projects posted yet" body="When your teachers post class or school projects, you can join them here." />
        ) : null}
        {projects.map((p) => (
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

export function LivePastPapers() {
  const library = useLibrary('paper');
  const assignments = useAssignments();
  const items = library.data ?? [];

  return (
    <Screen title="Past papers & practice" subtitle="Revision papers from the Digital Library and class quizzes">
      {library.isPending ? <Loading label="Loading past papers" /> : null}
      <Card title="Past papers in the library" icon="book">
        {items.length === 0 && !library.isPending ? <Body muted>No past papers uploaded yet. Browse the Digital Library for study notes.</Body> : null}
        {items.map((it) => (
          <Row
            key={it.id}
            icon="doc"
            title={it.title}
            detail={[it.subject, it.class_level_name].filter(Boolean).join(' · ')}
            onPress={() => void openUrl(itemHref(it, MEDIA_URL))}
          />
        ))}
      </Card>
      <Card title="Practice assessments" icon="clipboard">
        {(assignments.data ?? []).map((a) => (
          <Row
            key={a.id}
            icon="clipboard"
            title={a.title}
            detail={`${a.type} · ${a.max_score} marks`}
            onPress={() => router.push({ pathname: '/learn/assignments/[id]', params: { id: String(a.id) } })}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveLibraryItem({ id }: { id?: string }) {
  const library = useLibrary('');
  const record = useRecordProgress();
  const item = (library.data ?? []).find((x) => String(x.id) === id) ?? (library.data ?? [])[0];

  return (
    <Screen back title={item?.title ?? 'Library resource'} subtitle={[item?.subject, item?.class_level_name].filter(Boolean).join(' · ') || 'Digital Library'}>
      {library.isPending ? <Loading label="Loading resource" /> : null}
      {!item && !library.isPending ? (
        <EmptyState icon="book" title="Resource not found" body="Return to the Digital Library to choose a book or resource." />
      ) : null}
      {item ? (
        <Card title={item.title} subtitle={item.content_type} icon="book">
          <Body>{item.description || 'Open this resource to read or mark it completed in your reading log.'}</Body>
          <Button
            label="Open resource"
            icon="book"
            onPress={() => {
              record.mutate({ item: item.id, completion: 25, new_visit: true });
              void openUrl(itemHref(item, MEDIA_URL));
            }}
          />
          <Button
            label="Mark as completed"
            icon="check"
            variant="secondary"
            onPress={() => {
              record.mutate({ item: item.id, completion: 100 });
              toast('Marked as completed in your library.');
            }}
          />
        </Card>
      ) : null}
    </Screen>
  );
}

export function LiveLearnerAccount() {
  const me = useMe();
  const { signOut } = useAuth();
  const invoices = useInvoices();

  return (
    <Screen back title="My Account" subtitle="Your profile, school memberships and account settings">
      {me.isPending ? <Loading label="Loading account" /> : null}
      {me.data ? (
        <>
          <Card title="Profile" icon="person">
            <Row icon="person" title="Full name" detail={me.data.full_name} />
            <Row icon="mail" title="Email" detail={me.data.email} />
            <Row icon="globe" title="Country" detail={me.data.country_code} />
          </Card>
          <Card title="School memberships" icon="school">
            {me.data.memberships.length === 0 ? <Body muted>No active school memberships.</Body> : null}
            {me.data.memberships.map((m) => (
              <Row key={`${m.institution_id}-${m.role}`} icon="school" title={m.institution_name} detail={m.role} badge={<Badge label={m.status} tone={m.status === 'active' ? 'good' : 'warning'} />} />
            ))}
          </Card>
          <Card title="Invoices & billing" icon="wallet">
            {(invoices.data ?? []).slice(0, 3).map((inv) => (
              <Row key={inv.id} icon="wallet" title={inv.number} detail={formatMoney(inv.balance_minor, inv.currency)} badge={<Badge label={inv.status} />} onPress={() => router.push('/fees' as Href)} />
            ))}
            <Button label="Open Fees & Statements" variant="secondary" icon="wallet" onPress={() => router.push('/fees' as Href)} />
          </Card>
          <Button label="Sign out" variant="secondary" onPress={() => void signOut()} />
        </>
      ) : null}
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
          <Row key={a.id} icon="play" title={a.title} detail={[a.content_type, a.note].filter(Boolean).join(' · ')} onPress={() => void openUrl(itemHref(a, MEDIA_URL))} />
        ))}
      </Card>
      <Card title="Library revision items" icon="library">
        {items.slice(0, 10).map((it) => (
          <Row key={it.id} icon="book" title={it.title} detail={[it.subject, it.class_level_name].filter(Boolean).join(' · ')} onPress={() => void openUrl(itemHref(it, MEDIA_URL))} />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveOffline() {
  const reading = useContinue(true);
  const assigned = useAssignedReading();

  return (
    <Screen title="Saved & Assigned Reading" subtitle="Resources in progress and reading assigned by your teachers">
      {reading.isPending || assigned.isPending ? <Loading label="Loading your reading list" /> : null}
      <Card title="In progress" icon="book">
        {(reading.data ?? []).length === 0 ? <Body muted>Open any book in the Digital Library to save it to your reading list.</Body> : null}
        {(reading.data ?? []).map((b) => (
          <Row key={b.item} icon="book" title={b.title} detail={`${b.content_type} · ${b.completion_percentage}%`} badge={<Badge label="In progress" tone="info" />} onPress={() => void openUrl(itemHref(b, MEDIA_URL))} />
        ))}
      </Card>
      <Card title="Assigned reading" icon="clipboard">
        {(assigned.data ?? []).length === 0 ? <Body muted>No assigned reading due right now.</Body> : null}
        {(assigned.data ?? []).map((a) => (
          <Row key={a.id} icon="clipboard" title={a.title} detail={a.note || a.content_type} onPress={() => void openUrl(itemHref(a, MEDIA_URL))} />
        ))}
      </Card>
    </Screen>
  );
}
