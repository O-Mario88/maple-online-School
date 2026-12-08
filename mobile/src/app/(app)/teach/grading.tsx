import { useMemo } from 'react';

import {
  LiveTeacherAssignmentsHubScreen,
  SampleTeacherAssignmentsHubScreen,
} from '@/features/teacher/assignments/TeacherAssignmentsHubScreen';
import { mockData } from '@/lib/mock';

/** Teacher Marking tab inside the unified Assignments Hub (/teach/grading and /teach/grading/[assignmentId]). */
export default function GradingScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveTeacherAssignmentsHubScreen initialTab="marking" />;
  return (
    <SampleTeacherAssignmentsHubScreen
      builder={mock.teacher.assignmentBuilder}
      grader={mock.teacher.speedGrader}
      initialTab="marking"
    />
  );
}
