/**
 * Teach › Attendance & Engagement Register in real builds: the design's own page (AttendanceDesk on a desk,
 * AttendancePhone on a phone) on a live class's register from the Go API. Its controls go to the API: a row's status,
 * the manual override and Bulk Actions are kept by Save Changes or Update, the report downloads as CSV, and the play
 * button and chapters open the class's recording. Without a session in the address it opens the teacher's latest class.
 */
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Linking, StyleSheet, useWindowDimensions, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Body, Button, ErrorText, Loading, useShell } from '@/components/ui';
import { RefScale } from '@/features/public/home/RefScale';
import { type TeacherMe, TeacherTopBar } from '@/features/teacher/frame/TeacherFrame';
import { CANVAS } from '@/features/teacher/frame/TeacherParts';
import { apiLink } from '@/lib/api/api-url';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveFile } from '@/lib/files/save-file';
import { useUnreadCount } from '@/lib/inbox/queries';

import { useClassRegister, useRegisterActions } from './attendance-api';
import { registerChange, registerFromApi } from './attendance-data';
import { ATTENDANCE_REF_WIDTH, AttendanceDesk, AttendancePhone, type RegisterLive } from './AttendanceViews';

const SEARCH = 'Search students, classes, or resources...';

/** The session in the address, or null for the teacher's latest class. */
function sessionOf(raw: string | string[] | undefined): number | null {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function LiveAttendance() {
  const { sessionId } = useLocalSearchParams<{ sessionId?: string }>();
  const q = useClassRegister(sessionOf(sessionId));
  const act = useRegisterActions();
  const me = useMe();
  const unread = useUnreadCount();
  const { wide } = useShell();
  const { width } = useWindowDimensions();
  const person: TeacherMe = { name: me.data?.full_name ?? '', notifications: unread.data ?? 0, mode: 'Teacher Mode' };
  const base = API_URL.replace(/\/+$/, '');

  const page = q.data;
  const view = useMemo(() => (page ? registerFromApi(page, base) : null), [page, base]);
  const session = page?.session;
  const live = useMemo<RegisterLive | null>(() => {
    if (!session) return null;
    return {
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
  }, [session, act]);

  if (view && live) {
    // Keyed by the class, so moving to another class starts its register afresh.
    if (!wide) return <AttendancePhone key={session?.id} r={view} me={person} live={live} />;
    return (
      <PageScroll style={styles.bg}>
        <RefScale width={width} refWidth={ATTENDANCE_REF_WIDTH}>
          <AttendanceDesk key={session?.id} r={view} me={person} live={live} />
        </RefScale>
      </PageScroll>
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
      {wide ? <TeacherTopBar active="Calendar" tabsVariant="live" me={person} placeholder={SEARCH} /> : null}
      <View style={styles.state}>{state}</View>
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: CANVAS },
  state: { padding: 32, gap: 12, alignItems: 'center' },
});
