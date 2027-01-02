/**
 * The For Schools cost calculator, drawn as the reference's ROI calculator panel but stating only what
 * Maple charges: the number of students at each school plan's price per learner, for a month.
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { formatMoney } from '@/lib/finance/fees';

import { monthlyCost, type SchoolPlan, type SchoolsCalculator, studentsFrom } from './schools';

const TILE = 36;
/** The plans' tiles take these looks in turn. */
const TILE_LOOKS = [
  { icon: 'layers', color: Maple.blueText, ground: Maple.blueSoft },
  { icon: 'star', color: Maple.successText, ground: Maple.successSoft },
] as const;

function PlanCost({ plan, students, perLearner, look }: { plan: SchoolPlan; students: number; perLearner: string; look: (typeof TILE_LOOKS)[number] }) {
  return (
    <View style={s.plan}>
      <View style={[s.tile, { backgroundColor: look.ground }]}>
        <Icon name={look.icon} size={IconSize.standard} color={look.color} />
      </View>
      <View style={s.planText}>
        <Text style={[s.amount, { color: look.color }]}>{formatMoney(monthlyCost(students, plan), plan.currency)}</Text>
        <Text style={s.planName}>{`${plan.name} · ${formatMoney(plan.monthly, plan.currency)} ${perLearner}`}</Text>
      </View>
    </View>
  );
}

/** `fill` stretches the panel to its column's height, the costs at its foot, as beside the hero. */
export function CostCalculator({ calculator, plans, fill = false }: { calculator: SchoolsCalculator; plans: readonly SchoolPlan[]; fill?: boolean }) {
  const [typed, setTyped] = useState(String(calculator.students));
  const [students, setStudents] = useState<number | null>(calculator.students);
  const calculate = () => setStudents(studentsFrom(typed));
  if (plans.length === 0) return null;
  return (
    <View style={[s.panel, fill && s.fill]}>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header">
          {calculator.title}
        </Text>
        <Text style={s.sub}>{calculator.sub}</Text>
      </View>
      <View style={s.field}>
        <Text style={s.label} nativeID="school-students">
          {calculator.studentsLabel}
        </Text>
        <View style={s.input}>
          <Icon name="people" size={IconSize.standard} color={Maple.secondary} />
          <TextInput
            value={typed}
            onChangeText={setTyped}
            onSubmitEditing={calculate}
            keyboardType="number-pad"
            inputMode="numeric"
            accessibilityLabel={calculator.studentsLabel}
            accessibilityLabelledBy="school-students"
            style={s.inputText}
          />
        </View>
      </View>
      <Button label={calculator.button} variant="accent" icon="calculator" block onPress={calculate} />
      <View style={[s.results, fill && s.foot]} accessibilityLiveRegion="polite">
        <Text style={s.resultsTitle}>{calculator.resultsTitle}</Text>
        {students === null ? (
          <Text style={s.empty}>{calculator.noStudents}</Text>
        ) : (
          plans.map((p, i) => <PlanCost key={p.id} plan={p} students={students} perLearner={calculator.perLearner} look={TILE_LOOKS[i % TILE_LOOKS.length]} />)
        )}
      </View>
      <Text style={s.note}>{calculator.note}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { gap: Space.sm, paddingHorizontal: Space.xl, paddingVertical: Space.md, borderRadius: Radii.panel, backgroundColor: Maple.blue },
  fill: { flex: 1 },
  foot: { marginTop: 'auto' },
  head: { gap: Space.xxs },
  title: { ...TypeScale.displayCard, color: Maple.white },
  sub: { ...TypeScale.bodySecondary, color: Maple.onBlueMuted },
  field: { gap: Space.xs },
  label: { ...TypeScale.label, color: Maple.white },
  input: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    height: ControlHeight.standard,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.surface,
  },
  inputText: { ...TypeScale.body, flex: 1, minWidth: 0, alignSelf: 'stretch', paddingVertical: 0, color: Maple.navy },
  results: { gap: Space.sm, paddingHorizontal: Space.md, paddingVertical: Space.sm, borderRadius: Radii.card, backgroundColor: Maple.surface },
  resultsTitle: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  empty: { ...TypeScale.bodySecondary, color: Maple.secondary },
  plan: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  tile: { width: TILE, height: TILE, borderRadius: Radii.control, alignItems: 'center', justifyContent: 'center' },
  planText: { flex: 1, minWidth: 0 },
  amount: { ...TypeScale.cardTitle, fontWeight: '700' },
  planName: { ...TypeScale.meta, color: Maple.secondary },
  note: { ...TypeScale.meta, color: Maple.onBlueMuted },
});
