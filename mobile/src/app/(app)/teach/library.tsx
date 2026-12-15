import { useMemo } from 'react';

import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import {
  TEACHER_LIBRARY_REF_WIDTH,
  TeacherLibraryDesk,
  TeacherLibraryPhone,
} from '@/features/teacher/library/TeacherLibraryViews';
import { LiveTeacherWorkspace } from '@/features/teacher/workspace/LiveTeacherWorkspace';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

type TeacherLibrary = MockData['teacher']['teacherLibrary'];

/** Inventory 51: Teacher Resource Library & Co-Teaching Collections (`/(teacher)/library`). */
export default function TeacherLibraryScreen() {
  const mock = useMemo(() => mockData(), []);
  return (
    <LiveTeacherWorkspace<TeacherLibrary>
      module="library"
      refWidth={TEACHER_LIBRARY_REF_WIDTH}
      bg={CANVAS}
      loadingLabel="Loading teacher resource library"
      sample={mock ? { section: mock.teacher.teacherLibrary, me: mock.teacher.teacherHome.me } : null}
      renderDesk={(lib, me) => <TeacherLibraryDesk lib={lib} me={me} />}
      renderPhone={(lib, me) => <TeacherLibraryPhone lib={lib} me={me} />}
    />
  );
}
