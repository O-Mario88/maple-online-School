import { StyleSheet, View } from 'react-native';

import { Type } from '@/components/ui';
import { Switch } from '@/components/ui/switch';
import { Maple, Space } from '@/constants/maple';

/** Controlled switch row on the learner type scale. */
export function SwitchRow({
  label,
  detail,
  value,
  onValueChange,
}: {
  label: string;
  detail: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <View style={s.switchRow}>
      <View style={s.fill}>
        <Type role="label">{label}</Type>
        <Type role="meta">{detail}</Type>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: Maple.borderStrong, true: Maple.blue }}
        thumbColor={Maple.white}
        accessibilityLabel={label}
      />
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
});
