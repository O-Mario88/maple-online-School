import { type Href, router } from 'expo-router';
import { useState } from 'react';

import { Badge, Body, Button, Card, EmptyState, ErrorText, Field, Grid, Loading, Row, Screen, Stat } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { useAccess } from '@/lib/access/access-context';
import { api } from '@/lib/api/client';
import { saveCsv } from '@/lib/files/save-csv';
import { formatMoney } from '@/lib/finance/fees';
import { fetchJournalCsv, useSchoolInvoices, useSchoolPayments, useSummary } from '@/lib/finance/queries';
import { useNetworkApplications, useNetworkSchools } from '@/lib/network/queries';
import { useClasses, useSchools } from '@/lib/school/queries';
import { useMembers, useSetMemberStatus } from '@/lib/school/roster-queries';
import { toast } from '@/lib/toast';

export function LiveAdminAdmissions() {
  const schools = useSchools();
  const members = useMembers();
  const apps = useNetworkApplications();
  const pendingMembers = (members.data ?? []).filter((m) => m.status === 'pending');

  return (
    <Screen title="Admissions & Leads" subtitle="Pending invitations, applications and school onboarding">
      {schools.isPending || members.isPending ? <Loading label="Loading admissions" /> : null}
      <Grid min={180}>
        <Stat label="Pending invites" value={String(pendingMembers.length)} />
        <Stat label="Active members" value={String((members.data ?? []).filter((m) => m.status === 'active').length)} />
        <Stat label="Applications" value={String((apps.data ?? []).length)} />
      </Grid>
      <Card title="Pending invitations" icon="people" action={<Button label="Invite people" compact onPress={() => router.push('/admin/onboarding' as Href)} />}>
        {pendingMembers.length === 0 ? <Body muted>No pending invitations right now.</Body> : null}
        {pendingMembers.map((m) => (
          <Row key={m.id} icon="mail" title={m.full_name} detail={`${m.email} · ${m.role}`} badge={<Badge label="Pending" tone="warning" />} />
        ))}
      </Card>
      <Card title="Network applications" icon="clipboard">
        {(apps.data ?? []).length === 0 ? <Body muted>No incoming School Network applications yet.</Body> : null}
        {(apps.data ?? []).map((a) => (
          <Row key={a.id} icon="clipboard" title={a.school_name} detail={a.shared?.applying_for || 'Application'} badge={<Badge label={a.status} tone="info" />} />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveAdminAccounting({ section = 'overview' }: { section?: 'overview' | 'chart' | 'journals' }) {
  const schools = useSchools();
  const school = (schools.data ?? [])[0] ?? null;
  const summary = useSummary(school?.id ?? null);
  const invoices = useSchoolInvoices(school?.id ?? null);
  const payments = useSchoolPayments(school?.id ?? null);
  const [exporting, setExporting] = useState(false);

  const currency = summary.data?.currency ?? 'UGX';

  async function downloadCsv() {
    if (!school) return;
    setExporting(true);
    try {
      const csv = await fetchJournalCsv(school.id);
      await saveCsv(`school-${school.id}-journal.csv`, csv);
      toast('Journal CSV downloaded.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not export journal.');
    } finally {
      setExporting(false);
    }
  }

  const title = section === 'chart' ? 'Chart of Accounts' : section === 'journals' ? 'Journal Entries' : 'Institutional Accounting';

  return (
    <Screen
      title={title}
      subtitle={school ? `${school.name} · Double-entry school ledger` : 'Double-entry school ledger'}
      actions={<Button label="Export Journal CSV" icon="download" compact busy={exporting} onPress={() => void downloadCsv()} />}>
      {schools.isPending || summary.isPending ? <Loading label="Loading accounting ledger" /> : null}
      <Grid min={180}>
        <Stat label="Billed (1100)" value={summary.data ? formatMoney(summary.data.billed_minor, currency) : '—'} />
        <Stat label="Collected (1000/1010)" value={summary.data ? formatMoney(summary.data.collected_minor, currency) : '—'} />
        <Stat label="Pending payments" value={summary.data ? String(summary.data.pending_payments) : '—'} />
        <Stat label="Outstanding Receivable" value={summary.data ? formatMoney(summary.data.outstanding_minor, currency) : '—'} />
      </Grid>
      <Card title="Double-entry accounts" icon="columns">
        <Row icon="wallet" title="1000 · Cash on Hand & Bank" detail="Asset · Settled fee collections" badge={<Badge label={summary.data ? formatMoney(summary.data.collected_minor, currency) : '—'} tone="good" />} />
        <Row icon="clipboard" title="1100 · Student Fees Receivable" detail="Asset · Outstanding student balances" badge={<Badge label={summary.data ? formatMoney(summary.data.outstanding_minor, currency) : '—'} tone="warning" />} />
        <Row icon="chart" title="4000 · Tuition & School Fee Revenue" detail="Income · Total issued term fees" badge={<Badge label={summary.data ? formatMoney(summary.data.billed_minor, currency) : '—'} tone="info" />} />
      </Card>
      <Card title="Recent payments & ledger entries" icon="doc">
        {(payments.data ?? []).length === 0 ? <Body muted>No payments recorded yet.</Body> : null}
        {(payments.data ?? []).slice(0, 15).map((p) => (
          <Row
            key={p.id}
            icon="wallet"
            title={`${p.student_name} · ${p.receipt_number || `Payment #${p.id}`}`}
            detail={`${p.method} · ${formatMoney(p.amount_minor, p.currency)}`}
            badge={<Badge label={p.status} tone={p.status === 'successful' ? 'good' : p.status === 'failed' ? 'warning' : 'neutral'} />}
          />
        ))}
      </Card>
      <Card title="Issued invoices" icon="clipboard">
        {(invoices.data ?? []).slice(0, 10).map((inv) => (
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

export function LiveAdminGrowth() {
  const schools = useSchools();
  const networkSchools = useNetworkSchools();
  const classes = useClasses();
  const members = useMembers();
  const school = (schools.data ?? [])[0];
  const listing = (networkSchools.data ?? []).find((s) => s.id === school?.id);

  return (
    <Screen title="School Growth & Network" subtitle="Your visibility on the Maple School Network and school activity">
      {schools.isPending || members.isPending ? <Loading label="Loading school growth metrics" /> : null}
      <Grid min={180}>
        <Stat label="Active members" value={String((members.data ?? []).filter((m) => m.status === 'active').length)} />
        <Stat label="Active classes" value={String((classes.data ?? []).length)} />
        <Stat label="Network listing" value={listing ? 'Published' : 'Unlisted'} />
      </Grid>
      <Card title="School Network presence" icon="globe">
        {listing ? (
          <Row
            icon="school"
            title={listing.name}
            detail={`${listing.district || listing.town} · ${listing.levels.join(', ')}`}
            badge={<Badge label="Verified" tone="good" />}
            onPress={() => router.push('/network/school' as Href)}
          />
        ) : (
          <EmptyState icon="school" title="Not yet listed publicly" body="Publish and verify your school profile to appear in the School Network directory." />
        )}
      </Card>
    </Screen>
  );
}

export function LiveAdminScan() {
  const classes = useClasses();

  return (
    <Screen title="Attendance Check-In" subtitle="Select a class to record daily attendance or review the school attendance monitor">
      <Card title="Class registers" icon="qr">
        {(classes.data ?? []).length === 0 ? <Body muted>No classes found. Create classes in Academics first.</Body> : null}
        {(classes.data ?? []).map((c) => (
          <Row
            key={c.id}
            icon="clipboard"
            title={c.title}
            detail={c.class_level_name}
            onPress={() => router.push({ pathname: '/register/[id]', params: { id: String(c.id) } })}
          />
        ))}
      </Card>
      <Button label="Open School Attendance Monitor" variant="secondary" onPress={() => router.push('/admin/attendance' as Href)} />
    </Screen>
  );
}

export function LiveAdminSchoolProfile() {
  const schools = useSchools();
  const school = (schools.data ?? [])[0];
  const [name, setName] = useState(school?.name ?? '');
  const [color, setColor] = useState(school?.primary_color ?? Maple.blue);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    if (!school) return;
    setSaving(true);
    setProblem(null);
    try {
      const { error } = await api.PATCH('/api/v1/institutions/{id}/', {
        params: { path: { id: school.id } },
        body: { name: name.trim() || school.name, primary_color: color.trim() } as never,
      });
      if (error) {
        setProblem((error as { detail?: string }).detail ?? 'Could not save school profile.');
        return;
      }
      await schools.refetch();
      toast('School profile updated.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen title="School Profile" subtitle="Manage your school’s name, brand colour and curriculum settings">
      {schools.isPending ? <Loading label="Loading school profile" /> : null}
      {school ? (
        <Card title={school.name} subtitle={`${school.country_code} · ${school.school_level} · ${school.curriculum_track}`} icon="school">
          <Field label="School name" value={name || school.name} onChangeText={setName} />
          <Field label="Primary colour (hex)" value={color} onChangeText={setColor} placeholder={Maple.blue} />
          <ErrorText message={problem} />
          <Button label="Save changes" icon="check" busy={saving} onPress={() => void save()} />
        </Card>
      ) : null}
    </Screen>
  );
}

export function LiveAdminSettings() {
  const schools = useSchools();
  const members = useMembers();
  const setStatus = useSetMemberStatus();

  return (
    <Screen title="School Settings & Roles" subtitle="Manage staff and learner access across your school">
      {schools.isPending || members.isPending ? <Loading label="Loading school settings" /> : null}
      <Card title="School memberships" icon="people" action={<Button label="Invite staff" compact onPress={() => router.push('/admin/onboarding' as Href)} />}>
        {(members.data ?? []).map((m) => (
          <Row
            key={m.id}
            icon="person"
            title={m.full_name}
            detail={`${m.email} · ${m.role}`}
            badge={
              m.status === 'pending' ? (
                <Badge label="Pending acceptance" tone="warning" />
              ) : (
                <Button
                  label={m.status === 'active' ? 'Suspend' : 'Reactivate'}
                  compact
                  variant="secondary"
                  onPress={() =>
                    void setStatus
                      .submit({ id: m.id, status: m.status === 'active' ? 'suspended' : 'active' })
                      .then((r) => (r.status === 'failed' ? toast(r.error.message) : toast('Membership updated.')))
                  }
                />
              )
            }
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveAdminSubscription() {
  const access = useAccess();
  const schools = useSchools();
  const members = useMembers();
  const school = (schools.data ?? [])[0];

  return (
    <Screen title="Subscription & Capacity" subtitle="Your school’s current Maple plan standing and active member count">
      <Grid min={180}>
        <Stat label="Plan status" value={access.access?.phase ?? school?.subscription_plan ?? 'Active'} />
        <Stat label="Active users" value={String((members.data ?? []).filter((m) => m.status === 'active').length)} />
      </Grid>
      <Card title={school?.name ?? 'School plan'} icon="wallet">
        <Row icon="school" title="Current tier" detail={access.access?.tier ?? school?.subscription_plan ?? 'Standard'} badge={<Badge label="Active" tone="good" />} />
        <Row icon="calendar" title="Trial ends" detail={access.access?.trialEnds || 'Managed by Maple'} />
      </Card>
    </Screen>
  );
}
