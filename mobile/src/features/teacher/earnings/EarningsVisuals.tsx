/**
 * High-craft visual building blocks for the Teacher Earnings & Payouts dashboard:
 * - Hero golden laurel accent SVG
 * - Commitment meter golden sparkle accent SVG
 * - Left sidebar bottom wave accent SVG
 * - Luminous pastel-gradient interactive KPI cards (cool ice-blue & warm amber)
 * - Monthly Earnings Breakdown stacked bar chart with pixel-aligned Y-axis, gridlines & trend arrow
 * - Teacher Commitment Meter SVG gradient circular progress ring
 * - Ornate gold-rimmed royal-blue achievement medallions
 * - Branded payout provider badges (MTN, Airtel, M-Pesa, Bank)
 */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';

import { Icon } from '@/components/icon';
import { Tap, Type } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import type { IconName } from '@/lib/icons';

import {
  formatMoney,
  formatShortMillions,
  type MonthlyBarPoint,
  type PayoutProvider,
  type TeacherAchievement,
} from './earnings-data';

/** Delicate golden laurel wreath curving beside the Hero checklist. */
export function HeroLaurelSvg() {
  return (
    <Svg width={28} height={94} viewBox="0 0 28 94" fill="none">
      <Path
        d="M8 88 C19 72 22 51 18 28 C16 18 12 10 8 5"
        stroke={Palette.yellow400}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <Path d="M12 75 C20 73 24 67 22 62 C16 64 12 69 12 75 Z" fill={Palette.yellow400} opacity={0.94} />
      <Path d="M16 59 C24 56 27 50 24 45 C18 48 15 53 16 59 Z" fill={Palette.yellow400} opacity={0.94} />
      <Path d="M17 42 C25 39 27 32 23 28 C17 31 15 37 17 42 Z" fill={Palette.yellow400} opacity={0.94} />
      <Path d="M14 25 C21 21 22 15 18 11 C13 15 12 20 14 25 Z" fill={Palette.yellow400} opacity={0.94} />
      <Path d="M10 65 C5 60 5 53 9 50 C12 55 12 61 10 65 Z" fill={Palette.amber400b} opacity={0.82} />
      <Path d="M12 47 C7 42 7 35 11 32 C14 37 14 43 12 47 Z" fill={Palette.amber400b} opacity={0.82} />
      <Path d="M10 29 C6 24 7 18 10 15 C13 19 13 24 10 29 Z" fill={Palette.amber400b} opacity={0.82} />
    </Svg>
  );
}

/** Crisp celebratory burst rays beside the Teacher Commitment Meter badge. */
export function SparkleBurstSvg() {
  return (
    <Svg width={24} height={20} viewBox="0 0 24 20" fill="none">
      <Path d="M4 14 L10 6" stroke={Palette.sky500} strokeWidth={2} strokeLinecap="round" />
      <Path d="M10 16 L19 10" stroke={Palette.amber400b} strokeWidth={2} strokeLinecap="round" />
      <Path d="M12 18 L21 16" stroke={Maple.blue} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/** Soft decorative blue wave sitting at the foot of the Left Rail Award card. */
export function SidebarWaveSvg() {
  return (
    <View style={styles.waveWrap} pointerEvents="none">
      <Svg width="100%" height={54} viewBox="0 0 200 54" preserveAspectRatio="none">
        <Path
          d="M0 24 C45 6 95 40 145 20 C170 10 188 13 200 18 L200 54 L0 54 Z"
          fill={Maple.blueSelected}
          opacity={0.75}
        />
        <Path
          d="M0 36 C55 22 115 50 170 28 C185 22 194 24 200 26 L200 54 L0 54 Z"
          fill={Maple.blueLine}
          opacity={0.48}
        />
      </Svg>
    </View>
  );
}

export interface KpiCardModel {
  readonly label: string;
  readonly value: string;
  readonly sub?: string;
  readonly pill?: string;
  readonly showInfo?: boolean;
  readonly active?: boolean;
  readonly icon: IconName;
  readonly tone: 'cool' | 'warm';
  readonly iconFg: string;
  readonly iconBg: string;
  readonly onPress?: () => void;
}

/** Luminous gradient interactive KPI tile matching the mockup's ice-blue and warm amber stat cards. */
export function KpiGlassCard({ item }: { item: KpiCardModel }) {
  const isWarm = item.tone === 'warm';
  const colors: readonly [string, string, string] = isWarm
    ? [Maple.surface, Maple.warningSoft, Maple.goldTint]
    : [Maple.surface, Maple.subtle, Maple.blueSoft];

  const borderColor = item.active
    ? Maple.blue
    : isWarm
      ? Palette.amber300
      : Maple.blueLine;

  const content = (
    <>
      <LinearGradient
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          styles.kpiIconBox,
          {
            backgroundColor: item.iconBg,
            borderColor: isWarm ? Palette.amber300 : Maple.blueSelected,
          },
        ]}>
        <Icon name={item.icon} size={18} color={item.iconFg} />
      </View>
      <View style={styles.kpiBody}>
        <View style={styles.kpiLabelRow}>
          <Text style={[TypeScale.meta, styles.kpiLabel]} numberOfLines={1}>
            {item.label}
          </Text>
          {item.showInfo ? <Icon name="info" size={11} color={Maple.faint} /> : null}
        </View>
        <Text style={[TypeScale.cardTitle, styles.kpiValue]} numberOfLines={1}>
          {item.value}
        </Text>
        {item.pill ? (
          <View style={styles.growthPill}>
            <Text style={[TypeScale.meta, styles.growthPillText]} numberOfLines={1}>
              {item.pill}
            </Text>
          </View>
        ) : item.sub ? (
          <Text style={[TypeScale.meta, styles.kpiSub]} numberOfLines={1}>
            {item.sub}
          </Text>
        ) : null}
      </View>
    </>
  );

  if (item.onPress) {
    return (
      <Tap
        label={`${item.label}: ${item.value}`}
        selected={item.active}
        onPress={item.onPress}
        style={[styles.kpiCard, { borderColor }, item.active && styles.kpiCardActive]}>
        {content}
      </Tap>
    );
  }

  return <View style={[styles.kpiCard, { borderColor }]}>{content}</View>;
}

