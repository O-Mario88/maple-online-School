import { type ComponentRef, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { IconDisc, Panel, Tinted } from '@/features/learner/home/DashboardKit';
import { useTeacherGo } from '@/features/teacher/frame/TeacherFrame';
import { prefersReducedMotion } from '@/lib/motion';
import { compactAmount, scaleBars } from '@/lib/teacher-home';

import { type TeacherDashboard, toISODate } from './dashboard';
import { CardHead, StatusPill, ugx } from './HomeCards';

const BAR_MAX = 56;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Mon, 26 Oct 2026". */
export function dayLabel(d: Date): string {
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Date stepper and term-week badge beside the greeting; stepping date updates the schedule query. */
export function DateControls({
  d,
  onChangeDate,
}: {
  d: TeacherDashboard;
  onChangeDate: (nextISO: string) => void;
}) {
  const [week, setWeek] = useState(d.week);
  const [open, setOpen] = useState(false);

  const step = (days: number) => {
    const next = new Date(d.date.getTime() + days * DAY_MS);
    onChangeDate(toISODate(next));
  };

  const pick = (w: number) => {
    setWeek(w);
    setOpen(false);
  };

  return (
    <View style={s.controls}>
      <View style={s.datePill}>
        <Icon name="calendar" size={IconSize.inline} color={Maple.blue} />
        <Text style={[TypeScale.meta, s.dateText]}>{dayLabel(d.date)}</Text>
        <Tap onPress={() => step(-1)} label="Previous day" style={s.stepBtn}>
          <Icon name="chevronLeft" size={IconSize.inline} color={Maple.navy} />
        </Tap>
        <Tap onPress={() => step(1)} label="Next day" style={s.stepBtn}>
          <Icon name="chevronRight" size={IconSize.inline} color={Maple.navy} />
        </Tap>
      </View>
      <View style={s.weekWrap}>
        <Tap
          style={s.weekBtn}
          onPress={() => setOpen((o) => !o)}
          label={`Week ${week}. Change week`}>
          <Text style={[TypeScale.meta, s.weekText]}>{`Week ${week}`}</Text>
          <Icon name="chevronDown" size={IconSize.inline} color={Maple.blue} />
        </Tap>
        {open ? (
          <View style={s.weekMenu}>
            <ScrollView style={s.weekScroll}>
              {Array.from({ length: d.weeks }, (_, i) => i + 1).map((w) => (
                <Tap
                  key={w}
                  style={[s.weekRow, w === week && s.weekRowOn]}
                  onPress={() => pick(w)}
                  label={`Week ${w}`}>
                  <Tinted role="meta" color={w === week ? Maple.blue : Maple.body}>
                    {`Week ${w}`}
                  </Tinted>
                </Tap>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** This week's earnings from the teacher's ledger, with interactive Mon–Sun bars and totals. */
export function WeekEarnings({ d }: { d: TeacherDashboard }) {
  const go = useTeacherGo();
  const e = d.earnings;
  const shares = scaleBars(e.days.map((x) => x.amount));
  const best = e.days.reduce((a, b) => (b.amount > a.amount ? b : a), e.days[0] ?? { day: 'Mon', amount: 0 }).day;
  const [picked, setPicked] = useState(best);

  return (
    <Panel style={s.cardFill}>
      <CardHead title="This Week’s Earnings" icon="wallet" iconColor={Maple.successText} linkLabel="View Earnings" onLink={() => go('/teach/earnings')} />
      <View style={s.totalRow}>
        <Text style={[TypeScale.sectionTitle, s.kpiFigure]}>{ugx(e.week, e.currency)}</Text>
        {e.changePct !== null ? (
          <StatusPill
            label={`${e.changePct >= 0 ? '↑' : '↓'} ${Math.abs(e.changePct)}% from last week`}
            tone={e.changePct >= 0 ? 'green' : 'amber'}
          />
        ) : null}
      </View>
      <View style={s.chart} accessibilityRole="summary" accessibilityLabel="Earnings for each day this week">
        {e.days.map((day, i) => {
          const on = day.day === picked;
          return (
            <Tap
              key={day.day}
              style={s.barCol}
              onPress={() => setPicked(day.day)}
              label={`${day.day}: ${ugx(day.amount, e.currency)}`}>
              <Tinted role="meta" color={on ? Maple.navy : Maple.secondary} lines={1}>
                {compactAmount(day.amount)}
              </Tinted>
              <View style={[s.bar, { height: Math.max(3, shares[i] * BAR_MAX) }, on && s.barOn, day.amount === 0 && s.barEmpty]} />
              <Type role="meta">{day.day}</Type>
            </Tap>
          );
        })}
      </View>
      <View style={s.totals}>
        <Tap style={s.totalBox} hoverStyle={s.rowHover} onPress={() => go('/teach/earnings')} label={`${ugx(e.month, e.currency)} this month`}>
          <IconDisc icon="calendar" color={Maple.blue} soft={Maple.blueSoft} size={36} />
          <View style={s.fill}>
            <Type role="label" lines={1}>
              {ugx(e.month, e.currency)}
            </Type>
            <Type role="meta">This Month</Type>
          </View>
        </Tap>
        <Tap style={s.totalBox} hoverStyle={s.rowHover} onPress={() => go('/teach/earnings')} label={`${ugx(e.allTime, e.currency)} all-time earnings`}>
          <IconDisc icon="wallet" color={Maple.successText} soft={Maple.successSoft} size={36} />
          <View style={s.fill}>
            <Type role="label" lines={1}>
              {ugx(e.allTime, e.currency)}
            </Type>
            <Type role="meta">All Time</Type>
          </View>
        </Tap>
      </View>
    </Panel>
  );
}

/** Today's schedule as a horizontal row of compact cards matching learner card density. */
export function TodaySchedule({ d }: { d: TeacherDashboard }) {
  const go = useTeacherGo();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <Panel style={s.scheduleCard}>
      <CardHead title="Today’s Schedule" icon="calendar" linkLabel="Full Schedule" onLink={() => go('/teach/calendar')} />
      {d.schedule.length === 0 ? (
        <Type role="bodySecondary">No classes or tutoring sessions scheduled on {dayLabel(d.date)}.</Type>
      ) : (
        <View style={s.slotsWrap}>
          <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.slots}>
            {d.schedule.map((slot) => (
              <Tap
                key={slot.id}
                style={[s.slot, slot.now && s.slotNow]}
                hoverStyle={s.rowHover}
                onPress={() => go(slot.go)}
                label={`${slot.time}, ${slot.title}, ${slot.live ?? slot.kind}`}>
                <View style={s.slotTop}>
                  <IconDisc icon={slot.icon} color={slot.color} soft={slot.soft} size={28} />
                  <View style={s.fill}>
                    <Type role="meta" lines={1}>
                      {slot.time}
                    </Type>
                    <Type role="label" lines={2}>
                      {slot.title}
                    </Type>
                  </View>
                </View>
                <View style={s.slotFooter}>
                  {slot.live ? (
                    <StatusPill label={slot.live} tone={slot.now ? 'green' : 'blue'} icon="live" />
                  ) : (
                    <Type role="meta" lines={1}>
                      {slot.kind}
                    </Type>
                  )}
                </View>
              </Tap>
            ))}
          </ScrollView>
          {d.schedule.length > 3 ? (
            <Tap
              style={s.slotArrow}
              onPress={() => scroller.current?.scrollToEnd({ animated: !prefersReducedMotion() })}
              label="Show later sessions">
              <Icon name="chevronRight" size={IconSize.inline} color={Maple.blue} />
            </Tap>
          ) : null}
        </View>
      )}
    </Panel>
  );
}

/** Quick actions card matching the learner side's QuickLinks sizing and typography. */
export function QuickActions({ d }: { d: TeacherDashboard }) {
  const go = useTeacherGo();
  return (
    <Panel style={s.quickCard}>
      <CardHead title="Quick Actions" icon="bolt" iconColor={Maple.warning} />
      <View style={s.quickGrid}>
        {d.quick.map((q) => (
          <Tap key={q.label} style={s.quickTile} hoverStyle={s.rowHover} onPress={() => go(q.go)} label={q.label}>
            <IconDisc icon={q.icon} color={q.color} soft={q.soft} size={40} />
            <Type role="meta" style={s.quickLabel} lines={2}>
              {q.label}
            </Type>
          </Tap>
        ))}
      </View>
    </Panel>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  cardFill: { flex: 1, minWidth: 300 },
  scheduleCard: { flex: 2, minWidth: 320 },
  quickCard: { flex: 1, minWidth: 260 },
  controls: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs, zIndex: 5 },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  stepBtn: { padding: Space.xxs, borderRadius: Radii.control },
  weekWrap: { position: 'relative' },
  weekBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  weekMenu: {
    position: 'absolute',
    top: 44,
    right: 0,
    width: 124,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
    zIndex: 10,
  },
  weekScroll: { maxHeight: 220 },
  weekRow: { paddingHorizontal: Space.sm, paddingVertical: Space.xs },
  weekRowOn: { backgroundColor: Maple.blueSoft },
  totalRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  chart: {
    height: 108,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Space.xs,
    paddingTop: Space.xs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.subtle,
  },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: Space.xxs, paddingBottom: Space.xs },
  bar: { width: '76%', borderTopLeftRadius: Radii.control, borderTopRightRadius: Radii.control, backgroundColor: Maple.blueLine },
  barOn: { backgroundColor: Maple.blue },
  barEmpty: { backgroundColor: Maple.blueSelected },
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  totalBox: {
    flex: 1,
    minWidth: 140,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.subtle,
  },
  rowHover: { backgroundColor: Maple.blueSoft },
  slotsWrap: { position: 'relative' },
  slots: { gap: Space.sm, paddingRight: Space.xxl },
  slot: {
    width: 184,
    justifyContent: 'space-between',
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.subtle,
  },
  slotNow: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  slotTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  slotFooter: { alignItems: 'flex-start' },
  slotArrow: {
    position: 'absolute',
    right: 0,
    top: '35%',
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.pill,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  quickTile: {
    flex: 1,
    minWidth: 112,
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.subtle,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  quickLabel: { textAlign: 'center' },
  dateText: { color: Maple.navy, fontWeight: '600', fontVariant: ['tabular-nums'] },
  weekText: { color: Maple.blue, fontWeight: '600' },
  kpiFigure: { color: Maple.navy, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
});
