import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';

import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import {
  ASSIGNMENT_REF_WIDTH,
  AssignmentDesk,
  AssignmentPhone,
} from '@/features/teacher/assignments/AssignmentViews';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { ActivityBuilder } from '@/features/teacher/activities/ActivityBuilder';
import { ExerciseBuilder } from '@/features/teacher/activities/ExerciseBuilder';
import { LiveTeacherNewAssignment } from '@/features/teacher/LiveTeacherScreens';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

/** A whole positive id from the address, or null. */
function idParam(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw && Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Inventory 44: Assignment & AI Rubric Builder (`/(teacher)/assignments/new`). In a real build `?type=integration`
 * writes an Activity of Integration, `?type=project` a project and `?type=practical` a practical (`&activity=ID` edits
 * one), `?type=exercise` an exercise (`&exercise=ID` edits one), and anything else the plain assignment.
 */
export default function NewAssignmentScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const { type, activity, exercise } = useLocalSearchParams<{ type?: string; activity?: string; exercise?: string }>();
  if (!mock) {
    if (type === 'integration' || type === 'project' || type === 'practical') return <ActivityBuilder editing={idParam(activity)} kind={type} />;
    if (type === 'exercise') return <ExerciseBuilder editing={idParam(exercise)} />;
    return <LiveTeacherNewAssignment />;
  }
  const me = mock.teacher.teacherHome.me;
  const a = mock.teacher.assignmentBuilder;
  if (!wide) return <AssignmentPhone a={a} me={me} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={ASSIGNMENT_REF_WIDTH}>
        <AssignmentDesk a={a} me={me} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
});

