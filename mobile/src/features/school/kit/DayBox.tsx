/** A day in a form: its box says "Thu 31 Dec 2026", and opens the month under itself to choose another. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { monthGrid, shiftMonth } from '@/features/learner/careers/events';
import { MONTH_SHORT } from '@/lib/format/dates';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** "Thu 31 Dec 2026" from 2026-12-31. */
export function longDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = WEEKDAYS[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7];
  return `${weekday} ${d} ${MONTH_SHORT[m - 1]} ${y}`;
}

interface DayBoxProps {
  readonly label: string;
  /** YYYY-MM-DD */
  readonly value: string;
  readonly onChange: (day: string) => void;
  /** The first and last days that can be chosen. */
  readonly min?: string;
  readonly max?: string;
  /** Sits beside a text box, whose label is closer to it. */
  readonly snug?: boolean;
}

/** The month a day is chosen from. */
export function MonthDays({ value, onChange, min = '', max = '9999' }: Omit<DayBoxProps, 'label'>) {
  const [shown, setShown] = useState({ year: Number(value.slice(0, 4)), month: Number(value.slice(5, 7)) });
  const turn = (by: number) => setShown((s) => shiftMonth(s.year, s.month, by));
  return (
    <View style={styles.month}>
      <View style={styles.head}>
        <Tap onPress={() => turn(-1)} label="The month before" style={styles.turn}>
          <Icon name="chevronLeft" size={18} color={Maple.navy} />
        </Tap>
        <Text style={styles.title}>{`${MONTH_SHORT[shown.month - 1]} ${shown.year}`}</Text>
        <Tap onPress={() => turn(1)} label="The month after" style={styles.turn}>
          <Icon name="chevronRight" size={18} color={Maple.navy} />
        </Tap>
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={[styles.day, styles.weekday]}>
            {d}
          </Text>
        ))}
      </View>
      {monthGrid(shown.year, shown.month).map((week) => (
        <View key={week[0].iso} style={styles.week}>
          {week.map((d) => {
            const on = d.iso === value;
            const off = d.iso < min || d.iso > max;
            return (
              <Tap key={d.iso} onPress={() => onChange(d.iso)} label={longDay(d.iso)} selected={on} disabled={off} style={[styles.day, on && styles.on]}>
                <Text style={[styles.number, !d.inMonth && styles.other, off && styles.off, on && styles.numberOn]}>{d.day}</Text>
              </Tap>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function DayBox({ label, value, onChange, min, max, snug = false }: DayBoxProps) {
  const [open, setOpen] = useState(false);
  const choose = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };
  return (
    <View style={[styles.field, snug && styles.snug]}>
      <Text style={ui.label}>{label}</Text>
      <Tap onPress={() => setOpen((o) => !o)} label={`${label}: ${longDay(value)}`} expanded={open} style={styles.box}>
        <Icon name="calendar" size={18} color={Maple.navy} />
        <Text style={styles.value}>{longDay(value)}</Text>
      </Tap>
      {open ? <MonthDays value={value} onChange={choose} min={min} max={max} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: Space.xs },
  snug: { gap: Space.xxs },
  box: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.touch, paddingHorizontal: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  value: { ...TypeScale.body, color: Maple.navy },
  month: { padding: Space.xs, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...TypeScale.body, fontWeight: '600', color: Maple.navy },
  turn: { width: ControlHeight.touch, height: 40, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  day: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control },
  weekday: { minHeight: 0, paddingVertical: Space.xxs, textAlign: 'center', ...TypeScale.meta, color: Maple.body },
  number: { ...TypeScale.bodySecondary, color: Maple.navy },
  other: { color: Maple.body },
  off: { color: Maple.disabledText },
  on: { backgroundColor: Maple.blue },
  numberOn: { color: Maple.white, fontWeight: '600' },
});
