/** The learner looks back on marked work: what they planned, and what they would do another time. Apart from the mark. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space } from '@/constants/maple';
import { StepNote } from '@/features/learner/work/ThinkFirst';
import { card } from '@/features/learner/work/work-style';
import { WorkButton } from '@/features/learner/work/WorkButton';
import type { Thinking } from '@/features/learner/work/workspace';
import { toast } from '@/lib/toast';

export function LookBack({ thinking, onKeep, phone }: { thinking: Thinking; onKeep: (reflection: string) => Promise<void>; phone: boolean }) {
  const [text, setText] = useState(thinking.reflection);
  const [busy, setBusy] = useState(false);
  const step = thinking.steps.find((s) => s.key === 'reflect');
  if (!step?.open) return null;
  const changed = text.trim() !== thinking.reflection.trim();
  const keep = async () => {
    setBusy(true);
    try {
      await onKeep(text.trim());
      toast('Your reflection is saved.');
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'Could not save your reflection. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Look back
      </Text>
      <View style={[styles.row, phone && styles.rowPhone]}>
        {thinking.plan.trim() ? (
          <View style={[styles.plan, !phone && styles.third]}>
            <Text style={card.name}>Your plan</Text>
            <Text style={card.text}>{thinking.plan.trim()}</Text>
          </View>
        ) : null}
        <View style={[styles.reflect, !phone && styles.rest]}>
          <StepNote step={step} icon="sync" ask="What will you do differently next time?" hint="Use your teacher’s feedback" value={text} editable={!busy} onChange={setText} />
          <View style={styles.actions}>
            <WorkButton label={changed || !text.trim() ? 'Save reflection' : 'Saved'} look="smallMain" busy={busy} disabled={!changed} onPress={() => void keep()} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  rowPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.sm },
  third: { flex: 1, minWidth: 0 },
  rest: { flex: 2, minWidth: 0 },
  plan: { gap: Space.xs, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.subtle },
  reflect: { gap: Space.sm },
  actions: { flexDirection: 'row' },
});
