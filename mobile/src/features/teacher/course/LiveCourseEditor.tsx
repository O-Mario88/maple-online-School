/**
 * Teach › Course editor in real builds: the approved design (CourseDesk on a desk, CoursePhone on a phone) in its
 * own frame, on the teacher's course from the Go API. It opens the course named in the link (?course=), else the
 * one the teacher changed last; a teacher with no course yet gets a new draft to start from.
 */
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Body, Button, Loading, useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';

import { useCourse, useCourseActions, useCourseFiles, useMyCourses } from './course-api';
import type { ApiCourse, ApiFile } from './course-data';
import { COURSE_REF_WIDTH, CourseDesk, CoursePhone } from './CourseViews';
import { useLiveCourseBuilder } from './useLiveCourseBuilder';

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

export function LiveCourseEditor() {
  const { course: asked } = useLocalSearchParams<{ course?: string }>();
  const list = useMyCourses();
  const actions = useCourseActions();
  const [made, setMade] = useState<number | null>(null);
  const starting = useRef(false);
  const fromLink = Number(asked);
  // The course opened first stays open while the list changes under it (a copy is made, say).
  const [opened, setOpened] = useState<number | null>(null);
  const latest = list.data?.[0]?.id ?? null;
  if (opened === null && latest !== null) setOpened(latest);
  const id = Number.isInteger(fromLink) && fromLink > 0 ? fromLink : (made ?? opened ?? latest);

  // A teacher without a course starts one, once.
  const { create } = actions;
  useEffect(() => {
    if (!list.data || list.data.length > 0 || id !== null || starting.current) return;
    starting.current = true;
    void create('New subject').then((c) => setMade(c.id));
  }, [list.data, id, create]);

  const course = useCourse(id);
  const files = useCourseFiles(id);

  if (list.isLoading || course.isLoading || files.isLoading || (id === null && !list.error)) return <Loading label="Loading your subject" />;
  const failed = list.error ?? course.error ?? files.error;
  if (failed || !course.data || !files.data) {
    return (
      <View style={styles.message}>
        <Body muted>{failed ? messageOf(failed) : 'Your subject didn’t load.'}</Body>
        <Button
          label="Try again"
          icon="restart"
          variant="secondary"
          onPress={() => {
            void list.refetch();
            void course.refetch();
            void files.refetch();
          }}
        />
      </View>
    );
  }
  return <Editor key={course.data.id} course={course.data} files={files.data} />;
}

function Editor({ course, files }: { course: ApiCourse; files: ApiFile[] }) {
  const { c, b } = useLiveCourseBuilder(course, files);
  const me = useMe();
  const unread = useUnreadCount();
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const person: TeacherMe = { name: me.data?.full_name ?? '', notifications: unread.data ?? 0, mode: 'Teacher Mode' };
  if (!wide) return <CoursePhone c={c} me={person} live={b} />;
  return (
    <PageScroll style={styles.bg}>
      <RefScale width={width} refWidth={COURSE_REF_WIDTH}>
        <CourseDesk c={c} me={person} live={b} />
      </RefScale>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
  message: { padding: 24, gap: 12 },
});
