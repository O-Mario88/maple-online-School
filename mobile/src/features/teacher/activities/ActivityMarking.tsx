/**
 * Marking's activities tab: Activities of Integration, practicals (`&kind=practical`) and exercises (`&kind=exercise`),
 * each kind on its own with how much waits. Handed-in work waits for the teacher, oldest first and one at a time
 * (`&work=ID` opens one first), then the activities or practicals they write, each opening in Create Assignment to
 * edit. Work that carries marks is marked in the marking workspace, which opens from here (../marking); work assessed by
 * level alone is assessed on this page. Exercises mark themselves, so their segment shows how learners are doing on each and who has a gap.
 */
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, type BadgeTone, Button, Card, EmptyState, ErrorText, Loading, Row, Segmented, useShell } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { IconName } from '@/lib/icons';

import { markingFits, markingPath } from '../marking/marking-live';
import { ResultsButton } from '../results/ResultsButton';
import { activityKey } from '../results/results-place';
import { useStaffActivities, useWaitingActivityWork, type StaffActivitySummary, type WaitingAttempt } from './activities-api';
import { AssessWork } from './AssessWork';
import { ExerciseOverview } from './ExerciseOverview';

type WorkKind = WaitingAttempt['kind'];
type MarkingKind = WorkKind | 'exercise';

interface KindCopy {
  tab: string;
  icon: IconName;
  write: string;
  href: string;
  yours: string;
  about: string;
  none: string;
  noneBody: string;
  loading: string;
  empty: string;
  emptyBody: string;
}

const COPY: Readonly<Record<WorkKind, KindCopy>> = {
  integration: {
    tab: 'Activities of Integration',
    icon: 'bulb',
    write: 'Write an Activity',
    href: '/teach/assignments/new?type=integration',
    yours: 'Your Activities of Integration',
    about: 'Real-life situations learners work through, assessed against a rubric',
    none: 'No activities yet',
    noneBody: 'Write one for a class: the situation, the steps, the evidence and a rubric.',
    loading: 'Loading activity work',
    empty: 'No activity work waiting',
    emptyBody: 'When learners hand in an Activity of Integration, it appears here, oldest first.',
  },
  practical: {
    tab: 'Practicals',
    icon: 'flask',
    write: 'Write a Practical',
    href: '/teach/assignments/new?type=practical',
    yours: 'Your practicals',
    about: 'Hands-on work learners carry out safely and record, verified by a teacher who saw it done',
    none: 'No practicals yet',
    noneBody: 'Write one for a class: the objectives, safety, procedure, what learners record and a rubric.',
    loading: 'Loading practical work',
    empty: 'No practicals waiting',
    emptyBody: 'When learners hand in a practical, it appears here, oldest first, for you to verify and assess.',
  },
};

const STATUS: Readonly<Record<StaffActivitySummary['status'], { label: string; tone: BadgeTone }>> = {
  draft: { label: 'Draft', tone: 'neutral' },
  published: { label: 'Published', tone: 'good' },
  archived: { label: 'Archived', tone: 'warning' },
};

