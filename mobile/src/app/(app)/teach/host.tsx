import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState, ErrorText, Loading, Screen, useContentWidth, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { RefScale } from '@/features/public/home/RefScale';
import { HOST_REF_WIDTH, HostDesk, HostPhone } from '@/features/teacher/host/HostViews';
import { useTeacherHost } from '@/features/teacher/records-api';
import { pageContentWidth } from '@/lib/layout';
import { mockData } from '@/lib/mock';
import type { TeacherHost } from '@/mock/teacher-host';

function RenderHost({ h }: { h: TeacherHost }) {
  const { wide } = useShell();
  const width = useContentWidth();
  if (!wide) return <HostPhone h={h} />;
  return (
    <PageScroll style={styles.deskBg} contentContainerStyle={styles.deskWrap}>
      <RefScale width={pageContentWidth(width)} refWidth={HOST_REF_WIDTH}>
        <HostDesk h={h} />
      </RefScale>
    </PageScroll>
  );
}

function LiveHostScreen() {
  const query = useTeacherHost();
  if (query.isPending && !query.data) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading live classroom host" />
      </View>
    );
  }
  if (query.isError) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error.message} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }
  if (!query.data?.session) {
    return (
      <Screen title="Live Host Console" subtitle="Your interactive classroom console appears here when a live session is scheduled">
        <EmptyState
          icon="video"
          title="No active live class session"
          body="Schedule a live class on your teacher calendar to launch the presenter console, whiteboard, and pulse quizzes."
        />
      </Screen>
    );
  }
  return <RenderHost h={query.data.session} />;
}

/** Inventory 42: Maple Live Teacher Host Console (`/(teacher)/live-host/[sessionId]`). */
export default function HostScreen() {
  const mock = useMemo(() => mockData(), []);
  return mock ? <RenderHost h={mock.teacher.teacherHost} /> : <LiveHostScreen />;
}

const styles = StyleSheet.create({
  deskBg: { backgroundColor: Maple.blueSelected },
  deskWrap: { alignItems: 'center', paddingVertical: 16 },
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: Maple.blueSelected },
});
