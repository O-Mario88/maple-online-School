/**
 * School admin › Attendance in real builds: the design's own Attendance & QR Access (AttendanceDesk on a desk,
 * AttendancePhone on a phone, each in the school-admin frame) on the school day from the Go API. The date picker
 * loads the school day before; View All lists every grade, every alert and each teacher's day; Attendance Reports
 * saves the day as a CSV; Notify Parents opens Communication; Print QR IDs saves the school's badges to print; and the
 * scanner's frame, Start Scanning and Manual Check-in open the QR Scanner.
 * While the page loads, or when it doesn't, the frame stays and says so.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, ErrorText, Loading, Screen, useShell } from '@/components/ui';
import { type AttendanceData, AttendanceDesk, type AttendanceLive, AttendancePhone } from '@/features/school/admin/AttendanceViews';
import { AdminDesk, AdminPhone, PageHead } from '@/features/school/kit/AdminKit';
import { LiveClassAttendance } from '@/features/live-attendance/LiveClassAttendance';
import { API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { saveCsv } from '@/lib/files/save-csv';
import { saveFile } from '@/lib/files/save-file';
import { useUnreadCount } from '@/lib/inbox/queries';
import { admissionsSchools, leaderSchools, type SchoolRef } from '@/lib/roles';
import { adminMe } from '@/lib/school/admin-me';
import { attendanceCsv, attendanceDesign } from '@/lib/school/attendance-design';
import { useAttendancePage } from '@/lib/school/queries';
import { fetchBadges } from '@/lib/school/scanner-api';
import { badgesHtml } from '@/lib/school/scanner-design';
import { toast } from '@/lib/toast';

const TITLE = 'Attendance & QR Access';
const REPORT_FILE = 'attendance-report.csv';
const BADGES_FILE = 'qr-badges.html';

/** Print QR IDs: the school's badges as a page to open and print. */
async function printBadges(school: SchoolRef): Promise<void> {
  try {
    const badges = await fetchBadges(school.id);
    if (badges.length === 0) {
      toast('No one on the roll has a badge to print yet.');
      return;
    }
    const html = badgesHtml(badges, school.name);
    const problem = await saveFile(BADGES_FILE, new TextEncoder().encode(html).buffer as ArrayBuffer, 'text/html');
    toast(problem ?? `${badges.length} QR badges saved as ${BADGES_FILE}: open it to print them.`);
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Couldn’t load the badges; please try again.');
  }
}
/** Maple keeps one campus per school; the picker names it as the design does. */
const CAMPUSES: readonly string[] = ['Main Campus'];

function SchoolAttendance({ school }: { school: SchoolRef }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const [day, setDay] = useState<string | null>(null);
  const page = useAttendancePage(school.id, day);
  const design = useMemo(() => (page.data ? attendanceDesign(page.data, API_URL) : null), [page.data]);
  const person = me.data ? { ...adminMe(me.data, school.id, unread.data ?? 0), avatar: undefined } : { name: '', role: '', initial: '', notifications: 0 };

  // The register is the registrar's too; the live-class totals are for the school's leaders (the API refuses others).
  const leads = leaderSchools(me.data?.memberships ?? []).some((s) => s.id === school.id);

  const live = useMemo<AttendanceLive | null>(() => {
    if (!design) return null;
    return {
      dates: design.dates,
      setDate: (label) => setDay(design.dates.find((d) => d.label === label)?.day ?? null),
      legend: design.legend,
      allGrades: design.allGrades,
      allAlerts: design.allAlerts,
      staff: design.staff,
      exportReport: () => {
        void saveCsv(REPORT_FILE, attendanceCsv(design))
          .then(() => toast(`Attendance report for ${design.attendance.date} saved as ${REPORT_FILE}.`))
          .catch(() => toast('Couldn’t save the report; please try again.'));
      },
      printBadges: () => void printBadges(school),
      extra: leads ? <LiveClassAttendance school /> : undefined,
    };
  }, [design, school, leads]);

  if (design && live) {
    const a: AttendanceData = { me: person, campuses: CAMPUSES, attendance: design.attendance };
    return wide ? <AttendanceDesk a={a} live={live} /> : <AttendancePhone a={a} live={live} />;
  }
  const body = page.isError ? (
    <View style={styles.state}>
      <ErrorText message="Could not load attendance." />
      <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
    </View>
  ) : (
    <Loading label="Loading attendance" />
  );
  return wide ? (
    <AdminDesk me={person} search="Search students, teachers, classes, or reports..." active="Attendance">
      <PageHead title={TITLE} subtitle="Real-time attendance, punctuality, and campus entry/exit tracking for students and teachers." />
      {body}
    </AdminDesk>
  ) : (
    <AdminPhone me={person}>
      <PageHead title="Attendance & QR" subtitle="Gate check-in and check-out, lesson punctuality and exceptions." phone />
      {body}
    </AdminPhone>
  );
}

/** Real builds: Attendance & QR Access for the school the person leads. */
export function LiveAttendance() {
  const me = useMe();
  const school = me.data ? admissionsSchools(me.data.memberships)[0] : undefined;
  if (me.data && !school) {
    return (
      <Screen title={TITLE}>
        <EmptyState icon="people" title="For school leaders and registrars" body="Your school's leaders follow the day's attendance, punctuality and gate check-ins here." />
      </Screen>
    );
  }
  return school ? <SchoolAttendance key={school.id} school={school} /> : <Loading label="Loading your schools" />;
}

const styles = StyleSheet.create({
  state: { alignItems: 'flex-start', gap: 12, paddingVertical: 24 },
});
