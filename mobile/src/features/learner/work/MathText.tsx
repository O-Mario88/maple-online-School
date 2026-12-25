/** A line of an assignment with its maths: letters slanted, figures raised and lowered. For words set by Maple or a teacher. */
import { Platform, StyleSheet, Text, type TextStyle } from 'react-native';

import { TypeScale } from '@/constants/maple';
import { isFraction, parseRuns, plainRuns, type Run } from '@/lib/solution-text';

const SERIF = Platform.select({ ios: 'Times New Roman', android: 'serif', default: 'Cambria Math, Cambria, STIX Two Text, Times New Roman, serif' });
/** A serif face looks smaller than Inter at the same size. */
const SERIF_SIZE = 1.1;
/** Letters are slanted in maths and everything else stands upright. */
const LETTERS = /([A-Za-zα-ωΑ-Ω]+)/;

function MathRun({ run, size }: { run: Run; size: number }) {
  if (isFraction(run)) return <Text>{plainRuns([run])}</Text>;
  const text = run.sup || run.sub ? plainRuns([run]) : run.text;
  const style: TextStyle[] = [...(run.bold ? [styles.bold] : []), ...(run.italic ? [styles.italic] : []), ...(run.underline ? [styles.underline] : [])];
  if (!run.math) return <Text style={style}>{text}</Text>;
  return (
    <Text style={[styles.math, { fontSize: size * SERIF_SIZE }, ...style]}>
      {/* A short piece of maths stays on one line. */}
      {text.replace(/ /g, '\u00A0').split(LETTERS).map((piece, i) => (
        <Text key={i} style={i % 2 === 1 ? styles.italic : undefined}>
          {piece}
        </Text>
      ))}
    </Text>
  );
}

export function MathText({ text, style, lead }: { text: string; style?: TextStyle; lead?: string }) {
  return (
    <Text style={style}>
      {lead ? <Text style={styles.bold}>{`${lead} `}</Text> : null}
      {parseRuns(text).map((run, i) => (
        <MathRun key={i} run={run} size={style?.fontSize ?? TypeScale.body.fontSize} />
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  underline: { textDecorationLine: 'underline' },
  math: { fontFamily: SERIF },
});
