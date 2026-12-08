import { useMemo } from 'react';

import { LiveTeacherCalendar, SampleTeacherCalendar } from '@/features/teacher/calendar/TeacherCalendarScreen';
import { mockData } from '@/lib/mock';

/** Inventory 41: Schedule a Live Class / Session (opens the unified calendar with the schedule sheet open). */
export default function NewSessionScreen() {
  const sample = useMemo(() => mockData()?.teacher.teacherCalendar, []);
  return sample ? <SampleTeacherCalendar sample={sample} initialAdding /> : <LiveTeacherCalendar initialAdding />;
}
