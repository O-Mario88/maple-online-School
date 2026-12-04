/**
 * Where the teacher's application to teach stands, for their Verification page (/teach/verification):
 * not sent yet (with how much is still needed), being reviewed, approved, or declined with Maple's
 * reason. It opens the application at /teachers/apply. Accounts that aren't teacher accounts see nothing.
 */
import { router } from 'expo-router';

import { Badge, Body, Button, Card, Loading } from '@/components/ui';

import type { Status } from './application';
import { useTeacherApplication } from './application-api';

const STANDING: Readonly<Record<Status, { label: string; tone: 'neutral' | 'info' | 'good' | 'warning'; action: string }>> = {
  draft: { label: 'Not sent yet', tone: 'warning', action: 'Continue your application' },
  submitted: { label: 'Being reviewed', tone: 'info', action: 'See your application' },
  approved: { label: 'Approved', tone: 'good', action: 'See your application' },
  declined: { label: 'Declined', tone: 'warning', action: 'Update your application' },
};

function bodyOf(status: Status, missing: number, reason: string): string {
  if (status === 'submitted') return "Maple is reviewing your application. We'll tell you in your inbox once a decision is made.";
  if (status === 'approved') return 'Maple approved your application, and your account shows as a verified teacher.';
  if (status === 'declined') return `Maple declined your application: ${reason} You can update it and submit it again.`;
  if (missing === 0) return 'Your application is complete. Review it and submit it to Maple.';
  return `Apply to teach on Maple: ${missing} ${missing === 1 ? 'thing' : 'things'} still needed before you can submit it.`;
}

export function ApplicationStatusCard() {
  const state = useTeacherApplication(true);
  if (state.status === 'not_teacher') return null;
  if (state.status === 'loading') return <Loading label="Loading your teaching application" />;
  if (state.status === 'failed') {
    return (
      <Card title="Teaching application" icon="clipboard">
        <Body muted>Your application didn&apos;t load.</Body>
        <Button label="Try again" icon="restart" variant="secondary" onPress={state.retry} />
      </Card>
    );
  }
  const app = state.application;
  const standing = STANDING[app.status];
  return (
    <Card title="Teaching application" icon="clipboard" action={<Badge label={standing.label} tone={standing.tone} />}>
      <Body>{bodyOf(app.status, app.missing.length, app.declineReason)}</Body>
      <Button label={standing.action} icon="arrowRight" variant={app.status === 'draft' || app.status === 'declined' ? 'primary' : 'secondary'} onPress={() => router.push('/teachers/apply')} />
    </Card>
  );
}
