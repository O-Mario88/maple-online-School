/**
 * Create Assignment's card for NCDC's Project-Based Learning standards (docs/curriculum-ncdc.md section 10, N4b): the
 * seven standards, each met or still to add by the brief as it stands, and the guidelines' starting points for an
 * empty brief or rubric. It advises; nothing here stops a teacher saving or publishing.
 */
import { StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';

import type { ActivityForm, CriterionForm } from './activity-form';
import { pblCriteria, projectStandards, stageMilestones } from './pbl-standards';
import { writtenMilestones } from './project-form';

interface CardProps {
  form: ActivityForm;
  set: (patch: Partial<ActivityForm>) => void;
}

/** A rubric no one has written in yet, like the one a new form starts with. */
const blankRubric = (criteria: readonly CriterionForm[]) =>
  criteria.every((c) => c.outcome === null && [c.name, c.evidence, c.furtherPractice, c.developing, c.demonstrating, c.maxMarks].every((t) => !t.trim()));

export function ProjectStandardsCard({ form, set }: CardProps) {
  const standards = projectStandards(form);
  const met = standards.filter((s) => s.met).length;
  const startMilestones = writtenMilestones(form.project).length === 0;
  const startRubric = blankRubric(form.criteria);
  return (
    <Card title="Project Work standards" icon="check" subtitle="NCDC’s Guidelines on Project-Based Learning set seven standards for a project. They guide you and never stop you saving.">
      <Type role="label">{`${met} of ${standards.length} standards met`}</Type>
      <View style={st.list}>
        {standards.map((s) => (
          <View key={s.key} style={st.row} accessible accessibilityLabel={`${s.name}: ${s.met ? 'met' : 'to add'}`}>
            <View style={st.text}>
              <Type role="cardTitle">{s.name}</Type>
              <Type role="meta">{s.advice}</Type>
            </View>
            <Badge label={s.met ? 'Met' : 'To add'} tone={s.met ? 'good' : 'warning'} />
          </View>
        ))}
      </View>
      {startMilestones || startRubric ? (
        <View style={st.start}>
          <Type role="label">Starting points</Type>
          <Type role="meta">From the guidelines’ eight-week timeline and sample rubric, in Maple’s words. Edit them as you like.</Type>
          <View style={st.buttons}>
            {startMilestones ? <Button label="Start milestones from the seven stages" variant="secondary" icon="plus" compact onPress={() => set({ project: { ...form.project, milestones: stageMilestones() } })} /> : null}
            {startRubric ? <Button label="Start the rubric from the five criteria" variant="secondary" icon="plus" compact onPress={() => set({ criteria: pblCriteria() })} /> : null}
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const st = StyleSheet.create({
  list: { gap: Space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.card,
    backgroundColor: Maple.white,
  },
  text: { flex: 1, gap: 2 },
  start: { gap: Space.xs },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
