/**
 * Create Assignment's cards for a practical (docs/curriculum-cbc.md §9, part 5c, spec §30): the practical and its
 * learning objectives with the preparation; its safety precautions, whether a teacher must watch it done and another
 * way to do it for a learner who cannot do it as written; and its procedure, what learners need and what they record.
 */
import { Card, Chip, Field, Segmented } from '@/components/ui';
import { EVIDENCE_LABELS } from '@/features/learner/subjects/activity';

import type { ActivityForm } from './activity-form';
import { Pick, TextList } from './FormParts';
import { MAX_PRACTICAL_OBJECTIVES, PRACTICAL_EVIDENCE, SUPERVISION_LABELS, type PracticalPart, type Supervision } from './practical-form';

const MAX_STEPS = 10;

interface CardProps {
  form: ActivityForm;
  set: (patch: Partial<ActivityForm>) => void;
}

const briefOf = ({ form, set }: CardProps) => (patch: Partial<PracticalPart>) => set({ practical: { ...form.practical, ...patch } });

export function PracticalAimCard({ form, set }: CardProps) {
  const brief = briefOf({ form, set });
  return (
    <Card title="The practical" icon="flask">
      <Field label="Title" value={form.title} onChangeText={(title) => set({ title })} maxLength={200} placeholder="e.g. Does a lid make water boil sooner?" />
      <Field label="In one line" hint="What learners will find out, shown under the title." value={form.framing} onChangeText={(framing) => set({ framing })} maxLength={200} />
      <TextList title="Learning objectives" item="Objective" lines={form.practical.objectives} max={MAX_PRACTICAL_OBJECTIVES} maxLength={300} onChange={(objectives) => brief({ objectives })} />
      <Field label="Why it matters" hint="Optional: where learners meet this in daily life." value={form.scenario} onChangeText={(scenario) => set({ scenario })} multiline maxLength={4000} />
      <Field label="Preparation" hint="What learners or the teacher set up before starting." value={form.practical.preparation} onChangeText={(preparation) => brief({ preparation })} multiline maxLength={2000} />
    </Card>
  );
}

export function PracticalSafetyCard({ form, set }: CardProps) {
  const brief = briefOf({ form, set });
  return (
    <Card title="Safety and supervision" icon="shield" subtitle="A supervised practical is assessed only once you record how you saw it done. A video alone is never proof.">
      <Field label="Safety precautions" hint="Shown to learners above the procedure." value={form.practical.safety} onChangeText={(safety) => brief({ safety })} multiline maxLength={2000} />
      <Segmented<Supervision>
        label="Supervision"
        options={(['supervised', 'independent'] as const).map((value) => ({ value, label: SUPERVISION_LABELS[value] }))}
        value={form.practical.supervision}
        onChange={(supervision) => brief({ supervision })}
      />
      <Field
        label="Another way to do it"
        hint="Optional: for a learner who cannot do it as written. Every learner sees it; name nobody."
        value={form.practical.alternative}
        onChangeText={(alternative) => brief({ alternative })}
        multiline
        maxLength={2000}
      />
    </Card>
  );
}

export function PracticalProcedureCard({ form, set }: CardProps) {
  return (
    <Card title="Procedure and record" icon="list">
      <TextList title="Procedure" item="Step" lines={form.tasks} max={MAX_STEPS} maxLength={400} onChange={(tasks) => set({ tasks })} />
      <Field label="You will need" hint="The materials and equipment, as learners will read them." value={form.materials} onChangeText={(materials) => set({ materials })} multiline maxLength={2000} />
      <Field label="Minutes it takes" hint="Optional, 10 to 10080." value={form.minutes} onChangeText={(minutes) => set({ minutes })} keyboardType="number-pad" />
      <Pick title="What learners record">
        {PRACTICAL_EVIDENCE.map((k) => (
          <Chip key={k} label={EVIDENCE_LABELS[k]} selected={form.evidence.includes(k)} onPress={() => set({ evidence: form.evidence.includes(k) ? form.evidence.filter((e) => e !== k) : [...form.evidence, k] })} />
        ))}
      </Pick>
      <Segmented<'yes' | 'no'>
        label="Returned work"
        options={[
          { value: 'yes', label: 'Learners may improve and resubmit' },
          { value: 'no', label: 'One hand-in only' },
        ]}
        value={form.allowRevision ? 'yes' : 'no'}
        onChange={(v) => set({ allowRevision: v === 'yes' })}
      />
      <Field label="Notes for teachers" hint="Learners never see these." value={form.teacherNotes} onChangeText={(teacherNotes) => set({ teacherNotes })} multiline maxLength={4000} />
    </Card>
  );
}
