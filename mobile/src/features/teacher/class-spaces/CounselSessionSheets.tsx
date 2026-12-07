import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { todayISO } from '@/lib/school/cocurricular';
import {
  AREA_NAMES,
  blankSession,
  changeProblem,
  MAX_NOTES,
  MAX_PLAN,
  MAX_REFERRAL,
  sessionBody,
  sessionLine,
  sessionProblem,
  STYLE_NAMES,
  type CounselArea,
  type CounselMine,
  type CounselSession,
  type CounselStyle,
  type SessionDraft,
} from '@/lib/school/counselling';
import { useChangeSession, useRecordSession } from '@/lib/school/counselling-queries';

/** How many learners the search offers at once. */
const MAX_MATCHES = 8;
const AREAS = Object.keys(AREA_NAMES) as CounselArea[];
const STYLES = Object.keys(STYLE_NAMES) as CounselStyle[];
const PRIVATE_LINE = 'Only you can read this record. Your school’s leaders see how many sessions were held and when follow-ups are due, never what was said or with whom.';

/** Records a session at one of the schools where the user counsels. */
export function RecordSessionSheet({ visible, onClose, mine }: { visible: boolean; onClose: () => void; mine: CounselMine }) {
  const [d, setD] = useState<SessionDraft>(() => blankSession(mine.schools[0]?.id ?? 0, todayISO()));
  const [query, setQuery] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const record = useRecordSession();
  const set = (change: Partial<SessionDraft>) => setD((old) => ({ ...old, ...change }));
  const school = mine.schools.find((s) => s.id === d.schoolId);
  const chosen = (school?.learners ?? []).filter((l) => d.learnerIds.includes(l.id));
  const q = query.trim().toLowerCase();
  const matches = q ? (school?.learners ?? []).filter((l) => !d.learnerIds.includes(l.id) && l.name.toLowerCase().includes(q)).slice(0, MAX_MATCHES) : [];
  const toggle = (id: number) => set({ learnerIds: d.learnerIds.includes(id) ? d.learnerIds.filter((x) => x !== id) : [...d.learnerIds, id] });

  const save = async () => {
    const why = sessionProblem(d);
    setProblem(why);
    if (why) return;
    const done = await record.submit(sessionBody(d));
    if (done.status === 'done') {
      setD(blankSession(d.schoolId, todayISO()));
      setQuery('');
      onClose();
    }
  };

  return (
    <FormSheet visible={visible} title="Record a session" onClose={onClose}>
      <Text style={styles.note}>{PRIVATE_LINE}</Text>
      {mine.schools.length > 1 ? (
        <>
          <FormLabel>School</FormLabel>
          <Choices>
            {mine.schools.map((s) => (
              <Choice key={s.id} label={s.name} on={s.id === d.schoolId} onPress={() => set({ schoolId: s.id, learnerIds: [] })} />
            ))}
          </Choices>
        </>
      ) : null}
      <FormRow>
        <Input label="Date (year-month-day)" placeholder="2026-11-04" value={d.heldOn} onChangeText={(heldOn) => set({ heldOn })} maxLength={10} autoCorrect={false} />
      </FormRow>
      <FormLabel>Style</FormLabel>
      <Choices>
        {STYLES.map((s) => (
          <Choice key={s} label={STYLE_NAMES[s]} on={d.style === s} onPress={() => set({ style: s })} />
        ))}
      </Choices>
      <FormLabel>Area</FormLabel>
      <Choices>
        {AREAS.map((a) => (
          <Choice key={a} label={AREA_NAMES[a]} on={d.area === a} onPress={() => set({ area: a })} />
        ))}
      </Choices>
      <FormRow>
        <Input label={d.style === 'group' ? 'Learners' : 'Learner'} placeholder="Search by name" value={query} onChangeText={setQuery} autoCorrect={false} />
      </FormRow>
      {chosen.length + matches.length > 0 ? (
        <Choices multiple>
          {chosen.map((l) => (
            <Choice key={l.id} label={l.name} on multiple onPress={() => toggle(l.id)} />
          ))}
          {matches.map((l) => (
            <Choice key={l.id} label={l.name} on={false} multiple onPress={() => toggle(l.id)} />
          ))}
        </Choices>
      ) : null}
      <FormLabel>Notes</FormLabel>
      <Choices multiple>
        <Choice label="The learner agreed to notes" on={d.notesAgreed} multiple onPress={() => set({ notesAgreed: !d.notesAgreed })} />
      </Choices>
      {d.notesAgreed ? (
        <FormRow>
          <TextArea label="What was talked about" hint="Only what the learner agreed you may keep." value={d.notes} onChangeText={(notes) => set({ notes })} maxLength={MAX_NOTES} />
        </FormRow>
      ) : null}
      <FormRow>
        <TextArea label="Plan" hint="The way forward the learner chose, and the first step." value={d.plan} onChangeText={(plan) => set({ plan })} maxLength={MAX_PLAN} />
      </FormRow>
      <FormRow>
        <Input label="Referred to (if anyone)" placeholder="School nurse" value={d.referral} onChangeText={(referral) => set({ referral })} maxLength={MAX_REFERRAL} />
      </FormRow>
      <FormRow>
        <Input label="Follow up on (year-month-day)" placeholder="2026-11-11" value={d.followUpOn} onChangeText={(followUpOn) => set({ followUpOn })} maxLength={10} autoCorrect={false} />
      </FormRow>
      <FormMessage text={problem ?? record.error?.message} />
      <PrimaryButton label="Record session" busy={record.busy} onPress={save} />
    </FormSheet>
  );
}

