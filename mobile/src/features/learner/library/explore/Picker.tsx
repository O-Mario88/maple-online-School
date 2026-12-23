/**
 * A select on the library's toolbar: a white button reading the current choice, opening the shared menu
 * (features/command/users-growth/PickMenu) with the chosen option ticked.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, Maple, TypeScale } from '@/constants/maple';
import { PickMenu } from '@/features/command/users-growth/PickMenu';

export interface PickOption {
  key: string;
  label: string;
}

interface PickerProps {
  /** What is chosen, for screen readers: "Subject". */
  label: string;
  value: string;
  options: readonly PickOption[];
  onChange: (key: string) => void;
  /** Take the row's spare width (phones) instead of fitting its words. */
  fill?: boolean;
}

export function Picker({ label, value, options, onChange, fill = false }: PickerProps) {
  const current = options.find((o) => o.key === value)?.label ?? label;
  return (
    <View style={fill ? styles.fill : undefined}>
      <PickMenu label={`${label}: ${current}`} picks={options} chosen={value} onPick={onChange}>
        <View style={styles.button}>
          <Text style={styles.text} numberOfLines={1}>
            {current}
          </Text>
          <Icon name="chevronDown" size={14} color={Maple.navy} />
        </View>
      </PickMenu>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, flexBasis: 140 },
  button: { height: ControlHeight.touch, minWidth: 128, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  text: { ...TypeScale.label, flexShrink: 1, fontWeight: '600', color: Maple.navy },
});
