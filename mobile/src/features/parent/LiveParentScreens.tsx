import { type Href, router } from 'expo-router';

import { Badge, Body, Button, Card, EmptyState, ErrorText, Grid, Loading, Row, Screen, Stat } from '@/components/ui';
import { CoCurricularRecord } from '@/features/learner/CoCurricularRecord';
import { ChildProgressCard } from '@/features/parent/ChildProgressCard';
import { useMe } from '@/lib/auth/auth-context';
import { useDecideLink, useFamilyLinks } from '@/lib/family/queries';
import { formatMoney } from '@/lib/finance/fees';
import { useInvoices } from '@/lib/finance/queries';
import { dueLabel } from '@/lib/format/dates';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { studentWork } from '@/lib/learning/work';
import { useReports } from '@/lib/reports/queries';
import { isServed } from '@/lib/served';

export function LiveFamilyAcademics() {
  const now = new Date();
  const me = useMe();
  const assignments = useAssignments();
  const submissions = useSubmissions();
  const grades = useGrades();
  const reports = useReports();

  const children = me.data?.children ?? [];
  const work = studentWork(assignments.data ?? [], submissions.data ?? [], grades.data ?? []);
  const publishedReports = (reports.data ?? []).filter((r) => r.is_published);

  return (
    <Screen title="Academics" subtitle="Homework, released marks, learning progress, teacher feedback, the co-curricular record and report cards for your children">
      {me.isPending || assignments.isPending || reports.isPending ? <Loading label="Loading academic records" /> : null}
      <Grid min={180}>
        <Stat label="Linked children" value={String(children.length)} />
        <Stat label="Assignments" value={String(work.length)} />
        <Stat label="Graded work" value={String(work.filter((w) => w.state === 'graded').length)} />
        <Stat label="Report cards" value={String(publishedReports.length)} />
      </Grid>
      <Card title="Your linked children" icon="people">
        {children.length === 0 ? (
          <>
            {isServed('/claim-child') ? (
              <>
                <Body muted>No children linked yet. Claim your child with the code or QR card from their school.</Body>
                <Button label="Claim a child" icon="qr" onPress={() => router.push('/claim-child')} />
              </>
            ) : (
              <Body muted>No children linked yet. Ask your child’s school to link your account.</Body>
            )}
          </>
        ) : null}
        {children.map((c) => (
          <Row key={c.user_id} icon="person" title={c.full_name} detail={c.relationship} badge={<Badge label="Active" tone="good" />} />
        ))}
      </Card>
      <Card title="Assignments & grades" icon="clipboard">
        {work.length === 0 ? <Body muted>No assignments posted for your children’s classes yet.</Body> : null}
        {work.map((w) => (
          <Row
            key={w.assessmentId}
            icon="clipboard"
            title={w.title}
            detail={dueLabel(w.dueAt, now) || 'Assignment'}
            badge={
              w.state === 'graded' ? (
                <Badge label={`${w.score ?? 0} / ${w.maxScore}`} tone="good" />
              ) : (
                <Badge label={w.state === 'submitted' ? 'Submitted' : 'To do'} tone={w.state === 'submitted' ? 'info' : 'warning'} />
              )
            }
          />
        ))}
      </Card>
      {/* Each child's progress in plain words (docs/curriculum-cbc.md, 7d). */}
      <ChildProgressCard enabled={children.length > 0} />
      <CoCurricularRecord />
      <Card title="Published term report cards" icon="book">
        {publishedReports.length === 0 ? <Body muted>No published report cards yet.</Body> : null}
        {publishedReports.map((r) => (
          <Row
            key={r.id}
            icon="clipboard"
            title={`${r.student_name} · ${r.term_name}`}
            detail={r.overall_grade_letter ? `Overall grade ${r.overall_grade_letter}` : 'Published report card'}
            onPress={() => router.push({ pathname: '/report/[id]', params: { id: String(r.id) } })}
          />
        ))}
      </Card>
    </Screen>
  );
}

export function LiveFamilyApprovals() {
  const links = useFamilyLinks();
  const decide = useDecideLink();
  const invoices = useInvoices();
  const pendingLinks = (links.data ?? []).filter((l) => l.status === 'pending');
  const unpaidInvoices = (invoices.data ?? []).filter((i) => i.balance_minor > 0 && i.status !== 'void');

  return (
    <Screen title="Approvals & Family Links" subtitle="Guardian link requests and pending school fee payments">
      {links.isPending || invoices.isPending ? <Loading label="Loading approvals" /> : null}
      {links.isError ? <ErrorText message={links.error.message} /> : null}
      <Card title="Pending guardian link approvals" icon="check">
        {pendingLinks.length === 0 && !links.isPending ? (
          <EmptyState icon="check" title="No pending link requests" body="Any new guardian or school link requests for your family appear here." />
        ) : null}
        {pendingLinks.map((l) => (
          <Row
            key={l.id}
            icon="people"
            title={`${l.student.name} (${l.relationship})`}
            detail={l.parent.email || l.school_name}
            badge={
              <>
                <Button label="Approve" compact icon="check" onPress={() => decide.mutate({ id: l.id, approve: true })} />
                <Button label="Decline" compact variant="secondary" onPress={() => decide.mutate({ id: l.id, approve: false })} />
              </>
            }
          />
        ))}
      </Card>
      <Card title="Pending school fee invoices" icon="wallet">
        {unpaidInvoices.length === 0 ? <Body muted>No unpaid school fee invoices.</Body> : null}
        {unpaidInvoices.map((inv) => (
          <Row
            key={inv.id}
            icon="wallet"
            title={`${inv.student_name} · ${inv.number}`}
            detail={`Balance due: ${formatMoney(inv.balance_minor, inv.currency)}`}
            badge={<Button label="Pay now" compact onPress={() => router.push('/fees' as Href)} />}
          />
        ))}
      </Card>
    </Screen>
  );
}
