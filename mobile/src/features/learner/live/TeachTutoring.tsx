/**
 * Tutoring on Teach live: requests a parent paid for, which wait for the teacher to set their time, and the tutoring
 * sessions coming up with their rooms. New sessions are scheduled on the calendar like any live class.
 */
import { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { FORM, FormCard, FormMessage, FormRow, Input, OutlineButton, PrimaryButton } from '@/features/shared/DesignForm';
import { useMe } from '@/lib/auth/auth-context';
import { formatMoney } from '@/lib/finance/fees';
import { lessonWhen, parseLessonTime } from '@/lib/lessons/lessons';
import { toast } from '@/lib/toast';
import type { ApiBooking } from '@/lib/tutoring/from-api';
import { useAnswerRequest, useRescueBookings } from '@/lib/tutoring/queries';
import { teachingFrom, type TeachingSession } from '@/lib/tutoring/teaching';

/** One request: its day and time, or declining it, which is asked twice because it refunds whoever paid. */
function RequestRow({ r }: { r: ApiBooking }) {
  const answer = useAnswerRequest();
  const [date, setDate] = useState('');
  const [time, setTime] = useState('16:00');
  const [declining, setDeclining] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async (startsAt: string | undefined, done: string) => {
    try {
      await answer.mutateAsync(startsAt ? { id: r.id, startsAt } : { id: r.id });
      toast(done);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  const schedule = async () => {
    const when = parseLessonTime(date, time);
    setProblem(when.error);
    if (when.value) await send(when.value, `Session with ${r.learner_name} set for ${lessonWhen(when.value)}. They have been told.`);
  };

  return (
    <View style={styles.request}>
      <Text style={styles.title}>{`${r.subject} with ${r.learner_name}`}</Text>
      <Text style={styles.muted}>{`${r.minutes} minutes · ${formatMoney(r.price_minor, r.currency)} paid`}</Text>
      {declining ? (
        <>
          <Text style={styles.muted}>{`Declining returns ${formatMoney(r.price_minor, r.currency)} to whoever paid.`}</Text>
          <FormMessage text={problem} />
          <View style={styles.actions}>
            <OutlineButton label="Decline and refund" onPress={() => send(undefined, 'Request declined. The payment goes back in full.')} />
            <OutlineButton label="Keep the request" onPress={() => setDeclining(false)} />
          </View>
        </>
      ) : (
        <>
          <FormRow>
            <Input label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="2027-01-18" autoCorrect={false} />
            <Input label="Time (HH:MM)" value={time} onChangeText={setTime} placeholder="16:00" autoCorrect={false} />
          </FormRow>
          <FormMessage text={problem} />
          <PrimaryButton label="Set the time" onPress={schedule} />
          <View style={styles.actions}>
            <OutlineButton label="Decline" onPress={() => setDeclining(true)} />
          </View>
        </>
      )}
    </View>
  );
}

async function openRoom(link: string) {
  try {
    await Linking.openURL(link);
  } catch {
    toast('Could not open the meeting on this device.');
  }
}

function SessionRow({ x }: { x: TeachingSession }) {
  return (
    <View style={styles.session}>
      <View style={styles.flex}>
        <Text style={styles.title}>{x.subject}</Text>
        <Text style={styles.muted}>{`${lessonWhen(x.startsAt)} · ${x.minutes} min · ${x.group ? 'Group' : '1:1'} · ${x.learners.join(', ')}`}</Text>
      </View>
      {x.open && x.link ? (
        <OutlineButton label="Open room" accessibilityLabel={`Open room: ${x.subject}`} onPress={() => openRoom(x.link)} />
      ) : (
        <Text style={styles.muted}>Opens 15 min before</Text>
      )}
    </View>
  );
}

export function TeachTutoring() {
  const me = useMe();
  const bookings = useRescueBookings();
  if (bookings.error) return <FormMessage text={bookings.error.message} />;
  if (!me.data || !bookings.data) return null;
  const { requests, sessions } = teachingFrom(bookings.data, me.data.id, new Date());
  return (
    <>
      {requests.length > 0 ? (
        <FormCard title="Tutoring Requests">
          {requests.map((r) => (
            <RequestRow key={r.id} r={r} />
          ))}
        </FormCard>
      ) : null}
      {sessions.length > 0 ? (
        <FormCard title="Tutoring Coming Up">
          {sessions.map((x) => (
            <SessionRow key={x.id} x={x} />
          ))}
        </FormCard>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  request: { gap: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: FORM.line },
  session: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  title: { fontSize: 14, fontWeight: '700', color: Maple.navy },
  muted: { fontSize: 12.5, color: FORM.body },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
