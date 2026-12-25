import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { TeacherPage } from '@/features/teacher/frame/TeacherPage';
import {
  TEACHER_LIBRARY_REF_WIDTH,
  TeacherLibraryDesk,
  TeacherLibraryPhone,
} from '@/features/teacher/library/TeacherLibraryViews';
import { LiveResourceLibrary } from '@/features/teacher/library/LiveResourceLibrary';
import { mockData } from '@/lib/mock';

/** Inventory 51: Teacher Resource Library & Co-Teaching Collections (`/(teacher)/library`). */
export default function TeacherLibraryScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  if (!mock) return <LiveResourceLibrary />;
  const me = mock.teacher.teacherHome.me;
  const l = mock.teacher.teacherLibrary;
  if (!wide) return <TeacherLibraryPhone lib={l} me={me} />;
  return (
    <TeacherPage refWidth={TEACHER_LIBRARY_REF_WIDTH}>
      <TeacherLibraryDesk lib={l} me={me} />
    </TeacherPage>
  );
}
