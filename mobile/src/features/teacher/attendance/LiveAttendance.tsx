/**
 * Teach › Attendance & Engagement Register in real builds: the design's own page (AttendanceDesk on a desk,
 * AttendancePhone on a phone) on a live class's register from the Go API. Its controls go to the API: a row's status,
 * the manual override and Bulk Actions are kept by Save Changes or Update, the report downloads as CSV, and the play
 * button and chapters open the class's recording. Without a session in the address it opens the teacher's latest class.
 */
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Body, Button, ErrorText, Loading, useShell } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { useTeacherMe } from '@/features/teacher/frame/teacher-me';
import { TeacherPage } from '@/features/teacher/frame/TeacherPage';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';
import { saveFile } from '@/lib/files/save-file';

import { useClassRegister, useClassReview, useRegisterActions } from './attendance-api';
import { registerChange, registerFromApi, reviewFromApi } from './attendance-data';
import { ATTENDANCE_REF_WIDTH, AttendanceDesk, AttendancePhone, type RegisterLive } from './AttendanceViews';

/** The session in the address, or null for the teacher's latest class. */
function sessionOf(raw: string | string[] | undefined): number | null {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function LiveAttendance() {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const q = useClassRegister(sessionOf(sessionId));
  const act = useRegisterActions();
  const { wide } = useShell();
  const person = useTeacherMe();
  const base = API_URL.replace(/\/+$/, '');

  const page = q.data;
  const view = useMemo(() => (page ? registerFromApi(page, base) : null), [page, base]);
  const session = page?.session;
  // What the class left is read when a panel that shows it first opens.
  const [reviewing, setReviewing] = useState(false);
  const { data: left, isError: leftFailed, refetch: readAgain } = useClassReview(session?.id, reviewing);
  const review = useMemo(
    () => ({ data: left ? reviewFromApi(left) : undefined, failed: leftFailed, read: () => setReviewing(true), again: () => void readAgain() }),
    [left, leftFailed, readAgain],
  );
  const live = useMemo<RegisterLive | null>(() => {
    if (!session) return null;
    return {
      lesson: session.lesson,
      review,
      addRecording: (link, seconds) => act.addRecording(session.lesson, link, seconds),
      save: (rows) => act.save(session.id, rows.map(registerChange)),
      download: async () => {
        const res = await act.report(session.id);
        if (res.error || !res.data) return res.error ?? 'Could not download the report.';
        return saveFile(`Attendance ${session.topic}.csv`, res.data, 'text/csv');
      },
      play: (startsAt) => {
        const url = session.recording?.url ? apiLink(session.recording.url, API_URL) : null;
        if (url) void Linking.openURL(startsAt > 0 ? `${url}#t=${startsAt}` : url);
      },
    };
  }, [session, act, review]);

  if (view && live) {
    // Keyed by the class, so moving to another class starts its register afresh.
    if (!wide) return <AttendancePhone key={session?.id} r={view} me={person} live={live} />;
    return (
      <TeacherPage refWidth={ATTENDANCE_REF_WIDTH}>
        <AttendanceDesk key={session?.id} r={view} me={person} live={live} />
      </TeacherPage>
    );
  }

  const state = q.isError ? (
    <>
      <ErrorText message="Could not load the register." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void q.refetch()} />
    </>
  ) : page ? (
    <Body muted>Your registers appear here once one of your live classes has started.</Body>
  ) : (
    <Loading label="Loading the register" />
  );
  return (
    <PageScroll style={styles.bg}>
      <View style={styles.state}>{state}</View>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: Maple.canvas },
  state: { padding: 32, gap: 12, alignItems: 'center' },
});
