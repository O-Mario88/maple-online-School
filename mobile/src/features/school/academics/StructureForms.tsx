/** The Academic Structure page's forms for a campus, an academic year, a term and a grade stream. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';
import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton } from '@/features/shared/DesignForm';
import { toast } from '@/lib/toast';

import { BOARDING, SCHOOL_TYPES, type Structure, type StructureLive, type Writes } from './structure';

export interface FormProps {
  s: Structure;
  /** The one being changed; 0 adds one. */
  id: number;
  live: StructureLive;
  onClose: () => void;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TEACHERS_SHOWN = 8;

/** Why two dates can't be saved, or null. */
export function datesProblem(start: string, end: string): string | null {
  if (!DATE.test(start) || !DATE.test(end)) return 'Write each date as year-month-day, for example 2027-02-01.';
  return start < end ? null : 'The last day comes after the first day.';
}

/** Sends a form once and says why it was refused. */
export function useSend<K extends keyof Writes>(live: StructureLive, kind: K, id: number, onClose: () => void) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (body: Writes[K], saved: string, refused?: string | null) => {
    if (refused) return setProblem(refused);
    setBusy(true);
    setProblem(null);
    const why = await live.save(kind, id, body);
    setBusy(false);
    if (why) return setProblem(why);
    toast(saved);
    onClose();
  };
  return { problem, busy, send };
}

/** A yes-or-no question as two choices. */
export function YesNo({ label, yes, no, value, onChange }: { label: string; yes: string; no: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <>
      <FormLabel>{label}</FormLabel>
      <Choices>
        <Choice label={yes} on={value} onPress={() => onChange(true)} />
        <Choice label={no} on={!value} onPress={() => onChange(false)} />
      </Choices>
    </>
  );
}

export function CampusForm({ s, id, live, onClose }: FormProps) {
  const was = s.campuses.find((c) => c.id === id);
  const [name, setName] = useState(was?.name ?? '');
  const [district, setDistrict] = useState(was?.district ?? '');
  const [type, setType] = useState(was?.school_type ?? 'secondary');
  const [boarding, setBoarding] = useState(was?.boarding ?? 'day');
  const [main, setMain] = useState(was?.is_main ?? s.campuses.length === 0);
  const [active, setActive] = useState(was?.is_active ?? true);
  const { problem, busy, send } = useSend(live, 'campus', id, onClose);
  const save = () =>
    send({ name: name.trim(), district: district.trim(), school_type: type, boarding, is_main: main, is_active: active }, `${name.trim()} saved.`, name.trim() ? null : 'Give the campus a name.');
  return (
    <>
      <FormRow>
        <Input label="Campus name" value={name} onChangeText={setName} placeholder="Annex Campus" maxLength={80} />
        <Input label="District or location" value={district} onChangeText={setDistrict} placeholder="Wakiso" maxLength={80} />
      </FormRow>
      <FormLabel>School type</FormLabel>
      <Choices>
        {SCHOOL_TYPES.map((t) => (
          <Choice key={t.key} label={t.label} on={type === t.key} onPress={() => setType(t.key)} />
        ))}
      </Choices>
      <FormLabel>Day or boarding</FormLabel>
      <Choices>
        {BOARDING.map((b) => (
          <Choice key={b.key} label={b.label} on={boarding === b.key} onPress={() => setBoarding(b.key)} />
        ))}
      </Choices>
      <YesNo label="Main campus" yes="This is the main campus" no="Another campus" value={main} onChange={setMain} />
      {was ? <YesNo label="Status" yes="Active" no="Inactive" value={active} onChange={setActive} /> : null}
      <FormMessage text={problem} />
      <PrimaryButton label={was ? 'Save Campus' : 'Add Campus'} busy={busy} onPress={save} />
    </>
  );
}

export function YearForm({ s, id, live, onClose }: FormProps) {
  const was = s.years.find((y) => y.id === id);
  const [name, setName] = useState(was?.name ?? '');
  const [start, setStart] = useState(was?.start_date ?? '');
  const [end, setEnd] = useState(was?.end_date ?? '');
  const [current, setCurrent] = useState(was ? was.status === 'current' : s.years.length === 0);
  const { problem, busy, send } = useSend(live, 'year', id, onClose);
  const save = () =>
    send({ name: name.trim(), start_date: start.trim(), end_date: end.trim(), is_current: current }, `Academic year ${name.trim()} saved.`, name.trim() ? datesProblem(start.trim(), end.trim()) : 'Give the year a name, such as 2027.');
  return (
    <>
      <Input label="Academic year" value={name} onChangeText={setName} placeholder="2027" maxLength={40} />
      <FormRow>
        <Input label="First day" value={start} onChangeText={setStart} placeholder="2027-02-08" autoCapitalize="none" maxLength={10} />
        <Input label="Last day" value={end} onChangeText={setEnd} placeholder="2027-12-03" autoCapitalize="none" maxLength={10} />
      </FormRow>
      <YesNo label="Status" yes="Current year" no="Not the current year" value={current} onChange={setCurrent} />
      <Text style={st.note}>A school has one current year. Making this one current moves the calendar on; report cards and ledger periods already made keep the year they were made in.</Text>
      <FormMessage text={problem} />
      <PrimaryButton label={was ? 'Save Academic Year' : 'Add Academic Year'} busy={busy} onPress={save} />
    </>
  );
}

