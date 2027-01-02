import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { LiveTeacherCalendar, SampleTeacherCalendar } from '@/features/teacher/calendar/TeacherCalendarScreen';
import { mockData } from '@/lib/mock';

/** Inventory 40 and 41: Unified Zero-Collision Calendar + Schedule a Session sheet. */
export default function CalendarScreen() {
  const { modal, title, class: classId } = useLocalSearchParams<{ modal?: string; title?: string; class?: string }>();
  const sample = useMemo(() => mockData()?.teacher.teacherCalendar, []);
  const initialAdding = modal === 'schedule';
  return sample ? <SampleTeacherCalendar sample={sample} initialAdding={initialAdding} /> : <LiveTeacherCalendar initialAdding={initialAdding} initialTitle={title} initialClass={Number(classId) || undefined} />;
}
