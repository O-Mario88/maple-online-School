import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Type } from '@/components/ui';
import { IconSize, Maple, Space, TypeScale } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { greeting } from '@/lib/home';
import { PAGE_CONTENT_MAX_WIDTH } from '@/lib/layout';

import type { TeacherDashboard, TeacherFlagged } from './dashboard';
import { ActionQueue, FlaggedStudents, NextLiveClass, StatRow, useNextClassCountdown } from './HomeCards';
import { DateControls, QuickActions, TodaySchedule, WeekEarnings, dayLabel } from './HomeMore';

/** Kept exported for PortalScreen.tsx's legacy scaled frames on other teacher sample pages. */
export const TEACHER_REF_WIDTH = 1180;

export interface TeacherHomeContentProps {
  d: TeacherDashboard;
  now: Date;
  wide: boolean;
  busyIds: ReadonlySet<number>;
  onIntervene: (f: TeacherFlagged) => void;
  onChangeDate: (nextISO: string) => void;
}

/**
 * Standardized Teacher Homepage content matching the learner dashboard's smaller typography,
 * card spacing, and responsive container width (no RefScale).
 */
export function TeacherHomeContent({ d, now, wide, busyIds, onIntervene, onChangeDate }: TeacherHomeContentProps) {
  const cd = useNextClassCountdown(d.nextClass?.startsAtMs ?? null);
  return (
    <View style={wide ? s.desk : s.phone}>
      <View style={wide ? s.headerWide : s.headerPhone}>
        <View style={s.fill}>
          <Text style={[wide ? TypeScale.pageTitle : TypeScale.sectionTitle, s.pageTitle]} {...PAGE_TITLE}>
            {`${greeting(now)}, ${d.firstName}!`}
          </Text>
          {wide ? (
            <Text style={[TypeScale.bodySecondary, s.sub]}>
              Here’s what needs your attention today.
            </Text>
          ) : (
            <View style={s.datePhone}>
              <Icon name="calendar" size={IconSize.inline} color={Maple.secondary} />
              <Type role="meta">{dayLabel(d.date)}</Type>
            </View>
          )}
        </View>
        {wide ? <DateControls d={d} onChangeDate={onChangeDate} /> : null}
      </View>

      <StatRow d={d} cd={cd} wide={wide} />

      <View style={wide ? s.pair : s.stack}>
        <NextLiveClass d={d} cd={cd} wide={wide} />
        <ActionQueue d={d} wide={wide} />
      </View>

      <View style={wide ? s.pair : s.stack}>
        <FlaggedStudents d={d} busyIds={busyIds} onIntervene={onIntervene} wide={wide} />
        <WeekEarnings d={d} />
      </View>

      <View style={wide ? s.pair : s.stack}>
        <TodaySchedule d={d} />
        <QuickActions d={d} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  desk: { width: '100%', maxWidth: PAGE_CONTENT_MAX_WIDTH, gap: Space.md },
  phone: { width: '100%', gap: Space.sm },
  headerWide: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.md, zIndex: 5 },
  headerPhone: { gap: Space.xxs },
  pageTitle: { color: Maple.navy, fontWeight: '800', letterSpacing: -0.4 },
  sub: { marginTop: Space.xxs, color: Maple.secondary },
  datePhone: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginTop: Space.xxs },
  pair: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: Space.md },
  stack: { gap: Space.sm },
});
