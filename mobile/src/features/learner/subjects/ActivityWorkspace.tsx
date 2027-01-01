/**
 * An Activity of Integration as a learner does it, inside the subject's Activities of Integration tab
 * (docs/curriculum-cbc.md §9, part 5a). The brief comes first: the situation, the steps, the skills it builds,
 * what to hand in and how the work is assessed. Then the learner's own work: they start it, write a plan, their
 * response and each kind of evidence, say where they think they are on each criterion, save a draft and hand it
 * in. Once a teacher returns or assesses it, their feedback and levels sit beside the learner's own view, returned
 * work can be improved and handed in again, and the learner writes a reflection. The activity sits in the address
 * (?activity=), so Back returns here.
 *
 * A practical (part 5c, spec §30) opens here too, from the subject's Practicals tab (?practical=): its objectives,
 * preparation, safety precautions, procedure, what learners need and another way to do it come first, and the
 * learner records their observations, data, analysis and conclusion. A teacher who saw it done verifies it, and
 * the learner reads how and by whom.
 */
import { type Href, router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Banner, Button, ErrorText, Field, Loading, Tap, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { pageFor } from '@/features/learner/activity/activity-live';
import { rubricNote } from '@/lib/curriculum/score-grid';
import { dayMonthYear, timeOfDay } from '@/lib/format/dates';
import { mockData } from '@/lib/mock';
import { ChangedElsewhereError } from '@/lib/work/changed-elsewhere';
import { useKeptBoxes, useKeptText } from '@/lib/work/kept-words';

import {
  type ActivityAttempt,
  type ActivityDetail,
  type ActivityDraft,
  type ActivityLevel,
  attemptBadge,
  boxesOf,
  canChange,
  criterionResults,
  draftFrom,
  draftOf,
  EVIDENCE_LABELS,
  EVIDENCE_PROMPTS,
  LEVEL_LABELS,
  LEVELS,
  mapleLabel,
  missingEvidence,
  toAttemptInput,
  verificationLine,
} from './activity';
import { BasesGuide, BasesScoresView } from './BasesParts';
import { GridGuide, GridScoresView } from './ScoreGridParts';
import { Heading } from './SubjectParts';
import { useActivityWork, useLearnerActivity } from './subjects-api';

/** A build on the Go API, not the design build with its sample. */
const REAL_BUILD = mockData() === null;

interface ActivityWorkspaceProps {
  subjectKey: string;
  activity: number;
  /** Opened from the Practicals tab (?practical=) rather than Activities of Integration (?activity=). */
  practical?: boolean;
  /** Where the back button goes when the workspace is not inside the subject page's lists. */
  onLeave?: () => void;
}

export function ActivityWorkspace({ subjectKey, activity, practical = false, onLeave }: ActivityWorkspaceProps) {
  const view = useLearnerActivity(subjectKey, activity);
  const leave = onLeave ?? (() => router.setParams(practical ? { practical: undefined } : { activity: undefined }));
  // An Activity of Integration answered task by task has its own page (Edwin's design of 24 Dec 2026), wherever on
  // the subject page it was opened from. The design build keeps this workspace's sample.
  const page = REAL_BUILD && !practical && view.data ? pageFor(subjectKey, view.data.activity) : null;
  useEffect(() => {
    if (!page) return;
    // Closed here first, so going back shows the subject's list and does not send the learner away again.
    router.setParams({ activity: undefined });
    router.push(page as Href);
  }, [page]);
  const back = <Button label={practical ? 'All practicals' : 'All activities'} variant="tertiary" size="compact" onPress={leave} />;
  const icon = practical ? 'flask' : 'bulb';
  if (view.isPending) return <Loading label={practical ? 'Loading the practical' : 'Loading the activity'} />;
  if (view.isError) {
    return (
      <View style={st.stack}>
        <Heading icon={icon} title={practical ? 'Practical' : 'Activity of Integration'} action={back} />
        <ErrorText message={view.error.message} />
        <View style={st.row}>
          <Button label="Try again" variant="secondary" size="compact" onPress={() => void view.refetch()} />
        </View>
      </View>
    );
  }
  if (page) return <Loading label="Loading the activity" />;
  const { activity: a, attempt } = view.data;
  return (
    <View style={st.stack}>
      <Heading icon={icon} title={a.title} action={back} />
      {a.practical ? <PracticalBrief activity={a} brief={a.practical} attempt={attempt} /> : <Brief activity={a} attempt={attempt} />}
      <Rubric activity={a} />
      <Work key={`${attempt?.id ?? 0}-${attempt?.status ?? ''}`} subjectKey={subjectKey} activity={a} attempt={attempt} />
    </View>
  );
}

/** What the activity asks: its framing, outcomes, situation, steps, skills and what to hand in. */
function Brief({ activity: a, attempt }: { activity: ActivityDetail; attempt: ActivityAttempt | null }) {
  const badge = attemptBadge(attempt?.status ?? '');
  const facts = [a.subject_name, a.class_name, a.minutes ? `About ${a.minutes} minutes` : '', a.due_at ? `Due ${dayMonthYear(a.due_at)}` : '', a.origin === 'school' ? a.school_name : ''].filter(Boolean).join(' · ');
  return (
    <View style={st.stack}>
      <View style={st.band}>
        <View style={st.badges}>
          <Badge label="Activity of Integration" tone="info" />
          {a.origin === 'maple' ? <Badge label={mapleLabel(a, 'activity')} tone={a.outcomes_verified ? 'accent' : 'neutral'} /> : null}
          {a.status === 'archived' ? <Badge label="Closed" tone="neutral" /> : null}
          {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
        </View>
        {a.framing ? <Type role="body">{a.framing}</Type> : null}
        <Type role="meta">{facts}</Type>
      </View>
      {a.outcomes.length > 0 ? (
        <Block title="Learning outcomes">
          {a.outcomes_verified ? null : (
            <View style={st.badges}>
              <Badge label="Awaiting verification" tone="warning" />
              <Type role="meta">Maple has not yet checked these against the NCDC syllabus.</Type>
            </View>
          )}
          {a.outcomes.map((o) => (
            <Bullet key={o.id} text={o.description} />
          ))}
        </Block>
      ) : null}
      <Block title="The situation">
        <Type role="body">{a.scenario}</Type>
        {a.supporting_info ? <Type role="bodySecondary">{a.supporting_info}</Type> : null}
      </Block>
      {a.tasks.length > 0 ? (
        <Block title="What to do">
          {a.tasks.map((task, i) => (
            <View key={i} style={st.step}>
              <View style={st.stepNumber}>
                <Type role="label" tone="onDark">
                  {String(i + 1)}
                </Type>
              </View>
              <Type role="body" style={st.grow}>
                {task}
              </Type>
            </View>
          ))}
        </Block>
      ) : null}
      {a.elements.length > 0 ? (
        <Block title="Skills and issues it builds">
          <View style={st.badges}>
            {a.elements.map((e) => (
              <Badge key={e.id} label={e.name} tone="neutral" />
            ))}
          </View>
        </Block>
      ) : null}
      <Block title="What to hand in">
        {a.expected_output ? <Type role="body">{a.expected_output}</Type> : null}
        {a.evidence_kinds.map((k) => (
          <Bullet key={k} text={`${EVIDENCE_LABELS[k]}: ${EVIDENCE_PROMPTS[k]}`} />
        ))}
        {a.materials ? <Type role="meta">{`You will need: ${a.materials}`}</Type> : null}
      </Block>
    </View>
  );
}

type PracticalDetail = NonNullable<ActivityDetail['practical']>;

/** What a practical asks, in the order a learner meets it: why, getting ready, staying safe, then the procedure. */
function PracticalBrief({ activity: a, brief, attempt }: { activity: ActivityDetail; brief: PracticalDetail; attempt: ActivityAttempt | null }) {
  const badge = attemptBadge(attempt?.status ?? '');
  const facts = [a.subject_name, a.class_name, a.minutes ? `About ${a.minutes} minutes` : '', a.due_at ? `Due ${dayMonthYear(a.due_at)}` : '', a.origin === 'school' ? a.school_name : ''].filter(Boolean).join(' · ');
  return (
    <View style={st.stack}>
      <View style={st.band}>
        <View style={st.badges}>
          <Badge label="Practical" tone="info" />
          <Badge label={brief.supervision === 'supervised' ? 'With your teacher' : 'On your own'} tone="neutral" />
          {a.origin === 'maple' ? <Badge label={mapleLabel(a, 'practical')} tone={a.outcomes_verified ? 'accent' : 'neutral'} /> : null}
          {a.status === 'archived' ? <Badge label="Closed" tone="neutral" /> : null}
          {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
        </View>
        {a.framing ? <Type role="body">{a.framing}</Type> : null}
        <Type role="meta">{facts}</Type>
      </View>
      <Block title="What you will find out">
        {brief.objectives.map((o, i) => (
          <Bullet key={i} text={o} />
        ))}
        {a.scenario ? <Type role="bodySecondary">{a.scenario}</Type> : null}
      </Block>
      <Banner tone="warning" title="Stay safe" body={brief.safety} />
      {brief.supervision === 'supervised' ? <Type role="meta">Carry this out with your teacher watching, in class or in a live lesson. They record that they saw it done.</Type> : null}
      {a.materials || brief.preparation ? (
        <Block title="Before you start">
          {a.materials ? <Answer label="You will need" text={a.materials} /> : null}
          {brief.preparation ? <Answer label="Preparation" text={brief.preparation} /> : null}
        </Block>
      ) : null}
      <Block title="Procedure">
        {a.tasks.map((task, i) => (
          <View key={i} style={st.step}>
            <View style={st.stepNumber}>
              <Type role="label" tone="onDark">
                {String(i + 1)}
              </Type>
            </View>
            <Type role="body" style={st.grow}>
              {task}
            </Type>
          </View>
        ))}
      </Block>
      {brief.alternative ? (
        <Block title="Another way to do it">
          <Type role="bodySecondary">{brief.alternative}</Type>
          <Type role="meta">If you cannot do the practical as written, do it this way and tell your teacher.</Type>
        </Block>
      ) : null}
      <Block title="What to record">
        {a.evidence_kinds.map((k) => (
          <Bullet key={k} text={`${EVIDENCE_LABELS[k]}: ${EVIDENCE_PROMPTS[k]}`} />
        ))}
      </Block>
    </View>
  );
}

/** How the work is assessed: each criterion with what to look for at each of Maple's levels. */
export function Rubric({ activity: a }: { activity: ActivityDetail }) {
  if (a.rubric.criteria.length === 0) return null;
  return (
    <Block title="How your work is assessed">
      {a.rubric.objective ? <Type role="bodySecondary">{a.rubric.objective}</Type> : null}
      {a.rubric.criteria.map((c) => (
        <View key={c.id} style={st.criterion}>
          <View style={st.badges}>
            <Type role="label" style={st.name}>
              {c.name}
            </Type>
            {c.max_marks ? <Type role="meta">{`${c.max_marks} marks`}</Type> : null}
          </View>
          {c.competency ? <Type role="meta">{`Outcome: ${c.competency}`}</Type> : null}
          {c.evidence ? <Type role="meta">{`Look for: ${c.evidence}`}</Type> : null}
          <View style={st.levels}>
            {LEVELS.map((l) => (
              <View key={l} style={st.level}>
                <Type role="meta">{LEVEL_LABELS[l]}</Type>
                <Type role="bodySecondary">{c.descriptors[l]}</Type>
              </View>
            ))}
          </View>
        </View>
      ))}
      {a.rubric.score_grid ? <GridGuide grid={a.rubric.score_grid} /> : null}
      {a.rubric.bases.length > 0 ? <BasesGuide bases={a.rubric.bases} construct={a.construct} /> : null}
      <Type role="meta">{rubricNote(a.rubric.score_grid !== null)}</Type>
    </Block>
  );
}

interface WorkProps {
  subjectKey: string;
  activity: ActivityDetail;
  attempt: ActivityAttempt | null;
}

const JOINED = 'You also wrote in this work on another device. The words from both are here now. Check them, then save again.';

/** The learner's work: start, write, save and hand in; then the feedback, improvement and reflection. */
function Work({ subjectKey, activity: a, attempt }: WorkProps) {
  const work = useActivityWork(subjectKey, a.id);
  const editable = canChange(a, attempt);
  const saved = draftOf(a, attempt);
  const [boxes, setBoxes] = useKeptBoxes(attempt && editable ? `attempt.${attempt.id}.work` : null, boxesOf(saved), work.save.isPending || work.submit.isPending);
  const [views, setViews] = useState(saved.views);
  const draft = draftFrom(boxes, views);
  const setDraft = (next: ActivityDraft) => setBoxes(boxesOf(next));
  const error = [work.start, work.save, work.submit, work.reflect].find((m) => m.isError)?.error;
  const failed = error instanceof ChangedElsewhereError ? JOINED : (error?.message ?? null);
  const practical = a.kind === 'practical';
  const yours = practical ? 'Your record' : 'Your work';

  if (!attempt) {
    if (!editable) return <Type role="bodySecondary">{practical ? 'This practical is closed.' : 'This activity is closed.'}</Type>;
    return (
      <Block title={yours}>
        <Type role="bodySecondary">
          {practical ? 'Read the safety precautions, the procedure and the rubric, then start. Your record saves as a draft until you hand it in.' : 'Read the situation and the rubric, then start. Your work saves as a draft until you hand it in.'}
        </Type>
        <ErrorText message={failed} />
        <View style={st.row}>
          <Button label={practical ? 'Start Practical' : 'Start Activity'} icon="arrowRight" onPress={() => work.start.mutateAsync()} />
        </View>
      </Block>
    );
  }

  const missing = missingEvidence(a, draft);
  const save = async () => {
    try {
      await work.save.mutateAsync(toAttemptInput(a, draft));
    } catch (e) {
      // What the other device saved comes in here, beside these words, for the learner to check.
      if (e instanceof ChangedElsewhereError) await work.readAgain();
      throw e;
    }
  };
  const handIn = async () => {
    await save();
    await work.submit.mutateAsync();
  };
  return (
    <View style={st.stack}>
      {attempt.verification ? <Banner tone="good" title={verificationLine(attempt.verification)} body={[attempt.verification.alternative_used ? 'You did it the other way.' : '', attempt.verification.note].filter(Boolean).join(' ') || undefined} /> : null}
      <Feedback activity={a} attempt={attempt} />
      {editable ? (
        <Block title={attempt.status === 'returned' ? 'Improve and hand in again' : yours}>
          {practical ? null : <Field label="Your plan" hint="How you will tackle the steps." multiline value={draft.plan} onChangeText={(plan) => setDraft({ ...draft, plan })} />}
          {practical ? null : <Field label="Your response" hint="Work through the steps here." multiline value={draft.response} onChangeText={(response) => setDraft({ ...draft, response })} />}
          {a.evidence_kinds.map((k) => (
            <Field key={k} label={EVIDENCE_LABELS[k]} hint={EVIDENCE_PROMPTS[k]} multiline value={draft.evidence[k] ?? ''} onChangeText={(text) => setDraft({ ...draft, evidence: { ...draft.evidence, [k]: text } })} />
          ))}
          <OwnView activity={a} views={draft.views} onChange={setViews} />
          {missing.length > 0 ? <Type role="meta">{`To hand in, add: ${missing.map((k) => EVIDENCE_LABELS[k].toLowerCase()).join(', ')}.`}</Type> : null}
          <ErrorText message={failed} />
          <View style={st.actions}>
            <Button label="Save Draft" variant="secondary" icon="check" busyLabel="Saving…" onPress={save} />
            <Button label="Hand In" icon="send" busyLabel="Handing in…" disabled={missing.length > 0} onPress={handIn} />
            {attempt.saved_at !== attempt.started_at ? <Type role="meta">{`Draft saved ${dayMonthYear(attempt.saved_at)}, ${timeOfDay(attempt.saved_at)}`}</Type> : null}
          </View>
        </Block>
      ) : (
        <Submitted activity={a} attempt={attempt} />
      )}
      {attempt.status === 'returned' || attempt.status === 'assessed' ? <Reflection attempt={attempt} save={(text) => work.reflect.mutateAsync(text)} error={work.reflect.error?.message ?? null} /> : null}
    </View>
  );
}

/** The learner's own view of each criterion; it guides them and their teacher, and is never their grade. */
export function OwnView({ activity: a, views, onChange }: { activity: ActivityDetail; views: ActivityDraft['views']; onChange: (views: ActivityDraft['views']) => void }) {
  if (a.rubric.criteria.length === 0) return null;
  return (
    <View style={st.stackTight}>
      <Type role="label">Where do you think you are?</Type>
      <Type role="meta">Your own view of each criterion. Your teacher decides the level.</Type>
      {a.rubric.criteria.map((c) => (
        <View key={c.id} style={st.stackTight} accessibilityRole="radiogroup" accessibilityLabel={c.name}>
          <Type role="bodySecondary">{c.name}</Type>
          <View style={st.options}>
            {LEVELS.map((l) => {
              const on = views[String(c.id)] === l;
              return (
                <Tap key={l} role="radio" checked={on} label={`${c.name}: ${LEVEL_LABELS[l]}`} onPress={() => onChange({ ...views, [String(c.id)]: l as ActivityLevel })} style={[st.option, on && st.optionOn]} hoverStyle={st.optionHover}>
                  <Type role={on ? 'label' : 'meta'}>
                    {LEVEL_LABELS[l]}
                  </Type>
                </Tap>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

/** Work that can no longer change: handed in, assessed, or on a closed activity. */
function Submitted({ activity: a, attempt }: { activity: ActivityDetail; attempt: ActivityAttempt }) {
  const when = attempt.submitted_at ? `${dayMonthYear(attempt.submitted_at)}, ${timeOfDay(attempt.submitted_at)}` : '';
  return (
    <View style={st.stack}>
      {attempt.status === 'submitted' ? <Banner tone="info" title={when ? `Handed in ${when}` : 'Handed in'} body="Your teacher assesses it against the rubric above. You can read your work here meanwhile." /> : null}
      {attempt.status === 'in_progress' && a.status !== 'published' ? <Banner tone="warning" title={a.kind === 'practical' ? 'This practical is closed' : 'This activity is closed'} body="Your work stays here to read." /> : null}
      <Block title={a.kind === 'practical' ? 'Your record' : 'Your work'}>
        {attempt.plan ? <Answer label="Your plan" text={attempt.plan} /> : null}
        {attempt.response ? <Answer label="Your response" text={attempt.response} /> : null}
        {a.evidence_kinds.map((k) => (attempt.evidence[k]?.text ? <Answer key={k} label={EVIDENCE_LABELS[k]} text={attempt.evidence[k]?.text ?? ''} /> : null))}
      </Block>
    </View>
  );
}

/** The teacher's feedback and levels, beside the learner's own view. */
export function Feedback({ activity: a, attempt }: { activity: ActivityDetail; attempt: ActivityAttempt }) {
  const assessment = attempt.assessment;
  if (!assessment) return null;
  const results = criterionResults(a, attempt);
  const returned = assessment.outcome === 'returned';
  return (
    <Block title={returned ? 'Returned for improvement' : 'Your assessment'}>
      <Banner tone={returned ? 'warning' : 'good'} title={`${assessment.assessor_name || 'Your teacher'}, ${dayMonthYear(assessment.assessed_at)}`} body={assessment.feedback || undefined} />
      {results.map((r) => (
        <View key={r.id} style={st.criterion}>
          <View style={st.badges}>
            <Type role="label" style={st.name}>
              {r.name}
            </Type>
            <Badge label={r.level} tone={returned ? 'warning' : 'good'} />
            {r.marks ? <Type role="meta">{r.marks}</Type> : null}
          </View>
          {r.comment ? <Type role="bodySecondary">{r.comment}</Type> : null}
          {r.own ? <Type role="meta">{`Your own view: ${r.own}`}</Type> : null}
        </View>
      ))}
      {assessment.scores ? <GridScoresView scores={assessment.scores} /> : null}
      {assessment.bases ? <BasesScoresView bases={a.rubric.bases} scores={assessment.basis_scores} result={assessment.bases} /> : null}
    </Block>
  );
}

interface ReflectionProps {
  attempt: ActivityAttempt;
  save: (text: string) => Promise<unknown>;
  error: string | null;
  /** The teacher's own question, when they asked one. */
  prompt?: string;
}

export function Reflection({ attempt, save, error, prompt }: ReflectionProps) {
  const [text, setText] = useKeptText(`attempt.${attempt.id}.reflection`, attempt.reflection);
  const changed = text.trim() !== attempt.reflection;
  return (
    <Block title="Your reflection">
      <Field label={prompt || 'What did you learn, and what would you do differently?'} multiline value={text} onChangeText={setText} />
      <ErrorText message={error} />
      <View style={st.actions}>
        <Button label="Save Reflection" variant="secondary" busyLabel="Saving…" disabled={!changed} onPress={() => save(text.trim())} />
        {attempt.reflection && !changed ? <Type role="meta">Saved</Type> : null}
      </View>
    </Block>
  );
}

export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={st.block}>
      <Type role="cardTitle">{title}</Type>
      {children}
    </View>
  );
}

export function Bullet({ text }: { text: string }) {
  return (
    <View style={st.bullet}>
      <View style={st.dot} />
      <Type role="bodySecondary" style={st.grow}>
        {text}
      </Type>
    </View>
  );
}

export function Answer({ label, text }: { label: string; text: string }) {
  return (
    <View style={st.stackTight}>
      <Type role="label">{label}</Type>
      <Type role="body">{text}</Type>
    </View>
  );
}

/** The circle holding a step's number, and the dot before a bullet. */
const STEP = 28;
const DOT = 6;
/** The width a criterion's name keeps before its level and marks wrap under it. */
const NAME = 180;

export const st = StyleSheet.create({
  stack: { gap: Space.md },
  stackTight: { gap: Space.xs },
  row: { flexDirection: 'row' },
  grow: { flex: 1, minWidth: 0 },
  /** A criterion's name beside its level and marks: on a phone they wrap under it rather than squeeze it. */
  name: { flexGrow: 1, flexShrink: 1, flexBasis: NAME, minWidth: NAME },
  band: { gap: Space.xs, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  block: { gap: Space.sm, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.white },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  stepNumber: { width: STEP, height: STEP, borderRadius: STEP / 2, backgroundColor: Maple.blue, alignItems: 'center', justifyContent: 'center' },
  bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  dot: { width: DOT, height: DOT, marginTop: Space.xs, borderRadius: DOT / 2, backgroundColor: Maple.blue },
  criterion: { gap: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  levels: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  level: { flexGrow: 1, flexBasis: 180, gap: Space.xxs, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  option: { paddingVertical: Space.xs, paddingHorizontal: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.white },
  optionOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  optionHover: { borderColor: Maple.blue },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
});
