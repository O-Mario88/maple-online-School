/**
 * NCDC's score grid on the teacher's side (docs/curriculum-ncdc.md section 10, N4a): the builder's rubric card turns
 * the grid on for an Activity of Integration and words each score for the task, starting from Maple's general
 * wording; Marking scores the learner's output on it beside the criteria's levels, which stay the competency evidence.
 */
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Field, Segmented, Tap, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { GRID_NAME, GRID_PARTS, GRID_TOTAL, mapleGrid, partBands, SCORING_GUIDANCE, type GridPartKey, type ScoreBand, type ScoreGrid } from '@/lib/curriculum/score-grid';

import type { ScoresDraft } from './assessment';

const SCORE_FIELDS: readonly [keyof ScoreBand, string][] = [
  ['three', 'Scores 3'],
  ['two', 'Scores 2'],
  ['one', 'Scores 1'],
];

/** The builder's switch and, when on, the grid's ten descriptions. */
export function ScoreGridEditor({ grid, onChange }: { grid: ScoreGrid | null; onChange: (grid: ScoreGrid | null) => void }) {
  return (
    <View style={gf.section}>
      <Segmented<'levels' | 'grid'>
        label="How the output is scored"
        options={[
          { value: 'levels', label: 'Maple’s levels only' },
          { value: 'grid', label: `Levels and the ${GRID_NAME}` },
        ]}
        value={grid ? 'grid' : 'levels'}
        onChange={(v) => onChange(v === 'grid' ? (grid ?? mapleGrid()) : null)}
      />
      {grid ? (
        <>
          <Body muted>{`As NCDC’s 2022 sample items do, score what learners produce on relevance, accuracy and coherence (0 to 3) and excellence (0 or 1), out of ${GRID_TOTAL}. Adapt Maple’s wording to this task; learners read it before they start.`}</Body>
          {GRID_PARTS.map((p) => (
            <View key={p.key} style={gf.part}>
              <View style={gf.head}>
                <Type role="cardTitle">{p.label}</Type>
                <Type role="meta">{`0 to ${p.max}`}</Type>
              </View>
              <Type role="meta">{p.hint}</Type>
              {p.key === 'excellence' ? (
                <Field label="Earns the point" value={grid.excellence} onChangeText={(excellence) => onChange({ ...grid, excellence })} multiline maxLength={500} />
              ) : (
                SCORE_FIELDS.map(([word, label]) => (
                  <Field key={word} label={label} value={grid[p.key][word]} onChangeText={(text) => onChange({ ...grid, [p.key]: { ...grid[p.key], [word]: text } })} multiline maxLength={500} />
                ))
              )}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

interface GridScoringProps {
  grid: ScoreGrid;
  scores: ScoresDraft;
  onChange: (part: GridPartKey, score: number) => void;
}

/** Marking's score for each part, chosen from the grid's own descriptions, with the running total once all are scored. */
export function GridScoring({ grid, scores, onChange }: GridScoringProps) {
  const given = GRID_PARTS.map((p) => scores[p.key]);
  const total = given.every((v) => v !== null) ? given.reduce<number>((sum, v) => sum + (v ?? 0), 0) : null;
  return (
    <View style={gf.section}>
      <View style={gf.head}>
        <Type role="label">{GRID_NAME}</Type>
        <Badge label={total === null ? `Out of ${GRID_TOTAL}` : `${total} of ${GRID_TOTAL}`} tone={total === null ? 'neutral' : 'good'} />
      </View>
      <Type role="meta">{SCORING_GUIDANCE}</Type>
      {GRID_PARTS.map((p) => {
        const options = [...partBands(grid, p.key), { score: 0, text: p.key === 'excellence' ? 'Nothing beyond the task.' : 'Nothing that meets a score of 1.' }];
        return (
          <View key={p.key} style={gf.part} accessibilityRole="radiogroup" accessibilityLabel={p.label}>
            <Type role="label">{p.label}</Type>
            <View style={gf.options}>
              {options.map((o) => {
                const on = scores[p.key] === o.score;
                return (
                  <Tap key={o.score} role="radio" checked={on} label={`${p.label}: ${o.score}`} onPress={() => onChange(p.key, o.score)} style={[gf.option, on && gf.optionOn]} hoverStyle={gf.optionHover}>
                    <Type role="label">{String(o.score)}</Type>
                    <Type role="meta">{o.text}</Type>
                  </Tap>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const OPTION_WIDTH = 140;

const gf = StyleSheet.create({
  section: { gap: Space.sm, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  part: { gap: Space.xs },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  option: { flexGrow: 1, flexBasis: OPTION_WIDTH, gap: Space.xxs, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.white },
  optionOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  optionHover: { borderColor: Maple.blue },
});
