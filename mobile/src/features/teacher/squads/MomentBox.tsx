/** A day and a time in a form: its box says "Thu, 31 Dec · 4:00 PM", and opens the month and the time under itself. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { MonthDays } from '@/features/school/kit/DayBox';
import { SelectBox } from '@/features/teacher/marking/marking-parts';

import { type Moment, momentLabel, timesOf } from './squad-sessions';

interface MomentBoxProps {
  readonly label: string;
  readonly value: Moment;
  readonly onChange: (to: Moment) => void;
  /** The first day that can be chosen, YYYY-MM-DD. */
  readonly min: string;
  /** Names the year too, for a time that may be in the next one. */
  readonly year?: boolean;
}

export function MomentBox({ label, value, onChange, min, year = false }: MomentBoxProps) {
  const [open, setOpen] = useState(false);
  const words = year ? momentLabel(value).replace(' · ', ` ${value.day.slice(0, 4)} · `) : momentLabel(value);
  return (
    <View style={ui.stackTight}>
      <Text style={ui.label}>{label}</Text>
      <Tap onPress={() => setOpen((o) => !o)} label={`${label}: ${words}`} expanded={open} style={styles.box}>
        <Icon name="calendar" size={18} color={Maple.navy} />
        <Text style={[ui.text, styles.value]} numberOfLines={1}>
          {words}
        </Text>
      </Tap>
      {open ? (
        <>
          <MonthDays value={value.day} min={min} onChange={(day) => onChange({ ...value, day })} />
          <SelectBox label={`${label}, time`} value={value.time} options={timesOf(value.time)} onChange={(time) => onChange({ ...value, time })} icon="clock" />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.touch, paddingHorizontal: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  value: { flex: 1, color: Maple.navy },
});
