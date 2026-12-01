import { Badge, Body, Card, ErrorText, Loading, Row } from '@/components/ui';
import { useMe } from '@/lib/auth/auth-context';
import { tierView, whyLine, worstPerLearner } from '@/lib/ops/present';
import { useRisk } from '@/lib/ops/queries';
import { paidSessionStatus } from '@/lib/tutoring/from-api';
import { useRescueBookings } from '@/lib/tutoring/queries';

const ON_TRACK = 'Doing well with attendance, work and marks.';

/**
 * A parent's dashboard: how each of their children is doing, from Maple's nightly check of attendance,
 * work and marks, with the reason in plain words. Tutors Maple suggests appear in the card beside it.
 */
export function ChildSupportCard() {
  const risk = useRisk('low');
  const me = useMe();
  const bookings = useRescueBookings();
  // Tutoring the parent booked for their children, newest first (the API lists requests first).
  const paid = (bookings.data ?? []).filter((b) => me.data && b.payer === me.data.id).slice(0, 4);
  return (
    <Card title="How your children are doing" subtitle="Checked each night from attendance, work and marks" icon="people">
      {risk.isPending ? <Loading label="Checking how your children are doing" /> : null}
      {risk.isError ? <ErrorText message={risk.error.message} /> : null}
      {risk.isSuccess && risk.data.length === 0 ? (
        <Body muted>Your children’s progress appears here after Maple’s first nightly check, once the school confirms you as their parent.</Body>
      ) : null}
      {worstPerLearner(risk.data ?? []).map((r) => {
        const tier = tierView(r.tier);
        return (
          <Row
            key={r.id}
            icon="person"
            title={r.student.name}
            detail={r.tier === 'low' ? ON_TRACK : whyLine(r.drivers)}
            badge={<Badge label={tier.label} tone={tier.tone} />}
          />
        );
      })}
      {paid.map((b) => (
        <Row key={`session-${b.id}`} icon="calendar" title={`${b.learner_name} · ${b.subject} with ${b.tutor_name}`} detail={paidSessionStatus(b)} />
      ))}
    </Card>
  );
}
