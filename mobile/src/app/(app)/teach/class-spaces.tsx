import { useMemo } from 'react';

import {
  LiveTeacherClassSpacesScreen,
  SampleTeacherClassSpacesScreen,
} from '@/features/teacher/class-spaces/TeacherClassSpacesScreen';
import { mockData } from '@/lib/mock';

/** Teacher Classes Hub (/teach/class-spaces). */
export default function ClassSpacesScreen() {
  const mock = useMemo(() => mockData(), []);
  if (!mock) return <LiveTeacherClassSpacesScreen />;
  return (
    <SampleTeacherClassSpacesScreen
      c={mock.teacher.classSpacesManager}
      cal={mock.teacher.teacherCalendar}
      home={mock.teacher.teacherHome}
    />
  );
}
