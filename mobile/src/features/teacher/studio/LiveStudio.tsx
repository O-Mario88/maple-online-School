/**
 * Teach › Studio in real builds: the approved design (StudioDesk on a desk, StudioPhone on a phone) in its own frame,
 * on the Go API. It shows the draft named in the link (?course=), else the one the teacher changed last, and builds new
 * drafts from Maple's curriculum. Only the design's fixed parts (its menu, source tabs, setting options and pictures)
 * come from the design module; every figure and word about the draft comes from the API.
 */
import { useLocalSearchParams } from 'expo-router';

import { useShell } from '@/components/ui';
import { useTeacherMe } from '@/features/teacher/frame/teacher-me';
import { TeacherPage } from '@/features/teacher/frame/TeacherPage';

import { STUDIO_REF_WIDTH, StudioDesk, StudioPhone } from './StudioViews';
import { useLiveStudio } from './useLiveStudio';

export function LiveStudio() {
  const { course: asked } = useLocalSearchParams<{ course?: string }>();
  const fromLink = Number(asked);
  const live = useLiveStudio(Number.isInteger(fromLink) && fromLink > 0 ? fromLink : null);
  const { wide } = useShell();
  const person = useTeacherMe();
  if (!wide) return <StudioPhone s={live.s} me={person} live={live} />;
  return (
    <TeacherPage refWidth={STUDIO_REF_WIDTH}>
      <StudioDesk s={live.s} me={person} live={live} />
    </TeacherPage>
  );
}