export function ActivityMarking() {
  const params = useLocalSearchParams<{ work?: string; kind?: string }>();
  const chosen: MarkingKind = params.kind === 'practical' || params.kind === 'exercise' ? params.kind : 'integration';
  const kind: WorkKind = chosen === 'practical' ? 'practical' : 'integration';
  const waiting = useWaitingActivityWork();
  const [skip, setSkip] = useState(0);
  const all = waiting.data ?? [];
  const queue = all.filter((w) => w.kind === kind);
  const start = Math.max(0, queue.findIndex((w) => String(w.id) === params.work));
  const current = queue.length > 0 ? queue[(start + skip) % queue.length] : undefined;
  const count = (k: WorkKind) => all.filter((w) => w.kind === k).length;
  const copy = COPY[kind];
  const choose = (next: MarkingKind) => {
    setSkip(0);
    router.setParams({ kind: next === 'integration' ? undefined : next, work: undefined });
  };
  const kinds = (
    <Segmented<MarkingKind>
      label="Kind of work"
      options={[
        ...(['integration', 'practical'] as const).map((k) => ({ value: k, label: count(k) > 0 ? `${COPY[k].tab} (${count(k)})` : COPY[k].tab })),
        { value: 'exercise' as const, label: 'Exercises' },
      ]}
      value={chosen}
      onChange={choose}
    />
  );
  if (chosen === 'exercise') {
    return (
      <>
        {kinds}
        <ExerciseOverview />
      </>
    );
  }

  return (
    <>
      {kinds}
      {waiting.isPending ? <Loading label={copy.loading} /> : null}
      <ErrorText message={waiting.error?.message} />
      {!waiting.isPending && !current ? <EmptyState icon={kind === 'practical' ? 'flask' : 'check'} title={copy.empty} body={copy.emptyBody} /> : null}
      {current && markingFits(current) ? <WaitingWork work={current} waiting={queue.length} /> : null}
      {current && !markingFits(current) ? <AssessWork key={current.id} id={current.id} waiting={queue.length} onDone={() => setSkip(0)} /> : null}
      {queue.length > 1 ? <Button label="Skip to the next one" variant="secondary" onPress={() => setSkip((n) => n + 1)} /> : null}
      <YourActivities kind={kind} />
    </>
  );
}

/** Work that waits and carries marks: whose it is, with the way into the marking workspace. */
function WaitingWork({ work, waiting }: { work: WaitingAttempt; waiting: number }) {
  const detail = [work.learner_name, work.class_name, work.subject_name].join(' · ');
  return (
    <Card title={work.title} subtitle={detail} icon={COPY[work.kind].icon}>
      <View style={styles.waiting}>
        <Badge label={`${waiting} waiting`} tone="accent" />
        <Button label="Mark this work" icon="clipboardCheck" compact onPress={() => router.push(markingPath(work.activity, work.learner) as Href)} />
      </View>
    </Card>
  );
}

function YourActivities({ kind }: { kind: WorkKind }) {
  const mine = useStaffActivities();
  const { wide } = useShell();
  const copy = COPY[kind];
  const activities = (mine.data ?? []).filter((a) => a.kind === kind);
  const write = <Button label={copy.write} icon="plus" compact onPress={() => router.push(copy.href as Href)} />;
  return (
    // On a phone the button sits under the title, which would otherwise be squeezed beside it.
    <Card title={copy.yours} subtitle={copy.about} icon={copy.icon} action={wide ? write : undefined}>
      {wide ? null : <View style={styles.start}>{write}</View>}
      {mine.isPending ? <Loading label="Loading your activities" /> : null}
      <ErrorText message={mine.error?.message} />
      {mine.data && activities.length === 0 ? <EmptyState icon={copy.icon} title={copy.none} body={copy.noneBody} /> : null}
      {activities.map((a) => {
        const s = STATUS[a.status];
        const where = [a.class_name, a.subject_name, a.school_name || 'Maple'].join(' · ');
        const row = (
          <Row
            key={a.id}
            icon={copy.icon}
            title={a.title}
            detail={a.waiting > 0 ? `${where} · ${a.waiting} waiting` : where}
            badge={<Badge label={s.label} tone={s.tone} />}
            onPress={() => router.push(`${copy.href}&activity=${a.id}` as Href)}
          />
        );
        if (a.status !== 'published' || a.follow_up_only) return row;
        return (
          <View key={a.id}>
            {row}
            <View style={[styles.start, styles.buttons, wide && styles.underWords]}>
              {markingFits(a) ? <Button label="Submissions" accessibilityLabel={`Submissions for ${a.title}`} variant="secondary" compact onPress={() => router.push(markingPath(a.id) as Href)} /> : null}
              <ResultsButton tab="activities" work={activityKey(a.id)} title={a.title} />
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  waiting: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  start: { alignItems: 'flex-start', marginBottom: Spacing.two },
  /** Past the row's icon, in line with its words. */
  underWords: { marginLeft: 48 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
