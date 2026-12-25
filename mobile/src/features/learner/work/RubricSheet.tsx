import { StyleSheet, Text, View } from 'react-native';

import { Sheet } from '@/components/ui/Sheet';
import { Space } from '@/constants/maple';
import type { components } from '@/lib/api/schema';
import { RACE } from '@/lib/cbc';

import { card } from './work-style';

type Line = components['schemas']['WorkRubricLine'];

const RACE_LINES = RACE.map((r) => ({ key: r.key, name: r.label, text: `${r.hint}.` }));

const lineOf = (l: Line) => ({ key: l.key, name: l.name, text: [l.description, `Up to ${l.max_marks} ${l.max_marks === 1 ? 'mark' : 'marks'}.`].filter(Boolean).join(' ') });

/** What a teacher looks for, criterion by criterion: the rubric they wrote, or RACE where they wrote none. */
export function RubricSheet({ visible, title, rubric, onClose }: { visible: boolean; title: string; rubric: readonly Line[]; onClose: () => void }) {
  const lines = rubric.length > 0 ? rubric.map(lineOf) : RACE_LINES;
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <Text style={card.text}>Your teacher marks each of these. Check your work against them before you submit.</Text>
      {lines.map((l) => (
        <View key={l.key} style={[card.line, styles.row]}>
          <Text style={card.name}>{l.name}</Text>
          <Text style={card.text}>{l.text}</Text>
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({ row: { gap: Space.xxs, paddingVertical: Space.sm } });
