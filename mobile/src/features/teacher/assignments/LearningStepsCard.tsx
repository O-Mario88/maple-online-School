/** How much support learners get with Understand, Plan and Reflect in this assignment, and the teacher's own prompts. */
import { StyleSheet, Text, View } from 'react-native';

import { Field, Tap, Type } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { hasPrompts, MAX_PROMPT, PROMPTS, type StepsChoice, SUPPORTS } from './learning-steps';

export function LearningStepsCard({ choice, onChange }: { choice: StepsChoice; onChange: (next: StepsChoice) => void }) {
  const chosen = SUPPORTS.find((s) => s.key === choice.support);
  return (
    <View style={styles.card}>
      <Type role="label">Learning steps</Type>
      <View style={styles.chips}>
        {SUPPORTS.map((s) => {
          const on = s.key === choice.support;
          return (
            <Tap key={s.label} label={s.label} selected={on} onPress={() => onChange({ ...choice, support: s.key })} style={[styles.chip, on && styles.chipOn]}>
              <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{s.label}</Text>
            </Tap>
          );
        })}
      </View>
      <Type role="meta">{chosen?.says ?? ''}</Type>
      {hasPrompts(choice.support)
        ? PROMPTS.map((p) => <Field key={p.key} label={p.label} value={choice.prompts[p.key] ?? ''} onChangeText={(text) => onChange({ ...choice, prompts: { ...choice.prompts, [p.key]: text } })} maxLength={MAX_PROMPT} placeholder={p.hint} />)
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: Space.sm, gap: Space.xs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.canvas },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: { paddingHorizontal: Space.xs, paddingVertical: Space.xxs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.canvas },
  chipOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blueLine },
});
