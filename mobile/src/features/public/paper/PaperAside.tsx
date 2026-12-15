/** The past paper page's side column (Dec 2026 reference): what an account adds, and the paper's facts. */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { CARD_SHADOW } from '../palette';
import { boardShort, type Paper } from './paper';

const TICK = 22;
const FACT_TILE = 36;

type Tone = 'blue' | 'warning' | 'success';
const TONES: Readonly<Record<Tone, { fg: string; bg: string }>> = {
  blue: { fg: Maple.blue, bg: Maple.blueSoft },
  warning: { fg: Maple.warning, bg: Maple.warningSoft },
  success: { fg: Maple.successText, bg: Maple.successSoft },
};

/** "Complete This Past Paper": what a free account unlocks, then sign up or sign in. */
export function CompletePaper({ benefits }: { benefits: readonly string[] }) {
  return (
    <View style={s.card}>
      <Text style={s.title} accessibilityRole="header">
        Complete This Past Paper
      </Text>
      <View style={s.list}>
        {benefits.map((b) => (
          <View key={b} style={s.row}>
            <View style={s.tick}>
              <Icon name="check" size={IconSize.inline - 4} color={Maple.success} />
            </View>
            <Text style={s.body}>{b}</Text>
          </View>
        ))}
      </View>
      <Button label="Continue with Full Paper" icon="lock" block onPress={() => router.push('/sign-up')} />
      <Text style={s.note}>Create a free account to unlock all questions</Text>
      <Button label="Sign in" variant="secondary" block onPress={() => router.push('/sign-in')} />
    </View>
  );
}

/** The paper's facts: board, level, subject, year, marks and duration, then its files and language. */
export function PaperInfo({ paper }: { paper: Paper }) {
  const facts: { label: string; value: string; icon: IconName; tone: Tone }[] = [
    { label: 'Board', value: boardShort(paper), icon: 'school', tone: 'blue' },
    { label: 'Level', value: paper.level, icon: 'chart', tone: 'blue' },
    { label: 'Subject', value: paper.subjectName, icon: 'book', tone: 'warning' },
    { label: 'Year', value: paper.year, icon: 'calendar', tone: 'blue' },
    { label: 'Total Marks', value: `${paper.totalMarks} (Paper 1)`, icon: 'check', tone: 'success' },
    { label: 'Duration', value: paper.duration, icon: 'clock', tone: 'blue' },
  ];
  return (
    <View style={s.card}>
      <Text style={s.title} accessibilityRole="header">
        Paper Information
      </Text>
      <View style={s.facts}>
        {facts.map((f) => (
          <View key={f.label} style={s.fact}>
            <View style={[s.factTile, { backgroundColor: TONES[f.tone].bg }]}>
              <Icon name={f.icon} size={IconSize.inline + 2} color={TONES[f.tone].fg} />
            </View>
            <View style={s.flex}>
              <Text style={s.label}>{f.label}</Text>
              <Text style={s.value}>{f.value}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={s.divider} />
      <View style={s.row}>
        <Icon name="folder" size={IconSize.inline + 2} color={Maple.blue} />
        <Text style={s.body}>{`Files: ${paper.files}`}</Text>
      </View>
      <View style={s.row}>
        <Icon name="globe" size={IconSize.inline + 2} color={Maple.warning} />
        <Text style={s.body}>Language: English</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: Space.md, padding: Space.lg, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  title: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  list: { gap: Space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  tick: { width: TICK, height: TICK, alignItems: 'center', justifyContent: 'center', borderRadius: TICK / 2, borderWidth: 1.5, borderColor: Maple.success },
  body: { ...TypeScale.bodySecondary, color: Maple.body, flexShrink: 1 },
  note: { ...TypeScale.meta, color: Maple.secondary, textAlign: 'center', marginTop: -Space.xs },
  facts: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Space.md },
  fact: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingRight: Space.xs },
  factTile: { width: FACT_TILE, height: FACT_TILE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control },
  label: { ...TypeScale.meta, color: Maple.secondary },
  value: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  divider: { height: 1, backgroundColor: Maple.border },
});
