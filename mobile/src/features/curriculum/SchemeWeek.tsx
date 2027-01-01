import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Choice, Choices, FORM, FormCard, FormLabel, FormRow, Input, OutlineButton, TextArea } from '@/features/shared/DesignForm';
import { choiceLine, SCHOOL_CHOICE_LABEL } from '@/lib/curriculum/topic-choice';
import { constructsLine } from '@/lib/curriculum/topic-constructs';
import { MapleBooks } from './MapleBooks';
import { MAX_PERIODS, MAX_WEEK, type Scheme, type SchemeWeek, type SchemeWeekInput, toggleId, withTopic } from '@/lib/curriculum/schemes';

type Lessons = SchemeWeek['lessons'];

const NO_OUTCOMES = 'The curriculum records no learning outcomes for this topic yet.';

/** The parts of a week a teacher writes, in the order a scheme of work reads them (§47). */
const PARTS = [
  { key: 'competency', label: 'Competency', max: 1000 },
  { key: 'learning_activities', label: 'Learning activities', max: 2000 },
  { key: 'teaching_resources', label: 'Teaching and learning resources', max: 1000 },
  { key: 'assessment_methods', label: 'Assessment', max: 1000 },
] as const;

interface CardProps {
  scheme: Scheme;
  week: SchemeWeekInput;
  /** The week's lesson plans, as saved; a new week has none. */
  lessons: Lessons;
  /** Whether the week can be changed here: its author's, before anything else is open. */
  editable: boolean;
  /** Whether a lesson may be planned from it now: approved and saved. */
  canPlan: boolean;
  onChange: (week: SchemeWeekInput) => void;
  onRemove: () => void;
  onPlan: (entry: number) => void;
  onOpenPlan: (plan: number) => void;
}

/** One week: what it covers, read, or opened for its author to change. */
export function WeekCard({ scheme, week, lessons, editable, canPlan, onChange, onRemove, onPlan, onOpenPlan }: CardProps) {
  const [editing, setEditing] = useState(false);
  const title = `Week ${week.week || '–'} · ${topicName(scheme, week)}`;
  return (
    <FormCard title={title}>
      {editing ? <WeekForm scheme={scheme} week={week} onChange={onChange} /> : <WeekSummary scheme={scheme} week={week} />}
      <WeekLessons lessons={lessons} canPlan={canPlan && week.id != null} onPlan={() => week.id != null && onPlan(week.id)} onOpenPlan={onOpenPlan} />
      <MapleBooks books={scheme.topics.find((t) => t.id === week.topic_id)} />
      {editable ? (
        <View style={styles.actions}>
          <OutlineButton label={editing ? 'Done' : 'Edit Week'} accessibilityLabel={`${editing ? 'Finish editing' : 'Edit'} week ${week.week}`} onPress={() => setEditing((now) => !now)} />
          {lessons.length === 0 ? <OutlineButton label="Remove Week" accessibilityLabel={`Remove week ${week.week}`} onPress={onRemove} /> : null}
        </View>
      ) : null}
      {editable && lessons.length > 0 ? <Text style={styles.muted}>This week has lesson plans, so it stays in the scheme.</Text> : null}
    </FormCard>
  );
}

function topicName(scheme: Scheme, week: SchemeWeekInput): string {
  if (week.topic_id != null) return scheme.topics.find((t) => t.id === week.topic_id)?.name ?? 'A topic no longer in the curriculum';
  const supplementary = (week.supplementary_topic ?? '').trim();
  return supplementary ? `${supplementary} (supplementary)` : 'Choose a topic';
}

