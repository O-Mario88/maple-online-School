import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';

import { Badge, Body, Button, Card, Chip, ChipRow, EmptyState, ErrorText, Field, Grid, Loading, Row, Screen, Stat } from '@/components/ui';
import { ApplicationStatusCard } from '@/features/public/for-teachers/apply/ApplicationStatusCard';
import { useMe } from '@/lib/auth/auth-context';
import { formatMoney } from '@/lib/finance/fees';
import { useCreateAssignment } from '@/lib/learning/queries';
import { lessonWhen } from '@/lib/lessons/lessons';
import { useLessons, useLiveSessions, usePlanLesson, usePublishLesson } from '@/lib/lessons/queries';
import { itemHref } from '@/lib/library/library';
import { API_URL } from '@/lib/api/client';
import { useAddItem, useLibrary, useShareWithClass } from '@/lib/library/queries';
import { useClasses } from '@/lib/school/queries';
import { toast } from '@/lib/toast';
import { useRescueBookings, useTutors, useWallet } from '@/lib/tutoring/queries';

async function openUrl(href: string | null) {
  if (!href) {
    toast('No link set yet.');
    return;
  }
  try {
    await Linking.openURL(href);
  } catch {
    toast('Could not open this link on this device.');
  }
}

export function LiveTeacherNewAssignment() {
  const create = useCreateAssignment();
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    const score = Number(maxScore);
    if (!title.trim() || !instructions.trim() || !Number.isFinite(score) || score <= 0) {
      setProblem('Enter a title, instructions and a positive mark total.');
      return;
    }
    setProblem(null);
    const res = await create.submit({
      title: title.trim(),
      instructions: instructions.trim(),
      type: 'assignment',
      max_score: String(score),
      is_published: true,
    });
    if (res.status === 'failed') {
      setProblem(res.error.message);
      return;
    }
    if (res.status === 'done') {
      toast('Assignment published.');
      router.replace('/teach/assignments' as Href);
    }
  }

  return (
    <Screen back title="Create Assignment" subtitle="Publish an assignment to your classes">
      <Card title="Assignment details" icon="clipboard">
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. Algebra Practice Set 3" />
        <Field label="Instructions" value={instructions} onChangeText={setInstructions} multiline placeholder="Explain what learners should submit." />
        <Field label="Maximum score" value={maxScore} onChangeText={setMaxScore} keyboardType="numeric" />
        <ErrorText message={problem} />
        <Button label="Publish assignment" icon="check" onPress={() => void save()} busy={create.busy} />
      </Card>
    </Screen>
  );
}

