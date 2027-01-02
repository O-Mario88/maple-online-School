import { StyleSheet, Switch as NativeSwitch, type SwitchProps } from 'react-native';

/** The platform's switch, lined up with its row. React Native pins the iPhone's to the top of the row it is in. */
export function Switch({ style, ...rest }: SwitchProps) {
  return <NativeSwitch {...rest} style={[styles.inRow, style]} />;
}

const styles = StyleSheet.create({ inRow: { alignSelf: 'auto' } });
