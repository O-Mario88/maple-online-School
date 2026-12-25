import { type StyleProp, StyleSheet, Text, type TextStyle } from 'react-native';

import { Maple } from '@/constants/maple';

import { boldParts } from './marked';

/** The teacher's words, their formulas and units in bold. */
export function Words({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={style}>
      {boldParts(text).map((p, i) => (
        <Text key={i} style={p.bold && styles.bold}>
          {p.text}
        </Text>
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({ bold: { fontWeight: '700', color: Maple.navy } });
