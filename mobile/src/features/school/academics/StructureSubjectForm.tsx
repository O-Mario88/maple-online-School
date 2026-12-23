/** Map Subject and a subject's own form: its code and department, and how each class takes it, with its weekly periods. */
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';
import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton } from '@/features/shared/DesignForm';

import { DEPARTMENTS, type LevelChoice, matrix, type Structure, type StructureLive, type StructureSubject } from './structure';
import { useSend } from './StructureForms';

/** Where a subject's topics, outcomes and schemes of work are. */
/** Above the subjects a school arranges for a learner with special educational needs. */
const ARRANGED_NOTE = 'Arranged for one learner at a time, never offered to a whole class.';
const CURRICULUM_PATH = '/curriculum';

type Cell = StructureSubject['cells'][number];
type Status = Cell['status'];

interface SubjectFormProps {
  s: Structure;
  /** The level the matrix shows: Map Subject offers the subjects it could take up, and the form lists its classes. */
  level: LevelChoice;
  /** The subject being changed; 0 maps one the level doesn't offer yet. */
  id: number;
  live: StructureLive;
  onClose: () => void;
}

const OPTIONS: readonly { key: Status; label: string }[] = [
  { key: 'core', label: 'Core' },
  { key: 'elective', label: 'Elective' },
  { key: 'none', label: 'Not offered' },
];

function Fields({ s, level, subject, live, onClose }: Omit<SubjectFormProps, 'id'> & { subject: StructureSubject }) {
  const router = useRouter();
  const openCurriculum = () => {
    onClose();
    router.push(CURRICULUM_PATH);
  };
  const arrange = live.arrange?.(subject.curriculum_name);
  const openArrangements = () => {
    onClose();
    arrange?.();
  };
  const inView = useMemo(() => subject.cells.filter((c) => level === 'all' || c.level_id === level), [subject, level]);
  const [name, setName] = useState(subject.name === subject.curriculum_name ? '' : subject.name);
  const [code, setCode] = useState(subject.code);
  const [department, setDepartment] = useState(subject.department);
  const [status, setStatus] = useState<Readonly<Record<number, Status>>>(Object.fromEntries(inView.map((c) => [c.class_level_id, c.status])));
  const [periods, setPeriods] = useState<Readonly<Record<number, string>>>(Object.fromEntries(inView.map((c) => [c.class_level_id, c.periods ? String(c.periods) : ''])));
  const { problem, busy, send } = useSend(live, 'subject', subject.id, onClose);
  const save = () => {
    const bad = inView.find((c) => (periods[c.class_level_id] ?? '').trim() !== '' && !/^\d{1,2}$/.test(periods[c.class_level_id].trim()));
    return send(
      {
        display_name: name.trim(),
        code: code.trim(),
        department,
        classes: inView.map((c) => ({ class_level_id: c.class_level_id, status: status[c.class_level_id] ?? c.status, ...((periods[c.class_level_id] ?? '').trim() ? { periods: Number(periods[c.class_level_id]) } : {}) })),
      },
      `${name.trim() || subject.curriculum_name} saved.`,
      bad ? `Periods a week for ${bad.class_level} are a whole number.` : null,
    );
  };
  return (
    <>
      <Text style={st.note}>{`${subject.curriculum_name} in ${s.school.authority}. The curriculum decides which classes may take it; your school decides its code, department and periods.`}</Text>
      <FormRow>
        <Input label="Name on the school’s pages" value={name} onChangeText={setName} placeholder={subject.curriculum_name} maxLength={80} />
        <Input label="School code" value={code} onChangeText={setCode} placeholder="MTC-101" autoCapitalize="characters" maxLength={16} />
      </FormRow>
      <FormLabel>Department</FormLabel>
      <Choices>
        {DEPARTMENTS.map((d) => (
          <Choice key={d.key} label={d.label} on={department === d.key} onPress={() => setDepartment(d.key)} />
        ))}
      </Choices>
      {inView.map((c) => (
        <View key={c.class_level_id} style={st.group}>
          <FormLabel>{c.class_level}</FormLabel>
          {c.locked ? (
            <Text style={st.note}>{c.status === 'arranged' ? 'Arranged for a learner who needs it, never offered to a whole class.' : 'Core: compulsory in the curriculum.'}</Text>
          ) : (
            <Choices>
              {OPTIONS.map((o) => (
                <Choice key={o.key} label={o.label} on={(status[c.class_level_id] ?? c.status) === o.key} onPress={() => setStatus((was) => ({ ...was, [c.class_level_id]: o.key }))} />
              ))}
            </Choices>
          )}
          {c.status === 'arranged' ? null : (
            <Input label={`${c.class_level} periods a week`} value={periods[c.class_level_id] ?? ''} onChangeText={(v) => setPeriods((was) => ({ ...was, [c.class_level_id]: v }))} placeholder="0" keyboardType="number-pad" maxLength={2} />
          )}
        </View>
      ))}
      <FormMessage text={problem} />
      <PrimaryButton label="Save Subject" busy={busy} onPress={save} />
      {arrange ? <OutlineButton label="Arrange for a Learner" accessibilityLabel={`Arrange ${subject.name} for a learner who needs it`} onPress={openArrangements} /> : null}
      <OutlineButton label="Open the curriculum" accessibilityLabel={`Open the curriculum, where ${subject.name}’s topics and schemes of work are`} onPress={openCurriculum} />
    </>
  );
}

export function SubjectForm({ s, level, id, live, onClose }: SubjectFormProps) {
  const [picked, setPicked] = useState(id);
  const { unmapped, arranged } = useMemo(() => matrix(s, { level, query: '', page: 1 }), [s, level]);
  const subject = s.subjects.find((x) => x.id === picked);
  if (subject) return <Fields key={subject.id} s={s} level={level} subject={subject} live={live} onClose={onClose} />;
  const pick = (subjects: readonly StructureSubject[]) => (
    <Choices>
      {subjects.map((u) => (
        <Choice key={u.id} label={u.name} on={false} onPress={() => setPicked(u.id)} />
      ))}
    </Choices>
  );
  return (
    <>
      {unmapped.length === 0 ? (
        <Text style={st.note}>Every subject the curriculum allows these classes is already in the matrix. Open a subject’s row to change it.</Text>
      ) : (
        <>
          <Text style={st.note}>{`Subjects of ${s.school.authority} these classes don’t take yet. Choose one to set the classes that take it.`}</Text>
          {pick(unmapped)}
        </>
      )}
      {arranged.length > 0 ? (
        <>
          <Text style={st.note}>{ARRANGED_NOTE}</Text>
          {pick(arranged)}
        </>
      ) : null}
    </>
  );
}

const st = StyleSheet.create({
  note: { ...TypeScale.bodySecondary, color: Maple.body },
  group: { gap: Space.xs },
});
