import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { ActivityBuilder } from '@/features/teacher/activities/ActivityBuilder';
import { ExerciseBuilder } from '@/features/teacher/activities/ExerciseBuilder';
import { tabOf } from '@/features/teacher/activity-form/form-page';
import { LiveActivityForm } from '@/features/teacher/activity-form/LiveActivityForm';
import { SampleActivityForm } from '@/features/teacher/activity-form/SampleActivityForm';
import {
  LiveTeacherAssignmentsHubScreen,
  SampleTeacherAssignmentsHubScreen,
} from '@/features/teacher/assignments/TeacherAssignmentsHubScreen';
import { mockData } from '@/lib/mock';
import { ACTIVITY_FORM_SERVED } from '@/lib/unbuilt';

/** A whole positive id from the address, or null. */
function idParam(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw && Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Create Assignment entry (/teach/assignments/new).
 * Preserves specialized ActivityBuilder (?type=integration|project|practical) and ExerciseBuilder (?type=exercise)
 * on live builds until the new activity form's screens are approved (ACTIVITY_FORM_SERVED); the design build draws that form with its sample
 * at ?type=integration (&tab= opens one of its tabs). Standard assignment creation opens the floating Create Assignment modal inside the Assignments Hub.
 */
export default function NewAssignmentScreen() {
  const mock = useMemo(() => mockData(), []);
  const { type, activity, exercise, tab } = useLocalSearchParams<{
    type?: string;
    activity?: string;
    exercise?: string;
    tab?: string;
  }>();

  if (!mock) {
    if (type === 'integration' && ACTIVITY_FORM_SERVED) return <LiveActivityForm editing={idParam(activity)} startTab={tabOf(tab)} />;
    if (type === 'integration' || type === 'project' || type === 'practical') {
      return <ActivityBuilder editing={idParam(activity)} kind={type} />;
    }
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
