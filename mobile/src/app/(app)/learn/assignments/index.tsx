import { type Href, router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, ErrorText, Loading } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { AssignmentsHub } from '@/features/learner/assignments/AssignmentsHub';
import { boardProjects, libraryPractice, subjectProjects } from '@/features/learner/assignments/hub-live';
import { useLearnerWork } from '@/features/learner/assignments/work-api';
import { learnerAssetSource, useLearnerProjectBoard } from '@/features/learner/records-api';
import { useLearnerProjects } from '@/features/learner/subjects/project-api';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { mockData } from '@/lib/mock';

const BANNER_ART = '/api/v1/site/assets/learner/assign-hero-blueprint.png';

/** The page on the learner's own work, projects and subjects. */
function LiveAssignments() {
  const work = useLearnerWork();
  const board = useLearnerProjectBoard();
  const projects = useLearnerProjects();
  const library = useSubjectLibrary();

  const cards = useMemo(() => {
    const own = boardProjects(board.data?.projects ?? []);
    return own.length > 0 ? own : subjectProjects(projects.data ?? []);
  }, [board.data, projects.data]);
  const subjects = useMemo(() => libraryPractice(library.data?.subjects ?? []), [library.data]);
  const problem = work.error ?? library.error;

  return (
    <AssignmentsHub
      rows={work.data ?? []}
      projects={cards}
      subjects={subjects}
      art={learnerAssetSource(BANNER_ART)}
      ready={work.isSuccess}
      notice={
        <>
          {work.isPending ? <Loading label="Loading your assignments" /> : null}
          {problem ? <ErrorText message={problem.message} /> : null}
          {library.data && !library.data.context.ready ? <SetUpReminder /> : null}
        </>
      }
    />
  );
}

/** For a learner with neither a class nor a set-up, who has no subjects to show yet. */
function SetUpReminder() {
  return (
    <View style={styles.reminder}>
      <Text style={styles.reminderText}>Pick your class (P4–S6) and subjects so their activities and exercises open here.</Text>
      <Button label="Set up learning" compact onPress={() => router.push('/get-started' as Href)} />
    </View>
  );
}

function DesignAssignments({ sample }: { sample: NonNullable<ReturnType<typeof mockData>> }) {
  const { assignments, topicChecks, projectsPage, subjectPractice, assignmentWork } = sample.learner;
  const steps = assignmentWork.checklist;
  const rows = [...assignments, ...topicChecks].map((w) => ({
    ...w,
    stepsDone: w.id === assignmentWork.id ? steps.filter((s) => s.done).length : 0,
    stepsTotal: w.id === assignmentWork.id ? steps.length : 0,
  }));
  const projects = projectsPage.projects.map((p) => ({
    id: p.id,
    title: p.title,
    team: p.team ?? null,
    done: p.milestonesDone ?? 0,
    total: p.milestonesTotal ?? 0,
    photo: p.thumb,
    href: '/learn/projects' as Href,
  }));
  return <AssignmentsHub rows={rows} projects={projects} subjects={subjectPractice} art={assignmentWork.heroBlueprint} />;
}

/** The learner's Assignments: their work, projects, and the activities and exercises in their subjects. */
export default function AssignmentsScreen() {
  const sample = mockData();
  return sample ? <DesignAssignments sample={sample} /> : <LiveAssignments />;
}

const styles = StyleSheet.create({
  reminder: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, padding: Space.md, borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  reminderText: { ...TypeScale.bodySecondary, flexShrink: 1, color: Maple.navy },
});
