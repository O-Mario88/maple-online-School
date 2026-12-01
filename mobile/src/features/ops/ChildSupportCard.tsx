import { Badge, Body, Card, ErrorText, Loading, Row } from '@/components/ui';
import { tierView, whyLine, worstPerLearner } from '@/lib/ops/present';
import { useRisk } from '@/lib/ops/queries';

const ON_TRACK = 'Doing well with attendance, work and marks.';

/**
 * A parent's dashboard: how each of their children is doing, from Maple's nightly check of attendance,
 * work and marks, with the reason in plain words. Tutors Maple suggests appear in the card beside it.
 */
export function ChildSupportCard() {
  const risk = useRisk('low');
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
    </Card>
  );
}
