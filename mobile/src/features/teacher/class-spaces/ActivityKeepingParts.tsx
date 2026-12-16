import { useState } from 'react';
import { Text, View } from 'react-native';

import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import {
  dateLine,
  dateProblem,
  MAX_COMMENT,
  MAX_MEETING_NOTE,
  meetingLine,
  recordedLine,
  recordProblem,
  todayISO,
  wordFor,
  wordsOf,
  type CoDetail,
  type CoMember,
} from '@/lib/school/cocurricular';
import { useAddTurn, useRemoveTurn, useSaveMeeting, useSaveRecord, useSaveVisit, type VisitInput } from '@/lib/school/cocurricular-queries';

import { keepStyles as styles } from './ActivityKeeping.styles';

type Meeting = CoDetail['meetings'][number];
type Turn = CoDetail['turns'][number];

/** The API's limits on a turn's duty and a field visit's parts. */
const MAX_DUTY = 200;
const MAX_SITE = 200;
const MAX_TASKS = 1500;
const MAX_TOOLS = 1000;
const MAX_SAFETY = 1500;
const MAX_REFLECTION = 2000;

const toggle = (ids: readonly number[], id: number): number[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

/** Members to tick, by name. */
function MemberChoices({ members, picked, onPick }: { members: readonly CoMember[]; picked: readonly number[]; onPick: (ids: number[]) => void }) {
  return (
    <Choices multiple>
      {members.map((m) => (
        <Choice key={m.id} multiple label={m.name} on={picked.includes(m.id)} onPress={() => onPick(toggle(picked, m.id))} />
      ))}
    </Choices>
  );
}

/** Each meeting with who came; take today's, or correct one already taken. */
export function AttendancePart({ d }: { d: CoDetail }) {
  const [editing, setEditing] = useState<Meeting | 'new' | null>(null);
  if (editing) return <MeetingForm key={editing === 'new' ? 0 : editing.id} d={d} meeting={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />;
  return (
    <View style={styles.part}>
      {d.meetings.length === 0 ? <Text style={styles.faint}>No meeting taken yet.</Text> : null}
      {d.meetings.map((m) => (
        <View key={m.id} style={styles.row}>
          <View style={styles.rowHead}>
            <View style={styles.flex}>
              <Text style={styles.name}>{meetingLine(m, d.members)}</Text>
              {m.note ? <Text style={styles.body}>{m.note}</Text> : null}
            </View>
            <OutlineButton label="Correct" accessibilityLabel={`Correct the attendance for ${dateLine(m.date)}`} onPress={() => setEditing(m)} />
          </View>
        </View>
      ))}
      <PrimaryButton label="Take Attendance" onPress={() => setEditing('new')} />
    </View>
  );
}

function MeetingForm({ d, meeting, onDone }: { d: CoDetail; meeting?: Meeting; onDone: () => void }) {
  const save = useSaveMeeting(d.activity.id);
  const [date, setDate] = useState(meeting?.date ?? todayISO());
  const [note, setNote] = useState(meeting?.note ?? '');
  const [present, setPresent] = useState<number[]>(meeting?.present_ids ?? []);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    const p = d.members.length === 0 ? 'Add members before taking attendance.' : dateProblem(date);
    if (p) return setProblem(p);
    const r = await save.submit({ meeting: meeting?.id, date: date.trim(), note, present });
    if (r.status === 'failed') return setProblem(r.error.message);
    if (r.status === 'done') onDone();
  };

  return (
    <View style={styles.part}>
      <Text style={styles.noteTitle}>{meeting ? `Correct ${dateLine(meeting.date)}` : 'Take attendance'}</Text>
      <FormRow>
        <Input label="Date (year-month-day)" placeholder="2026-11-04" value={date} onChangeText={setDate} maxLength={10} autoCorrect={false} />
      </FormRow>
      <FormLabel>{`Present: ${present.length} of ${d.members.length}`}</FormLabel>
      <MemberChoices members={d.members} picked={present} onPick={setPresent} />
      <View style={styles.buttons}>
        <OutlineButton label="Everyone present" onPress={() => setPresent(d.members.map((m) => m.id))} />
        <OutlineButton label="Clear" accessibilityLabel="Clear who was present" onPress={() => setPresent([])} />
      </View>
      <FormRow>
        <TextArea label="What the meeting did (optional)" value={note} onChangeText={setNote} maxLength={MAX_MEETING_NOTE} />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Save Attendance" busy={save.busy} onPress={submit} />
      <OutlineButton label="Back to the meetings" onPress={onDone} />
    </View>
  );
}

/** The term's record: each member described in the guideline's words, never scored. */
export function RecordPart({ d, onTerm }: { d: CoDetail; onTerm: (term: number) => void }) {
  const [editing, setEditing] = useState<CoMember | null>(null);
  if (d.term_id === null) return <Text style={styles.faint}>The school has no term yet. Its leaders add terms in Admin › Academics.</Text>;
  const term = d.term_id;
  if (editing) return <RecordForm key={editing.id} d={d} term={term} member={editing} onDone={() => setEditing(null)} />;
  return (
    <View style={styles.part}>
      {d.terms.length > 1 ? (
        <Choices>
          {d.terms.map((t) => (
            <Choice key={t.id} label={t.active ? `${t.name} (now)` : t.name} on={t.id === term} onPress={() => onTerm(t.id)} />
          ))}
        </Choices>
      ) : null}
      <View style={styles.note}>
        <Text style={styles.noteTitle}>{recordedLine(d.members)}</Text>
        <Text style={styles.faint}>Describe each member on the guideline’s eight areas in its own words. The record is never scored or graded.</Text>
      </View>
      {d.members.map((m) => (
        <View key={m.id} style={styles.row}>
          <View style={styles.rowHead}>
            <View style={styles.flex}>
              <Text style={styles.name}>{m.name}</Text>
              <Text style={styles.body}>
                {m.record
                  ? `Participation: ${wordFor(d.areas, 'participation', m.record.participation)} · Conduct: ${wordFor(d.areas, 'conduct', m.record.conduct)}`
                  : 'Not described this term'}
              </Text>
              {m.record ? <Text style={styles.faint}>{`By ${m.record.assessed_by}`}</Text> : null}
            </View>
            <OutlineButton label={m.record ? 'Change' : 'Describe'} accessibilityLabel={`${m.record ? 'Change' : 'Describe'} ${m.name}'s record`} onPress={() => setEditing(m)} />
          </View>
        </View>
      ))}
    </View>
  );
}

function RecordForm({ d, term, member, onDone }: { d: CoDetail; term: number; member: CoMember; onDone: () => void }) {
  const save = useSaveRecord(d.activity.id);
  const [words, setWords] = useState<Record<string, string>>(wordsOf(member.record));
  const [comment, setComment] = useState(member.record?.comment ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const pick = (key: string, value: string) => setWords((old) => ({ ...old, [key]: value }));

  const submit = async () => {
    const p = recordProblem(d.areas, words, comment);
    if (p) return setProblem(p);
    const r = await save.submit({ learner: member.id, term, words, comment });
    if (r.status === 'failed') return setProblem(r.error.message);
    if (r.status === 'done') onDone();
  };

  return (
    <View style={styles.part}>
      <Text style={styles.noteTitle}>{`${member.name} this term`}</Text>
      {d.areas.map((a) => (
        <View key={a.key} style={styles.part}>
          <FormLabel>{a.optional ? `${a.label} (if shown)` : a.label}</FormLabel>
          <Choices>
            {a.optional ? <Choice label="Not shown" on={!words[a.key]} onPress={() => pick(a.key, '')} /> : null}
            {a.options.map((o) => (
              <Choice key={o.value} label={o.label} on={words[a.key] === o.value} onPress={() => pick(a.key, o.value)} />
            ))}
          </Choices>
        </View>
      ))}
      <FormRow>
        <TextArea label="Comment (optional)" hint="What the learner did, in a sentence or two." value={comment} onChangeText={setComment} maxLength={MAX_COMMENT} />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Save Record" busy={save.busy} onPress={submit} />
      <OutlineButton label="Back to the members" onPress={onDone} />
    </View>
  );
}

/** Community work and field visits: who goes on which day, and for what duty. */
export function RosterPart({ d }: { d: CoDetail }) {
  const add = useAddTurn(d.activity.id);
  const [date, setDate] = useState(todayISO());
  const [duty, setDuty] = useState('');
  const [learners, setLearners] = useState<number[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    const p = dateProblem(date) ?? (!duty.trim() ? 'Say what the turn is for.' : learners.length === 0 ? 'Choose who takes this turn.' : null);
    if (p) return setProblem(p);
    const r = await add.submit({ date: date.trim(), duty, learners });
    if (r.status === 'failed') return setProblem(r.error.message);
    if (r.status === 'done') {
      setProblem(null);
      setDuty('');
      setLearners([]);
    }
  };

  return (
    <View style={styles.part}>
      {d.turns.length === 0 ? <Text style={styles.faint}>No turns yet.</Text> : null}
      {d.turns.map((t) => (
        <TurnRow key={t.id} d={d} t={t} />
      ))}
      <Text style={styles.noteTitle}>Add a turn</Text>
      <FormRow>
        <Input label="Date (year-month-day)" placeholder="2026-11-04" value={date} onChangeText={setDate} maxLength={10} autoCorrect={false} />
      </FormRow>
      <FormRow>
        <Input label="Duty" placeholder="Sweeping the market road" value={duty} onChangeText={setDuty} maxLength={MAX_DUTY} />
      </FormRow>
      <FormLabel>{`Who takes it (${learners.length})`}</FormLabel>
      {d.members.length === 0 ? <Text style={styles.faint}>Add members first.</Text> : <MemberChoices members={d.members} picked={learners} onPick={setLearners} />}
      <FormMessage text={problem} />
      <PrimaryButton label="Add Turn" busy={add.busy} onPress={submit} />
    </View>
  );
}

function TurnRow({ d, t }: { d: CoDetail; t: Turn }) {
  const remove = useRemoveTurn(d.activity.id);
  const [problem, setProblem] = useState<string | null>(null);
  const drop = async () => {
    const r = await remove.submit(t.id);
    if (r.status === 'failed') setProblem(r.error.message);
  };
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.flex}>
          <Text style={styles.name}>{`${dateLine(t.date)} · ${t.duty}`}</Text>
          <Text style={styles.body}>{t.learners.map((l) => l.name).join(', ')}</Text>
        </View>
        <OutlineButton label="Remove" accessibilityLabel={`Remove the turn on ${dateLine(t.date)}`} onPress={drop} />
      </View>
      <FormMessage text={problem} />
    </View>
  );
}