/** The week as it reads: its subtopic, outcomes, the parts the teacher wrote, its skills and issues, the reflection. */
function WeekSummary({ scheme, week }: { scheme: Scheme; week: SchemeWeekInput }) {
  const topic = scheme.topics.find((t) => t.id === week.topic_id);
  const outcomes = topic?.outcomes.filter((o) => (week.outcome_ids ?? []).includes(o.id)) ?? [];
  const elements = scheme.elements.filter((e) => (week.element_ids ?? []).includes(e.id));
  const skills = elements.filter((e) => e.kind === 'generic_skill').map((e) => e.name);
  const issues = elements.filter((e) => e.kind === 'cross_cutting_issue').map((e) => e.name);
  const facts = [week.subtopic ? `Subtopic: ${week.subtopic}` : '', week.periods != null ? `${week.periods} ${week.periods === 1 ? 'period' : 'periods'}` : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.summary}>
      {facts ? <Text style={styles.muted}>{facts}</Text> : null}
      {topic == null && week.topic_id == null ? <Text style={styles.muted}>A supplementary topic has no official learning outcomes.</Text> : null}
      {topic?.choice ? <Text style={styles.muted}>{choiceLine(topic.choice)}</Text> : null}
      {topic?.constructs ? <Text style={styles.muted}>{constructsLine(topic.constructs)}</Text> : null}
      {topic && topic.outcomes.length === 0 ? <Text style={styles.muted}>{NO_OUTCOMES}</Text> : null}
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
        week[p.key] ? (
          <View key={p.key} style={styles.part}>
            <Text style={styles.partLabel}>{p.label}</Text>
            <Text style={styles.body}>{week[p.key]}</Text>
          </View>
        ) : null,
      )}
      {skills.length > 0 ? <Line label="Generic skills" text={skills.join(', ')} /> : null}
      {issues.length > 0 ? <Line label="Cross-cutting issues" text={issues.join(', ')} /> : null}
      {week.reflection ? <Line label="Reflection after teaching" text={week.reflection} /> : null}
    </View>
  );
}

function Line({ label, text }: { label: string; text: string }) {
  return (
    <View style={styles.part}>
      <Text style={styles.partLabel}>{label}</Text>
      <Text style={styles.body}>{text}</Text>
    </View>
  );
}

function WeekLessons({ lessons, canPlan, onPlan, onOpenPlan }: { lessons: Lessons; canPlan: boolean; onPlan: () => void; onOpenPlan: (plan: number) => void }) {
  if (lessons.length === 0 && !canPlan) return null;
  return (
    <View style={styles.lessons}>
      <FormLabel>Lesson plans</FormLabel>
      {lessons.map((l) => (
        <View key={l.id} style={styles.lessonRow}>
          <Text style={styles.lessonTitle}>{l.title}</Text>
          <OutlineButton label="Open" accessibilityLabel={`Open the lesson plan ${l.title}`} onPress={() => onOpenPlan(l.id)} />
        </View>
      ))}
      {canPlan ? (
        <View style={styles.actions}>
          <OutlineButton label="Plan a Lesson" onPress={onPlan} />
        </View>
      ) : null}
    </View>
  );
}

/** A number typed into a field: digits only, or null when empty. */
function digits(text: string): number | null {
  const only = text.replace(/\D/g, '');
  return only ? Number(only) : null;
}

