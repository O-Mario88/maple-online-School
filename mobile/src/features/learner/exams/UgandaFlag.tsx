/** Uganda's flag, drawn small beside a choice of country (School Connect mockups 01 and 06). */
import { StyleSheet, View } from 'react-native';

import { Maple, Radii } from '@/constants/maple';
import { FlagPalette } from '@/constants/flag-palette';

const STRIPES = [FlagPalette.flagUgBlack, FlagPalette.flagUgYellow, FlagPalette.flagUgRed, FlagPalette.flagUgBlack, FlagPalette.flagUgYellow, FlagPalette.flagUgRed];

export function UgandaFlag() {
  return (
    <View style={s.flag} accessible accessibilityLabel="Uganda flag">
      {STRIPES.map((c, i) => (
        <View key={i} style={[s.stripe, { backgroundColor: c }]} />
      ))}
      <View style={s.disc} />
    </View>
  );
}

const s = StyleSheet.create({
  flag: { width: 32, height: 22, borderRadius: Radii.control / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  stripe: { alignSelf: 'stretch', flex: 1 },
  disc: { position: 'absolute', width: 10, height: 10, borderRadius: Radii.pill, backgroundColor: Maple.white },
});
