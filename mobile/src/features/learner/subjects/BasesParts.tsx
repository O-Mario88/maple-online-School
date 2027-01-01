/**
 * Bases of assessment on a learner's S5–S6 Activity of Integration (docs/curriculum-ncdc.md section 11, N5c): the
 * construct it assesses and what scores 4 to 1 on each basis before they start, and their scores, total and
 * performance level once the teacher has assessed the work. The score is the school's, reported to parents; it never
 * counts towards UNEB.
 */
import { StyleSheet, View } from 'react-native';

import { Badge, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { BASES_NAME, BASES_NOTE, basesLine, basisBands, type BasesResult, type Basis } from '@/lib/curriculum/bases';

const MAX_SCORE = 4;

interface Construct {
  id: number;
  number: number;
  name: string;
}

/** The bases as the teacher wrote them for this task, highest score first, under the construct they assess. */
export function BasesGuide({ bases, construct }: { bases: readonly Basis[]; construct: Construct | null }) {
  const n = bases.length;
  return (
    <View style={bs.section} accessibilityLabel={`${BASES_NAME}, from ${n} to ${MAX_SCORE * n}`}>
      <View style={bs.head}>
        <Type role="label">{BASES_NAME}</Type>
        <Badge label={`${n} to ${MAX_SCORE * n}`} tone="accent" />
      </View>
      {construct ? <Type role="bodySecondary">{`Construct ${construct.number}: ${construct.name}`}</Type> : null}
      <Type role="meta">Your teacher scores what you produce from 4 to 1 on each basis; the total gives your performance level.</Type>
      {bases.map((b) => (
        <View key={b.name} style={bs.part}>
          <Type role="label">{b.name}</Type>
          <View style={bs.bands}>
            {basisBands(b).map((x) => (
              <View key={x.score} style={bs.band}>
                <Type role="meta">{`Scores ${x.score}`}</Type>
                <Type role="bodySecondary">{x.text}</Type>
              </View>
            ))}
          </View>
        </View>
      ))}
      <Type role="meta">{BASES_NOTE}</Type>
    </View>
  );
}

/** The learner's score on each basis, the total and the performance level. */
export function BasesScoresView({ bases, scores, result }: { bases: readonly Basis[]; scores: readonly number[]; result: BasesResult }) {
  return (
    <View style={bs.section}>
      <View style={bs.head}>
        <Type role="label">{BASES_NAME}</Type>
        <Badge label={basesLine(result)} tone="good" />
      </View>
      <View style={bs.scores}>
        {scores.map((s, i) => {
          const name = bases[i]?.name ?? `Basis ${i + 1}`;
          return (
            <View key={i} style={bs.score} accessible accessibilityLabel={`${name} ${s} of ${MAX_SCORE}`}>
              <Type role="meta">{name}</Type>
              <Type role="cardTitle">{`${s} / ${MAX_SCORE}`}</Type>
            </View>
          );
        })}
      </View>
      <Type role="meta">{BASES_NOTE}</Type>
    </View>
  );
}

const PART_WIDTH = 140;
const BAND_WIDTH = 160;

const bs = StyleSheet.create({
  section: { gap: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  part: { gap: Space.xxs, paddingTop: Space.xs },
  bands: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  band: { flexGrow: 1, flexBasis: BAND_WIDTH, gap: Space.xxs, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  scores: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  score: { flexGrow: 1, flexBasis: PART_WIDTH, gap: Space.xxs, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
});
