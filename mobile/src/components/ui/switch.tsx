import { StyleSheet, Switch as NativeSwitch, type SwitchProps } from 'react-native';

import { Maple } from '@/constants/maple';

/** A browser draws the knob of a switch that is on in green unless it is given this; phones have no such prop. */
const KNOB = { activeThumbColor: Maple.white } as object;

/**
 * The platform's switch, lined up with its row, with a white knob on or off. React Native pins the iPhone's to the top
 * of the row it is in.
 */
export function Switch({ style, ...rest }: SwitchProps) {
  return <NativeSwitch {...KNOB} thumbColor={Maple.white} {...rest} style={[styles.inRow, style]} />;
}

const styles = StyleSheet.create({ inRow: { alignSelf: 'auto' } });