interface BreakRow {
  name: string;
  start: string;
  end: string;
}

export function TermForm({ s, id, live, onClose }: FormProps) {
  const was = s.terms.find((t) => t.id === id);
  const year = s.years.find((y) => y.id === s.year);
  const [name, setName] = useState(was?.name ?? '');
  const [start, setStart] = useState(was?.start_date ?? '');
  const [end, setEnd] = useState(was?.end_date ?? '');
  const [current, setCurrent] = useState(was ? was.status === 'active' : false);
  const [breaks, setBreaks] = useState<BreakRow[]>((was?.breaks ?? []).map((b) => ({ name: b.name, start: b.start_date, end: b.end_date })));
  const { problem, busy, send } = useSend(live, 'term', id, onClose);
  const setBreak = (i: number, next: Partial<BreakRow>) => setBreaks((list) => list.map((b, at) => (at === i ? { ...b, ...next } : b)));
  const save = () => {
    const kept = breaks.filter((b) => b.name.trim() || b.start.trim() || b.end.trim());
    const bad = kept.find((b) => !b.name.trim() || datesProblem(b.start.trim(), b.end.trim()));
    const refused = !name.trim() ? 'Give the term a name, such as Term 1 2027.' : (datesProblem(start.trim(), end.trim()) ?? (bad ? 'Give each holiday break a name, a first day and a later last day.' : null));
    return send(
      { name: name.trim(), year_id: was?.year_id || s.year, start_date: start.trim(), end_date: end.trim(), is_current: current, breaks: kept.map((b) => ({ name: b.name.trim(), start_date: b.start.trim(), end_date: b.end.trim() })) },
      `${name.trim()} saved.`,
      refused,
    );
  };
  if (was?.closed) return <Text style={st.note}>{`${was.name} is closed, so it can’t be changed.`}</Text>;
  if (!year) return <Text style={st.note}>Add an academic year first: a term belongs to a year.</Text>;
  return (
    <>
      <Text style={st.note}>{`A term or semester of academic year ${year.name}.`}</Text>
      <Input label="Term name" value={name} onChangeText={setName} placeholder={`Term 1 ${year.name}`} maxLength={100} />
      <FormRow>
        <Input label="First day" value={start} onChangeText={setStart} placeholder="2027-02-08" autoCapitalize="none" maxLength={10} />
        <Input label="Last day" value={end} onChangeText={setEnd} placeholder="2027-05-07" autoCapitalize="none" maxLength={10} />
      </FormRow>
      <YesNo label="Status" yes="Current term" no="Not the current term" value={current} onChange={setCurrent} />
      <FormLabel>Holiday breaks</FormLabel>
      {breaks.map((b, i) => (
        <View key={i} style={st.group}>
          <Input label={`Break ${i + 1}`} value={b.name} onChangeText={(v) => setBreak(i, { name: v })} placeholder="Half-term break" maxLength={80} />
          <FormRow>
            <Input label={`Break ${i + 1} first day`} value={b.start} onChangeText={(v) => setBreak(i, { start: v })} placeholder="2027-03-22" autoCapitalize="none" maxLength={10} />
            <Input label={`Break ${i + 1} last day`} value={b.end} onChangeText={(v) => setBreak(i, { end: v })} placeholder="2027-03-26" autoCapitalize="none" maxLength={10} />
          </FormRow>
          <OutlineButton label="Remove" accessibilityLabel={`Remove break ${i + 1}`} onPress={() => setBreaks((list) => list.filter((_, at) => at !== i))} />
        </View>
      ))}
      <OutlineButton label="Add a holiday break" onPress={() => setBreaks((list) => [...list, { name: '', start: '', end: '' }])} />
      <FormMessage text={problem} />
      <PrimaryButton label={was ? 'Save Term' : 'Create Term'} busy={busy} onPress={save} />
    </>
  );
}