/** Everything a week holds, for its author. The server checks the same rules on Save. */
function WeekForm({ scheme, week, onChange }: { scheme: Scheme; week: SchemeWeekInput; onChange: (week: SchemeWeekInput) => void }) {
  const set = (patch: Partial<SchemeWeekInput>) => onChange({ ...week, ...patch });
  const supplementary = week.topic_id == null;
  const topic = scheme.topics.find((t) => t.id === week.topic_id);
  const skills = scheme.elements.filter((e) => e.kind === 'generic_skill');
  const issues = scheme.elements.filter((e) => e.kind === 'cross_cutting_issue');
  const outcomeIds = week.outcome_ids ?? [];
  const elementIds = week.element_ids ?? [];

  return (
    <View style={styles.form}>
      <FormRow>
        <Input label={`Week (1 to ${MAX_WEEK})`} value={week.week ? String(week.week) : ''} onChangeText={(t) => set({ week: digits(t) ?? 0 })} keyboardType="number-pad" maxLength={2} />
        <Input label={`Periods (up to ${MAX_PERIODS})`} value={week.periods != null ? String(week.periods) : ''} onChangeText={(t) => set({ periods: digits(t) })} keyboardType="number-pad" maxLength={2} />
      </FormRow>
      <FormLabel>Topic</FormLabel>
      <Choices>
        {scheme.topics.map((t) => (
          <Choice key={t.id} label={t.choice?.kind === 'topic' ? `${t.name} (${SCHOOL_CHOICE_LABEL.toLowerCase()})` : t.name} on={week.topic_id === t.id} onPress={() => onChange(withTopic(week, t.id, scheme.topics))} />
        ))}
        <Choice label="A supplementary topic" on={supplementary} onPress={() => onChange(withTopic(week, null, scheme.topics))} />
      </Choices>
      {topic?.choice ? <Text style={styles.muted}>{choiceLine(topic.choice)}</Text> : null}
      {topic?.constructs ? <Text style={styles.muted}>{constructsLine(topic.constructs)}</Text> : null}
      {supplementary ? (
        <FormRow>
          <Input
            label="Supplementary topic"
            value={week.supplementary_topic ?? ''}
            onChangeText={(t) => set({ supplementary_topic: t })}
            maxLength={120}
            placeholder="Only when no official topic fits; it has no official outcomes"
          />
        </FormRow>
      ) : null}
      {topic && topic.outcomes.length > 0 ? (
        <>
          <FormLabel>Learning outcomes this week covers</FormLabel>
          <Choices multiple>
            {topic.outcomes.map((o) => (
              <Choice key={o.id} multiple label={o.description} on={outcomeIds.includes(o.id)} onPress={() => set({ outcome_ids: toggleId(outcomeIds, o.id) })} />
            ))}
          </Choices>
        </>
      ) : null}
      {topic && topic.outcomes.length === 0 ? <Text style={styles.muted}>{NO_OUTCOMES}</Text> : null}
      <FormRow>
        <Input label="Subtopic" value={week.subtopic ?? ''} onChangeText={(t) => set({ subtopic: t })} maxLength={200} />
      </FormRow>
      {PARTS.map((p) => (
        <FormRow key={p.key}>
          <TextArea label={p.label} value={week[p.key] ?? ''} onChangeText={(t) => set({ [p.key]: t })} maxLength={p.max} />
        </FormRow>
      ))}
      {skills.length > 0 ? (
        <>
          <FormLabel>Generic skills</FormLabel>
          <Choices multiple>
            {skills.map((e) => (
              <Choice key={e.id} multiple label={e.name} on={elementIds.includes(e.id)} onPress={() => set({ element_ids: toggleId(elementIds, e.id) })} />
            ))}
          </Choices>
        </>
      ) : null}
      {issues.length > 0 ? (
        <>
          <FormLabel>Cross-cutting issues</FormLabel>
          <Choices multiple>
            {issues.map((e) => (
              <Choice key={e.id} multiple label={e.name} on={elementIds.includes(e.id)} onPress={() => set({ element_ids: toggleId(elementIds, e.id) })} />
            ))}
          </Choices>
        </>
      ) : null}
      <FormRow>
        <TextArea
          label="Reflection after teaching"
          hint="What worked and what to change. Changing only reflections keeps an approved scheme approved."
          value={week.reflection ?? ''}
          onChangeText={(t) => set({ reflection: t })}
          maxLength={2000}
        />
      </FormRow>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 13.5, lineHeight: 20, color: FORM.body },
  muted: { fontSize: 12.5, lineHeight: 18, color: FORM.body },
  summary: { gap: 8 },
  part: { gap: 2 },
  partLabel: { fontSize: 12.5, fontWeight: '700', color: FORM.ink },
  form: { gap: 10 },
  lessons: { gap: 4, paddingTop: 8, borderTopWidth: 1, borderTopColor: FORM.line },
  lessonRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingVertical: 4 },
  lessonTitle: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 200, fontSize: 13.5, fontWeight: '600', color: FORM.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
