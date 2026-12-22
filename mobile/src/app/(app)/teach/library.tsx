import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import {
  TEACHER_LIBRARY_REF_WIDTH,
  TeacherLibraryDesk,
  TeacherLibraryPhone,
} from '@/features/teacher/library/TeacherLibraryViews';
import { LiveResourceLibrary } from '@/features/teacher/library/LiveResourceLibrary';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

/** Inventory 51: Teacher Resource Library & Co-Teaching Collections (`/(teacher)/library`). */
export default function TeacherLibraryScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveResourceLibrary />;
  const me = mock.teacher.teacherHome.me;
  const l = mock.teacher.teacherLibrary;
  if (!wide) return <TeacherLibraryPhone lib={l} me={me} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={TEACHER_LIBRARY_REF_WIDTH}>
        <TeacherLibraryDesk lib={l} me={me} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
});
