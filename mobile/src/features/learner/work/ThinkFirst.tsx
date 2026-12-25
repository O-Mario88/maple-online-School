/**
 * "Before you start": the learner says what the work asks and how they mean to do it, above their solution. Only work
 * whose teacher chose the learning steps has it. Nothing here is needed to hand in, and it can be folded away.
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import type { Workspace } from './useWorkspace';
import { card } from './work-style';
import { WorkButton } from './WorkButton';
import { MAX_THOUGHT, thinksFirst, type Thinking } from './workspace';

type Step = Thinking['steps'][number];

const MIN_BOX = ControlHeight.touch * 2;
/** The box's own borders. */
const BOX_EDGE = 2;

export function StepNote({ step, icon, ask, hint, folded = false, value, editable, onChange }: { step: Step; icon: IconName; ask: string; hint: string; folded?: boolean; value: string; editable: boolean; onChange: (text: string) => void }) {
  const [shown, setShown] = useState(!folded);
  /** The box grows with what is written, so nothing is hidden. */
  const [tall, setTall] = useState(0);
  return (
    <View style={styles.step}>
      <View style={styles.name}>
        <Icon name={icon} size={18} color={Maple.gold} />
        <Text style={card.name}>{step.label}</Text>
      </View>
      <Text style={card.text}>{ask}</Text>
      {step.prompt === '' ? null : shown ? <Text style={styles.prompt}>{step.prompt}</Text> : <WorkButton label="Show a prompt" icon="bulb" look="small" onPress={() => setShown(true)} says={`Show a prompt for ${step.label}`} />}
      <TextInput value={value} onChangeText={onChange} editable={editable} multiline onContentSizeChange={(e) => setTall(e.nativeEvent.contentSize.height)} maxLength={MAX_THOUGHT} placeholder={editable ? hint : ''} placeholderTextColor={Maple.muted} accessibilityLabel={`${step.label}. ${ask}`} style={[styles.input, { height: Math.max(MIN_BOX, tall + BOX_EDGE) }, !editable && styles.off]} />
    </View>
  );
}

export function ThinkFirst({ s, phone }: { s: Workspace; phone: boolean }) {
  const { work, thoughts, think } = s;
  // Notes already written open folded, so the solution is where the learner left it.
  const [open, setOpen] = useState(() => thoughts.understanding.trim() === '' || thoughts.plan.trim() === '');
  if (!thinksFirst(work.thinking)) return null;
  const { steps, mode } = work.thinking;
  const at = (key: Step['key']) => steps.find((x) => x.key === key);
  const understand = at('understand');
  const plan = at('plan');
  if (!understand || !plan) return null;
  const note = { editable: work.editable, folded: mode === 'light' };
  return (
    <View style={card.card}>
      <View style={card.row}>
        <Text style={[card.title, card.grow]} accessibilityRole="header">
          Before you start
        </Text>
        <WorkButton label={open ? 'Hide' : 'Show'} icon={open ? 'chevronUp' : 'chevronDown'} look="small" onPress={() => setOpen(!open)} says={open ? 'Hide your understanding and plan' : 'Show your understanding and plan'} />
      </View>
      {open ? (
        <View style={[styles.steps, phone && styles.stepsPhone]}>
          <View style={phone ? null : styles.column}>
            <StepNote {...note} step={understand} icon="bulb" ask="What are you being asked to do?" hint="Say it in your own words" value={thoughts.understanding} onChange={(understanding) => think({ understanding })} />
          </View>
          <View style={phone ? null : styles.column}>
            <StepNote {...note} step={plan} icon="map" ask="How will you do it?" hint="List the steps you will take" value={thoughts.plan} onChange={(text) => think({ plan: text })} />
          </View>
        </View>
      ) : (
        <Text style={card.quiet} numberOfLines={1}>
          {thoughts.plan.trim() || thoughts.understanding.trim() || 'Your understanding and plan'}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: 'row', gap: Space.md },
  stepsPhone: { flexDirection: 'column', gap: Space.sm },
  step: { gap: Space.xs },
  column: { flex: 1, minWidth: 0 },
  name: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  prompt: { ...TypeScale.meta, padding: Space.xs, borderRadius: Radii.control, backgroundColor: Maple.blueSoft, color: Maple.navy },
  input: { ...TypeScale.bodySecondary, padding: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface, color: Maple.navy, textAlignVertical: 'top' },
  off: { backgroundColor: Maple.subtle, color: Maple.body },
});
