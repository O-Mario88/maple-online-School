import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, ErrorText, Loading, useContentWidth, useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { useTeacherStudio } from '@/features/teacher/records-api';
import { STUDIO_REF_WIDTH, StudioDesk, StudioPhone } from '@/features/teacher/studio/StudioViews';
import { pageContentWidth } from '@/lib/layout';
import { mockData } from '@/lib/mock';
import type { StudioNew } from '@/mock/teacher-studio';

function RenderStudio({ s, me }: { s: StudioNew; me: TeacherMe }) {
  const { wide } = useShell();
  const width = useContentWidth();
  if (!wide) return <StudioPhone s={s} me={me} />;
  return (
    <PageScroll style={styles.deskBg} contentContainerStyle={styles.deskWrap}>
      <RefScale width={pageContentWidth(width)} refWidth={STUDIO_REF_WIDTH}>
        <StudioDesk s={s} me={me} />
      </RefScale>
    </PageScroll>
  );
}

function LiveStudioScreen() {
  const query = useTeacherStudio();
  if (query.isPending && !query.data) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading course studio" />
      </View>
    );
  }
  if (query.isError || !query.data) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load course studio.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }
  return <RenderStudio s={query.data.studio} me={query.data.me} />;
}

/** Inventory 37: turn a syllabus, worksheet, past paper or playlist into a 3-level course in about a minute. */
export default function StudioScreen() {
  const mock = useMemo(() => mockData(), []);
  return mock ? <RenderStudio s={mock.teacher.studioNew} me={mock.teacher.teacherHome.me} /> : <LiveStudioScreen />;
}

const styles = StyleSheet.create({
  deskBg: { backgroundColor: CANVAS },
  deskWrap: { alignItems: 'center', paddingVertical: 16 },
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: CANVAS },
});
