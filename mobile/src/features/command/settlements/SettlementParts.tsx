/**
 * The Settlements page's small parts: a provider's mark (its colour and initials, not its own logo), the status
 * pill, the white card the page's sections sit on, the KPI strip and a difference written in its colour.
 */
import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';

import { Maple } from '@/constants/maple';
import { BODY, LINE, NAVY, WHITE } from '@/features/portal/tokens';

import { type BatchStatus, signed } from './settlements-model';

const MARKS: Readonly<Record<string, { ground: string; ink: string; text: string }>> = {
  'MTN MoMo': { ground: Maple.mtnYellow, ink: Maple.navy, text: 'MTN' },
  'Airtel Money': { ground: Maple.airtelRed, ink: Maple.white, text: 'a' },
  Flutterwave: { ground: Maple.flutterwaveNavy, ink: Maple.flutterwaveGold, text: 'F' },
  Stripe: { ground: Maple.stripePurple, ink: Maple.white, text: 'S' },
};

/** A provider's mark: its colour with its initials; any other provider is Maple Blue with its first letter. */
export function ProviderMark({ provider, size = 40 }: { provider: string; size?: number }) {
  const m = MARKS[provider] ?? { ground: Maple.blue, ink: Maple.white, text: provider.slice(0, 1) };
  const small = m.text.length > 1;
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size / 4, backgroundColor: m.ground }]} accessible={false}>
      <Text style={[styles.markText, { color: m.ink, fontSize: size * (small ? 0.3 : 0.5) }]}>{m.text}</Text>
    </View>
  );
}

const STATUS: Readonly<Record<BatchStatus, { ground: string; ink: string }>> = {
  Reconciled: { ground: Maple.successSoft, ink: Maple.successText },
  'Pending match': { ground: Maple.blueSoft, ink: Maple.blue },
  Variance: { ground: Maple.warningSoft, ink: Maple.warningText },
};

export function StatusPill({ status, large = false }: { status: BatchStatus; large?: boolean }) {
  const s = STATUS[status];
  return (
    <View style={[styles.pill, large && styles.pillLarge, { backgroundColor: s.ground }]}>
      <Text style={[styles.pillText, large && styles.pillTextLarge, { color: s.ink }]} numberOfLines={1}>
        {status}
      </Text>
    </View>
  );
}

/** A difference's colour: short is amber, over is blue, none is navy. */
export function diffColor(n: number | null): string {
  if (!n) return NAVY;
  return n < 0 ? Maple.warningText : Maple.blue;
}

export function Diff({ n, style }: { n: number | null; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.diff, style, { color: diffColor(n) }]}>{n === null ? '—' : signed(n)}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function CardTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={styles.titleRow}>
      <Text style={styles.title} accessibilityRole="header">
        {children}
      </Text>
      {right}
    </View>
  );
}

/** The four headline figures in one card, divided by rules (two by two on a phone). */
export function KpiStrip({ items, phone }: { items: readonly { label: string; value: string; color?: string }[]; phone: boolean }) {
  return (
    <Card style={[styles.kpis, phone && styles.kpisPhone]}>
      {items.map((k, i) => (
        <View key={k.label} style={[styles.kpi, phone ? styles.kpiPhone : i > 0 && styles.kpiRule]} accessible accessibilityLabel={`${k.label}: ${k.value}`}>
          <Text style={[styles.kpiLabel, phone && styles.kpiLabelPhone]}>{k.label}</Text>
          <Text style={[styles.kpiValue, phone && styles.kpiValuePhone, k.color ? { color: k.color } : null]} numberOfLines={1} adjustsFontSizeToFit>
            {k.value}
          </Text>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center' },
  markText: { fontWeight: '900', fontStyle: 'italic' },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  pillLarge: { paddingHorizontal: 16, paddingVertical: 7 },
  pillText: { fontSize: 13, fontWeight: '600' },
  pillTextLarge: { fontSize: 15 },
  diff: { fontWeight: '700' },
  card: { padding: 20, borderRadius: 16, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 19, fontWeight: '800', color: NAVY },
  kpis: { flexDirection: 'row', paddingVertical: 22, paddingHorizontal: 0 },
  kpisPhone: { flexWrap: 'wrap', paddingVertical: 8 },
  kpi: { flex: 1, minWidth: 0, gap: 8, paddingHorizontal: 24 },
  kpiPhone: { flexBasis: '50%', flexGrow: 0, paddingVertical: 10, paddingHorizontal: 16 },
  kpiRule: { borderLeftWidth: 1, borderColor: LINE },
  kpiLabel: { fontSize: 14.5, fontWeight: '600', color: BODY },
  kpiLabelPhone: { fontSize: 12.5 },
  kpiValue: { fontSize: 34, fontWeight: '800', color: NAVY, letterSpacing: -0.5 },
  kpiValuePhone: { fontSize: 22 },
});
