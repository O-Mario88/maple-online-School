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
import { LiveTeacherNewAssignment } from '@/features/teacher/LiveTeacherScreens';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

/** Inventory 44: Assignment & AI Rubric Builder (`/(teacher)/assignments/new`). */
export default function NewAssignmentScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveTeacherNewAssignment />;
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