/** One of the user's sessions: what was kept, and its plan, referral and follow-up to change or close. */
export function SessionSheet({ session, onClose }: { session: CounselSession | null; onClose: () => void }) {
  const [plan, setPlan] = useState(session?.plan ?? '');
  const [referral, setReferral] = useState(session?.referral ?? '');
  const [followUpOn, setFollowUpOn] = useState(session?.follow_up_on ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const change = useChangeSession();
  if (!session) return null;
  const closed = session.closed_at !== null;

  const save = async (close: boolean) => {
    const why = changeProblem(plan, referral, followUpOn, session.held_on);
    setProblem(why);
    if (why) return;
    const body = { plan: plan.trim(), referral: referral.trim(), follow_up_on: close ? null : followUpOn.trim() || null, closed: close || closed };
    const done = await change.submit({ id: session.id, body });
    if (done.status === 'done') onClose();
  };

  return (
    <FormSheet visible title="Counselling session" onClose={onClose}>
      <Text style={styles.line}>{sessionLine(session)}</Text>
      <Text style={styles.note}>{`${session.school_name} · ${PRIVATE_LINE}`}</Text>
      <FormLabel>Notes</FormLabel>
      <Text style={styles.body}>{session.notes_agreed ? session.notes || 'No notes written.' : 'The learner did not agree to notes, so none were kept.'}</Text>
      <FormRow>
        <TextArea label="Plan" value={plan} onChangeText={setPlan} maxLength={MAX_PLAN} />
      </FormRow>
      <FormRow>
        <Input label="Referred to (if anyone)" value={referral} onChangeText={setReferral} maxLength={MAX_REFERRAL} />
      </FormRow>
      {closed ? (
        <Text style={styles.body}>This session is closed.</Text>
      ) : (
        <FormRow>
          <Input label="Follow up on (year-month-day)" placeholder="2026-11-11" value={followUpOn} onChangeText={setFollowUpOn} maxLength={10} autoCorrect={false} />
        </FormRow>
      )}
      <FormMessage text={problem ?? change.error?.message} />
      <PrimaryButton label="Save" busy={change.busy} onPress={() => save(false)} />
      {closed ? null : <OutlineButton label="Close the session" accessibilityLabel="Close the session: the learner manages on their own" onPress={() => save(true)} />}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  note: { color: Maple.muted, fontSize: 13, lineHeight: 19 },
  line: { color: Maple.navy, fontSize: 15, fontWeight: '600', lineHeight: 21 },
  body: { color: Maple.body, fontSize: 14, lineHeight: 20 },
});
