import { useMemo } from 'react';
import { LiveResourceLibrary } from '@/features/teacher/library/LiveResourceLibrary';
import { TeacherShelf } from '@/features/teacher/library/shelf/TeacherShelf';
import { mockData } from '@/lib/mock';

/** Inventory 51: Teacher Resource Library & Co-Teaching Collections (`/(teacher)/library`). */
export default function TeacherLibraryScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveResourceLibrary />;
  const l = mock.teacher.teacherLibrary;
  return <TeacherShelf lib={{ ...l, popularFiles: [0, 2, 1, 3].map((i) => l.files[i]) }} />;
}
