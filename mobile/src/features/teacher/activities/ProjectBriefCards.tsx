/**
 * Create Assignment's cards for a project's brief (docs/curriculum-cbc.md §9, part 5b, spec §29): the problem it
 * addresses and its driving question (docs/curriculum-ncdc.md section 10, N4b), the project itself (its kind,
 * objectives, deliverable, duration, resources and safety notes), and how learners work on it (alone or in groups, a
 * proposal first or not, its milestones and the reflection it asks for). The standards card is ProjectStandardsCard.
 */
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chip, Field, Segmented, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { DESIGN_DATA } from '@/lib/mock';

import type { ActivityForm } from './activity-form';
import { Pick, TextList } from './FormParts';
import {
  MAX_MILESTONES,
  MAX_OBJECTIVES,
  MILESTONE_EVIDENCE,
  MILESTONE_EVIDENCE_LABELS,
  PROJECT_TYPE_LABELS,
  PROJECT_TYPES,
  emptyMilestone,
  type MilestoneForm,
  type ProjectPart,
} from './project-form';

interface CardProps {
  form: ActivityForm;
  set: (patch: Partial<ActivityForm>) => void;
}

export function ProjectProblemCard({ form, set }: CardProps) {
  return (
    <Card title="The problem" icon="bulb">
      <Field label="Title" value={form.title} onChangeText={(title) => set({ title })} maxLength={200} placeholder="e.g. Which garden bed feeds the most learners?" />
      <Field
        label="Driving question"
        hint="The open question the project answers, shown to learners first."
        value={form.project.drivingQuestion}
        onChangeText={(drivingQuestion) => set({ project: { ...form.project, drivingQuestion } })}
        maxLength={300}
        placeholder="e.g. How can our garden feed more learners next term?"
      />
      <Field label="In one line" hint="What learners will do, shown under the title." value={form.framing} onChangeText={(framing) => set({ framing })} maxLength={300} />
      <Field label="Problem statement" hint="A real question from learners’ school or community." value={form.scenario} onChangeText={(scenario) => set({ scenario })} multiline maxLength={4000} />
      <Field label="Background" hint="What learners need to know before they start." value={form.supportingInfo} onChangeText={(supportingInfo) => set({ supportingInfo })} multiline maxLength={4000} />
    </Card>
  );
}

export function ProjectPlanCard({ form, set }: CardProps) {
  const p = form.project;
  const brief = (patch: Partial<ProjectPart>) => set({ project: { ...p, ...patch } });
  return (
    <Card title="The project" icon="target">
      <Pick title="Kind of project">
        {PROJECT_TYPES.map((t) => (
          <Chip key={t} label={PROJECT_TYPE_LABELS[t]} selected={p.type === t} onPress={() => brief({ type: t })} />
        ))}
      </Pick>
      <TextList title="Objectives" item="Objective" lines={p.objectives} max={MAX_OBJECTIVES} maxLength={300} onChange={(objectives) => brief({ objectives })} />
      <Field label="What the project delivers" hint="The product, report or presentation learners hand in at the end." value={form.expectedOutput} onChangeText={(expectedOutput) => set({ expectedOutput })} multiline maxLength={2000} />
      <Field label="Duration in weeks" hint="1 to 40." value={p.weeks} onChangeText={(weeks) => brief({ weeks })} keyboardType="number-pad" />
      <Field label="Resources" hint="Materials, places and people learners may use." value={form.materials} onChangeText={(materials) => set({ materials })} multiline maxLength={1000} />
      <Field label="Safety notes" hint="Shown to learners beside the brief." value={p.safety} onChangeText={(safety) => brief({ safety })} multiline maxLength={2000} />
    </Card>
  );
}

