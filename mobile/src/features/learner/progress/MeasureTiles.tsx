/**
 * The four measures of a learner's progress side by side (docs/curriculum-cbc.md, 7c; specification §36): curriculum
 * coverage, learning activities, practice and competency achievement. Each tile says what it counts and has its own
 * tint, icon and bar, so one is never read as another and nothing adds them into a single score. A measure at nothing
 * draws no bar.
 */
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Grid, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { type MeasureKey, measureLines, type Measures } from '@/lib/curriculum/progress';
import type { IconName } from '@/lib/icons';

interface TileVisual {
  readonly icon: IconName;
  readonly bg: string;
  readonly border: string;
  readonly iconBg: string;
  readonly bar: string;
}

const VISUAL: Readonly<Record<MeasureKey, TileVisual>> = {
  coverage: {
    icon: 'book',
    bg: Maple.blueSoft,
    border: Maple.blueLine,
    iconBg: Maple.white,
    bar: Maple.blue,
  },
  activities: {
    icon: 'bulb',
    bg: Palette.blue100,
    border: Maple.blueSelected,
    iconBg: Maple.white,
    bar: Maple.navy,
  },
  practice: {
    icon: 'edit',
    bg: Maple.warningSoft,
    border: Palette.amber200,
    iconBg: Maple.white,
    bar: Maple.warning,
  },
  outcomes: {
    icon: 'target',
    bg: Maple.successSoft,
    border: Palette.green200,
    iconBg: Maple.white,
    bar: Maple.successText,
  },
};

interface MeasureTilesProps {
  measures: Measures;
  /** Explains under each card what the measure counts, once per page. */
  about?: boolean;
  /** Compact strip inside a subject or topic card. */
  compact?: boolean;
}

const TILE_MIN = 220;
const COMPACT_TILE_MIN = 148;

export function MeasureTiles({ measures, about = false, compact = false }: MeasureTilesProps) {
  return (
    <Grid min={compact ? COMPACT_TILE_MIN : TILE_MIN}>
      {measureLines(measures).map((m) => {
        const v = VISUAL[m.key];
        const pct = m.ratio === null ? null : Math.round(m.ratio * 100);
        return (
          <View
            key={m.key}
            style={[
              st.tile,
              compact ? st.compact : { backgroundColor: v.bg, borderColor: v.border },
            ]}
            accessible
            accessibilityLabel={`${m.title}: ${m.value}. ${m.detail}`}>
            <View style={st.headRow}>
              <View style={[st.iconBadge, compact && st.iconBadgeCompact, { backgroundColor: compact ? v.bg : v.iconBg }]}>
                <Icon name={v.icon} size={compact ? IconSize.inline - 2 : IconSize.inline} color={v.bar} />
              </View>
              <Type role="meta" lines={1} style={st.grow}>
                {m.title}
              </Type>
              {pct !== null ? (
                <Type role="label">{`${pct}%`}</Type>
              ) : null}
            </View>
            <Type role={compact ? 'cardTitle' : 'kpi'}>{m.value}</Type>
            <View style={[st.track, compact && st.trackCompact]}>
              {!pct ? null : (
                <View style={[st.fill, { width: `${pct}%`, backgroundColor: v.bar }]} />
              )}
            </View>
            <Type role="meta" lines={2}>
              {m.detail}
            </Type>
            {about ? (
              <Type role="meta" tone="muted" lines={2}>
                {m.about}
              </Type>
            ) : null}
          </View>
        );
      })}
    </Grid>
  );
}

const st = StyleSheet.create({
  tile: {
    flexGrow: 1,
    gap: Space.xxs,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.white,
  },
  compact: {
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.surface,
    borderColor: Maple.border,
    gap: Space.xxs,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  grow: { flex: 1, minWidth: 0 },
  iconBadge: {
    width: Space.xl,
    height: Space.xl,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBadgeCompact: { width: Space.lg, height: Space.lg },
  track: {
    height: 7,
    borderRadius: Radii.pill,
    backgroundColor: Maple.white,
    overflow: 'hidden',
  },
  trackCompact: { backgroundColor: Maple.blueSoft },
  fill: { height: 7, borderRadius: Radii.pill },
});
