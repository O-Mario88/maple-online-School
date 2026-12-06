/**
 * The four measures of a learner's progress side by side (docs/curriculum-cbc.md, 7c; specification §36): curriculum
 * coverage, learning activities, practice and competency achievement. Each tile says what it counts and has its own
 * bar, so one is never read as another and nothing adds them into a single score.
 */
import { StyleSheet, View } from 'react-native';

import { Grid, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { type MeasureKey, measureLines, type Measures } from '@/lib/curriculum/progress';

const BAR: Readonly<Record<MeasureKey, string>> = {
  coverage: Maple.blue,
  activities: Maple.navy,
  practice: Maple.secondary,
  outcomes: Maple.successText,
};

interface MeasureTilesProps {
  measures: Measures;
  /** Says under each tile what it counts: once per page, where the measures first appear. */
  about?: boolean;
  /** Narrower tiles, four to a row on a desk and two on a phone: for a subject or topic inside a list. */
  compact?: boolean;
}

/** Narrowest a tile gets: a compact one still fits two to a row inside a card on a 390-point phone. */
const TILE_MIN = 200;
const COMPACT_TILE_MIN = 130;

export function MeasureTiles({ measures, about = false, compact = false }: MeasureTilesProps) {
  return (
    <Grid min={compact ? COMPACT_TILE_MIN : TILE_MIN}>
      {measureLines(measures).map((m) => (
        <View key={m.key} style={[st.tile, compact && st.compact]} accessible accessibilityLabel={`${m.title}: ${m.value}. ${m.detail}`}>
          <Type role="meta" tone="muted">
            {m.title}
          </Type>
          <Type role={compact ? 'cardTitle' : 'kpi'}>{m.value}</Type>
          <View style={st.track}>
            {m.ratio === null ? null : <View style={[st.fill, { width: `${Math.round(m.ratio * 100)}%`, backgroundColor: BAR[m.key] }]} />}
          </View>
          <Type role="meta" lines={2}>
            {m.detail}
          </Type>
          {about ? (
            <Type role="meta" tone="muted" lines={3}>
              {m.about}
            </Type>
          ) : null}
        </View>
      ))}
    </Grid>
  );
}

const st = StyleSheet.create({
  tile: { flexGrow: 1, gap: Space.xxs, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  compact: { padding: Space.sm, backgroundColor: Maple.subtle },
  track: { height: 6, marginVertical: Space.xxs, borderRadius: Radii.control, backgroundColor: Maple.blueSoft, overflow: 'hidden' },
  fill: { height: 6, borderRadius: Radii.control },
});
