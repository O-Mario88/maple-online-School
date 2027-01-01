/**
 * The school dashboard's (`/`) leadership rows in real builds, on the Go API: today's register, the curriculum
 * taught, the fees collected and the activity log (school-home-data.ts).
 */
import { useMemo } from 'react';

import { Card, Grid, ProgressBar, Row, Stat } from '@/components/ui';
import { useSchoolActivity } from '@/features/school/settings/settings-api';
import { useMe } from '@/lib/auth/auth-context';
import { useSchoolDelivery } from '@/lib/curriculum/delivery-queries';
import { financeSchools } from '@/lib/finance/fees';
import { useSummary } from '@/lib/finance/queries';
import { leaderSchools } from '@/lib/roles';
import { useAttendancePage, useClasses } from '@/lib/school/queries';

import { schoolHomeFromApi } from './school-home-data';

const NO_FILTER = {};
const DASH = '—';

const percent = (v: number | null) => (v === null ? DASH : `${Math.round(v * 100)}%`);

function useLiveSchoolHome() {
  const me = useMe();
  const school = me.data ? leaderSchools(me.data.memberships)[0] : undefined;
  const id = school?.id ?? 0;
  const activity = useSchoolActivity(id, NO_FILTER, school !== undefined);
  const attendance = useAttendancePage(id, null, school !== undefined);
  const delivery = useSchoolDelivery(id, school !== undefined);
  const summary = useSummary(me.data ? (financeSchools(me.data.memberships)[0]?.id ?? null) : null);
  const classes = useClasses();
  const rows = school ? activity.data?.results : undefined;
  return useMemo(
    () =>
      schoolHomeFromApi({
        attendance: attendance.data ?? null,
        delivery: delivery.data ?? null,
        summary: summary.data ?? null,
        streams: classes.data ? classes.data.length : null,
        settingsLog: rows?.map((r) => ({ id: r.id, when: r.at, user: r.user, action: r.action, detail: r.detail })) ?? null,
      }),
    [attendance.data, delivery.data, summary.data, classes.data, rows],
  );
}

/** The design's second row: student and teacher attendance, syllabus coverage and fee collection. */
export function LiveSchoolHomeStats() {
  const view = useLiveSchoolHome();
  return (
    <Grid min={180}>
      <Stat
        label="Student attendance"
        value={percent(view.studentAttendance)}
        detail={view.streams !== null ? `Across ${view.streams} streams` : undefined}
        icon="check"
        tone="good"
      />
      <Stat label="Teacher attendance" value={percent(view.teacherAttendance)} detail="Active today" icon="people" tone="info" />
      <Stat
        label="Syllabus coverage"
        value={percent(view.syllabusCoverage)}
        detail={view.syllabus.of > 0 ? `${view.syllabus.done} of ${view.syllabus.of} topics taught` : 'No topics planned yet'}
        icon="book"
        tone="accent"
      />
      <Stat label="Fee collection" value={percent(view.feeCollection)} detail="This term's invoices" icon="wallet" tone="good" />
    </Grid>
  );
}

export function LiveSchoolHomeClassMastery() {
  const view = useLiveSchoolHome();
  if (view.byClass.length === 0) return null;
  return (
    <Card title="Class mastery & syllabus coverage" icon="chart">
      {view.byClass.map((c) => (
        <ProgressBar
          key={c.className}
          label={c.attendance === null ? `${c.className} · No register yet` : `${c.className} · Attendance ${percent(c.attendance)} · Present ${c.present}/${c.enrolled}`}
          value={c.attendance ?? 0}
          tone={c.attendance === null || c.attendance >= 0.7 ? 'good' : 'warning'}
        />
      ))}
    </Card>
  );
}

export function LiveSchoolHomeAudit() {
  const view = useLiveSchoolHome();
  if (view.audit.length === 0) return null;
  return (
    <Card title="Recent school audit log" icon="shield">
      {view.audit.map((a) => (
        <Row key={a.key} title={a.action} detail={[a.who, a.when].filter(Boolean).join(' · ')} />
      ))}
    </Card>
  );
}
