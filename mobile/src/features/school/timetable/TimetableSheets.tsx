/**
 * School admin › Timetable's sheets in real builds: a lesson (Add Class, or Edit from Class Details) with its subject or
 * named period, teacher, room, day and period; and Timetable settings, the school day's periods and breaks. Each sends
 * to the Go API, which refuses anything that collides, and says what happened in the API's words.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { BODY, RED } from '@/features/portal/tokens';
import { SelectBox } from '@/features/school/kit/AdminKit';
import { Input } from '@/features/shared/DesignForm';
import { toast } from '@/lib/toast';

import type { TimetableActions } from './timetable-api';
import { type ApiLesson, type ApiPeriod, nameOf, span } from './timetable-data';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const NO_ONE = 'Class teacher';
const NO_ROOM = 'No room';
const OWN_NAME = 'Another period (name it below)';
const MAX_PERIODS = 16;

interface Named {
  id: number;
  name: string;
}

/** What the lesson sheet edits: a new lesson at a day and period, or an existing one. */
export type LessonTarget = { kind: 'add'; day: number; start?: string } | { kind: 'edit'; lesson: ApiLesson };

interface LessonSheetProps {
  target: LessonTarget;
  cls: Named;
  term?: number;
  periods: readonly ApiPeriod[];
  subjects: readonly Named[];
  teachers: readonly Named[];
  rooms: readonly Named[];
  act: TimetableActions;
  onClose: () => void;
}

const byName = (list: readonly Named[], name: string) => list.find((x) => x.name === name);

/** Add Class or Edit: the subject (or a period's own name), teacher, room, day and period. */
export function LessonSheet({ target, cls, term, periods, subjects, teachers, rooms, act, onClose }: LessonSheetProps) {
  const lesson = target.kind === 'edit' ? target.lesson : null;
  const lessonPeriods = periods.filter((p) => !p.label);
  const startOf = lesson?.start ?? (target.kind === 'add' ? target.start : undefined);
  const [subject, setSubject] = useState(lesson ? (lesson.subject?.name ?? OWN_NAME) : (subjects[0]?.name ?? OWN_NAME));
  const [label, setLabel] = useState(lesson?.label ?? '');
  const [teacher, setTeacher] = useState(lesson?.teacher?.name ?? NO_ONE);
  const [room, setRoom] = useState(lesson?.room?.name ?? NO_ROOM);
  const [day, setDay] = useState(DAYS[lesson?.day ?? (target.kind === 'add' ? target.day : 0)]);
  const [period, setPeriod] = useState(() => {
    const p = lessonPeriods.find((x) => x.start === startOf) ?? lessonPeriods[0];
    return p ? span(p.start, p.end) : '';
  });
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const p = lessonPeriods.find((x) => span(x.start, x.end) === period);
    const sub = byName(subjects, subject);
    if (!p || (!sub && !label.trim())) {
      setProblem('Choose a subject, or name the period, and a period of the day.');
      return;
    }
    const change = {
      subject: sub?.id,
      label: label.trim(),
      teacher: byName(teachers, teacher)?.id ?? (lesson ? 0 : undefined),
      room: byName(rooms, room)?.id ?? 0,
      day: DAYS.indexOf(day),
      start: p.start,
      end: p.end,
    };
    setBusy(true);
    const r = lesson ? await act.edit(lesson.id, change) : await act.add({ ...change, class: cls.id, term });
    setBusy(false);
    if (!r.data) {
      setProblem(r.error ?? '');
      return;
    }
    toast(`${nameOf(r.data)} is on ${DAYS[r.data.day]} at ${span(r.data.start, r.data.end)} for ${cls.name}, with no collisions.`);
    onClose();
  };
  return (
    <Sheet visible title={lesson ? `Edit ${nameOf(lesson)}` : `Add a lesson to ${cls.name}`} onClose={onClose}>
      <View style={styles.sheet}>
        <SelectBox label="Subject" value={subject} options={[...subjects.map((s) => s.name), OWN_NAME]} onChange={setSubject} />
        <Input label="Name on the timetable (optional)" value={label} onChangeText={setLabel} placeholder="Art & Craft, Guidance, Library" />
        <SelectBox label="Teacher" value={teacher} options={[NO_ONE, ...teachers.map((t) => t.name)]} onChange={setTeacher} />
        <SelectBox label="Room" value={room} options={[NO_ROOM, ...rooms.map((r) => r.name)]} onChange={setRoom} />
        <SelectBox label="Day" value={day} options={DAYS} onChange={setDay} />
        <SelectBox label="Period" value={period} options={lessonPeriods.map((p) => span(p.start, p.end))} onChange={setPeriod} />
        <Text style={styles.note}>The class, the teacher and the room must all be free then; Maple refuses anything that collides.</Text>
        {problem ? <ErrorText message={problem} /> : null}
        <Button label={lesson ? 'Save changes' : 'Add lesson'} icon="check" busy={busy} onPress={() => void send()} />
      </View>
    </Sheet>
  );
}

interface Row {
  start: string;
  end: string;
  label: string;
}

/** Timetable settings: the school day's periods and breaks, in order. */
export function PeriodsSheet({ periods, act, onClose }: { periods: readonly ApiPeriod[]; act: TimetableActions; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => periods.map((p) => ({ start: p.start, end: p.end, label: p.label ?? '' })));
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (i: number, change: Partial<Row>) => setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...change } : r)));
  const add = () => setRows((prev) => (prev.length >= MAX_PERIODS ? prev : [...prev, { start: prev[prev.length - 1]?.end ?? '08:00', end: '', label: '' }]));
  const drop = (i: number) => setRows((prev) => prev.filter((_, j) => j !== i));
  const send = async () => {
    setBusy(true);
    const r = await act.setPeriods(rows.map((x) => ({ start: x.start.trim(), end: x.end.trim(), label: x.label.trim() })));
    setBusy(false);
    if (!r.data) {
      setProblem(r.error ?? '');
      return;
    }
    const breaks = r.data.periods.filter((p) => p.label).length;
    toast(`The school day has ${r.data.periods.length - breaks} lesson periods and ${breaks} breaks.`);
    onClose();
  };
  return (
    <Sheet visible title="Timetable settings" onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={styles.note}>The school day’s periods and breaks, as 24-hour times. Give a break its name (Break, Lunch); leave a lesson period unnamed.</Text>
        {rows.map((r, i) => (
          <View key={i} style={styles.row}>
            <View style={styles.time}>
              <Input label="Starts" value={r.start} onChangeText={(v) => set(i, { start: v })} placeholder="08:00" />
            </View>
            <View style={styles.time}>
              <Input label="Ends" value={r.end} onChangeText={(v) => set(i, { end: v })} placeholder="08:40" />
            </View>
            <View style={styles.flex}>
              <Input label="Break name" value={r.label} onChangeText={(v) => set(i, { label: v })} placeholder="—" />
            </View>
            <Pressable style={styles.drop} onPress={() => drop(i)} accessibilityRole="button" accessibilityLabel={`Remove the period at ${r.start}`}>
              <Icon name="trash" size={18} color={RED} />
            </Pressable>
          </View>
        ))}
        <Button label="Add a period" icon="plus" variant="secondary" onPress={add} />
        {problem ? <ErrorText message={problem} /> : null}
        <Button label="Save the school day" icon="check" busy={busy} onPress={() => void send()} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 12 },
  note: { fontSize: 13, color: BODY },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  time: { width: 84 },
  flex: { flex: 1, minWidth: 0 },
  drop: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
});
