import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { Badge, type BadgeTone, Body, Button, Card, ErrorText, Loading, PageColumns, Row, Screen } from '@/components/ui';
import { initialRegister, localToday, nextStatus, type Register, STATUS_LABELS } from '@/lib/school/attendance';
import { useClassDayMarks, useRoster, useSaveRegister } from '@/lib/school/queries';
import type { MarkStatus } from '@/lib/school/types';

const TONE: Record<MarkStatus, BadgeTone> = {
  present: 'good',
  late: 'neutral',
  authorized_absent: 'neutral',
  unauthorized_absent: 'accent',
};

/** Today's register for one class: tap a student to change their mark, then save. */
export default function RegisterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const classId = Number(id);
  const day = useMemo(() => localToday(), []);
  const roster = useRoster(classId);
  const today = useClassDayMarks(classId, day);
  const save = useSaveRegister();
  // Marks the teacher has changed; until then the register is today's saved marks.
  const [edits, setEdits] = useState<Register | null>(null);
  const [saved, setSaved] = useState(false);
  const register = edits ?? (roster.data && today.data ? initialRegister(roster.data.students, today.data) : null);

  if (roster.error) {
    return (
      <Screen back title="Register unavailable">
        <ErrorText message={roster.error.message} />
      </Screen>
    );
  }
  if (!roster.data || register === null) {
    return (
      <Screen>
        <Loading label="Loading the class list" />
      </Screen>
    );
  }

  const students = roster.data.students;
  const statuses = students.map((s) => register[s.student] ?? 'present');
  const count = (wanted: MarkStatus[]) => statuses.filter((s) => wanted.includes(s)).length;

  const toggle = (student: number) => {
    setSaved(false);
    setEdits((e) => {
      const base = e ?? register;
      return base ? { ...base, [student]: nextStatus(base[student] ?? 'present') } : base;
    });
  };

  async function handleSave() {
    const done = await save.submit({
      class: classId,
      record_date: day,
      entries: students.map((s) => ({ student: s.student, status: register?.[s.student] ?? 'present' })),
    });
    if (done.status === 'done') setSaved(true);
  }

  // The page's actions: in the rail beside the register on a laptop, under it on a phone.
  const actions = (
    <>
      <ErrorText message={save.error?.message} />
      {saved ? <Body>Register saved. Parents can see today’s marks now.</Body> : null}
      <Button label="Save register" busyLabel="Saving…" onPress={handleSave} disabled={students.length === 0} busy={save.busy} />
      <Button
        label="Term marks and report cards"
        variant="secondary"
        onPress={() => router.push({ pathname: '/marks/[id]', params: { id: String(classId) } })}
      />
    </>
  );

  return (
    <Screen
      back
      title={roster.data.class.title}
      subtitle={`${day} · ${count(['present'])} present · ${count(['late'])} late · ${count(['unauthorized_absent', 'authorized_absent'])} absent`}
      width="wide">
      <PageColumns rail={actions}>
        <Card title={`Students (${students.length})`}>
          {students.length === 0 ? (
            <Body muted>No students are enrolled in this class yet.</Body>
          ) : (
            students.map((s) => {
              const status = register[s.student] ?? 'present';
              return (
                <Row
                  key={s.student}
                  title={s.student_name}
                  badge={<Badge label={STATUS_LABELS[status]} tone={TONE[status]} />}
                  onPress={() => toggle(s.student)}
                  accessibilityHint="Changes this student's mark"
                />
              );
            })
          )}
        </Card>
      </PageColumns>
    </Screen>
  );
}
