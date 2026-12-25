/** A labelled drop-down of the exam pages: the box shows the choice, a press opens the list. */
import { type ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { L } from '@/features/learner/frame/LightFrame';

interface ChoiceProps<T extends string | number> {
  label: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  /** Drawn before the choice, such as a flag or an icon. */
  lead?: ReactNode;
  /** What the box says before anything is chosen. */
  none?: string;
  /** A smaller box, for a row of filters. */
  small?: boolean;
  phone?: boolean;
}

export function Choice<T extends string | number>({ label, value, options, onChange, lead, none = 'None open', small, phone }: ChoiceProps<T>) {
  const [open, setOpen] = useState(false);
  const shown = options.find((o) => o.value === value)?.label ?? none;
  return (
    <View style={phone ? undefined : s.field}>
      <Text style={s.label}>{label}</Text>
      <Tap label={`${label}: ${shown}`} onPress={() => setOpen(true)} style={s.box} hoverStyle={s.hover} disabled={options.length === 0}>
        <View style={s.value}>
          {lead}
          <Text style={[s.text, small && s.textSmall]} numberOfLines={1}>
            {shown}
          </Text>
        </View>
        <Icon name="chevronDown" size={20} color={L.ink} />
      </Tap>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        {options.map((o) => (
          <Tap
            key={String(o.value)}
            role="radio"
            checked={o.value === value}
            label={o.label}
            style={[s.option, o.value === value && s.optionOn]}
            hoverStyle={s.hover}
            onPress={() => {
              setOpen(false);
              onChange(o.value);
            }}>
            <Text style={s.optionText}>{o.label}</Text>
            {o.value === value ? <Icon name="check" size={18} color={Maple.blue} /> : null}
          </Tap>
        ))}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  field: { flex: 1, minWidth: 0 },
  label: { ...TypeScale.label, color: L.body, marginBottom: Space.xs },
  box: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, paddingHorizontal: Space.md, backgroundColor: L.white },
  hover: { backgroundColor: Maple.blueSoft },
  value: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flex: 1, minWidth: 0 },
  text: { ...TypeScale.lead, color: L.navy, flexShrink: 1 },
  textSmall: { ...TypeScale.body },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Space.md, borderRadius: Radii.control },
  optionOn: { backgroundColor: Maple.blueSelected },
  optionText: { ...TypeScale.body, color: L.navy },
});