const CHART_PLOT_H = 132;

/** Monthly Earnings Breakdown stacked bar chart with pixel-aligned Y-axis, gridlines, and trend badge. */
export function EarningsBarChart({
  bars,
  activeBar,
  currency,
  onSelectMonth,
}: {
  bars: readonly MonthlyBarPoint[];
  activeBar: MonthlyBarPoint | null;
  currency: string;
  onSelectMonth: (monthKey: string) => void;
}) {
  const rawMax = Math.max(1_000_000, ...bars.map((b) => b.byosMinor + b.marketplaceMinor));
  const chartMax = Math.ceil(rawMax / 2_000_000) * 2_000_000;
  const yTicks = [chartMax, chartMax * 0.75, chartMax * 0.5, chartMax * 0.25, 0];

  const firstTotal = bars.length > 1 ? bars[0].byosMinor + bars[0].marketplaceMinor : 0;
  const lastTotal = bars.length > 1 ? bars[bars.length - 1].byosMinor + bars[bars.length - 1].marketplaceMinor : 0;
  const trendPct = firstTotal > 0 ? Math.round(((lastTotal - firstTotal) / firstTotal) * 100) : 0;

  return (
    <View style={styles.chartRoot}>
      <View style={styles.chartHead}>
        <View style={styles.chartTitleCluster}>
          <Icon name="chart" size={16} color={Maple.blue} />
          <Type role="cardTitle">Monthly Earnings Breakdown</Type>
          {trendPct > 0 ? (
            <View style={styles.trendMiniPill}>
              <Text style={[TypeScale.meta, styles.trendMiniText]}>↗ +{trendPct}%</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: Maple.blue }]} />
            <Type role="meta">BYOS Classes</Type>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: Palette.sky500 }]} />
            <Type role="meta">Marketplace</Type>
          </View>
        </View>
      </View>

      <Text style={[TypeScale.meta, styles.chartSubtitle]} numberOfLines={1}>
        {activeBar
          ? `${activeBar.label}: BYOS ${formatMoney(activeBar.byosMinor, currency)} · Marketplace ${formatMoney(activeBar.marketplaceMinor, currency)}`
          : 'Select a month to inspect BYOS vs. Marketplace earnings.'}
      </Text>

      <View style={styles.chartStage}>
        {/* Y-Axis ticks aligned cleanly to CHART_PLOT_H */}
        <View style={styles.yAxisCol}>
          <View style={styles.yAxisSpacerTop} />
          <View style={styles.yAxisTicks}>
            {yTicks.map((t, idx) => (
              <Text key={idx} style={[TypeScale.meta, styles.yAxisLabel]}>
                {t === 0 ? '0' : `${(t / 1_000_000).toFixed(1)}M`}
              </Text>
            ))}
          </View>
          <View style={styles.yAxisSpacerBottom} />
        </View>

        {/* Plot canvas with gridlines + interactive bars */}
        <View style={styles.plotCol}>
          <View style={styles.gridOverlay} pointerEvents="none">
            {yTicks.map((_, idx) => (
              <View
                key={idx}
                style={[
                  styles.gridLine,
                  idx === yTicks.length - 1 && styles.gridBaseline,
                ]}
              />
            ))}
          </View>

          <View style={styles.barsRow}>
            {bars.map((b) => {
              const total = b.byosMinor + b.marketplaceMinor;
              const byosH = total > 0 ? Math.max(8, Math.round((b.byosMinor / chartMax) * CHART_PLOT_H)) : 0;
              const mktH =
                b.marketplaceMinor > 0
                  ? Math.max(6, Math.round((b.marketplaceMinor / chartMax) * CHART_PLOT_H))
                  : 0;
              const on = activeBar?.monthKey === b.monthKey;

              return (
                <Tap
                  key={b.monthKey}
                  label={`${b.label}: ${formatMoney(total, currency)}`}
                  selected={on}
                  onPress={() => onSelectMonth(b.monthKey)}
                  style={[styles.barCol, on && styles.barColOn]}>
                  <Text
                    style={[
                      TypeScale.meta,
                      styles.barTopLabel,
                      on && styles.barTopLabelOn,
                    ]}
                    numberOfLines={1}>
                    {total > 0 ? formatShortMillions(total) : '0'}
                  </Text>

                  <View style={styles.barTrack}>
                    <View style={styles.barStack}>
                      {mktH > 0 ? <View style={[styles.barSegMarket, { height: mktH }]} /> : null}
                      {byosH > 0 ? <View style={[styles.barSegByos, { height: byosH }]} /> : null}
                    </View>
                  </View>

                  <Text
                    style={[
                      TypeScale.meta,
                      styles.barMonthLabel,
                      on && styles.barMonthLabelOn,
                    ]}
                    numberOfLines={1}>
                    {b.label.split(' ')[0]}
                  </Text>
                </Tap>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

/** Crisp SVG gradient circular progress ring for Teacher Commitment Meter. */
export function CommitmentDonut({ percent }: { percent: number }) {
  const size = 92;
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, percent));
  const dash = (clamped / 100) * circ;

  return (
    <View style={styles.ringWrap} accessible accessibilityLabel={`${clamped} percent teaching commitment`}>
      <Svg width={size} height={size}>
        <Defs>
          <SvgGradient id="commitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={Palette.sky500} />
            <Stop offset="60%" stopColor={Maple.blue} />
            <Stop offset="100%" stopColor={Palette.blue900d} />
          </SvgGradient>
        </Defs>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={Maple.blueSelected}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="url(#commitGrad)"
          strokeWidth={stroke}
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          fill="none"
        />
      </Svg>
      <View style={styles.ringLabel}>
        <Text style={[TypeScale.sectionTitle, styles.ringPctText]}>{clamped}%</Text>
      </View>
    </View>
  );
}

/** Ornate gold-rimmed royal-blue crest medallion matching the mockup's Your Achievements row. */
export function AchievementMedallion({
  achievement,
  onPress,
}: {
  achievement: TeacherAchievement;
  onPress: () => void;
}) {
  const isTenPlus = achievement.title.startsWith('10+');

  return (
    <Tap label={achievement.title} onPress={onPress} style={styles.medallionItem}>
      <View style={styles.medallionOuter}>
        <LinearGradient
          colors={[Palette.yellow400, Maple.gold, Palette.amber400b]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.medallionInner}>
          {isTenPlus ? (
            <Text style={[TypeScale.cardTitle, styles.medallionNum]}>10</Text>
          ) : (
            <Icon name={achievement.icon} size={18} color={Palette.yellow400} />
          )}
        </View>
      </View>
      <Text style={[TypeScale.meta, styles.medallionTitle]} numberOfLines={2}>
        {achievement.title}
      </Text>
    </Tap>
  );
}

/** Branded payout provider pill matching MTN MoMo, Airtel Money, M-Pesa, and Bank Account. */
export function ProviderBadge({ provider }: { provider: PayoutProvider }) {
  if (provider === 'mtn') {
    return (
      <View style={[styles.provBadge, { backgroundColor: Palette.yellow600 }]}>
        <Text style={[TypeScale.meta, styles.provMtnText]}>MTN</Text>
      </View>
    );
  }
  if (provider === 'airtel') {
    return (
      <View style={[styles.provBadge, { backgroundColor: Maple.errorSoft, borderWidth: 1, borderColor: Palette.red200 }]}>
        <Text style={[TypeScale.meta, styles.provAirtelText]}>airtel</Text>
      </View>
    );
  }
  if (provider === 'mpesa') {
    return (
      <View style={[styles.provBadge, { backgroundColor: Maple.successSoft, borderWidth: 1, borderColor: Palette.green200 }]}>
        <Text style={[TypeScale.meta, styles.provMpesaText]}>M-Pesa</Text>
      </View>
    );
  }
  return (
    <View style={[styles.provBadge, { backgroundColor: Maple.blueSelected, borderWidth: 1, borderColor: Maple.blueLine }]}>
      <Icon name="building" size={16} color={Maple.blue} />
    </View>
  );
}

const styles = StyleSheet.create({
  waveWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 54,
  },

  /* KPI Glass Card */
  kpiCard: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingHorizontal: Space.md,
    paddingVertical: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
  kpiCardActive: {
    borderWidth: 1.5,
    shadowOpacity: 0.1,
  },
  kpiIconBox: {
    width: 42,
    height: 42,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  kpiBody: { flex: 1, minWidth: 0, gap: 2 },
  kpiLabelRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  kpiLabel: { color: Maple.secondary, fontWeight: '600', flexShrink: 1 },
  kpiValue: {
    color: Maple.navy,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.3,
  },
  kpiSub: { color: Maple.muted },
  growthPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: Space.xs,
    paddingVertical: 1,
    borderRadius: Radii.pill,
    backgroundColor: Maple.successSoft,
  },
  growthPillText: { color: Maple.successText, fontWeight: '600' },

  /* Stacked Bar Chart */
  chartRoot: { gap: Space.xs, flex: 1 },
  chartHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  chartTitleCluster: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  trendMiniPill: {
    paddingHorizontal: Space.xs,
    paddingVertical: 1,
    borderRadius: Radii.pill,
    backgroundColor: Maple.successSoft,
  },
  trendMiniText: { color: Maple.successText, fontWeight: '700' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  legendDot: { width: 8, height: 8, borderRadius: Radii.pill },
  chartSubtitle: { color: Maple.secondary },

  chartStage: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Space.xs,
    paddingTop: Space.xs,
  },
  yAxisCol: { width: 34, alignItems: 'flex-end' },
  yAxisSpacerTop: { height: 20 },
  yAxisTicks: { height: CHART_PLOT_H, justifyContent: 'space-between', alignItems: 'flex-end' },
  yAxisLabel: { color: Maple.muted, fontVariant: ['tabular-nums'] },
  yAxisSpacerBottom: { height: 22 },

  plotCol: { flex: 1, minWidth: 0, position: 'relative' },
  gridOverlay: {
    position: 'absolute',
    top: 20,
    left: 0,
    right: 0,
    height: CHART_PLOT_H,
    justifyContent: 'space-between',
  },
  gridLine: {
    width: '100%',
    height: 1,
    backgroundColor: Maple.border,
    opacity: 0.65,
  },
  gridBaseline: {
    backgroundColor: Maple.borderStrong,
    opacity: 1,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Space.xxs,
  },
  barCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Overlay.tint0A0E18A0,
    paddingHorizontal: 2,
  },
  barColOn: { backgroundColor: Maple.blueSoft, borderColor: Maple.blueLine },
  barTopLabel: {
    height: 20,
    lineHeight: 20,
    color: Maple.secondary,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  barTopLabelOn: { color: Maple.blue, fontWeight: '700' },
  barTrack: {
    height: CHART_PLOT_H,
    width: '72%',
    maxWidth: 34,
    justifyContent: 'flex-end',
  },
  barStack: {
    width: '100%',
    borderTopLeftRadius: Radii.control,
    borderTopRightRadius: Radii.control,
    overflow: 'hidden',
    gap: 1,
  },
  barSegMarket: { width: '100%', backgroundColor: Palette.sky500 },
  barSegByos: { width: '100%', backgroundColor: Maple.blue },
  barMonthLabel: {
    height: 22,
    lineHeight: 22,
    color: Maple.secondary,
  },
  barMonthLabelOn: { color: Maple.blue, fontWeight: '700' },

  /* Commitment Ring */
  ringWrap: {
    width: 92,
    height: 92,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringLabel: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  ringPctText: { color: Maple.navy, fontWeight: '700', fontVariant: ['tabular-nums'] },

  /* Achievement Medallions */
  medallionItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: Space.xxs,
  },
  medallionOuter: {
    width: 48,
    height: 48,
    borderRadius: Radii.pill,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: Maple.navy,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 2,
  },
  medallionInner: {
    width: '100%',
    height: '100%',
    borderRadius: Radii.pill,
    backgroundColor: Palette.blue950d,
    borderWidth: 1,
    borderColor: Palette.yellow400,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medallionNum: { color: Palette.yellow400, fontWeight: '700', fontVariant: ['tabular-nums'] },
  medallionTitle: { color: Maple.navy, fontWeight: '500', textAlign: 'center' },

  /* Payout Provider Badge */
  provBadge: {
    width: 44,
    height: 30,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  provMtnText: { color: Maple.navyDeep, fontWeight: '800', letterSpacing: -0.3 },
  provAirtelText: { color: Maple.error, fontWeight: '800', letterSpacing: -0.3 },
  provMpesaText: { color: Maple.successText, fontWeight: '700' },
});
