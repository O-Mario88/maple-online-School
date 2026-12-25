import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { HOST_REF_WIDTH, HostDesk, HostPhone } from '@/features/teacher/host/HostViews';
import { LiveHost } from '@/features/teacher/host/LiveHost';
import { mockData } from '@/lib/mock';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

/** Inventory 42: Maple Live Teacher Host Console (`/(teacher)/live-host/[sessionId]`). */
export default function HostScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveHost />;
  const h = mock.teacher.teacherHost;
  if (!wide) return <HostPhone h={h} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={HOST_REF_WIDTH}>
        <HostDesk h={h} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: Maple.blueSelected },
});
