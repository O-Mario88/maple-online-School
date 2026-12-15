/**
 * The criteria of an Activity of Integration's rubric: each is named, says what to look for, words each of
 * Maple's three formative levels as observable performance, may carry marks, and may assess one of the
 * activity's learning outcomes — only then does the teacher's level become competency evidence.
 */
import { StyleSheet, View } from 'react-native';

import { Body, Button, Chip, ChipRow, Field, Type } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { LEVEL_LABELS } from '@/features/learner/subjects/activity';

import { emptyCriterion, type CriterionForm } from './activity-form';
import type { Outcome } from './activities-api';

const MAX_CRITERIA = 12;

interface RubricEditorProps {
  criteria: readonly CriterionForm[];
  /** The outcomes the activity lists, which a criterion may assess. */
  outcomes: readonly Outcome[];
  onChange: (criteria: CriterionForm[]) => void;
}

export function RubricEditor({ criteria, outcomes, onChange }: RubricEditorProps) {
  const change = (i: number, patch: Partial<CriterionForm>) => onChange(criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const remove = (i: number) => onChange(criteria.filter((_, j) => j !== i));
  return (
    <View style={styles.list}>
      {criteria.map((c, i) => (
        <CriterionCard key={i} n={i + 1} c={c} outcomes={outcomes} onChange={(patch) => change(i, patch)} onRemove={criteria.length > 1 ? () => remove(i) : undefined} />
      ))}
      {criteria.length < MAX_CRITERIA ? (
        <View style={styles.add}>
          <Button label="Add a criterion" variant="secondary" icon="plus" compact onPress={() => onChange([...criteria, emptyCriterion()])} />
        </View>
      ) : null}
    </View>
  );
}

interface CriterionCardProps {
  n: number;
  c: CriterionForm;
  outcomes: readonly Outcome[];
  onChange: (patch: Partial<CriterionForm>) => void;
  onRemove?: () => void;
}

function CriterionCard({ n, c, outcomes, onChange, onRemove }: CriterionCardProps) {
  return (
    <View style={styles.criterion}>
      <View style={styles.head}>
        <Type role="cardTitle">Criterion {n}</Type>
        {onRemove ? <Button label="Remove" variant="tertiary" icon="trash" compact onPress={onRemove} /> : null}
      </View>
      <Field label="Name" value={c.name} onChangeText={(name) => onChange({ name })} maxLength={120} placeholder="e.g. Works out each family’s share" />
      <Field label="What to look for" value={c.evidence} onChangeText={(evidence) => onChange({ evidence })} maxLength={500} multiline />
      <Field label={LEVEL_LABELS.further_practice} value={c.furtherPractice} onChangeText={(furtherPractice) => onChange({ furtherPractice })} maxLength={500} multiline />
      <Field label={LEVEL_LABELS.developing} value={c.developing} onChangeText={(developing) => onChange({ developing })} maxLength={500} multiline />
      <Field label={LEVEL_LABELS.demonstrating} value={c.demonstrating} onChangeText={(demonstrating) => onChange({ demonstrating })} maxLength={500} multiline />
      <Field label="Marks" hint="Optional, 1 to 100. Leave it empty to assess by level only." value={c.maxMarks} onChangeText={(maxMarks) => onChange({ maxMarks })} keyboardType="number-pad" />
      <View style={styles.group}>
        <Type role="label">Learning outcome it assesses</Type>
        {outcomes.length === 0 ? (
          <Body muted>Choose the activity’s outcomes above to assess one here.</Body>
        ) : (
          <ChipRow>
            <Chip label="None" selected={c.outcome === null} onPress={() => onChange({ outcome: null })} />
            {outcomes.map((o) => (
              <Chip key={o.id} label={o.description} selected={c.outcome === o.id} onPress={() => onChange({ outcome: o.id })} />
            ))}
          </ChipRow>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.four },
  criterion: { gap: Spacing.three },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  group: { gap: Spacing.two },
  add: { alignItems: 'flex-start' },
});
