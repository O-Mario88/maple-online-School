/**
 * Live-class attendance (Edwin, 15 Dec 2026): today's, this week's or this month's live classes, attendances and
 * learners, the trend over the last periods, and the counts split by class (a teacher) or by class, level, subject and
 * teacher (a school). Shown to teachers on the Live classes page and to school leaders on Attendance.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip, ChipRow, ErrorText, Loading, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';
import { useLiveAttendanceSummary } from '@/lib/lessons/queries';

import { type AttendanceFigures, type AttendanceGrouping, type AttendancePeriod, summaryView } from './summary';

const PERIODS: readonly { key: AttendancePeriod; label: string }[] = [
  { key: 'day', label: 'Daily' },
  { key: 'week', label: 'Weekly' },
  { key: 'month', label: 'Monthly' },
];
const GROUPINGS: readonly { key: AttendanceGrouping; label: string }[] = [
  { key: 'class', label: 'Class' },
  { key: 'level', label: 'Level' },
  { key: 'subject', label: 'Subject' },
  { key: 'teacher', label: 'Teacher' },
];
/** Rows each grouping lists before the page gets long. */
const MAX_ROWS = 8;
const BAR_HEIGHT = 56;

interface Props {
  /** A school's view: the split by class, level, subject and teacher. A teacher's view splits by class only. */
  school?: boolean;
}

function Figures({ f }: { f: AttendanceFigures }) {
  return (
    <View style={s.figures}>
      <Type role="eyebrow" tone="muted">
        {f.label.toUpperCase()}
      </Type>
      <View style={s.figureRow}>
        {(
          [
            ['Live classes', f.classes],
            ['Attendances', f.attendances],
            ['Learners', f.learners],
          ] as const
        ).map(([label, value]) => (
          <View key={label} style={s.figure}>
            <Type role="kpi">{String(value)}</Type>
            <Type role="meta">{label}</Type>
          </View>
        ))}
      </View>
    </View>
  );
}

export function LiveClassAttendance({ school = false }: Props) {
  const [period, setPeriod] = useState<AttendancePeriod>('week');
  const [grouping, setGrouping] = useState<AttendanceGrouping>('class');
  const summary = useLiveAttendanceSummary(period);
  const view = useMemo(() => (summary.data ? summaryView(summary.data) : null), [summary.data]);
  const rows = (summary.data?.groups[grouping] ?? []).slice(0, MAX_ROWS);

  return (
    <View style={s.panel}>
      <View style={s.head}>
        <Type role="cardTitle">Live Class Attendance</Type>
        <ChipRow>
          {PERIODS.map((p) => (
            <Chip key={p.key} label={p.label} selected={period === p.key} onPress={() => setPeriod(p.key)} />
          ))}
        </ChipRow>
      </View>
      {summary.isPending ? <Loading label="Loading live-class attendance" /> : null}
      {summary.isError ? <ErrorText message={summary.error.message} /> : null}
      {view ? (
        <>
          <View style={s.figuresRow}>
            <Figures f={view.current} />
            <Figures f={view.range} />
          </View>
          {view.perClass ? <Type role="meta">{`${view.perClass} learners per live class on average.`}</Type> : null}
          <View style={s.bars} accessible accessibilityRole="image" accessibilityLabel={view.bars.map((b) => `${b.label}: ${b.attendances}`).join(', ')}>
            {view.bars.map((b) => (
              <View key={b.label} style={s.barSlot}>
                <View style={[s.bar, { height: Math.max(2, b.share * BAR_HEIGHT) }]} />
              </View>
            ))}
          </View>
          {school ? (
            <ChipRow>
              {GROUPINGS.map((g) => (
                <Chip key={g.key} label={`By ${g.label.toLowerCase()}`} selected={grouping === g.key} onPress={() => setGrouping(g.key)} />
              ))}
            </ChipRow>
          ) : (
            <Type role="label">By class</Type>
          )}
          {rows.length === 0 ? (
            <Type role="bodySecondary">No live classes were held in this time.</Type>
          ) : (
            <View>
              <View style={[s.row, s.rowHead]}>
                <Type role="meta" style={s.name}>
                  {GROUPINGS.find((g) => g.key === grouping)?.label ?? 'Class'}
                </Type>
                <Type role="meta" style={s.num}>Classes</Type>
                <Type role="meta" style={s.num}>Attended</Type>
                <Type role="meta" style={s.num}>Learners</Type>
              </View>
              {rows.map((r) => (
                <View key={`${grouping}-${r.id}`} style={s.row}>
                  <Type role="label" lines={1} style={s.name}>
                    {r.name}
                  </Type>
                  <Type role="bodySecondary" style={s.num}>{String(r.classes)}</Type>
                  <Type role="label" style={s.num}>{String(r.attendances)}</Type>
                  <Type role="bodySecondary" style={s.num}>{String(r.learners)}</Type>
                </View>
              ))}
            </View>
          )}
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  panel: { gap: Space.sm, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.white },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  figuresRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  figures: { flexGrow: 1, flexBasis: 260, gap: Space.xxs, padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  figureRow: { flexDirection: 'row', gap: Space.md },
  figure: { flex: 1, minWidth: 0 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: Space.xxs, height: BAR_HEIGHT },
  barSlot: { flex: 1, justifyContent: 'flex-end' },
  bar: { borderTopLeftRadius: Radii.control / 2, borderTopRightRadius: Radii.control / 2, backgroundColor: Maple.blue },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingVertical: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  rowHead: { paddingVertical: Space.xxs },
  name: { flex: 1, minWidth: 0 },
  num: { width: 72, textAlign: 'right' },
});
