/** What the promotion pages share: the readiness pill and a tinted panel with a heading. */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';

import type { Tone } from './promotion';

const TONE: Readonly<Record<Tone, { readonly fg: string; readonly bg: string }>> = {
  good: { fg: Maple.successText, bg: Maple.successSoft },
  warning: { fg: Maple.warningText, bg: Maple.warningSoft },
  bad: { fg: Maple.errorText, bg: Maple.errorSoft },
  quiet: { fg: Maple.secondary, bg: Maple.blueSoft },
  info: { fg: Maple.blueText, bg: Maple.blueSoft },
};

export function StatePill({ label, tone }: { label: string; tone: Tone }) {
  return (
    <View style={[st.pill, { backgroundColor: TONE[tone].bg }]}>
      <Text style={[st.pillText, { color: TONE[tone].fg }]}>{label}</Text>
    </View>
  );
}

export function Panel({ title, tint = false, children }: { title: string; tint?: boolean; children: ReactNode }) {
  return (
    <View style={[st.panel, tint && st.tint]}>
      <Text style={ui.strong}>{title}</Text>
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  pill: { alignSelf: 'flex-start', paddingHorizontal: Space.sm, paddingVertical: 4, borderRadius: Radii.pill },
  pillText: { ...TypeScale.meta, fontWeight: '600' },
  panel: { gap: Space.xxs, padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.canvas },
  tint: { backgroundColor: Maple.blueSoft },
});
