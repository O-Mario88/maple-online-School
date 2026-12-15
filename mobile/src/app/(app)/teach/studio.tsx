import { useMemo } from 'react';

import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { STUDIO_REF_WIDTH, StudioDesk, StudioPhone } from '@/features/teacher/studio/StudioViews';
import { LiveTeacherWorkspace } from '@/features/teacher/workspace/LiveTeacherWorkspace';
import { mockData } from '@/lib/mock';
import type { MockData } from '@/mock';

type StudioNew = MockData['teacher']['studioNew'];

/** Inventory 37: turn a syllabus, worksheet, past paper or playlist into a 3-level course in about a minute. */
export default function StudioScreen() {
  const mock = useMemo(() => mockData(), []);
  return (
    <LiveTeacherWorkspace<StudioNew>
      module="studio"
      refWidth={STUDIO_REF_WIDTH}
      bg={CANVAS}
      loadingLabel="Loading course studio"
      sample={mock ? { section: mock.teacher.studioNew, me: mock.teacher.teacherHome.me } : null}
      renderDesk={(s, me) => <StudioDesk s={s} me={me} />}
      renderPhone={(s, me) => <StudioPhone s={s} me={me} />}
    />
  );
}
