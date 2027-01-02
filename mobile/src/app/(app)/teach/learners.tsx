import { useMemo } from 'react';

import {
  LiveTeacherLearnersScreen,
  SampleTeacherLearnersScreen,
} from '@/features/teacher/learners/TeacherLearnersScreen';
import { mockData } from '@/lib/mock';

/** Class Mastery Heatmap & 1-Click Intervention Centre (/teach/learners). */
export default function TeacherLearnersScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveTeacherLearnersScreen />;
  return <SampleTeacherLearnersScreen m={mock.teacher.masteryHeatmap} results={mock.teacher.classResults} />;
}
