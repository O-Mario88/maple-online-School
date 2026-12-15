import { router } from 'expo-router';
import { useState } from 'react';

import { Badge, Body, Button, Card, Chip, ChipRow, ErrorText, Field, Loading, Row, Screen } from '@/components/ui';
import { ApplicationStatusCard } from '@/features/public/for-teachers/apply/ApplicationStatusCard';
import { useMe } from '@/lib/auth/auth-context';
import { lessonWhen } from '@/lib/lessons/lessons';
import { useLessons, useLiveSessions, usePlanLesson, usePublishLesson } from '@/lib/lessons/queries';
import { useClasses } from '@/lib/school/queries';
import { toast } from '@/lib/toast';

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
