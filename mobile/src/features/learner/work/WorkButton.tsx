import { ActivityIndicator, Pressable, Text } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { card } from './work-style';

interface WorkButtonProps {
  readonly label: string;
  readonly icon?: IconName;
  readonly onPress: () => void;
  /** main is Maple Blue, quiet is outlined; small is the compact outlined button in a row. */
  readonly look?: 'main' | 'quiet' | 'small' | 'smallMain';
  readonly disabled?: boolean;
  readonly busy?: boolean;
  /** Said by a screen reader when the label alone doesn't say what it acts on. */
  readonly says?: string;
}

export function WorkButton({ label, icon, onPress, look = 'main', disabled = false, busy = false, says }: WorkButtonProps) {
  const off = disabled || busy;
  const small = look === 'small' || look === 'smallMain';
  const filled = look === 'main' || look === 'smallMain';
  const color = off && filled ? Maple.secondary : filled ? Maple.white : Maple.navy;
  return (
    <Pressable
      style={small ? [card.small, filled && card.smallOn] : [card.big, !filled && card.bigQuiet, off && filled && card.bigOff]}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={says ?? label}
      accessibilityState={{ disabled: off, busy }}
      hitSlop={small ? 6 : 0}>
      {busy ? <ActivityIndicator size="small" color={color} /> : icon ? <Icon name={icon} size={small ? 15 : 18} color={color} /> : null}
      <Text style={small ? [card.smallText, filled && card.smallTextOn] : [card.bigText, !filled && card.bigTextQuiet, off && filled && card.bigTextOff]}>{label}</Text>
    </Pressable>
  );
}
