import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Choice, Choices, FormLabel, FormMessage, OutlineButton, PrimaryButton } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { electiveRule, offeredIds, offeringGroups, offeringNote, offeringProblem, toggleOffered, type OfferingClass } from '@/lib/school/offerings';
import { useSaveOffering, useSchoolOfferings } from '@/lib/school/offerings-queries';

interface Props {
  visible: boolean;
  onClose: () => void;
  school: number;
  /** Opens the learner arrangements, for those who may see them (phase 6b). */
  onArrangements?: () => void;
}

/**
 * Academics › Manage Matrix (phase 6a): for each class with electives, the school's leaders tick the electives it
 * teaches. Compulsory subjects are listed, not chosen; alternatives such as General Science are arranged per learner.
 */
export function OfferingsSheet({ visible, onClose, school, onArrangements }: Props) {
  const offerings = useSchoolOfferings(school);
  const [classId, setClassId] = useState<number | null>(null);
  const classes = offerings.data?.classes ?? [];
  const cls = classes.find((c) => c.class_level_id === classId) ?? classes[0];

  return (
    <FormSheet visible={visible} title="Subject Matrix" onClose={onClose}>
      <Text style={styles.intro}>Choose the electives your school teaches in each class. Its learners choose among these when they set up their subjects.</Text>
      {offerings.isPending ? (
        <ActivityIndicator color={Maple.blue} accessibilityLabel="Loading the subject matrix" />
      ) : offerings.error ? (
        <FormMessage text={offerings.error.message} />
      ) : !cls ? (
        <Text style={styles.body}>Your school&apos;s curriculum has no classes with electives to choose.</Text>
      ) : (
        <>
          <FormLabel>Class</FormLabel>
          <Choices>
            {classes.map((c) => (
              <Choice key={c.class_level_id} label={c.class_name} on={c.class_level_id === cls.class_level_id} onPress={() => setClassId(c.class_level_id)} />
            ))}
          </Choices>
          <ClassMatrix key={cls.class_level_id} school={school} cls={cls} />
        </>
      )}
      {onArrangements ? (
        <View style={styles.arrangements}>
          <FormLabel>Alternatives</FormLabel>
          <Text style={styles.body}>Alternatives such as General Science are not offered to a whole class: the school arranges them for a learner who needs them.</Text>
          <OutlineButton label="Learner Arrangements" onPress={onArrangements} />
        </View>
      ) : null}
    </FormSheet>
  );
}

/** One class: who set it, its compulsory subjects, then its electives to tick and Save. */
function ClassMatrix({ school, cls }: { school: number; cls: OfferingClass }) {
  const save = useSaveOffering(school);
  const [ids, setIds] = useState<readonly number[]>(() => offeredIds(cls));
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const rule = electiveRule(cls);

  const submit = async () => {
    setDone(null);
    const p = offeringProblem(cls, ids);
    if (p) return setProblem(p);
    setProblem(null);
    const r = await save.submit({ cls: cls.class_level_id, subjectIds: ids });
    if (r.status === 'failed') return setProblem(r.error.message);
    if (r.status === 'done') setDone(`Saved. ${cls.class_name} offers ${ids.length === 1 ? 'one elective' : `${ids.length} electives`}.`);
  };

  return (
    <View style={styles.matrix}>
      <Text style={styles.note}>{offeringNote(cls)}</Text>
      <FormLabel>{`Compulsory in ${cls.class_name}`}</FormLabel>
      <Text style={styles.body}>{cls.compulsory.map((s) => s.name).join(', ')}. Every school teaches these.</Text>
      {rule ? <Text style={styles.body}>{rule}</Text> : null}
      {offeringGroups(cls).map((g) => (
        <View key={g.name} style={styles.group}>
          <FormLabel>{g.name}</FormLabel>
          <Choices multiple>
            {g.subjects.map((s) => (
              <Choice key={s.id} multiple label={s.name} on={ids.includes(s.id)} onPress={() => setIds((now) => toggleOffered(now, s.id))} />
            ))}
          </Choices>
        </View>
      ))}
      <FormMessage text={problem} />
      <FormMessage text={done} good />
      <PrimaryButton label={`Save ${cls.class_name} Electives`} busy={save.busy} onPress={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 13, lineHeight: 19, color: Maple.body },
  body: { fontSize: 13, lineHeight: 19, color: Maple.body },
  note: { fontSize: 12.5, color: Maple.faint },
  matrix: { gap: 10 },
  group: { gap: 6 },
  arrangements: { gap: 8, paddingTop: 14, borderTopWidth: 1, borderTopColor: Maple.blueLine, alignItems: 'flex-start' },
});