export function LiveTeacherAttendance() {
  const classes = useClasses();
  const sessions = useLiveSessions();

  return (
    <Screen title="Attendance Registers" subtitle="Open daily class registers or post-class live session attendance">
      {classes.isPending || sessions.isPending ? <Loading label="Loading classes and sessions" /> : null}
      <Card title="Daily class registers" icon="clipboard">
        {(classes.data ?? []).length === 0 ? <Body muted>No classes assigned to you yet.</Body> : null}
        {(classes.data ?? []).map((c) => (
          <Row
            key={c.id}
            icon="people"
            title={c.title}
            detail={c.class_level_name}
            onPress={() => router.push({ pathname: '/register/[id]', params: { id: String(c.id) } })}
          />
        ))}
      </Card>
      <Card title="Live session attendance" icon="live">
        {(sessions.data ?? []).length === 0 ? <Body muted>No live sessions scheduled yet.</Body> : null}
        {(sessions.data ?? []).map((s) => (
          <Row
            key={s.id}
            icon="live"
            title={s.title}
            detail={`${s.subject} · ${s.status}`}
            onPress={() => router.push({ pathname: '/teach/attendance/[sessionId]', params: { sessionId: String(s.id) } })}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveTeacherStudio() {
  const classes = useClasses();
  const lessons = useLessons();
  const plan = usePlanLesson();
  const publish = usePublishLesson();

  const [classId, setClassId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const selectedClass = classId ?? (classes.data ?? [])[0]?.id ?? null;

  async function addLesson() {
    if (!selectedClass || !title.trim()) {
      setProblem('Choose a class and enter a lesson title.');
      return;
    }
    setProblem(null);
    const res = await plan.submit({ parent_class: selectedClass, title: title.trim(), access_mode: 'draft' });
    if (res.status === 'failed') {
      setProblem(res.error.message);
      return;
    }
    if (res.status === 'done') {
      setTitle('');
      toast('Lesson created as draft.');
    }
  }

  return (
    <Screen title="Lesson & Subject Studio" subtitle="Plan lessons for your classes and publish them to learners">
      <Card title="Plan a new lesson" icon="sparkle">
        <ChipRow>
          {(classes.data ?? []).map((c) => (
            <Chip key={c.id} label={c.title} selected={c.id === selectedClass} onPress={() => setClassId(c.id)} />
          ))}
        </ChipRow>
        <Field label="Lesson title" value={title} onChangeText={setTitle} placeholder="e.g. Introduction to Quadratic Equations" />
        <ErrorText message={problem} />
        <Button label="Add draft lesson" icon="plus" onPress={() => void addLesson()} busy={plan.busy} />
      </Card>
      <Card title="Your lessons" icon="book">
        {lessons.isPending ? <Loading label="Loading lessons" /> : null}
        {(lessons.data ?? []).length === 0 && !lessons.isPending ? <Body muted>No lessons created yet.</Body> : null}
        {(lessons.data ?? []).map((l) => (
          <Row
            key={l.id}
            icon="book"
            title={l.title}
            detail={[l.class_title, lessonWhen(l.scheduled_at)].filter(Boolean).join(' · ')}
            badge={
              l.access_mode === 'draft' ? (
                <Button label="Publish" compact onPress={() => void publish.submit(l.id)} />
              ) : (
                <Badge label="Published" tone="good" />
              )
            }
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveTeacherEarnings() {
  const wallet = useWallet();
  const bookings = useRescueBookings();

  return (
    <Screen title="Earnings & Wallet" subtitle="Your tutoring wallet balance and completed sessions">
      {wallet.isPending || bookings.isPending ? <Loading label="Loading earnings" /> : null}
      <Grid min={200}>
        <Stat label="Wallet balance" value={wallet.data ? formatMoney(wallet.data.balance_minor, wallet.data.currency) : '—'} />
        <Stat label="Tutoring sessions" value={String((bookings.data ?? []).length)} />
      </Grid>
      <Card title="Tutoring bookings" icon="wallet">
        {(bookings.data ?? []).length === 0 && !bookings.isPending ? (
          <EmptyState icon="wallet" title="No tutoring bookings yet" body="Completed tutoring sessions and payouts appear here." />
        ) : null}
        {(bookings.data ?? []).map((b) => (
          <Row
            key={b.id}
            icon="live"
            title={`${b.learner_name} · ${b.subject || 'Tutoring session'}`}
            detail={b.starts_at ?? 'Waiting for you to set a time'}
            badge={<Badge label={b.status} tone={b.status === 'done' ? 'good' : 'info'} />}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveTeacherHost() {
  const sessions = useLiveSessions();

  return (
    <Screen title="Live Host Console" subtitle="Launch and host your scheduled live classes">
      {sessions.isPending ? <Loading label="Loading live sessions" /> : null}
      <Card title="Your live sessions" icon="live">
        {(sessions.data ?? []).length === 0 && !sessions.isPending ? (
          <EmptyState icon="live" title="No live sessions scheduled" body="Schedule a session in your Teaching Calendar to host it here." />
        ) : null}
        {(sessions.data ?? []).map((s) => (
          <Row
            key={s.id}
            icon="live"
            title={s.title}
            detail={`${s.subject} · ${s.duration_minutes} min`}
            badge={
              <>
                <Button label="Host console" compact onPress={() => router.push({ pathname: '/teach/live-host/[sessionId]', params: { sessionId: String(s.id) } })} />
                {s.meeting_link ? <Button label="Join room" compact variant="secondary" onPress={() => void openUrl(s.meeting_link)} /> : null}
              </>
            }
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveTeacherLibrary() {
  const items = useLibrary('', true);
  const classes = useClasses();
  const add = useAddItem();
  const share = useShareWithClass();

  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const defaultClass = (classes.data ?? [])[0];

  async function saveResource() {
    if (!title.trim()) {
      setProblem('Enter a title for the resource.');
      return;
    }
    setProblem(null);
    const res = await add.submit({
      title: title.trim(),
      content_type: 'worksheet',
      external_url: url.trim() || undefined,
      visibility_scope: 'class',
    });
    if (res.status === 'failed') {
      setProblem(res.error.message);
      return;
    }
    if (res.status === 'done') {
      setTitle('');
      setUrl('');
      toast('Resource added to your library.');
    }
  }

  return (
    <Screen title="Teacher Resource Library" subtitle="Upload worksheets, notes and share resources with your classes">
      <Card title="Add a teaching resource" icon="plus">
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="e.g. O-Level Functions Worksheet" />
        <Field label="Resource link (optional)" value={url} onChangeText={setUrl} autoCapitalize="none" placeholder="https://..." />
        <ErrorText message={problem} />
        <Button label="Save resource" icon="check" onPress={() => void saveResource()} busy={add.busy} />
      </Card>
      <Card title="Your uploaded resources" icon="library">
        {items.isPending ? <Loading label="Loading your library" /> : null}
        {(items.data ?? []).length === 0 && !items.isPending ? <Body muted>No resources uploaded yet.</Body> : null}
        {(items.data ?? []).map((it) => (
          <Row
            key={it.id}
            icon="doc"
            title={it.title}
            detail={[it.content_type, it.subject].filter(Boolean).join(' · ')}
            badge={
              defaultClass ? (
                <Button
                  label={`Share with ${defaultClass.title}`}
                  compact
                  variant="secondary"
                  onPress={() => void share.submit({ id: String(it.id), body: { class: defaultClass.id } }).then((r) => r.status === 'done' && toast('Shared with class.'))}
                />
              ) : undefined
            }
            onPress={() => void openUrl(itemHref(it, API_URL))}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveTeacherStorefront() {
  const me = useMe();
  const classes = useClasses();
  const tutors = useTutors();
  const mine = (tutors.data ?? []).find((t) => t.name === me.data?.full_name);

  return (
    <Screen title="Educator Storefront" subtitle="Your educator profile, classes taught and tutoring availability">
      {me.isPending ? <Loading label="Loading profile" /> : null}
      <Card title={me.data?.full_name ?? 'Educator'} subtitle={me.data?.email ?? ''} icon="person">
        <Row icon="school" title="Active classes" detail={`${(classes.data ?? []).length} classes`} />
        <Row
          icon="verified"
          title="Homework Rescue tutoring"
          detail={mine ? `Listed · ${mine.subject}` : 'Not currently listed in public tutoring directory'}
          badge={<Badge label={mine ? 'Active' : 'Standard'} tone={mine ? 'good' : 'neutral'} />}
        />
      </Card>
      <Card title="Classes you teach" icon="book">
        {(classes.data ?? []).map((c) => (
          <Row key={c.id} icon="book" title={c.title} detail={c.class_level_name} />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveTeacherVerification() {
  const me = useMe();

  return (
    <Screen title="Teacher Verification" subtitle="Your Maple verification standing and active school memberships">
      {me.isPending ? <Loading label="Loading verification status" /> : null}
      <ApplicationStatusCard />
      <Card title="Account status" icon="verified">
        <Row icon="person" title={me.data?.full_name ?? 'Educator'} detail={me.data?.email ?? ''} />
        <Row
          icon="shield"
          title="School affiliations"
          detail={me.data?.memberships.map((m) => `${m.institution_name} (${m.role})`).join(', ') || 'No active school memberships'}
          badge={<Badge label={(me.data?.memberships.length ?? 0) > 0 ? 'School Staff' : 'Pending'} tone={(me.data?.memberships.length ?? 0) > 0 ? 'good' : 'warning'} />}
        />
      </Card>
    </Screen>
  );
}
