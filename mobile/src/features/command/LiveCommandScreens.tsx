import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { useState } from 'react';

import { Badge, Body, Button, Card, EmptyState, ErrorText, Field, Grid, Loading, Row, Screen, Stat } from '@/components/ui';
import { API_URL, api } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useProgramme } from '@/lib/curriculum/queries';
import { formatMoney } from '@/lib/finance/fees';
import { useInvoices, useSchoolPayments, useSummary } from '@/lib/finance/queries';
import { useInbox } from '@/lib/inbox/queries';
import { useLiveSessions } from '@/lib/lessons/queries';
import { useThreads } from '@/lib/messages/queries';
import { useModerate, useModeration } from '@/lib/network/feed-queries';
import { useNetworkSchools } from '@/lib/network/queries';
import { useClassLevels, useClasses, useSchools } from '@/lib/school/queries';
import { useMembers } from '@/lib/school/roster-queries';
import { toast } from '@/lib/toast';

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

async function adminVerify(path: string, label: string) {
  const { error } = await api.POST(path as never, {} as never);
  if (error) {
    toast((error as { detail?: string }).detail ?? `Could not verify ${label}.`);
    return false;
  }
  toast(`${label} verified.`);
  return true;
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

export function LiveCommandVerificationQueue() {
  const [accountId, setAccountId] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [busy, setBusy] = useState(false);
  const schools = useNetworkSchools();
  const members = useMembers();

  async function verifyAccountById() {
    const id = Number(accountId.trim());
    if (!Number.isInteger(id) || id <= 0) {
      toast('Enter a valid numeric user account ID.');
      return;
    }
    setBusy(true);
    try {
      const ok = await adminVerify(`/api/v1/accounts/${id}/verify/`, `Account #${id}`);
      if (ok) setAccountId('');
    } finally {
      setBusy(false);
    }
  }

  async function verifySchoolById(id: number) {
    setBusy(true);
    try {
      await adminVerify(`/api/v1/institutions/${id}/verify/`, `School #${id}`);
      await schools.refetch();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Verification Queue" subtitle="Verify self-registered teacher/founder accounts and schools (T-11 / D4)">
      <Card title="Verify an educator or founder account" icon="verified">
        <Field label="Account ID" value={accountId} onChangeText={setAccountId} keyboardType="numeric" placeholder="e.g. 42" />
        <Button label="Verify account" icon="check" busy={busy} onPress={() => void verifyAccountById()} />
      </Card>
      <Card title="Verify a school institution" icon="school">
        <Field label="Institution ID" value={schoolId} onChangeText={setSchoolId} keyboardType="numeric" placeholder="e.g. 9" />
        <Button
          label="Verify school"
          icon="check"
          busy={busy}
          onPress={() => {
            const id = Number(schoolId.trim());
            if (!Number.isInteger(id) || id <= 0) toast('Enter a valid numeric school ID.');
            else void verifySchoolById(id).then(() => setSchoolId(''));
          }}
        />
      </Card>
      <Card title="Recent memberships visible to admin" icon="people">
        {(members.data ?? []).slice(0, 12).map((m) => (
          <Row
            key={m.id}
            icon="person"
            title={`${m.full_name} (#${m.user})`}
            detail={`${m.email} · ${m.institution_name} · ${m.role}`}
            badge={<Button label="Verify user" compact variant="secondary" onPress={() => void adminVerify(`/api/v1/accounts/${m.user}/verify/`, m.full_name)} />}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveCommandInstitutions() {
  const networkSchools = useNetworkSchools();
  const mySchools = useSchools();
  const [name, setName] = useState('');
  const [country, setCountry] = useState<'UG' | 'KE' | 'RW'>('UG');
  const [busy, setBusy] = useState(false);

  async function createSchool() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const { error } = await api.POST('/api/v1/institutions/', {
        body: { name: name.trim(), country_code: country, school_level: 'secondary' },
      });
      if (error) {
        toast((error as { detail?: string }).detail ?? 'Could not create school.');
        return;
      }
      setName('');
      await Promise.all([networkSchools.refetch(), mySchools.refetch()]);
      toast('School created.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Institutions Directory" subtitle="Onboard schools and manage verified School Network listings">
      <Card title="Onboard a new school" icon="plus">
        <Field label="School name" value={name} onChangeText={setName} placeholder="e.g. Kampala Science High" />
        <Field
          label="Country code (UG, KE, RW)"
          value={country}
          onChangeText={(v) => {
            const upper = v.toUpperCase();
            if (upper === 'UG' || upper === 'KE' || upper === 'RW') setCountry(upper);
          }}
          autoCapitalize="characters"
        />
        <Button label="Create school" icon="check" busy={busy} onPress={() => void createSchool()} />
      </Card>
      <Card title="Verified School Network listings" icon="school">
        {networkSchools.isPending ? <Loading label="Loading schools" /> : null}
        {(networkSchools.data ?? []).map((s) => (
          <Row
            key={s.id}
            icon="school"
            title={s.name}
            detail={`${s.district || s.town} · ${s.levels.join(', ')}`}
            badge={<Badge label="Verified" tone="good" />}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveCommandCurricula() {
  const ug = useProgramme('UG');
  const ke = useProgramme('KE');
  const rw = useProgramme('RW');
  const levels = useClassLevels();

  return (
    <Screen title="National Curricula" subtitle="Live curriculum programmes and canonical class levels from PostgreSQL">
      {ug.isPending || levels.isPending ? <Loading label="Loading curricula" /> : null}
      <Card title="Programmes" icon="book">
        {[ug.data, ke.data, rw.data].filter(Boolean).map((p) => (
          <Row
            key={p!.country}
            icon="globe"
            title={p!.country}
            detail={`${p!.tracks.length} curriculum tracks configured`}
          />
        ))}
      </Card>
      <Card title="Canonical class levels" icon="layers">
        {(levels.data ?? []).map((lv) => (
          <Row key={lv.id} icon="book" title={lv.name} detail={`Canonical grade ${lv.internal_canonical_grade}`} />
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

export function LiveCommandFinance({ title = 'Platform Finance' }: { title?: string }) {
  const schools = useSchools();
  const school = (schools.data ?? [])[0] ?? null;
  const summary = useSummary(school?.id ?? null);
  const invoices = useInvoices();
  const payments = useSchoolPayments(school?.id ?? null);
  const currency = summary.data?.currency ?? 'UGX';

  return (
    <Screen title={title} subtitle="Read-only finance ledger, school collections and issued invoices (D14)">
      {invoices.isPending ? <Loading label="Loading finance records" /> : null}
      <Grid min={180}>
        <Stat label="Billed" value={summary.data ? formatMoney(summary.data.billed_minor, currency) : '—'} />
        <Stat label="Collected" value={summary.data ? formatMoney(summary.data.collected_minor, currency) : '—'} />
        <Stat label="Outstanding" value={summary.data ? formatMoney(summary.data.outstanding_minor, currency) : '—'} />
        <Stat label="Visible invoices" value={String((invoices.data ?? []).length)} />
      </Grid>
      <Card title="Recent payments" icon="wallet">
        {(payments.data ?? []).length === 0 ? <Body muted>No payments recorded in visible schools yet.</Body> : null}
        {(payments.data ?? []).slice(0, 15).map((p) => (
          <Row
            key={p.id}
            icon="wallet"
            title={`${p.student_name} · ${p.receipt_number || `#${p.id}`}`}
            detail={`${p.method} · ${formatMoney(p.amount_minor, p.currency)}`}
            badge={<Badge label={p.status} tone={p.status === 'successful' ? 'good' : 'neutral'} />}
          />
        ))}
      </Card>
      <Card title="Invoices" icon="clipboard">
        {(invoices.data ?? []).slice(0, 15).map((inv) => (
          <Row
            key={inv.id}
            icon="clipboard"
            title={`${inv.student_name} · ${inv.number}`}
            detail={`Balance: ${formatMoney(inv.balance_minor, inv.currency)}`}
            badge={<Badge label={inv.status} />}
          />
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