/** A stream's class list, read only when its leader asks for it. */
function StreamRoster({ stream, live }: { stream: number; live: StructureLive }) {
  const [names, setNames] = useState<readonly string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const open = () => {
    setProblem(null);
    return live.roster(stream).then(setNames, (e: unknown) => setProblem(e instanceof Error && e.message ? e.message : 'Could not load the class list.'));
  };
  if (!names)
    return (
      <>
        <FormMessage text={problem} />
        <OutlineButton label="Open class roster" onPress={open} />
      </>
    );
  return (
    <View style={st.group} accessibilityLabel="Class roster">
      <FormLabel>{names.length === 1 ? '1 learner' : `${names.length} learners`}</FormLabel>
      {names.length === 0 ? <Text style={st.note}>No learner is in this stream yet. Rosters places them.</Text> : null}
      {names.map((n, i) => (
        <Text key={`${n}-${i}`} style={st.name} testID="roster-name">
          {n}
        </Text>
      ))}
    </View>
  );
}

export function StreamForm({ s, id, live, onClose }: FormProps) {
  const was = s.streams.find((x) => x.id === id);
  const [name, setName] = useState(was?.name ?? '');
  const [classLevel, setClassLevel] = useState(was?.class_level_id ?? 0);
  const [teacher, setTeacher] = useState(was?.teacher_id ?? 0);
  const [find, setFind] = useState('');
  const [seats, setSeats] = useState(was?.capacity ? String(was.capacity) : '');
  const [campus, setCampus] = useState(was?.campus_id ?? s.campuses.find((c) => c.is_main)?.id ?? 0);
  const [pathway, setPathway] = useState(was?.pathway ?? '');
  const [active, setActive] = useState(was?.is_active ?? true);
  const { problem, busy, send } = useSend(live, 'stream', id, onClose);
  const wanted = find.trim().toLowerCase();
  const matches = s.teachers.filter((t) => t.id === teacher || (wanted ? t.name.toLowerCase().includes(wanted) : true)).slice(0, TEACHERS_SHOWN);
  const capacity = Number(seats);
  const save = () => {
    const refused = !name.trim() ? 'Give the stream a name, such as S3 East.' : !classLevel ? 'Choose the stream’s class.' : !teacher ? 'Choose the class teacher.' : seats.trim() && !(Number.isInteger(capacity) && capacity > 0) ? 'Seats are a whole number above 0.' : null;
    return send({ name: name.trim(), class_level_id: classLevel, teacher_id: teacher, pathway: pathway.trim(), is_active: active, ...(seats.trim() ? { capacity } : {}), ...(campus ? { campus_id: campus } : {}) }, `${name.trim()} saved.`, refused);
  };
  return (
    <>
      <FormRow>
        <Input label="Stream name" value={name} onChangeText={setName} placeholder="S3 East" maxLength={100} />
        <Input label="Seats" value={seats} onChangeText={setSeats} placeholder="40" keyboardType="number-pad" maxLength={4} />
      </FormRow>
      {s.levels.map((l) => (
        <View key={l.id} style={st.group}>
          <FormLabel>{`${l.label} class`}</FormLabel>
          <Choices>
            {l.classes.map((c) => (
              <Choice key={c.id} label={c.name} on={classLevel === c.id} onPress={() => setClassLevel(c.id)} />
            ))}
          </Choices>
        </View>
      ))}
      <Input label="Find the class teacher" value={find} onChangeText={setFind} placeholder="Type a name" maxLength={60} />
      <Choices>
        {matches.map((t) => (
          <Choice key={t.id} label={t.name} on={teacher === t.id} onPress={() => setTeacher(t.id)} />
        ))}
      </Choices>
      {matches.length === 0 ? <Text style={st.note}>No teacher of this school matches.</Text> : null}
      {s.campuses.length ? (
        <>
          <FormLabel>Campus</FormLabel>
          <Choices>
            {s.campuses.map((c) => (
              <Choice key={c.id} label={c.name} on={campus === c.id} onPress={() => setCampus(c.id)} />
            ))}
          </Choices>
        </>
      ) : null}
      <Input label="Pathway (senior classes)" value={pathway} onChangeText={setPathway} placeholder="Sciences" maxLength={60} />
      {was ? <YesNo label="Status" yes="Active" no="Inactive" value={active} onChange={setActive} /> : null}
      <FormMessage text={problem} />
      <PrimaryButton label={was ? 'Save Stream' : 'Add Stream'} busy={busy} onPress={save} />
      {was ? <StreamRoster stream={was.id} live={live} /> : null}
      {was && live.inspectDelivery ? <OutlineButton label="Inspect curriculum delivery" onPress={() => live.inspectDelivery?.(was.id)} /> : null}
    </>
  );
}

const st = StyleSheet.create({
  note: { ...TypeScale.bodySecondary, color: Maple.body },
  group: { gap: Space.xs },
  name: { ...TypeScale.body, color: Maple.navy },
});
