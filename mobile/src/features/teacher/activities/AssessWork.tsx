/**
 * One learner's handed-in Activity of Integration or practical in Marking: their plan, response and evidence (for a
 * practical, their record) beside the rubric, where the teacher picks each criterion's level from its descriptors,
 * gives marks where it has them and a comment, then marks the work assessed or returns it for improvement. A
 * practical also records how the teacher saw it done, which a supervised one needs before it is assessed. Only
 * "assessed" records competency evidence, for criteria that assess a learning outcome.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar, Badge, Body, Button, Card, ErrorText, Field, Grid, Loading, Tap, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { EVIDENCE_LABELS, LEVEL_LABELS, LEVELS, type ActivityLevel } from '@/features/learner/subjects/activity';
import { dayMonthYear } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

import { useActivityWork, useAssessActivityWork, type StaffAttempt } from './activities-api';
import { assessmentProblems, emptyAssessment, setBasisScore, setCriterion, setScore, toAssessmentInput, type AssessmentDraft, type AssessmentOutcome, type RubricCriterion } from './assessment';
import { BasisScoring } from './BasesForms';
import { GridScoring } from './ScoreGridForms';
import { SUPERVISION_LABELS } from './practical-form';
import { VerifyPractical } from './VerifyPractical';

export function AssessWork({ id, waiting, onDone }: { id: number; waiting: number; onDone: () => void }) {
  const work = useActivityWork(id);
  if (!work.data) return work.error ? <ErrorText message={work.error.message} /> : <Loading label="Loading the work" />;
  return <Assess key={work.data.id} work={work.data} waiting={waiting} onDone={onDone} />;
}

function Assess({ work, waiting, onDone }: { work: StaffAttempt; waiting: number; onDone: () => void }) {
  const a = work.activity;
  const criteria = a.rubric.criteria;
  const assess = useAssessActivityWork(work.id);
  const bases = a.rubric.bases;
  const [draft, setDraft] = useState<AssessmentDraft>(() => emptyAssessment(criteria, bases.length));
  const [problems, setProblems] = useState<string[]>([]);
  const edit = (next: AssessmentDraft) => {
    setDraft(next);
    setProblems([]);
  };

  const practical = a.kind === 'practical' ? a.practical : null;
  const grid = a.rubric.score_grid;
  const needsVerification = practical?.supervision === 'supervised' && !work.verification;
  const noun = practical ? 'practical' : 'work';

  const send = async (outcome: AssessmentOutcome) => {
    const wrong = assessmentProblems(draft, criteria, outcome, a.allow_revision, needsVerification, grid !== null, bases.length);
    setProblems(wrong);
    if (wrong.length > 0) return;
    try {
      await assess.mutateAsync(toAssessmentInput(draft, criteria, outcome));
      toast(outcome === 'assessed' ? `Assessed ${work.learner_name}’s ${noun}.` : `Returned ${work.learner_name}’s ${noun} for improvement.`);
      onDone();
    } catch {
      // The API's reason shows under the buttons.
    }
  };

  const handedIn = work.submitted_at ? ` · handed in ${dayMonthYear(work.submitted_at)}` : '';
  const again = work.submissions > 1 ? ` · hand-in ${work.submissions}` : '';
  return (
    <Grid min={360}>
      <Card title={work.learner_name} subtitle={`${a.title}${handedIn}${again}`} action={<Avatar name={work.learner_name} size={36} />}>
        <View style={st.badges}>
          <Badge label={practical ? 'Practical' : 'Activity of Integration'} tone="accent" />
          {practical ? <Badge label={SUPERVISION_LABELS[practical.supervision]} tone={practical.supervision === 'supervised' ? 'warning' : 'neutral'} /> : null}
          <Badge label={`${a.class_name} · ${a.subject_name}`} />
          {a.construct ? <Badge label={`Construct ${a.construct.number} · ${a.construct.name}`} /> : null}
        </View>
        {work.plan ? <Answer label="Plan" text={work.plan} /> : null}
        {work.response ? <Answer label="Response" text={work.response} /> : null}
        {a.evidence_kinds.map((k) => <Answer key={k} label={EVIDENCE_LABELS[k]} text={work.evidence[k]?.text ?? ''} />)}
        {work.reflection ? <Answer label="Reflection on earlier feedback" text={work.reflection} /> : null}
      </Card>
      <Card title="Assess against the rubric" icon="clipboard" subtitle="Maple’s formative levels, not a national grade.">
        {criteria.map((c) => (
          <CriterionAssess key={c.id} c={c} own={work.self_assessment[String(c.id)]} draft={draft} onChange={edit} />
        ))}
        {bases.length > 0 ? <BasisScoring bases={bases} scores={draft.basisScores} onChange={(i, score) => edit(setBasisScore(draft, i, score))} /> : null}
        {grid ? <GridScoring grid={grid} scores={draft.scores} onChange={(part, score) => edit(setScore(draft, part, score))} /> : null}
        {practical ? <VerifyPractical work={work} draft={draft.verification} onChange={(verification) => edit({ ...draft, verification })} /> : null}
        <Field label="Feedback to the learner" hint={a.allow_revision ? 'Needed when you return the work for improvement.' : undefined} value={draft.feedback} onChangeText={(feedback) => edit({ ...draft, feedback })} multiline maxLength={5000} />
        <ErrorText message={problems.length > 0 ? problems.join(' ') : assess.error?.message} />
        <View style={st.actions}>
          {a.allow_revision ? <Button label="Return for Improvement" variant="secondary" icon="undo" onPress={() => send('returned')} busyLabel="Returning…" /> : null}
          <Button label="Mark as Assessed" icon="check" onPress={() => send('assessed')} busyLabel="Saving…" />
        </View>
        <Type role="meta">{waiting === 1 ? `This is the only ${practical ? 'practical' : 'activity'} waiting.` : `${waiting} ${practical ? 'practicals' : 'activities'} waiting, oldest first.`}</Type>
      </Card>
    </Grid>
  );
}

interface CriterionAssessProps {
  c: RubricCriterion;
  own?: ActivityLevel;
  draft: AssessmentDraft;
  onChange: (d: AssessmentDraft) => void;
}

export function CriterionAssess({ c, own, draft, onChange }: CriterionAssessProps) {
  const mark = draft.criteria[c.id];
  const ownLabel = own ? LEVEL_LABELS[own] : '';
  return (
    <View style={st.criterion} accessibilityRole="radiogroup" accessibilityLabel={c.name}>
      <Type role="label">{c.name}</Type>
      {c.competency ? <Type role="meta">Assesses: {c.competency}</Type> : null}
      {c.evidence ? <Type role="meta">Look for: {c.evidence}</Type> : null}
      {ownLabel ? <Type role="meta">The learner’s own view: {ownLabel}</Type> : null}
      <View style={st.options}>
        {LEVELS.map((l) => {
          const on = mark?.level === l;
          return (
            <Tap key={l} role="radio" checked={on} label={`${c.name}: ${LEVEL_LABELS[l]}`} onPress={() => onChange(setCriterion(draft, c.id, { level: l }))} style={[st.option, on && st.optionOn]} hoverStyle={st.optionHover}>
              <Type role="label">{LEVEL_LABELS[l]}</Type>
              <Type role="meta">{c.descriptors[l]}</Type>
            </Tap>
          );
        })}
      </View>
      <View style={st.row}>
        {c.max_marks !== null ? (
          <View style={st.marks}>
            <Field label={`Marks out of ${c.max_marks}`} value={mark?.marks ?? ''} onChangeText={(marks) => onChange(setCriterion(draft, c.id, { marks }))} keyboardType="number-pad" />
          </View>
        ) : null}
        <View style={st.grow}>
          <Field label="Comment" value={mark?.comment ?? ''} onChangeText={(comment) => onChange(setCriterion(draft, c.id, { comment }))} maxLength={1000} />
        </View>
      </View>
    </View>
  );
}

export function Answer({ label, text }: { label: string; text: string }) {
  return (
    <View style={st.answer}>
      <Type role="label">{label}</Type>
      {text ? <Body>{text}</Body> : <Body muted>Nothing written.</Body>}
    </View>
  );
}

const MARKS_WIDTH = 140;

const st = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  answer: { gap: Space.xxs },
  criterion: { gap: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  option: { flexGrow: 1, flexBasis: 160, gap: Space.xxs, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.white },
  optionOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  optionHover: { borderColor: Maple.blue },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  marks: { width: MARKS_WIDTH },
  grow: { flexGrow: 1, flexBasis: 200 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Space.xs },
});
