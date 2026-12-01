import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';

import { useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import {
  MASTERY_REF_WIDTH,
  MasteryHeatmapDesk,
  MasteryHeatmapPhone,
} from '@/features/teacher/learners/MasteryHeatmapViews';
import { LiveTeacherLearners } from '@/features/teacher/LiveTeacherScreens';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

/** Inventory 46: Class Mastery Heatmap & 1-Click Intervention Centre (`/(teacher)/learners`). */
export default function TeacherLearnersScreen() {
  const mock = useMemo(() => mockData(), []);
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  if (!mock) return <LiveTeacherLearners />;
  const me = mock.teacher.teacherHome.me;
  const m = mock.teacher.masteryHeatmap;
  if (!wide) return <MasteryHeatmapPhone m={m} me={me} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={MASTERY_REF_WIDTH}>
        <MasteryHeatmapDesk m={m} me={me} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
});
