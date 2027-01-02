/**
 * Marking's Project Work tab (docs/curriculum-cbc.md §9, part 5b): teams waiting for the teacher, oldest first and
 * one at a time (`&team=ID` opens one first), then the projects they write, each opening in Create Assignment to
 * edit or, for a group project, to form its groups.
 */
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, type BadgeTone, Button, Card, EmptyState, ErrorText, Loading, Row, useShell } from '@/components/ui';
import { Spacing } from '@/constants/theme';

import { ResultsButton } from '../results/ResultsButton';
import { activityKey } from '../results/results-place';
import { useStaffActivities, type StaffActivitySummary } from './activities-api';
import { useWaitingTeams } from './projects-api';
import { TeamReview } from './TeamReview';

const NEW_PROJECT = '/teach/assignments/new?type=project';

const STATUS: Readonly<Record<StaffActivitySummary['status'], { label: string; tone: BadgeTone }>> = {
  draft: { label: 'Draft', tone: 'neutral' },
  published: { label: 'Published', tone: 'good' },
  archived: { label: 'Archived', tone: 'warning' },
};

export function ProjectMarking() {
  const { team } = useLocalSearchParams<{ team?: string }>();
  const waiting = useWaitingTeams();
  const [skip, setSkip] = useState(0);
  const queue = waiting.data ?? [];
  const start = Math.max(0, queue.findIndex((t) => String(t.id) === team));
  const current = queue.length > 0 ? queue[(start + skip) % queue.length] : undefined;

  return (
    <>
      {waiting.isPending ? <Loading label="Loading project work" /> : null}
      <ErrorText message={waiting.error?.message} />
      {!waiting.isPending && !current ? (
        <EmptyState icon="check" title="No project work waiting" body="Proposals, milestones and final reports teams hand in appear here, oldest first." />
      ) : null}
      {current ? <TeamReview key={current.id} id={current.id} waiting={queue.length} onDone={() => setSkip(0)} /> : null}
      {queue.length > 1 ? <Button label="Skip to the next team" variant="secondary" onPress={() => setSkip((n) => n + 1)} /> : null}
      <YourProjects />
    </>
  );
}

function YourProjects() {
  const mine = useStaffActivities();
  const { wide } = useShell();
  const projects = (mine.data ?? []).filter((a) => a.kind === 'project');
  const write = <Button label="Write a Project" icon="plus" compact onPress={() => router.push(NEW_PROJECT as Href)} />;
  return (
    // On a phone the button sits under the title, which would otherwise be squeezed beside it.
    <Card title="Your Projects" subtitle="Extended investigations learners plan, carry out in milestones and report on" icon="target" action={wide ? write : undefined}>
      {wide ? null : <View style={styles.start}>{write}</View>}
      {mine.isPending ? <Loading label="Loading your projects" /> : null}
      <ErrorText message={mine.error?.message} />
      {mine.data && projects.length === 0 ? <EmptyState icon="target" title="No projects yet" body="Write one for a class: the problem, objectives, milestones and a rubric." /> : null}
      {projects.map((a) => {
        const s = STATUS[a.status];
        const where = [a.class_name, a.subject_name, a.school_name || 'Maple'].join(' · ');
        const row = (
          <Row
            key={a.id}
            icon="target"
            title={a.title}
            detail={a.waiting > 0 ? `${where} · ${a.waiting} ${a.waiting === 1 ? 'team' : 'teams'} waiting` : where}
            badge={<Badge label={s.label} tone={s.tone} />}
            onPress={() => router.push(`${NEW_PROJECT}&activity=${a.id}` as Href)}
          />
        );
        if (a.status !== 'published') return row;
        return (
          <View key={a.id}>
            {row}
            <View style={[styles.start, wide && styles.underWords]}>
              <ResultsButton tab="projects" work={activityKey(a.id)} title={a.title} />
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  start: { alignItems: 'flex-start', marginBottom: Spacing.two },
  /** Past the row's icon, in line with its words. */
  underWords: { marginLeft: 48 },
});
