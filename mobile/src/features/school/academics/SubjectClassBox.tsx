/** The small box where a school gives a stream a subject and its teacher, or gives the class to another teacher. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';
import { PageButton } from '@/features/learner/activity/parts';
import { CheckLine } from '@/features/public/for-teachers/apply/FormParts';
import { Drawer, Problem, SelectBox } from '@/features/teacher/marking/marking-parts';

import { useSend, type FormProps } from './StructureForms';
import { subjectNote, subjectsFor } from './structure';

const MISSING = 'Choose the stream, the subject and the teacher.';

export function SubjectClassBox({ s, id, live, onClose }: FormProps) {
  const was = s.subject_classes.find((c) => c.id === id);
  const [stream, setStream] = useState(was?.stream_id ?? (s.streams.length === 1 ? s.streams[0].id : 0));
  const [subject, setSubject] = useState(was?.subject_id ?? 0);
  const [teacher, setTeacher] = useState(was?.teacher_id ?? 0);
  const [all, setAll] = useState(true);
  const { problem, busy, send } = useSend(live, 'subjectClass', id, onClose);
  const chosen = s.streams.find((x) => x.id === stream);
  const subjects = subjectsFor(s, stream);
  const takes = subjects.find((x) => x.id === subject);
  const name = was?.name ?? `${takes?.name ?? ''} ${chosen?.name ?? ''}`;
  const chooseStream = (key: string) => {
    setStream(Number(key));
    setSubject(0);
  };
  const save = () => {
    const body = { stream_id: stream, subject_id: subject, teacher_id: teacher };
    return send(was ? body : { ...body, all_learners: all }, `${name.trim()} saved.`, was || (stream && subject && teacher) ? null : MISSING);
  };
  const everyone = `All ${chosen?.enrolled} learners of ${chosen?.name} take this subject`;
  return (
    <Drawer visible title={was ? 'Change the teacher' : 'Add a subject class'} subtitle={was?.name} onClose={onClose}>
      {was ? null : (
        <>
          <SelectBox label="Stream" showLabel value={String(stream)} options={s.streams.filter((x) => x.is_active).map((x) => ({ key: String(x.id), label: x.name }))} onChange={chooseStream} />
          <View style={st.field}>
            <SelectBox label="Subject" showLabel value={String(subject)} options={subjects.map((x) => ({ key: String(x.id), label: x.code ? `${x.name} (${x.code})` : x.name }))} onChange={(key) => setSubject(Number(key))} />
            {chosen && takes ? <Text style={st.note}>{subjectNote(s, chosen, takes)}</Text> : null}
          </View>
        </>
      )}
      <View style={st.field}>
        <SelectBox label="Teacher" showLabel value={String(teacher)} options={s.teachers.filter((t) => t.checked || t.id === was?.teacher_id).map((t) => ({ key: String(t.id), label: t.name }))} onChange={(key) => setTeacher(Number(key))} />
        <Text style={st.note}>Only teachers with a checked profile at your school are listed.</Text>
      </View>
      {!was && chosen && chosen.enrolled > 0 ? (
        <CheckLine label={everyone} checked={all} onPress={() => setAll((x) => !x)}>
          {everyone}
        </CheckLine>
      ) : null}
      <Problem says={problem} />
      <PageButton label={was ? 'Save teacher' : 'Add subject class'} block disabled={busy} onPress={save} />
    </Drawer>
  );
}

const st = StyleSheet.create({
  field: { gap: Space.xs },
  note: { ...TypeScale.bodySecondary, color: Maple.body },
});
