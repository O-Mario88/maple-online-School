import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';

import { Badge, Body, Button, Card, EmptyState, ErrorText, Grid, Loading, Row, Screen, Stat } from '@/components/ui';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useInbox } from '@/lib/inbox/queries';
import { useLiveSessions } from '@/lib/lessons/queries';
import { useThreads } from '@/lib/messages/queries';
import { useModerate, useModeration } from '@/lib/network/feed-queries';
import { useNetworkSchools } from '@/lib/network/queries';
import { useClasses } from '@/lib/school/queries';
import { useMembers } from '@/lib/school/roster-queries';

function useApiHealth() {
  return useQuery({
    queryKey: ['platform', 'health'],
    queryFn: async () => {
      const res = await fetch(`${API_URL}/api/health/`);
      if (!res.ok) throw new Error('Health check failed');
      return (await res.json()) as { status: string; database: string };
    },
  });
}

export function LiveCommandOverview() {
  const health = useApiHealth();
  const networkSchools = useNetworkSchools();
  const moderation = useModeration(true);
  const sessions = useLiveSessions();

  return (
    <Screen title="Maple Command Overview" subtitle="Live platform status, schools, moderation queue and operations">
      {health.isPending ? <Loading label="Checking platform health" /> : null}
      <Grid min={180}>
        <Stat label="API & Database" value={health.data ? `${health.data.status.toUpperCase()} / ${health.data.database.toUpperCase()}` : 'Checking'} />
        <Stat label="Network schools" value={String((networkSchools.data ?? []).length)} />
        <Stat label="Moderation queue" value={String((moderation.data ?? []).length)} />
        <Stat label="Live sessions" value={String((sessions.data ?? []).length)} />
      </Grid>
      <Card title="Command workspaces" icon="grid">
        <Row icon="verified" title="Moderation & Trust" detail="Review pending and reported School Network posts" onPress={() => router.push('/command/trust' as Href)} />
        <Row icon="shield" title="Verification Queue" detail="Verify teacher accounts and school institutions" onPress={() => router.push('/command/trust-queue' as Href)} />
        <Row icon="school" title="Institutions Directory" detail="View verified schools and create new institutions" onPress={() => router.push('/command/institutions' as Href)} />
        <Row icon="book" title="National Curricula" detail="Inspect UNEB, CBC/KCSE and Rwanda programmes" onPress={() => router.push('/command/curricula' as Href)} />
        <Row icon="wallet" title="Platform Finance (Read-Only)" detail="Inspect school fee ledgers, invoices and payments" onPress={() => router.push('/command/finance/revenue' as Href)} />
        <Row icon="pulse" title="System Operations" detail="Live API health and active live class sessions" onPress={() => router.push('/command/ops' as Href)} />
      </Card>
    </Screen>
  );
}

export function LiveCommandModeration() {
  const queue = useModeration(true);
  const moderate = useModerate();

  return (
    <Screen title="Trust & Moderation Queue" subtitle="Approve or remove pending learner posts and reported School Network content">
      {queue.isPending ? <Loading label="Loading moderation queue" /> : null}
      {queue.isError ? <ErrorText message={queue.error.message} /> : null}
      <Card title="Items waiting for moderation" icon="shield">
        {(queue.data ?? []).length === 0 && !queue.isPending ? (
          <EmptyState icon="check" title="Moderation queue is clear" body="All pending learner posts and reports have been reviewed." />
        ) : null}
        {(queue.data ?? []).map((item) => (
          <Row
            key={item.id}
            icon="flag"
            title={`${item.kind} by ${item.author_name}`}
            detail={item.body.slice(0, 120)}
            badge={
              <>
                <Button
                  label="Publish"
                  compact
                  icon="check"
                  onPress={() => moderate.mutate({ id: item.id, decision: 'publish' })}
                />
                <Button
                  label="Remove"
                  compact
                  variant="secondary"
                  onPress={() => moderate.mutate({ id: item.id, decision: 'remove' })}
                />
              </>
            }
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveCommandOps() {
  const health = useApiHealth();
  const sessions = useLiveSessions();
  const classes = useClasses();

  return (
    <Screen title="System Operations" subtitle="Live Go API health, database connectivity and active sessions">
      <Grid min={180}>
        <Stat label="API status" value={health.data?.status ?? (health.isError ? 'Degraded' : 'Checking')} />
        <Stat label="PostgreSQL" value={health.data?.database ?? (health.isError ? 'Unreachable' : 'Checking')} />
        <Stat label="Active classes" value={String((classes.data ?? []).length)} />
        <Stat label="Live sessions" value={String((sessions.data ?? []).length)} />
      </Grid>
      <Card title="Scheduled & active live classes" icon="live">
        {(sessions.data ?? []).length === 0 ? <Body muted>No live sessions currently scheduled.</Body> : null}
        {(sessions.data ?? []).map((s) => (
          <Row key={s.id} icon="live" title={s.title} detail={`${s.subject} · ${s.duration_minutes} min`} badge={<Badge label={s.status} tone={s.status === 'scheduled' ? 'good' : 'info'} />} />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveCommandComms({ title = 'Platform Communications' }: { title?: string }) {
  const threads = useThreads();
  const inbox = useInbox();

  return (
    <Screen title={title} subtitle="Direct messages and system notifications">
      {threads.isPending || inbox.isPending ? <Loading label="Loading communications" /> : null}
      <Card title="Recent conversations" icon="chat">
        {(threads.data ?? []).length === 0 ? <Body muted>No active message threads.</Body> : null}
        {(threads.data ?? []).map((t) => (
          <Row
            key={t.id}
            icon="chat"
            title={t.subject || t.student.name}
            detail={t.last_body || t.staff.name}
            onPress={() => router.push({ pathname: '/messages/[id]', params: { id: String(t.id) } })}
          />
        ))}
      </Card>
      <Card title="System notifications" icon="bell">
        {(inbox.data ?? []).slice(0, 12).map((n) => (
          <Row key={n.id} icon="bell" title={n.title} detail={n.body} badge={<Badge label={n.read_at ? 'Read' : 'Unread'} tone={n.read_at ? 'neutral' : 'info'} />} />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveCommandSecurity({ title = 'Security & Audit' }: { title?: string }) {
  const me = useMe();
  const moderation = useModeration(true);
  const members = useMembers();

  return (
    <Screen title={title} subtitle="Session security, moderation reviews and school membership controls">
      <Card title="Signed-in administrator" icon="shield">
        <Row icon="person" title={me.data?.full_name ?? 'Admin'} detail={`${me.data?.email ?? ''} · role: ${me.data?.role ?? 'admin'}`} badge={<Badge label="Authenticated" tone="good" />} />
      </Card>
      <Card title="Safeguarding & moderation status" icon="verified">
        <Row
          icon="flag"
          title="Moderation queue"
          detail={`${(moderation.data ?? []).length} items pending review`}
          onPress={() => router.push('/command/trust' as Href)}
        />
        <Row
          icon="people"
          title="Verification queue"
          detail={`${(members.data ?? []).length} visible school memberships`}
          onPress={() => router.push('/command/trust-queue' as Href)}
        />
      </Card>
    </Screen>
  );
}
