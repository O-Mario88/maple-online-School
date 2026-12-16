/**
 * Teach › Studio in real builds: the approved design (StudioDesk on a desk, StudioPhone on a phone) in its own frame,
 * on the Go API. It shows the draft named in the link (?course=), else the one the teacher changed last, and builds new
 * drafts from Maple's curriculum. Only the design's fixed parts (its menu, source tabs, setting options and pictures)
 * come from the design module; every figure and word about the draft comes from the API.
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, useWindowDimensions } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { STUDIO_REF_WIDTH, StudioDesk, StudioPhone } from './StudioViews';
import { useLiveStudio } from './useLiveStudio';

export function LiveStudio() {
  const { course: asked } = useLocalSearchParams<{ course?: string }>();
  const fromLink = Number(asked);
  const live = useLiveStudio(Number.isInteger(fromLink) && fromLink > 0 ? fromLink : null);
  const me = useMe();
  const unread = useUnreadCount();
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const person: TeacherMe = { name: me.data?.full_name ?? '', notifications: unread.data ?? 0, mode: 'Teacher Mode' };
  if (!wide) return <StudioPhone s={live.s} me={person} live={live} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={STUDIO_REF_WIDTH}>
        <StudioDesk s={live.s} me={person} live={live} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
});
