/**
 * A class's next steps on a teacher's Learners page (docs/curriculum-cbc.md, 7d; specification §32, §88): each learning
 * outcome any learner needs support on, with those learners grouped by what they need and never ranked, the exercise
 * or activity that can help, and a follow-up the teacher records in the learner's intervention history; then the
 * learners with the most to catch up on and the activities not everyone has handed in.
 */
import { type Href, router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Button, Card, ErrorText, Loading, Row, Type } from '@/components/ui';
import { Space } from '@/constants/maple';
import {
  completionLine,
  learnerSupportLine,
  nextSteps,
  outcomeSupportLine,
  supportNote,
  TEACHER_NOTE,
  type OutcomeSupport,
} from '@/lib/curriculum/reports';
import { useClassSupport } from '@/lib/curriculum/reports-queries';
import { useIntervene } from '@/lib/insights/queries';
import { toast } from '@/lib/toast';

const NEW_WORK = '/teach/assignments/new';

type Person = OutcomeSupport['developing'][number];

const GROUPS = [
  { key: 'further_practice', label: 'Further practice recommended', tone: 'warning' },
  { key: 'developing', label: 'Developing', tone: 'info' },
  { key: 'practice_gap', label: 'Practice shows a gap', tone: 'neutral' },
] as const;

const outcomeKey = (o: OutcomeSupport) => `${o.topic_id}-${o.outcome.id}`;
const needing = (o: OutcomeSupport) => o.further_practice.length + o.developing.length + o.practice_gap.length;

export function ClassSupportCard({ classId }: { classId: number }) {
  const support = useClassSupport(classId);
  const [open, setOpen] = useState<string | null>(null);
  if (classId <= 0) return null;
  if (support.isPending) return <Loading label="Loading this class’s next steps" />;
  if (support.isError) {
    return (
      <Card title="Next steps for this class" icon="target">
        <ErrorText message={support.error.message} />
      </Card>
    );
  }
  const s = support.data;
  const where = [s.level_name, s.subject_name, s.curriculum].filter(Boolean).join(' · ');
  const opened = s.outcomes.find((o) => outcomeKey(o) === open) ?? null;
  return (
    <Card title="Next steps for this class" subtitle={TEACHER_NOTE} icon="target">
      <Type role="meta">{[where, `Assessed on ${s.assessed.done} of ${s.assessed.of} learning outcomes`].filter(Boolean).join(' · ')}</Type>
      <Part title="Learning outcomes">
        {s.outcomes.length === 0 ? <Body muted>{s.assessed.of === 0 ? 'No learning outcomes are set for this class’s subjects on its curriculum yet.' : 'No learner needs support on any learning outcome yet.'}</Body> : null}
        {s.outcomes.map((o) => {
          const n = needing(o);
          const isOpen = opened != null && outcomeKey(opened) === outcomeKey(o);
          return (
            <View key={outcomeKey(o)} style={st.outcome}>
              <Row
                icon="target"
                title={[o.outcome.code, o.outcome.description].filter(Boolean).join(' ')}
                detail={[o.subject_name, o.topic_name, outcomeSupportLine(o)].filter(Boolean).join(' · ')}
                badge={<Badge label={`${n} to support`} tone="warning" />}
                onPress={() => setOpen(isOpen ? null : outcomeKey(o))}
              />
              {isOpen ? <OutcomeDetail classId={classId} outcome={o} /> : null}
            </View>
          );
        })}
      </Part>
      <Part title="Learners to support">
        {s.to_support.length === 0 ? <Body muted>No learner in this class needs extra support yet.</Body> : null}
        {s.to_support.map((l) => (
          <Row
            key={l.learner.id}
            icon="person"
            title={l.learner.name}
            detail={learnerSupportLine(l)}
            onPress={() => router.push({ pathname: '/learners/[id]', params: { id: String(l.learner.id) } })}
          />
        ))}
      </Part>
      <Part title="Activities not everyone has handed in">
        {s.activities.length === 0 ? <Body muted>Every learner has handed in each activity set for this class.</Body> : null}
        {s.activities.map((a) => (
          <Row
            key={`${a.kind ?? ''}-${a.id}`}
            icon="clipboard"
            title={a.title}
            detail={[a.subject_name, completionLine(a), namesLine('Not handed in', a.not_handed_in), namesLine('Returned to improve', a.returned)]
              .filter(Boolean)
              .join(' · ')}
            onPress={() => router.push(`${NEW_WORK}?type=${a.kind ?? 'integration'}&activity=${a.id}` as Href)}
          />
        ))}
      </Part>
    </Card>
  );
}

const namesLine = (label: string, people: readonly Person[]) => (people.length > 0 ? `${label}: ${people.map((p) => p.name).join(', ')}` : '');

/** An opened outcome: its learners by need, each with a follow-up to record, and what can help them. */
function OutcomeDetail({ classId, outcome }: { classId: number; outcome: OutcomeSupport }) {
  const intervene = useIntervene();
  const steps = nextSteps(outcome);

  async function recordFollowUp(p: Person) {
    const res = await intervene.submit({ class: classId, student: p.id, kind: 'remedial_work', note: supportNote(outcome, p.name) });
    if (res.status === 'done') toast(`Follow-up recorded for ${p.name}.`);
    if (res.status === 'failed') toast(res.error.message);
  }

  return (
    <View style={st.detail}>
      {GROUPS.map((g) =>
        outcome[g.key].length === 0 ? null : (
          <View key={g.key} style={st.group}>
            <View style={st.groupLabel}>
              <Badge label={g.label} tone={g.tone} />
            </View>
            {outcome[g.key].map((p) => (
              <Row
                key={p.id}
                icon="person"
                title={p.name}
                badge={<Button label="Record follow-up" compact variant="secondary" busy={intervene.busy} onPress={() => void recordFollowUp(p)} />}
              />
            ))}
          </View>
        ),
      )}
      <Type role="label">What can help</Type>
      {steps.map((step) => (
        <Body key={step}>{step}</Body>
      ))}
      <View style={st.actions}>
        {outcome.exercise ? (
          <Button
            label="Open the exercise"
            icon="doc"
            compact
            variant="secondary"
            onPress={() => router.push(`${NEW_WORK}?type=exercise&exercise=${outcome.exercise?.id}` as Href)}
          />
        ) : (
          <Button label="Write an exercise" icon="plus" compact variant="secondary" onPress={() => router.push(`${NEW_WORK}?type=exercise` as Href)} />
        )}
        {outcome.activity ? (
          <Button
            label="Open the activity"
            icon="bulb"
            compact
            variant="secondary"
            onPress={() => router.push(`${NEW_WORK}?type=${outcome.activity?.kind ?? 'integration'}&activity=${outcome.activity?.id}` as Href)}
          />
        ) : null}
      </View>
    </View>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={st.part}>
      <Type role="label">{title}</Type>
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  part: { gap: Space.xs },
  outcome: { gap: Space.xs },
  detail: { gap: Space.xs, paddingLeft: Space.lg },
  group: { gap: Space.xxs },
  groupLabel: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
});
