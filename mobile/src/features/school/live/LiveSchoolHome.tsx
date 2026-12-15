/**
 * Live School Admin Home (`/`) leadership sections backed by the real Go API:
 * `/api/v1/institutions/workspace/attendance/`, `/workspace/ledger/`, and `/settings/`.
 */
import { useMemo } from 'react';

import { Card, Grid, ProgressBar, Row, Stat } from '@/components/ui';
import { useSchoolSettings } from '@/features/school/admin/settings-api';

import { type SchoolHomeSources, schoolHomeFromApi } from './school-home-data';
import { useSchoolWorkspace } from './workspace-api';

function useLiveSchoolHome() {
  const attendance = useSchoolWorkspace('attendance');
  const ledger = useSchoolWorkspace('ledger');
  const settings = useSchoolSettings();
  return useMemo(
    () =>
      schoolHomeFromApi({
        attendance: (attendance.data?.section ?? null) as SchoolHomeSources['attendance'],
        ledger: (ledger.data?.section ?? null) as SchoolHomeSources['ledger'],
        settingsLog: settings.data?.log ?? null,
      }),
    [attendance.data?.section, ledger.data?.section, settings.data?.log],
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
