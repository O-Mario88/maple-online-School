/**
 * Marking's Activities of Integration tab: handed-in work waiting for the teacher, oldest first and one at a time
 * (`&work=ID` opens one first), then the activities they write, each opening in Create Assignment to edit.
 */
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, type BadgeTone, Button, Card, EmptyState, ErrorText, Loading, Row, useShell } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { useStaffActivities, useWaitingActivityWork, type StaffActivitySummary } from './activities-api';
import { AssessWork } from './AssessWork';

const NEW_ACTIVITY = '/teach/assignments/new?type=integration';

const STATUS: Readonly<Record<StaffActivitySummary['status'], { label: string; tone: BadgeTone }>> = {
  draft: { label: 'Draft', tone: 'neutral' },
  published: { label: 'Published', tone: 'good' },
  archived: { label: 'Archived', tone: 'warning' },
};

export function ActivityMarking() {
  const { work } = useLocalSearchParams<{ work?: string }>();
  const waiting = useWaitingActivityWork();
  const [skip, setSkip] = useState(0);
  const queue = waiting.data ?? [];
  const start = Math.max(0, queue.findIndex((w) => String(w.id) === work));
  const current = queue.length > 0 ? queue[(start + skip) % queue.length] : undefined;

  return (
    <>
      {waiting.isPending ? <Loading label="Loading activity work" /> : null}
      <ErrorText message={waiting.error?.message} />
      {!waiting.isPending && !current ? (
        <EmptyState icon="check" title="No activity work waiting" body="When learners hand in an Activity of Integration, it appears here, oldest first." />
      ) : null}
      {current ? <AssessWork key={current.id} id={current.id} waiting={queue.length} onDone={() => setSkip(0)} /> : null}
      {queue.length > 1 ? <Button label="Skip to the next one" variant="secondary" onPress={() => setSkip((n) => n + 1)} /> : null}
      <YourActivities />
    </>
  );
}

function YourActivities() {
  const mine = useStaffActivities();
  const { wide } = useShell();
  const activities = (mine.data ?? []).filter((a) => a.kind === 'integration');
  const write = <Button label="Write an Activity" icon="plus" compact onPress={() => router.push(NEW_ACTIVITY as Href)} />;
  return (
    // On a phone the button sits under the title, which would otherwise be squeezed beside it.
    <Card title="Your Activities of Integration" subtitle="Real-life situations learners work through, assessed against a rubric" icon="bulb" action={wide ? write : undefined}>
      {wide ? null : <View style={styles.start}>{write}</View>}
      {mine.isPending ? <Loading label="Loading your activities" /> : null}
      <ErrorText message={mine.error?.message} />
      {mine.data && activities.length === 0 ? <EmptyState icon="bulb" title="No activities yet" body="Write one for a class: the situation, the steps, the evidence and a rubric." /> : null}
      {activities.map((a) => {
        const s = STATUS[a.status];
        const where = [a.class_name, a.subject_name, a.school_name || 'Maple'].join(' · ');
        return (
          <Row
            key={a.id}
            icon="bulb"
            title={a.title}
            detail={a.waiting > 0 ? `${where} · ${a.waiting} waiting` : where}
            badge={<Badge label={s.label} tone={s.tone} />}
            onPress={() => router.push(`${NEW_ACTIVITY}&activity=${a.id}` as Href)}
          />
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  start: { alignItems: 'flex-start', marginBottom: Spacing.two },
});
