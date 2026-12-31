/**
 * School admin › Lessons (Edwin, 21 Dec 2026): how the school's live lessons are going, each teacher's lesson coverage
 * and the ones they missed, everyone's punctuality, and the learners who came. It is for following lessons only:
 * teachers schedule and run them.
 */
import { type ReactNode, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { Button, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ExamFrame } from '@/features/school/exams/ExamFrame';
import { type AdminMe, Segments } from '@/features/school/kit/AdminKit';
import type { MockData } from '@/mock';

import { adaptLessons, type Coverage, type LessonsInput, type Period, PERIODS } from './lessons';
import { HeldCard, LessonKpi, PunctualityCard, type Room } from './LessonsCards';
import { type LessonDetail, LessonSheet } from './LessonSheet';
import { type Filters, LessonsCard, TeachersCard } from './LessonsTables';
import { useSampleLessons } from './sample';

export const LESSONS_TITLE = 'Lessons';
/** How far back the days, weeks and months go. */
export const MAX_BACK = 52;

const WIDE = 1280;
const NARROW = 700;

/** What is on screen: the dates, the filters, the list's page and the lesson opened. */
export interface LessonsChoice {
  period: Period;
  back: number;
  filters: Filters;
  page: number;
  open: number;
}

export interface LessonsLive {
  choice: LessonsChoice;
  choose: (next: Partial<LessonsChoice>) => void;
  /** How many days, weeks or months back there is something to show. */
  maxBack: number;
  detail: LessonDetail;
  /** Saves every lesson in the dates and filters shown. */
  save: () => void;
  saving: boolean;
}

export function LessonsFrame({ me, phone, school, right, children }: { me: AdminMe; phone?: boolean; school?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <ExamFrame me={me} phone={phone} here={LESSONS_TITLE} active={LESSONS_TITLE} right={right} subtitle={`${school ? `${school} · ` : ''}Follow how live lessons are going: lessons held and missed, punctuality and learners’ attendance.`}>
      {children}
    </ExamFrame>
  );
}

/** The dates shown, and the way to other ones. A term has no other: the school's page follows the one it is in. */
export function LessonDates({ choice, dates, choose, maxBack = MAX_BACK, room }: { choice: LessonsChoice; dates: string; choose: LessonsLive['choose']; maxBack?: number; room: Room }) {
  const move = (label: string, icon: 'chevronLeft' | 'chevronRight', back: number) => {
    const off = back < 0 || back > maxBack;
    return (
      <Tap label={label} disabled={off} onPress={() => choose({ back, page: 1 })} style={[s.move, off && s.off]} hoverStyle={s.hover}>
        <Icon name={icon} size={18} color={Maple.navy} />
      </Tap>
    );
  };
  const named = PERIODS.find((p) => p.key === choice.period) ?? PERIODS[0];
  return (
    <View style={[s.dates, room === 'phone' && s.stack]}>
      <Segments items={PERIODS.map((p) => p.label)} active={named.label} stretch={room === 'phone'} size={room === 'phone' ? 12 : 14} onChange={(label) => choose({ period: PERIODS.find((p) => p.label === label)?.key ?? 'week', back: 0, page: 1 })} />
      <View style={s.shown}>
        {choice.period === 'term' ? null : move('Earlier dates', 'chevronLeft', choice.back + 1)}
        <Text style={s.datesText}>{dates}</Text>
        {choice.period === 'term' ? null : move('Later dates', 'chevronRight', choice.back - 1)}
      </View>
    </View>
  );
}

interface BodyProps {
  me: AdminMe;
  input: LessonsInput;
  delivery: Coverage | undefined;
  live: LessonsLive;
  phone?: boolean;
}

export function LessonsBody({ me, input, delivery, live, phone }: BodyProps) {
  const page = useMemo(() => adaptLessons(input, delivery), [input, delivery]);
  const { width } = useWindowDimensions();
  const room: Room = width < NARROW ? 'phone' : !phone && width >= WIDE ? 'wide' : 'narrow';
  const { choice, choose } = live;
  const opened = page.lessons.find((l) => l.id === choice.open);
  const wide = room === 'wide';
  const save = <Button label="Save report" icon="download" variant="secondary" block={room === 'phone'} busy={live.saving} onPress={live.save} />;
  return (
    <LessonsFrame me={me} phone={phone} school={page.school} right={save}>
      <LessonDates choice={choice} dates={page.dates} choose={choose} maxBack={live.maxBack} room={room} />
      <View style={s.kpis}>
        {page.kpis.map((k) => (
          <View key={k.key} style={wide ? s.kpi : room === 'phone' ? s.kpiPhone : s.kpiNarrow}>
            <LessonKpi k={k} />
          </View>
        ))}
      </View>
      <View style={wide ? s.columns : s.stack}>
        {input.period === 'day' ? null : (
          <View style={wide && s.chart}>
            <HeldCard trend={page.trend} by={input.period === 'week' ? 'Each day' : 'Each week, from Monday'} />
          </View>
        )}
        <View style={wide && s.side}>
          <PunctualityCard gauges={page.gauges} now={page.now} />
        </View>
      </View>
      <TeachersCard rows={page.teachers} room={room} teacher={choice.filters.teacher} onTeacher={(teacher) => choose({ filters: { ...choice.filters, teacher }, page: 1 })} />
      <LessonsCard
        page={page}
        room={room}
        teachers={input.teachers.filter((t) => t.scheduled > 0)}
        classes={input.classes}
        filters={choice.filters}
        onFilters={(filters) => choose({ filters, page: 1 })}
        onPage={(to) => choose({ page: to })}
        onOpen={(open) => choose({ open })}
      />
      {opened ? <LessonSheet l={opened} detail={live.detail} onClose={() => choose({ open: 0 })} /> : null}
    </LessonsFrame>
  );
}

type Admin = { me: AdminMe; lessons: MockData['schoolAdmin']['lessons'] };

function Sample({ a, phone }: { a: Admin; phone?: boolean }) {
  const { input, live } = useSampleLessons(a.lessons);
  return <LessonsBody me={a.me} input={input} delivery={a.lessons.delivery} live={live} phone={phone} />;
}

export function LessonsDesk({ a }: { a: Admin }) {
  return <Sample a={a} />;
}

export function LessonsPhone({ a }: { a: Admin }) {
  return <Sample a={a} phone />;
}

const s = StyleSheet.create({
  stack: { flexDirection: 'column', alignItems: 'stretch', gap: Space.md },
  columns: { flexDirection: 'row', alignItems: 'stretch', gap: Space.md },
  chart: { flex: 62, minWidth: 0 },
  side: { flex: 38, minWidth: 0 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: Space.md },
  kpi: { flex: 1, minWidth: 0 },
  kpiNarrow: { flexGrow: 1, flexBasis: '30%', minWidth: 0 },
  kpiPhone: { flexGrow: 1, flexBasis: '40%', minWidth: 0 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.md },
  shown: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  datesText: { ...TypeScale.button, color: Maple.navy, flexShrink: 1, textAlign: 'center' },
  move: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, backgroundColor: Maple.surface },
  off: { opacity: 0.4 },
  hover: { backgroundColor: Maple.blueSoft },
});
