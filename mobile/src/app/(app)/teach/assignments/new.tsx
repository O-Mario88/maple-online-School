import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { ActivityBuilder } from '@/features/teacher/activities/ActivityBuilder';
import { ExerciseBuilder } from '@/features/teacher/activities/ExerciseBuilder';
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
 * Preserves specialized ActivityBuilder (?type=integration|project|practical) and ExerciseBuilder (?type=exercise)
 * on live builds; standard assignment creation opens the floating Create Assignment modal inside the Assignments Hub.
 */
export default function NewAssignmentScreen() {
  const mock = useMemo(() => mockData(), []);
  const { type, activity, exercise } = useLocalSearchParams<{
    type?: string;
    activity?: string;
    exercise?: string;
  }>();

  if (!mock) {
    if (type === 'integration' || type === 'project' || type === 'practical') {
      return <ActivityBuilder editing={idParam(activity)} kind={type} />;
    }
    if (type === 'exercise') {
      return <ExerciseBuilder editing={idParam(exercise)} />;
    }
    return <LiveTeacherAssignmentsHubScreen initialTab="assignments" initialCreateOpen />;
  }

  return (
    <SampleTeacherAssignmentsHubScreen
      builder={mock.teacher.assignmentBuilder}
      grader={mock.teacher.speedGrader}
      initialTab="assignments"
      initialCreateOpen
    />
  );
}
