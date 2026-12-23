import { useMemo } from 'react';

import { useShell } from '@/components/ui';
import { TeacherPage } from '@/features/teacher/frame/TeacherPage';
import { LiveStudio } from '@/features/teacher/studio/LiveStudio';
import { STUDIO_REF_WIDTH, StudioDesk, StudioPhone } from '@/features/teacher/studio/StudioViews';
import { mockData } from '@/lib/mock';

/** Inventory 37: build a three-level subject draft; real builds build it from Maple's curriculum (LiveStudio). */
export default function StudioScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  if (!mock) return <LiveStudio />;
  const h = mock.teacher.teacherHome;
  const me = h.me;
  const s = mock.teacher.studioNew;
  if (!wide) return <StudioPhone s={s} me={me} />;
  return (
    <TeacherPage refWidth={STUDIO_REF_WIDTH}>
      <StudioDesk s={s} me={me} />
    </TeacherPage>
  );
}
