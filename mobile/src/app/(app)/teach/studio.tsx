import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { LiveStudio } from '@/features/teacher/studio/LiveStudio';
import { STUDIO_REF_WIDTH, StudioDesk, StudioPhone } from '@/features/teacher/studio/StudioViews';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

/** Inventory 37: build a three-level subject draft; real builds build it from Maple's curriculum (LiveStudio). */
export default function StudioScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveStudio />;
  const h = mock.teacher.teacherHome;
  const me = h.me;
  const s = mock.teacher.studioNew;
  if (!wide) return <StudioPhone s={s} me={me} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={STUDIO_REF_WIDTH}>
        <StudioDesk s={s} me={me} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
});
