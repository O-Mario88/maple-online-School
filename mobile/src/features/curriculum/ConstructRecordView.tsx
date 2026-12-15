/**
 * A learner's construct record in an Advanced Secondary subject (docs/curriculum-ncdc.md section 11, N5d), shown on
 * the learner's Progress page, the term report card the family reads and the class's marks: each construct's
 * performance level from the assessed Activities of Integration on it, its grade weight and descriptor, and the subject
 * grade once every construct has a level. Always labelled the school's record, never a UNEB result or prediction.
 */
import { StyleSheet, View } from 'react-native';

import { Badge, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { LEVEL_LABELS } from '@/lib/curriculum/bases';
import {
  type ClassConstructs,
  constructLine,
  type ConstructLevel,
  type ConstructRecord,
  gradeLine,
  gradeTone,
  RECORD_NAME,
  RECORD_NOTE,
} from '@/lib/curriculum/construct-record';

/** One learner's record: the grade, then each construct with its level and what the level describes. */
export function ConstructRecordView({ record }: { record: ConstructRecord }) {
  return (
    <View style={st.section}>
      <View style={st.head}>
        <Type role="label">{RECORD_NAME}</Type>
        <Badge label={gradeLine(record)} tone={gradeTone(record.grade)} />
      </View>
      {record.constructs.map((c) => (
        <ConstructRow key={c.id} construct={c} />
      ))}
      <Type role="meta">{RECORD_NOTE}</Type>
    </View>
  );
}

function ConstructRow({ construct }: { construct: ConstructLevel }) {
  const level = construct.result ? LEVEL_LABELS[construct.result.level] : null;
  return (
    <View style={st.construct}>
      <View style={st.head}>
        <View style={st.grow}>
          <Type role="bodySecondary">{`Construct ${construct.number}: ${construct.name}`}</Type>
        </View>
        {level ? <Badge label={level} tone="accent" /> : null}
      </View>
      <Type role="meta" tone={level ? undefined : 'muted'}>
        {constructLine(construct)}
      </Type>
      {construct.descriptor ? (
        <View style={st.descriptor}>
          <Type role="bodySecondary">{construct.descriptor.text}</Type>
          <Type role="meta">{`Assessment guidelines, p. ${construct.descriptor.pages}`}</Type>
        </View>
      ) : null}
    </View>
  );
}

/** A class's learners, each with a chip per construct's level and their grade, for the teacher and school leaders. */
export function ClassConstructsView({ data }: { data: ClassConstructs }) {
  return (
    <View style={st.section}>
      {data.learners.map((l) => (
        <View key={l.student} style={st.learner}>
          <View style={st.head}>
            <View style={st.grow}>
              <Type role="label">{l.student_name}</Type>
            </View>
            <Badge label={l.record.grade ? `Grade ${l.record.grade}` : gradeLine(l.record)} tone={gradeTone(l.record.grade)} />
          </View>
          <View style={st.chips}>
            {l.record.constructs.map((c) => {
              const level = c.result ? LEVEL_LABELS[c.result.level] : 'Not yet';
              return (
                <View key={c.id} style={[st.chip, c.result ? null : st.chipEmpty]} accessible accessibilityLabel={`Construct ${c.number}, ${level}`}>
                  <Type role="meta">{`C${c.number} · ${level}`}</Type>
                </View>
              );
            })}
          </View>
        </View>
      ))}
      <Type role="meta">{RECORD_NOTE}</Type>
    </View>
  );
}

const st = StyleSheet.create({
  section: { gap: Space.xs },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  grow: { flex: 1, minWidth: 0 },
  construct: { gap: Space.xxs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  descriptor: { gap: Space.xxs, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  learner: { gap: Space.xs, paddingVertical: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: { paddingVertical: Space.xxs, paddingHorizontal: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  chipEmpty: { backgroundColor: Maple.surface, borderWidth: 1, borderColor: Maple.border },
});
