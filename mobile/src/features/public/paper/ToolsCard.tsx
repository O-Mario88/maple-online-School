/** The paper's tools (Dec 2026 reference): its formula sheet and a calculator, with room for the hint below. */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';
import { calculate } from '@/lib/past-paper';

import { CARD_SHADOW } from '../palette';

type Tab = 'formulae' | 'calculator';

const TABS: readonly { key: Tab; label: string; icon: IconName }[] = [
  { key: 'formulae', label: 'Formulae', icon: 'sigma' },
  { key: 'calculator', label: 'Calculator', icon: 'calculator' },
];
const KEYS = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '(', '+', ')', 'C', '⌫', '='] as const;
const KEY_WIDTH = '23%';

function Calculator() {
  const [expr, setExpr] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const press = (k: (typeof KEYS)[number]) => {
    if (k === 'C') {
      setExpr('');
      setResult(null);
    } else if (k === '⌫') setExpr((e) => e.slice(0, -1));
    else if (k === '=') {
      const v = calculate(expr);
      setResult(v === null ? 'Check the sum' : String(v));
    } else setExpr((e) => e + k);
  };
  return (
    <View style={s.calc}>
      <TextInput style={s.screen} value={expr} onChangeText={setExpr} placeholder="6 × 6 + 8 × 8" placeholderTextColor={Maple.secondary} accessibilityLabel="Calculator input" />
      {result !== null ? <Text style={s.result} accessibilityLiveRegion="polite">{`= ${result}`}</Text> : null}
      <View style={s.keys}>
        {KEYS.map((k) => (
          <Tap key={k} label={k === '⌫' ? 'Delete' : k} onPress={() => press(k)} style={[s.key, k === '=' && s.keyEquals]} hoverStyle={k === '=' ? undefined : s.keyHover}>
            <Text style={[s.keyText, k === '=' && s.keyEqualsText]}>{k}</Text>
          </Tap>
        ))}
      </View>
    </View>
  );
}

/** The formula sheet and calculator; `children` (the hint, on wide screens) sits below them in the same panel. */
export function ToolsCard({ formulae, children }: { formulae: readonly string[]; children?: ReactNode }) {
  const [tab, setTab] = useState<Tab>('formulae');
  return (
    <View style={s.card}>
      <View style={s.tabs} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t.key === tab;
          return (
            <Tap key={t.key} role="tab" label={t.label} selected={on} onPress={() => setTab(t.key)} style={[s.tab, on && s.tabOn]} hoverStyle={on ? undefined : s.tabHover}>
              <Icon name={t.icon} size={IconSize.inline} color={on ? Maple.blue : Maple.body} />
              <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
            </Tap>
          );
        })}
      </View>
      {tab === 'formulae' ? (
        <View style={s.formulae}>
          {formulae.length === 0 ? <Text style={s.none}>This paper has no formula sheet.</Text> : null}
          {formulae.map((f) => (
            <Text key={f} style={s.formula}>
              {f}
            </Text>
          ))}
        </View>
      ) : (
        <Calculator />
      )}
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: Space.md, padding: Space.lg, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  tabs: { flexDirection: 'row', gap: Space.xs },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: ControlHeight.standard, borderRadius: Radii.control },
  tabOn: { backgroundColor: Maple.blueSelected },
  tabHover: { backgroundColor: Maple.subtle },
  tabText: { ...TypeScale.label, color: Maple.body },
  tabTextOn: { fontWeight: '600', color: Maple.blueText },
  formulae: { gap: Space.xs },
  none: { ...TypeScale.bodySecondary, color: Maple.secondary },
  formula: { ...TypeScale.body, color: Maple.navy, paddingVertical: Space.xs + 2, paddingHorizontal: Space.md, borderRadius: Radii.control, backgroundColor: Maple.canvas },
  calc: { gap: Space.xs },
  screen: { ...TypeScale.sectionTitle, fontWeight: '400', minHeight: ControlHeight.touch, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, color: Maple.navy, textAlign: 'right' },
  result: { ...TypeScale.kpi, color: Maple.blue, textAlign: 'right' },
  keys: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs - 2 },
  key: { width: KEY_WIDTH, flexGrow: 1, alignItems: 'center', paddingVertical: Space.xs + 2, borderRadius: Radii.control, backgroundColor: Maple.canvas },
  keyHover: { backgroundColor: Maple.blueSelected },
  keyEquals: { backgroundColor: Maple.blue },
  keyText: { ...TypeScale.cardTitle, color: Maple.navy },
  keyEqualsText: { color: Maple.white },
});
