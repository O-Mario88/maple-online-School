import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { COURSE_REF_WIDTH, CourseDesk, CoursePhone } from '@/features/teacher/course/CourseViews';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { LiveCourseEditor } from '@/features/teacher/course/LiveCourseEditor';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

/** Inventory 38: build modules and lessons, with video, timestamps, notes, completion and access settings. */
export default function CourseEditorScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveCourseEditor />;
  const me = mock.teacher.teacherHome.me;
  const c = mock.teacher.courseBuilder;
  if (!wide) return <CoursePhone c={c} me={me} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={COURSE_REF_WIDTH}>
        <CourseDesk c={c} me={me} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
});
