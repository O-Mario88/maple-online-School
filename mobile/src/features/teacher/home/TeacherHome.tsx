/**
 * The teacher's home (/), standardized on the learner side's typography and card proportions:
 * - SampleTeacherHome renders the sample data in design builds.
 * - LiveTeacherHome fetches GET /api/v1/teacher/home/ and persists one-tap interventions via
 *   POST /api/v1/teacher/home/intervene/ for both independent and school teachers.
 */
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';
import { PAGE_CONTENT_MAX_WIDTH } from '@/lib/layout';
import { toast } from '@/lib/toast';

import {
  fromISODate,
  type SampleTeacherHomeInput,
  type TeacherDashboard,
  teacherDashboardFromApi,
  teacherDashboardFromSample,
  type TeacherFlagged,
  toISODate,
} from './dashboard';
import { useInterveneTeacherHome, useTeacherHome } from './home-api';
import { TeacherCurriculumPulse } from './TeacherCurriculumPulse';
import { TeacherHomeContent } from './TeacherHomeViews';

/** Shared scrollable shell matching LearnerHome's background, padding and max-width alignment. */
function TeacherHomeScroll({
  d,
  now,
  busyIds,
  onIntervene,
  onChangeDate,
  problem,
  onRetry,
  curriculumPulse,
}: {
  d: TeacherDashboard;
  now: Date;
  busyIds: ReadonlySet<number>;
  onIntervene: (f: TeacherFlagged) => void;
  onChangeDate: (nextISO: string) => void;
  problem?: string | null;
  onRetry?: () => void;
  curriculumPulse?: ReactNode;
}) {
  const { wide } = useShell();
  return (
    <PageScroll style={s.bg} contentContainerStyle={wide ? s.deskWrap : s.phoneWrap}>
      {problem ? (
        <View style={wide ? s.problemWide : s.problem}>
          <ErrorText message={problem} />
          {onRetry ? <Button label="Try again" variant="secondary" size="compact" onPress={onRetry} /> : null}
        </View>
      ) : null}
      {curriculumPulse ? (
        <View style={wide ? s.problemWide : s.problem}>{curriculumPulse}</View>
      ) : null}
      <TeacherHomeContent d={d} now={now} wide={wide} busyIds={busyIds} onIntervene={onIntervene} onChangeDate={onChangeDate} />
    </PageScroll>
  );
}

/** Design build: renders the sample teacher home on the same standardized layout. */
export function SampleTeacherHome({ h }: { h: SampleTeacherHomeInput }) {
  const now = useMemo(() => new Date(), []);
  const [dateISO, setDateISO] = useState(() => toISODate(h.date));
  const [sentIds, setSentIds] = useState<ReadonlySet<number>>(() => new Set());
  const emptyBusy = useMemo(() => new Set<number>(), []);

  const d = useMemo(() => {
    const base = teacherDashboardFromSample(h, now);
    return {
      ...base,
      dateISO,
      date: fromISODate(dateISO, base.date),
      flagged: base.flagged.map((f) => ({ ...f, intervenedToday: f.intervenedToday || sentIds.has(f.studentId) })),
    };
  }, [h, now, dateISO, sentIds]);

  const onIntervene = useCallback((f: TeacherFlagged) => {
    setSentIds((prev) => new Set(prev).add(f.studentId));
  }, []);

  return <TeacherHomeScroll d={d} now={now} busyIds={emptyBusy} onIntervene={onIntervene} onChangeDate={setDateISO} />;
}

/** Real build: renders the signed-in teacher's live homepage from the Go API. */
export function LiveTeacherHome({ firstName }: { firstName: string }) {
  const now = useMemo(() => new Date(), []);
  const [dateISO, setDateISO] = useState<string | undefined>(undefined);
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(() => new Set());

  const home = useTeacherHome(dateISO);
  const intervene = useInterveneTeacherHome();

  const onIntervene = useCallback(
    (f: TeacherFlagged) => {
      setBusyIds((prev) => new Set(prev).add(f.studentId));
      intervene.mutate(
        { classId: f.classId, studentId: f.studentId },
        {
          onSuccess: () => toast(`Support pack sent to ${f.name} and their family.`),
          onError: (err) => toast(err instanceof Error ? err.message : 'Could not send support pack.'),
          onSettled: () =>
            setBusyIds((prev) => {
              const next = new Set(prev);
              next.delete(f.studentId);
              return next;
            }),
        },
      );
    },
    [intervene],
  );

  if (home.isPending && !home.data) {
    return (
      <PageScroll style={s.bg} contentContainerStyle={s.loadingWrap}>
        <Loading label="Loading your teacher dashboard" />
      </PageScroll>
    );
  }

  if (home.isError && !home.data) {
    return (
      <PageScroll style={s.bg} contentContainerStyle={s.loadingWrap}>
        <ErrorText message={home.error.message} />
        <Button label="Try again" variant="secondary" size="compact" onPress={() => void home.refetch()} />
      </PageScroll>
    );
  }

  const d = teacherDashboardFromApi(home.data, firstName, API_URL, now);
  return (
    <TeacherHomeScroll
      d={d}
      now={now}
      busyIds={busyIds}
      onIntervene={onIntervene}
      onChangeDate={setDateISO}
      problem={home.isError ? home.error.message : null}
      onRetry={() => void home.refetch()}
      curriculumPulse={<TeacherCurriculumPulse />}
    />
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: Maple.blueSoft },
  deskWrap: { alignItems: 'center', padding: Space.xl },
  phoneWrap: { padding: Space.md, paddingBottom: 110 },
  loadingWrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: Space.sm, padding: Space.xl },
  problem: { gap: Space.xs, marginBottom: Space.sm },
  problemWide: { width: '100%', maxWidth: PAGE_CONTENT_MAX_WIDTH, gap: Space.xs, marginBottom: Space.md },
});
