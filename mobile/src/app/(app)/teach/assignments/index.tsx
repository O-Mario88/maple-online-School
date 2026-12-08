import { useMemo } from 'react';

import {
  LiveTeacherAssignmentsHubScreen,
  SampleTeacherAssignmentsHubScreen,
} from '@/features/teacher/assignments/TeacherAssignmentsHubScreen';
import { mockData } from '@/lib/mock';

/** Unified Teacher Assignments Hub (/teach/assignments): All Assignments, Marking tabs & floating Create Assignment form. */
export default function TeacherAssignmentsScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveTeacherAssignmentsHubScreen initialTab="assignments" />;
  return (
    <SampleTeacherAssignmentsHubScreen
      builder={mock.teacher.assignmentBuilder}
      grader={mock.teacher.speedGrader}
      initialTab="assignments"
    />
  );
}
