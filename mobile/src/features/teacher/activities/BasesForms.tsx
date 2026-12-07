/**
 * Bases of assessment on the teacher's side (docs/curriculum-ncdc.md section 11, N5c): the builder's rubric card scores
 * an S5–S6 Activity of Integration on bases instead of the Lower Secondary grid, starting from Table 2's five bases in
 * Maple's words, and names the construct the activity assesses (one of its topics', NR12); Marking scores each basis 4
 * to 1 beside the criteria's levels, which stay the competency evidence, and reads the total as a performance level.
 */
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Button, Chip, Field, IconButton, Tap, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import {
  BASES_NAME,
  BASES_NOTE,
  basesLevel,
  basisBands,
  emptyBasis,
  LEVEL_LABELS,
  MAX_BASES,
  MIN_BASES,
  type Basis,
} from '@/lib/curriculum/bases';
import { SCORING_GUIDANCE } from '@/lib/curriculum/score-grid';

import { Pick } from './FormParts';

const SCORE_FIELDS: readonly [Exclude<keyof Basis, 'name'>, string][] = [
  ['four', 'Scores 4'],
  ['three', 'Scores 3'],
  ['two', 'Scores 2'],
  ['one', 'Scores 1'],
];
const MAX_SCORE = 4;

export interface ConstructChoice {
  id: number;
  number: number;
  name: string;
}

interface BasesEditorProps {
  bases: readonly Basis[];
  onChange: (bases: Basis[]) => void;
  /** The constructs the chosen topics count towards. */
  constructs: readonly ConstructChoice[];
  construct: number | null;
  onConstruct: (id: number | null) => void;
  topicsChosen: boolean;
}

/** The construct the activity assesses and its bases, each worded for the task. */
export function BasesEditor({ bases, onChange, constructs, construct, onConstruct, topicsChosen }: BasesEditorProps) {
  const n = bases.length;
  const edit = (i: number, patch: Partial<Basis>) => onChange(bases.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  return (
    <View style={bf.section}>
      <View style={bf.head}>
        <Type role="label">How the output is scored</Type>
        <Badge label="Advanced Secondary" tone="accent" />
      </View>
      <Body muted>
        As the Advanced Secondary Assessment Framework does, score what learners produce on bases of assessment: each basis scores 4 to 1, and the total gives the performance level. Adapt Maple’s wording to this task; learners read it before they start.
      </Body>
      <ConstructPick constructs={constructs} construct={construct} onConstruct={onConstruct} topicsChosen={topicsChosen} />
      <View style={bf.head}>
        <Type role="cardTitle">{BASES_NAME}</Type>
        <Type role="meta">{`${n} to ${MAX_SCORE * n}`}</Type>
      </View>
      {bases.map((b, i) => (
        <View key={i} style={bf.basis}>
          <View style={bf.head}>
            <Type role="label">{`Basis ${i + 1}`}</Type>
            {n > MIN_BASES ? <IconButton icon="trash" label={`Remove basis ${i + 1}`} onPress={() => onChange(bases.filter((_, j) => j !== i))} /> : null}
          </View>
          <Field label="What it looks at" value={b.name} onChangeText={(name) => edit(i, { name })} maxLength={120} />
          <View style={bf.bands}>
            {SCORE_FIELDS.map(([word, label]) => (
              <View key={word} style={bf.band}>
                <Field label={label} value={b[word]} onChangeText={(text) => edit(i, { [word]: text })} multiline maxLength={500} />
              </View>
            ))}
          </View>
        </View>
      ))}
      {n < MAX_BASES ? (
        <View style={bf.start}>
          <Button label="Add a basis" variant="secondary" icon="plus" compact onPress={() => onChange([...bases, emptyBasis()])} />
        </View>
      ) : null}
      <Type role="meta">{BASES_NOTE}</Type>
    </View>
  );
}

function ConstructPick({ constructs, construct, onConstruct, topicsChosen }: Omit<BasesEditorProps, 'bases' | 'onChange'>) {
  if (!topicsChosen) return <Type role="meta">Choose the activity’s topics to see the constructs they count towards.</Type>;
  if (constructs.length === 0) {
    return <Type role="meta">These topics count towards no construct yet: the subject’s constructs await its assessment guidelines.</Type>;
  }
  return (
    <Pick title="Construct it assesses">
      {constructs.map((c) => (
        <Chip key={c.id} label={`Construct ${c.number} · ${c.name}`} selected={construct === c.id} onPress={() => onConstruct(construct === c.id ? null : c.id)} />
      ))}
    </Pick>
  );
}

interface BasisScoringProps {
  bases: readonly Basis[];
  scores: readonly (number | null)[];
  onChange: (index: number, score: number) => void;
}

/** Marking's score for each basis, chosen from the bases' own words, with the total and level once all are scored. */
export function BasisScoring({ bases, scores, onChange }: BasisScoringProps) {
  const n = bases.length;
  const whole = scores.length === n && scores.every((s) => s !== null);
  const total = whole ? scores.reduce<number>((sum, s) => sum + (s ?? 0), 0) : null;
  return (
    <View style={bf.section}>
      <View style={bf.head}>
        <Type role="label">{BASES_NAME}</Type>
        <Badge
          label={total === null ? `From ${n} to ${MAX_SCORE * n}` : `${total} of ${MAX_SCORE * n} · ${LEVEL_LABELS[basesLevel(total, n)]}`}
          tone={total === null ? 'neutral' : 'good'}
        />
      </View>
      <Type role="meta">{SCORING_GUIDANCE}</Type>
      {bases.map((b, i) => (
        <View key={i} style={bf.basis} accessibilityRole="radiogroup" accessibilityLabel={b.name}>
          <Type role="label">{b.name}</Type>
          <View style={bf.options}>
            {basisBands(b).map((o) => {
              const on = scores[i] === o.score;
              return (
                <Tap key={o.score} role="radio" checked={on} label={`${b.name}: ${o.score}`} onPress={() => onChange(i, o.score)} style={[bf.option, on && bf.optionOn]} hoverStyle={bf.optionHover}>
                  <Type role="label">{String(o.score)}</Type>
                  <Type role="meta">{o.text}</Type>
                </Tap>
              );
            })}
          </View>
        </View>
      ))}
      <Type role="meta">{BASES_NOTE}</Type>
    </View>
  );
}

const OPTION_WIDTH = 140;
const BAND_WIDTH = 200;

const bf = StyleSheet.create({
  section: { gap: Space.sm, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  basis: { gap: Space.xs, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  bands: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  band: { flexGrow: 1, flexBasis: BAND_WIDTH },
  start: { alignItems: 'flex-start' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  option: { flexGrow: 1, flexBasis: OPTION_WIDTH, gap: Space.xxs, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control, backgroundColor: Maple.white },
  optionOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  optionHover: { borderColor: Maple.blue },
});