const blankVisit: VisitInput = { site: '', visit_date: '', tasks: '', tools: '', safety_rules: '', reflection: '' };

/** A field visit's preparation before it (site, tasks, tools, safety), the parents' consent, and the reflection after. */
export function VisitPart({ d }: { d: CoDetail }) {
  const save = useSaveVisit(d.activity.id);
  const [v, setV] = useState<VisitInput>(d.visit ? pickVisit(d.visit) : blankVisit);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const set = (change: Partial<VisitInput>) => {
    setSaved(false);
    setV((old) => ({ ...old, ...change }));
  };
  const consented = d.members.filter((m) => m.consent).length;

  const submit = async () => {
    const p = v.visit_date.trim() ? dateProblem(v.visit_date) : null;
    if (p) return setProblem(p);
    const r = await save.submit({ ...v, visit_date: v.visit_date.trim() });
    if (r.status === 'failed') return setProblem(r.error.message);
    if (r.status === 'done') {
      setProblem(null);
      setSaved(true);
    }
  };

  return (
    <View style={styles.part}>
      <View style={styles.note}>
        <Text style={styles.noteTitle}>{`Parents’ consent: ${consented} of ${d.members.length} members`}</Text>
        <Text style={styles.faint}>Record each parent’s consent from Members before the visit.</Text>
      </View>
      <FormRow>
        <Input label="Site" placeholder="Owino Market" value={v.site} onChangeText={(site) => set({ site })} maxLength={MAX_SITE} />
        <Input label="Date (year-month-day)" placeholder="2026-11-04" value={v.visit_date} onChangeText={(visit_date) => set({ visit_date })} maxLength={10} autoCorrect={false} />
      </FormRow>
      <FormRow>
        <TextArea label="What learners will find out" value={v.tasks} onChangeText={(tasks) => set({ tasks })} maxLength={MAX_TASKS} />
      </FormRow>
      <FormRow>
        <TextArea label="What to take" value={v.tools} onChangeText={(tools) => set({ tools })} maxLength={MAX_TOOLS} />
      </FormRow>
      <FormRow>
        <TextArea label="Safety rules" value={v.safety_rules} onChangeText={(safety_rules) => set({ safety_rules })} maxLength={MAX_SAFETY} />
      </FormRow>
      <FormRow>
        <TextArea label="Reflection after the visit" hint="What the learners found and what they would do differently." value={v.reflection} onChangeText={(reflection) => set({ reflection })} maxLength={MAX_REFLECTION} />
      </FormRow>
      {d.visit?.updated_by ? <Text style={styles.faint}>{`Last saved by ${d.visit.updated_by}`}</Text> : null}
      <FormMessage text={problem} />
      <FormMessage text={saved ? 'Saved.' : null} good />
      <PrimaryButton label="Save Visit" busy={save.busy} onPress={submit} />
    </View>
  );
}

function pickVisit(v: NonNullable<CoDetail['visit']>): VisitInput {
  return { site: v.site, visit_date: v.visit_date, tasks: v.tasks, tools: v.tools, safety_rules: v.safety_rules, reflection: v.reflection };
}
