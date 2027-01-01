/**
 * NCDC's score grid on a learner's Activity of Integration (docs/curriculum-ncdc.md section 10, N4a): what each score
 * looks like before they start, and their scores once the teacher has assessed the work. The levels above it stay
 * Maple's formative levels; neither is a national grade.
 */
import { StyleSheet, View } from 'react-native';

import { Badge, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { GRID_NAME, GRID_PARTS, GRID_TOTAL, gridTotal, partBands, type GridScores, type ScoreGrid } from '@/lib/curriculum/score-grid';

/** The grid as the teacher wrote it for this task, part by part, highest score first. */
export function GridGuide({ grid }: { grid: ScoreGrid }) {
  return (
    <View style={gs.section} accessibilityLabel={`${GRID_NAME}, out of ${GRID_TOTAL}`}>
      <View style={gs.head}>
        <Type role="label">{GRID_NAME}</Type>
        <Badge label={`Out of ${GRID_TOTAL}`} tone="accent" />
      </View>
      <Type role="meta">Your teacher also scores what you produce on these four parts, as NCDC’s sample items do.</Type>
      {GRID_PARTS.map((p) => (
        <View key={p.key} style={gs.part}>
          <View style={gs.head}>
            <Type role="label">{p.label}</Type>
            <Type role="meta">{`0 to ${p.max}`}</Type>
          </View>
          <Type role="meta">{p.hint}</Type>
          <View style={gs.bands}>
            {partBands(grid, p.key).map((b) => (
              <View key={b.score} style={gs.band}>
                <Type role="meta">{`Scores ${b.score}`}</Type>
                <Type role="bodySecondary">{b.text}</Type>
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

/** The learner's scores on the grid and their total. */
export function GridScoresView({ scores }: { scores: GridScores }) {
  return (
    <View style={gs.section}>
      <View style={gs.head}>
        <Type role="label">{GRID_NAME}</Type>
        <Badge label={`${gridTotal(scores)} of ${GRID_TOTAL}`} tone="good" />
      </View>
      <View style={gs.scores}>
        {GRID_PARTS.map((p) => (
          <View key={p.key} style={gs.score} accessible accessibilityLabel={`${p.label} ${scores[p.key]} of ${p.max}`}>
            <Type role="meta">{p.label}</Type>
            <Type role="cardTitle">{`${scores[p.key]} / ${p.max}`}</Type>
          </View>
        ))}
      </View>
    </View>
  );
}

const PART_WIDTH = 120;
const BAND_WIDTH = 180;

const gs = StyleSheet.create({
  section: { gap: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  part: { gap: Space.xxs, paddingTop: Space.xs },
  bands: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  band: { flexGrow: 1, flexBasis: BAND_WIDTH, gap: Space.xxs, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  scores: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  score: { flexGrow: 1, flexBasis: PART_WIDTH, gap: Space.xxs, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
});
