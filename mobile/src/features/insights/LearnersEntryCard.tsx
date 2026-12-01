import { router } from 'expo-router';

import { Badge, Body, Card, ErrorText, Loading, Row } from '@/components/ui';
import { tierView, whyLine, worstPerLearner } from '@/lib/ops/present';
import { useRisk } from '@/lib/ops/queries';
import { useClasses } from '@/lib/school/queries';

/** How many flagged learners the dashboard lists before the class links. */
const SHOWN = 5;

/**
 * The teacher's and school leader's dashboard card: the learners Maple's nightly check flagged (worst
 * first, each with why in plain words), then each class's "learners who need you" view.
 */
export function LearnersEntryCard() {
  const classes = useClasses();
  const risk = useRisk('watch');
  const flagged = worstPerLearner(risk.data ?? []);
  const needSupport = flagged.filter((r) => r.tier === 'high' || r.tier === 'critical').length;
  return (
    <Card title="Learners who need you" subtitle="Attendance, missing work and marks, checked each night, with one tap to act" icon="people">
      {risk.isError ? <ErrorText message={risk.error.message} /> : null}
      {risk.isSuccess ? (
        <Body muted>
          {flagged.length === 0 ? 'Nobody flagged in the last nightly check.' : `${needSupport} need support · ${flagged.length - needSupport} to keep an eye on`}
        </Body>
      ) : null}
      {flagged.slice(0, SHOWN).map((r) => {
        const tier = tierView(r.tier);
        return (
          <Row
            key={r.id}
            icon="person"
            title={`${r.student.name} · ${r.score}/100`}
            detail={whyLine(r.drivers)}
            badge={<Badge label={tier.label} tone={tier.tone} />}
          />
        );
      })}
      {classes.isPending ? (
        <Loading label="Loading your classes" />
      ) : classes.isError ? (
        <ErrorText message={classes.error.message} />
      ) : classes.data.length === 0 ? (
        <Body muted>No classes yet.</Body>
      ) : (
        classes.data.map((c) => (
          <Row
            key={c.id}
            icon="people"
            title={c.title}
            detail="See who needs you"
            onPress={() => router.push({ pathname: '/learners/[id]', params: { id: String(c.id), title: c.title } })}
          />
        ))
      )}
    </Card>
  );
}