/** The final defence's question waits for Edwin's approval: until then only builds with the design's data ask for it. */
export function ProjectWorkingCard({ form, set }: CardProps) {
  const p = form.project;
  const brief = (patch: Partial<ProjectPart>) => set({ project: { ...p, ...patch } });
  return (
    <Card title="How learners work" icon="people">
      <Segmented<'individual' | 'group'>
        label="Who carries it out"
        options={[
          { value: 'individual', label: 'Each learner on their own' },
          { value: 'group', label: 'Groups you form' },
        ]}
        value={p.grouping}
        onChange={(grouping) => brief({ grouping })}
      />
      {p.grouping === 'group' ? (
        <Field label="Largest group" hint="2 to 8 learners. You form the groups once the project is published; each member is assessed on their own." value={p.groupSize} onChangeText={(groupSize) => brief({ groupSize })} keyboardType="number-pad" />
      ) : null}
      <Segmented<'yes' | 'no'>
        label="Proposal"
        options={[
          { value: 'yes', label: 'You approve a proposal first' },
          { value: 'no', label: 'Learners start straight away' },
        ]}
        value={p.proposalRequired ? 'yes' : 'no'}
        onChange={(v) => brief({ proposalRequired: v === 'yes' })}
      />
      <Milestones milestones={p.milestones} onChange={(milestones) => brief({ milestones })} />
      {DESIGN_DATA ? (
        <Field label="Final defence question" hint="Optional. Each learner answers it on their own once the final report is in, in writing or aloud to you, before you assess them." value={p.defenceQuestion} onChangeText={(defenceQuestion) => brief({ defenceQuestion })} multiline maxLength={1000} placeholder="e.g. Which part did you do, and how do you know its figures are right?" />
      ) : null}
      <Field label="Reflection question" hint="Each learner answers it once you give feedback." value={p.reflectionPrompt} onChangeText={(reflectionPrompt) => brief({ reflectionPrompt })} multiline maxLength={1000} />
      <Field label="Notes for teachers" hint="Learners never see these." value={form.teacherNotes} onChangeText={(teacherNotes) => set({ teacherNotes })} multiline maxLength={4000} />
    </Card>
  );
}

function Milestones({ milestones, onChange }: { milestones: readonly MilestoneForm[]; onChange: (m: MilestoneForm[]) => void }) {
  const change = (i: number, patch: Partial<MilestoneForm>) => onChange(milestones.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  return (
    <View style={st.list}>
      <Type role="label">Milestones</Type>
      <Type role="meta">Teams hand each one in for your review. Photos, sketches and video wait for uploads; until then teams describe them in words.</Type>
      {milestones.map((m, i) => (
        <View key={i} style={st.milestone}>
          <View style={st.head}>
            <Type role="cardTitle">Milestone {i + 1}</Type>
            {milestones.length > 1 ? <Button label="Remove" variant="tertiary" icon="trash" compact onPress={() => onChange(milestones.filter((_, j) => j !== i))} /> : null}
          </View>
          <Field label="Title" value={m.title} onChangeText={(title) => change(i, { title })} maxLength={160} placeholder="e.g. Plan the beds" />
          <Field label="What to do" value={m.description} onChangeText={(description) => change(i, { description })} multiline maxLength={1000} />
          <Pick title="Evidence it asks for">
            {MILESTONE_EVIDENCE.map((k) => (
              <Chip key={k} label={MILESTONE_EVIDENCE_LABELS[k]} selected={m.evidence === k} onPress={() => change(i, { evidence: k })} />
            ))}
          </Pick>
          <Field label="Due" hint="Optional, written YYYY-MM-DD." value={m.dueOn} onChangeText={(dueOn) => change(i, { dueOn })} placeholder="2027-02-01" maxLength={10} autoCorrect={false} />
        </View>
      ))}
      {milestones.length < MAX_MILESTONES ? (
        <View style={st.add}>
          <Button label="Add a milestone" variant="secondary" icon="plus" compact onPress={() => onChange([...milestones, emptyMilestone()])} />
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  list: { gap: Space.sm },
  milestone: { gap: Space.sm, padding: Space.md, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, backgroundColor: Maple.white },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  add: { alignItems: 'flex-start' },
});
