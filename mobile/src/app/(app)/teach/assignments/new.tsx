import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { ActivityBuilder } from '@/features/teacher/activities/ActivityBuilder';
import { ExerciseBuilder } from '@/features/teacher/activities/ExerciseBuilder';
import { tabOf } from '@/features/teacher/activity-form/form-page';
import { LiveActivityForm } from '@/features/teacher/activity-form/LiveActivityForm';
import { LivePaperForm } from '@/features/teacher/activity-form/LivePaperForm';
import { SampleActivityForm } from '@/features/teacher/activity-form/SampleActivityForm';
import {
  LiveTeacherAssignmentsHubScreen,
  SampleTeacherAssignmentsHubScreen,
} from '@/features/teacher/assignments/TeacherAssignmentsHubScreen';
import { mockData } from '@/lib/mock';

/** A whole positive id from the address, or null. */
function idParam(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw && Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Create Assignment entry (/teach/assignments/new).
 * An Activity of Integration (?type=integration, &tab= opens one of its tabs) is written on the activity form Edwin approved on
 * 25 December 2026; &form=bases opens the earlier form for a subject scored on bases of assessment. Projects, practicals
 * (?type=project|practical), past papers (?type=past_paper; &assignment= changes one, &copy= starts from one) and exercises (?type=exercise) have forms of their own. Standard assignment creation opens the
 * floating Create Assignment modal inside the Assignments Hub.
 */
export default function NewAssignmentScreen() {
  const mock = useMemo(() => mockData(), []);
  const { type, activity, exercise, tab, form, assignment, copy, class: classId } = useLocalSearchParams<{
    type?: string;
    activity?: string;
    exercise?: string;
    tab?: string;
    form?: string;
    assignment?: string;
    copy?: string;
    class?: string;
  }>();

  if (!mock) {
    if (type === 'integration' && form !== 'bases') return <LiveActivityForm editing={idParam(activity)} startTab={tabOf(tab)} />;
    if (type === 'integration' || type === 'project' || type === 'practical') {
      return <ActivityBuilder editing={idParam(activity)} kind={type} />;
    }
    if (type === 'past_paper') return <LivePaperForm editing={idParam(assignment)} copying={idParam(copy)} forClass={idParam(classId)} startTab={tabOf(tab)} />;
    if (type === 'exercise') {
      return <ExerciseBuilder editing={idParam(exercise)} />;
    }
    return <LiveTeacherAssignmentsHubScreen initialTab="assignments" initialCreateOpen />;
  }

  if (type === 'integration') return <SampleActivityForm sample={mock.teacher.activityForm} startTab={tabOf(tab)} />;

  return (
    <SampleTeacherAssignmentsHubScreen
      builder={mock.teacher.assignmentBuilder}
      grader={mock.teacher.speedGrader}
      initialTab="assignments"
      initialCreateOpen
    />
  );
}
