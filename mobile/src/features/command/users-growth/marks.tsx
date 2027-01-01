/** The small marks the directory and the account panel share: initials, status and role. */
import { StyleSheet, Text, View } from 'react-native';

import { Growth, Maple } from '@/constants/maple';
import { initialsOf } from '@/features/command/kit/CommandFrame';

import { type Status, STATUS_NAMES } from './usersGrowth';

export function InitialsDot({ id, name, size, phone }: { id: number; name: string; size: number; phone?: boolean }) {
  const tints = phone ? Growth.avatarsPhone : Growth.avatars;
  return (
    <View style={[s.initials, { width: size, height: size, borderRadius: size / 2, backgroundColor: tints[id % tints.length] }]} accessible={false}>
      <Text aria-hidden style={[s.initialsText, { fontSize: size * 0.38, lineHeight: size * 0.5 }]}>{initialsOf(name)}</Text>
    </View>
  );
}

const LOOKS: Readonly<Record<Status, { ground: string; ink: string }>> = {
  active: { ground: Growth.mint, ink: Growth.mintText },
  pending: { ground: Growth.amberTint, ink: Growth.amberText },
  flagged: { ground: Growth.amberTint, ink: Growth.amberText },
  suspended: { ground: Maple.errorSoft, ink: Maple.errorText },
  deactivated: { ground: Growth.chip, ink: Maple.secondary },
};

export function StatusChip({ status, dot }: { status: Status; dot?: boolean }) {
  const look = LOOKS[status];
  return (
    <View style={[s.chip, { backgroundColor: look.ground }]}>
      {dot ? <View style={[s.dot, { backgroundColor: look.ink }]} /> : null}
      <Text style={[s.chipText, !dot && s.chipStrong, { color: look.ink }]}>{STATUS_NAMES[status]}</Text>
    </View>
  );
}

export const personName = (r: { name: string; ref: string }) => r.name || r.ref;

const s = StyleSheet.create({
  initials: { alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontWeight: '600', color: Maple.blue },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 22, paddingHorizontal: 8, borderRadius: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { fontSize: 12.5, lineHeight: 17, fontWeight: '500' },
  chipStrong: { fontWeight: '600' },
});
