/**
 * Live School Admin Home (`/`) leadership sections backed by the real Go API: the school's activity log (`/api/v1/schools/{school}/settings/activity/`).
 */
import { useMemo } from 'react';

import { Card, Grid, ProgressBar, Row, Stat } from '@/components/ui';
import { useSchoolActivity } from '@/features/school/settings/settings-api';
import { useMe } from '@/lib/auth/auth-context';
import { leaderSchools } from '@/lib/roles';

import { schoolHomeFromApi } from './school-home-data';

const NO_FILTER = {};

function useLiveSchoolHome() {
  const me = useMe();
  const school = me.data ? leaderSchools(me.data.memberships)[0] : undefined;
  const activity = useSchoolActivity(school?.id ?? 0, NO_FILTER, school !== undefined);
  const rows = school ? activity.data?.results : undefined;
  return useMemo(
    () =>
      schoolHomeFromApi({
        attendance: null,
        ledger: null,
        settingsLog: rows?.map((r) => ({ id: r.id, when: r.at, user: r.user, action: r.action, detail: r.detail })) ?? null,
      }),
    [rows],
  );
}

export function LiveSchoolHomeStats() {
  const view = useLiveSchoolHome();
  if (
    view.studentAttendance === null &&
    view.teacherAttendance === null &&
    view.syllabusCoverage === null &&
    view.feeCollection === null
  ) {
    return null;
  }
  return (
    <Grid min={180}>
      {view.studentAttendance !== null ? (
        <Stat
          label="Student attendance"
          value={`${Math.round(view.studentAttendance * 100)}%`}
          detail={view.classCount > 0 ? `Across ${view.classCount} classes` : 'Active today'}
          icon="check"
          tone="good"
        />
      ) : null}
      {view.teacherAttendance !== null ? (
        <Stat
          label="Teacher attendance"
          value={`${Math.round(view.teacherAttendance * 100)}%`}
          detail="Active today"
          icon="people"
          tone="info"
        />
      ) : null}
      {view.syllabusCoverage !== null ? (
        <Stat
          label="Syllabus coverage"
          value={`${Math.round(view.syllabusCoverage * 100)}%`}
          detail="Current term progress"
          icon="book"
          tone="accent"
        />
      ) : null}
      {view.feeCollection !== null ? (
        <Stat
          label="Fee collection"
          value={`${Math.round(view.feeCollection * 100)}%`}
          detail="Term fee ledger"
          icon="wallet"
          tone="good"
        />
      ) : null}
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
          label={`${c.className} · Attendance ${Math.round(c.attendance * 100)}% · Present ${c.present}/${c.enrolled}`}
          value={c.attendance}
          tone={c.attendance >= 0.7 ? 'good' : 'warning'}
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
