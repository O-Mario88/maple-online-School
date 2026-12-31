import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Body, Button, Card, ErrorText, Field, Loading, PageColumns, Screen } from '@/components/ui';
import { boxesOf, lineNote, marksToSave, type Part, type Typed } from '@/lib/reports/marks-sheet';
import { ClassConstructsView } from '@/features/curriculum/ConstructRecordView';
import { useClassConstructs, useGenerateReports, useMarksSheet, useSaveMarks } from '@/lib/reports/queries';

/** A teacher enters this term's marks for the class, starting from its marked work, then prepares report cards. */
export default function MarksScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const classId = Number(id);
  const sheet = useMarksSheet(classId);
  const constructs = useClassConstructs(classId);
  const save = useSaveMarks();
  const generate = useGenerateReports();
  const [typed, setTyped] = useState<Typed>({});
  const [notice, setNotice] = useState<string | null>(null);

  if (sheet.isPending) {
    return (
      <Screen>
        <Loading label="Loading the class" />
      </Screen>
    );
  }
  if (sheet.error || !sheet.data) {
    return (
      <Screen back title="Marks unavailable">
        <ErrorText message={sheet.error?.message} />
      </Screen>
    );
  }

  const { learners, term } = sheet.data;
  const { entries, problem } = marksToSave(learners, typed);

  const setValue = (student: number, part: Part, value: string) => {
    setNotice(null);
    setTyped((d) => ({ ...d, [student]: { ...d[student], [part]: value } }));
  };

  async function handleSave() {
    try {
      await save.mutateAsync({
        class: classId,
        term: term.id,
        entries: entries.map((e) => ({ student: e.student, formative_score: String(e.classwork), summative_score: String(e.exam) })),
      });
    } catch {
      return; // the page shows save.error, and what was typed stays
    }
    setTyped({});
    setNotice(entries.length === 1 ? 'Saved 1 learner’s mark.' : `Saved ${entries.length} learners’ marks.`);
  }

  async function handleGenerate() {
    const result = await generate.submit(classId);
    if (result.status === 'done') setNotice(`Prepared ${result.value.generated} draft report cards. A school leader can publish them.`);
  }

  // The page's actions: in the rail beside the marks on a laptop, under them on a phone.
  const actions = (
    <>
      <ErrorText message={problem ?? undefined} />
      <ErrorText message={save.error?.message ?? generate.error?.message} />
      {notice ? <Body>{notice}</Body> : null}
      <Button label="Save marks" onPress={handleSave} disabled={entries.length === 0 || term.closed} busy={save.isPending} />
      <Button label="Prepare report cards" variant="secondary" onPress={handleGenerate} busy={generate.busy} />
    </>
  );

  return (
    <Screen back title={`${sheet.data.title}: term marks`} subtitle={`${term.name}. Classwork out of 20 plus the end-of-term exam out of 80.${term.closed ? ' This term is closed, so its marks can’t be changed.' : ''}`} width="wide">
      <PageColumns rail={actions}>
        <Card title={`Students (${learners.length})`}>
          {learners.map((l) => {
            const boxes = boxesOf(l, typed[l.student]);
            const note = lineNote(l, typed[l.student]);
            const editable = !l.published && !term.closed;
            return (
              <View key={l.student} style={styles.student}>
                <Body>{l.name}</Body>
                <View style={styles.pair}>
                  <View style={styles.cell}>
                    <Field label="Classwork /20" value={boxes.classwork} onChangeText={(t) => setValue(l.student, 'classwork', t)} keyboardType="numeric" editable={editable} />
                  </View>
                  <View style={styles.cell}>
                    <Field label="Exam /80" value={boxes.exam} onChangeText={(t) => setValue(l.student, 'exam', t)} keyboardType="numeric" editable={editable} />
                  </View>
                </View>
                {note ? <Body muted>{note}</Body> : null}
              </View>
            );
          })}
        </Card>

        {constructs.data?.by_constructs ? (
          <Card title="Activities of Integration by construct" subtitle={`${constructs.data.subject_name}: each learner’s level on each construct and the subject grade`} icon="clipboard">
            <ClassConstructsView data={constructs.data} />
          </Card>
        ) : null}
        <ErrorText message={constructs.error?.message} />
      </PageColumns>
    </Screen>
  );
}

const styles = StyleSheet.create({
  student: { gap: 8, paddingVertical: 8 },
  pair: { flexDirection: 'row', gap: 12 },
  cell: { flex: 1 },
});
