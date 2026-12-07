import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Choice, Choices, FORM, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import {
  LESSON_STRATEGIES,
  type LessonPlan,
  type LessonPlanInput,
  type LessonResource,
  type LessonStrategy,
  MAX_LESSON_MINUTES,
  planInput,
  planProblem,
  resourceLabel,
  toggleId,
} from '@/lib/curriculum/schemes';
import { useDeleteLessonPlan, useLessonPlan, useSaveLessonPlan } from '@/lib/curriculum/schemes-queries';

import { MapleBooks } from './MapleBooks';

const MAX_RESOURCES = 20;

/** The parts of a lesson plan (§48), in the order a lesson runs. */
const PARTS = [
  { key: 'prior_learning', label: 'Prior learning', max: 2000 },
  { key: 'introduction', label: 'Introduction', max: 2000 },
  { key: 'activities', label: 'Learning activities', max: 4000 },
  { key: 'facilitation', label: 'How the teacher facilitates', max: 2000 },
  { key: 'application', label: 'Application', max: 2000 },
  { key: 'assessment', label: 'Assessment', max: 2000 },
  { key: 'reflection', label: 'Reflection after the lesson', max: 2000 },
  { key: 'follow_up', label: 'Follow-up', max: 2000 },
] as const;

/** A lesson plan in a sheet over its scheme: its author changes it, the school's approvers read it. */
export function LessonPlanSheet({ id, onClose }: { id: number | null; onClose: () => void }) {
  const plan = useLessonPlan(id);
  const [message, setMessage] = useState<string | null>(null);
  const close = () => {
    setMessage(null);
    onClose();
  };
  return (
    <FormSheet visible={id != null} title="Lesson Plan" onClose={close}>
      {plan.isPending && id != null ? <ActivityIndicator color={FORM.blue} accessibilityLabel="Opening the lesson plan" /> : null}
      <FormMessage text={plan.error?.message} />
      {plan.data && id != null ? (
        <View style={styles.sheet}>
          <PlanHeading plan={plan.data} />
          <MapleBooks books={plan.data} onOpen={close} />
          {plan.data.can_edit ? (
            // A saved plan comes back with a new updated_at, which starts the form afresh from what the server kept.
            <PlanForm key={plan.data.updated_at} plan={plan.data} message={message} onMessage={setMessage} onDeleted={close} />
          ) : (
            <PlanRead plan={plan.data} />
          )}
        </View>
      ) : null}
    </FormSheet>
  );
}

function PlanHeading({ plan }: { plan: LessonPlan }) {
  return (
    <View style={styles.details}>
      <Text style={styles.sheetTitle}>{plan.title}</Text>
      <Text style={styles.muted}>
        {plan.class_name} {plan.subject_name} · Week {plan.week} · {plan.topic_name}
        {plan.subtopic ? ` · ${plan.subtopic}` : ''}
      </Text>
    </View>
  );
}

function strategyLabel(key: string): string {
  return LESSON_STRATEGIES.find((s) => s.key === key)?.label ?? key;
}

