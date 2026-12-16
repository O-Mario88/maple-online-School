import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, ErrorText, Field } from '@/components/ui';
import { Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { useMe } from '@/lib/auth/auth-context';
import { formatMoney } from '@/lib/finance/fees';
import { lessonWhen, parseLessonTime } from '@/lib/lessons/lessons';
import type { ApiBooking } from '@/lib/tutoring/from-api';
import { useAnswerRequest, useRescueBookings } from '@/lib/tutoring/queries';
import { toast } from '@/lib/toast';

/**
 * A tutor's dashboard: sessions parents booked for their children, already paid, waiting for the tutor
 * to set the time of the live session (or decline it, which refunds the parent in full). The card stays
 * out of the way until there is a request.
 */
export function TutoringRequestsCard() {
  const me = useMe();
  const bookings = useRescueBookings();
  const requests = (bookings.data ?? []).filter((b) => b.status === 'requested' && b.tutor === me.data?.id);
  if (requests.length === 0) return null;
  return (
    <Card title="Tutoring requests" subtitle="Paid by parents: set a time for each live session" icon="calendar">
      {requests.map((b) => (
        <Request key={b.id} b={b} />
      ))}
    </Card>
  );
}

function Request({ b }: { b: ApiBooking }) {
  const { styles } = useStyles(makeStyles);
  const answer = useAnswerRequest();
  const [date, setDate] = useState('');
  const [time, setTime] = useState('16:00');
  const [problem, setProblem] = useState<string | null>(null);

  const schedule = () => {
    const when = parseLessonTime(date, time);
    if (!when.value) {
      setProblem(when.error);
      return;
    }
    setProblem(null);
    const at = when.value;
    answer.mutate({ id: b.id, startsAt: at }, { onSuccess: () => toast(`Booked for ${lessonWhen(at)}. ${b.learner_name} and their parent have been told.`) });
  };
  const decline = () => answer.mutate({ id: b.id }, { onSuccess: () => toast('Declined. The parent has been refunded in full.') });

  return (
    <View style={styles.item}>
      <Text style={styles.title}>{`${b.learner_name} · ${b.subject}`}</Text>
      <Body muted>{`${b.minutes} minutes · ${formatMoney(b.price_minor, b.currency)} paid by their parent`}</Body>
      <View style={styles.when}>
        <View style={styles.flex}>
          <Field label="Date (YYYY-MM-DD)" placeholder="2026-12-08" value={date} onChangeText={setDate} autoCorrect={false} />
        </View>
        <View style={styles.flex}>
          <Field label="Time (HH:MM)" placeholder="16:00" value={time} onChangeText={setTime} autoCorrect={false} />
        </View>
      </View>
      {problem ? <ErrorText message={problem} /> : null}
      {answer.isError ? <ErrorText message={answer.error.message} /> : null}
      <View style={styles.actions}>
        <Button label="Set time" compact disabled={answer.isPending} onPress={schedule} />
        <Button label="Decline" variant="ghost" compact disabled={answer.isPending} onPress={decline} />
      </View>
    </View>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    item: { gap: Spacing.one, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border },
    title: { ...Type.bodyStrong, color: t.text },
    when: { flexDirection: 'row', gap: Spacing.two },
    flex: { flex: 1 },
    actions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
  });
}
