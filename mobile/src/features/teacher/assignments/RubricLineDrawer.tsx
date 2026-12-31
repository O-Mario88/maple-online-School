/**
 * One line of an assignment's rubric: the marks it carries, the learning outcome those marks speak for, and the level
 * each mark shows. A line with an outcome becomes evidence on it once the work is marked.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { DataTable, Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';
import { markBands } from '@/lib/cbc';

import { lineMarks, type RubricRow, weightOfMarks } from './assignment-builder-data';

const NO_OUTCOME = '';

interface Props {
  readonly row: RubricRow;
  /** The marks the whole piece of work carries. */
  readonly total: number;
  /** The outcomes of the topic the work is set on; none until a topic is chosen. */
  readonly outcomes: readonly { readonly id: number; readonly description: string }[];
  readonly onClose: () => void;
  readonly onSave: (weight: number, outcome: number | undefined) => void;
}

export function RubricLineDrawer({ row, total, outcomes, onClose, onSave }: Props) {
  const before = String(lineMarks(row.weight, total));
  const [typed, setTyped] = useState(before);
  const [outcome, setOutcome] = useState(String(row.outcome_id ?? NO_OUTCOME));
  const [problem, setProblem] = useState<string | null>(null);
  const marks = Number(typed);
  const fits = Number.isInteger(marks) && marks >= 1 && marks <= total;
  const save = () => {
    if (!fits) {
      setProblem(`Give this line between 1 and ${total} marks.`);
      return;
    }
    onSave(typed === before ? row.weight : weightOfMarks(marks, total), outcome === NO_OUTCOME ? undefined : Number(outcome));
  };
  return (
    <Drawer visible title={`Rubric line: ${row.criteria}`} onClose={onClose}>
      <View style={styles.fields}>
        <View style={styles.field}>
          <TextBox label="Marks" value={typed} onChangeText={setTyped} keyboardType="number-pad" />
        </View>
        <View style={styles.field}>
          {outcomes.length > 0 ? (
            <SelectBox
              showLabel
              label="Learning outcome"
              value={outcome}
              options={[{ key: NO_OUTCOME, label: 'None' }, ...outcomes.map((o) => ({ key: String(o.id), label: o.description }))]}
              onChange={setOutcome}
            />
          ) : (
            <>
              <Text style={ui.label}>Learning outcome</Text>
              <Text style={ui.quiet}>Choose the class, subject and topic in the form first.</Text>
            </>
          )}
        </View>
      </View>
      {fits ? (
        <View style={ui.stackTight}>
          <Text style={ui.label}>What each mark shows</Text>
          <DataTable
            says="The level each mark on this line shows"
            columns={['Marks', 'Level']}
            flex={[1, 1]}
            boldFirst={false}
            rows={markBands(marks).map((b) => [b.from === b.to ? String(b.from) : `${b.from} to ${b.to}`, b.label])}
          />
        </View>
      ) : null}
      <View style={styles.note}>
        <Text style={ui.text}>
          A line with an outcome counts as evidence on the Skill Tree once you mark it. A line without one only gives marks. Work you haven’t marked counts for nothing, never as zero.
        </Text>
      </View>
      <Problem says={problem} />
      <PageButton block label="Save this line" onPress={save} />
    </Drawer>
  );
}

const styles = StyleSheet.create({
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  field: { flexGrow: 1, flexBasis: 180, minWidth: 0 },
  note: { padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
});