/** The plan as the school's headteacher, deputy and director of studies read it. */
function PlanRead({ plan }: { plan: LessonPlan }) {
  const outcomes = plan.week_outcomes.filter((o) => plan.outcome_ids.includes(o.id));
  return (
    <View style={styles.sheet}>
      <Text style={styles.muted}>
        {[plan.minutes ? `${plan.minutes} minutes` : '', plan.strategies.map(strategyLabel).join(', ')].filter(Boolean).join(' · ') || 'No length or strategies yet.'}
      </Text>
      {outcomes.length > 0 ? (
        <View style={styles.part}>
          <Text style={styles.partLabel}>Learning outcomes</Text>
          {outcomes.map((o) => (
            <Text key={o.id} style={styles.body}>
              • {o.description}
            </Text>
          ))}
        </View>
      ) : null}
      {PARTS.map((p) =>
        plan[p.key] ? (
          <View key={p.key} style={styles.part}>
            <Text style={styles.partLabel}>{p.label}</Text>
            <Text style={styles.body}>{plan[p.key]}</Text>
          </View>
        ) : null,
      )}
      {plan.resources.length > 0 ? (
        <View style={styles.part}>
          <Text style={styles.partLabel}>Resources</Text>
          {plan.resources.map((r) => (
            <Text key={`${r.kind}:${r.id}`} style={styles.body}>
              • {resourceLabel(r)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const sameResource = (a: { kind: string; id: string }, b: { kind: string; id: string }) => a.kind === b.kind && a.id === b.id;

/** What may be attached, and anything already attached that is no longer offered, so it can be taken off. */
function resourceChoices(plan: LessonPlan): LessonResource[] {
  const gone = plan.resources.filter((r) => !plan.available_resources.some((a) => sameResource(a, r)));
  return [...plan.available_resources, ...gone];
}

interface FormProps {
  plan: LessonPlan;
  message: string | null;
  onMessage: (message: string | null) => void;
  onDeleted: () => void;
}

function PlanForm({ plan, message, onMessage, onDeleted }: FormProps) {
  const [input, setInput] = useState<LessonPlanInput>(() => planInput(plan));
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = useSaveLessonPlan(plan.id);
  const remove = useDeleteLessonPlan(plan.id, plan.scheme_id);
  const set = (patch: Partial<LessonPlanInput>) => setInput((now) => ({ ...now, ...patch }));
  const strategies = input.strategies ?? [];
  const outcomeIds = input.outcome_ids ?? [];
  const resources = input.resources ?? [];

  const toggleResource = (r: LessonResource) => {
    const on = resources.some((x) => sameResource(x, r));
    if (!on && resources.length >= MAX_RESOURCES) {
      setProblem(`A lesson has at most ${MAX_RESOURCES} resources.`);
      return;
    }
    setProblem(null);
    set({ resources: on ? resources.filter((x) => !sameResource(x, r)) : [...resources, { kind: r.kind, id: r.id }] });
  };

  const send = async () => {
    const found = planProblem(input);
    setProblem(found);
    if (found) return;
    onMessage(null);
    const sent = await save.submit({ ...input, title: input.title.trim() });
    if (sent.status === 'done') onMessage('Saved.');
  };

  const deletePlan = async () => {
    const sent = await remove.submit(undefined);
    if (sent.status === 'done') onDeleted();
  };

  const choices = resourceChoices(plan);
  return (
    <View style={styles.sheet}>
      <FormRow>
        <Input label="Title" value={input.title} onChangeText={(t) => set({ title: t })} maxLength={200} />
        <Input
          label={`Minutes (up to ${MAX_LESSON_MINUTES})`}
          value={input.minutes != null ? String(input.minutes) : ''}
          onChangeText={(t) => {
            const only = t.replace(/\D/g, '');
            set({ minutes: only ? Number(only) : null });
          }}
          keyboardType="number-pad"
          maxLength={3}
        />
      </FormRow>
      <FormLabel>Learner-centred strategies</FormLabel>
      <Choices multiple>
        {LESSON_STRATEGIES.map((s) => (
          <Choice key={s.key} multiple label={s.label} on={strategies.includes(s.key)} onPress={() => set({ strategies: toggleId<LessonStrategy>(strategies, s.key) })} />
        ))}
      </Choices>
      {plan.week_outcomes.length > 0 ? (
        <>
          <FormLabel>Learning outcomes this lesson covers</FormLabel>
          <Choices multiple>
            {plan.week_outcomes.map((o) => (
              <Choice key={o.id} multiple label={o.description} on={outcomeIds.includes(o.id)} onPress={() => set({ outcome_ids: toggleId(outcomeIds, o.id) })} />
            ))}
          </Choices>
        </>
      ) : (
        <Text style={styles.muted}>This week is on a supplementary topic, so the lesson has no official outcomes.</Text>
      )}
      {PARTS.map((p) => (
        <FormRow key={p.key}>
          <TextArea label={p.label} value={input[p.key] ?? ''} onChangeText={(t) => set({ [p.key]: t })} maxLength={p.max} />
        </FormRow>
      ))}
      <FormLabel>Resources</FormLabel>
      {choices.length === 0 ? (
        <Text style={styles.muted}>Nothing to attach yet: library items, activities, practicals and exercises for this class and subject appear here once published.</Text>
      ) : (
        <Choices multiple>
          {choices.map((r) => (
            <Choice key={`${r.kind}:${r.id}`} multiple label={resourceLabel(r)} on={resources.some((x) => sameResource(x, r))} onPress={() => toggleResource(r)} />
          ))}
        </Choices>
      )}
      <FormMessage text={problem ?? save.error?.message ?? remove.error?.message} />
      <FormMessage text={message} good />
      <PrimaryButton label="Save Lesson Plan" busy={save.busy} onPress={send} />
      {confirmDelete ? (
        <View style={styles.sheet}>
          <Text style={styles.body}>Delete this lesson plan? This cannot be undone.</Text>
          <View style={styles.actions}>
            <OutlineButton label="Delete" accessibilityLabel="Delete the lesson plan" onPress={() => void deletePlan()} />
            <OutlineButton label="Keep It" onPress={() => setConfirmDelete(false)} />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          <OutlineButton label="Delete Lesson Plan" onPress={() => setConfirmDelete(true)} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 10 },
  body: { fontSize: 13.5, lineHeight: 20, color: FORM.body },
  muted: { fontSize: 12.5, lineHeight: 18, color: FORM.body },
  details: { gap: 4, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: FORM.line },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: FORM.ink },
  part: { gap: 2 },
  partLabel: { fontSize: 12.5, fontWeight: '700', color: FORM.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
