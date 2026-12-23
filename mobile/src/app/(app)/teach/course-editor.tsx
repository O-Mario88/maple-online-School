import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { COURSE_REF_WIDTH, CourseDesk, CoursePhone } from '@/features/teacher/course/CourseViews';
import { TeacherPage } from '@/features/teacher/frame/TeacherPage';
import { LiveCourseEditor } from '@/features/teacher/course/LiveCourseEditor';
import { mockData } from '@/lib/mock';

/** Inventory 38: build modules and lessons, with video, timestamps, notes, completion and access settings. */
export default function CourseEditorScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  if (!mock) return <LiveCourseEditor />;
  const me = mock.teacher.teacherHome.me;
  const c = mock.teacher.courseBuilder;
  if (!wide) return <CoursePhone c={c} me={me} />;
  return (
    <TeacherPage refWidth={COURSE_REF_WIDTH}>
      <CourseDesk c={c} me={me} />
    </TeacherPage>
  );
}
