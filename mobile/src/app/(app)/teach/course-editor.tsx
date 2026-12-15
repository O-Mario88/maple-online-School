import { useMemo } from 'react';

import { COURSE_REF_WIDTH, CourseDesk, CoursePhone } from '@/features/teacher/course/CourseViews';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { LiveTeacherWorkspace } from '@/features/teacher/workspace/LiveTeacherWorkspace';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

type CourseBuilder = MockData['teacher']['courseBuilder'];

/** Inventory 38: build modules and lessons, with video, timestamps, notes, completion and access settings. */
export default function CourseEditorScreen() {
  const mock = useMemo(() => mockData(), []);
  return (
    <LiveTeacherWorkspace<CourseBuilder>
      module="course_editor"
      refWidth={COURSE_REF_WIDTH}
      bg={CANVAS}
      loadingLabel="Loading course editor"
      sample={mock ? { section: mock.teacher.courseBuilder, me: mock.teacher.teacherHome.me } : null}
      renderDesk={(c, me) => <CourseDesk c={c} me={me} />}
      renderPhone={(c, me) => <CoursePhone c={c} me={me} />}
    />
  );
}
