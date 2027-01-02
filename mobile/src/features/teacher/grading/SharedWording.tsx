/** The wording this work shares with classmates', for a teacher who asked for it. It judges nobody and changes no mark. */
import { StyleSheet, View } from 'react-native';

import { LinkButton } from '@/features/learner/activity/parts';
import { Badge, Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';

import type { SharedWords } from './grading-data';

export function SharedWording({ found, onOpen }: { found: SharedWords; onOpen: (submissionId: number) => void }) {
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Type role="label">Originality Check</Type>
        {found.compared && found.matches.length === 0 ? <Badge label="Nothing shared" tone="good" /> : null}
      </View>
      {found.compared ? null : <Type role="meta">Too little was typed to compare. Photos and files aren’t read.</Type>}
      {found.matches.map((m) => (
        <View key={m.submissionId} style={styles.match}>
          <Type role="body">{`${m.percent}% of these words are also in ${m.studentName}’s work.`}</Type>
          {m.passages.map((p) => (
            <View key={p} style={styles.passage}>
              <Type role="meta">{p}</Type>
            </View>
          ))}
          <LinkButton label={`Open ${m.studentName}’s work`} onPress={() => onOpen(m.submissionId)} />
        </View>
      ))}
      {found.matches.length > 0 ? <Type role="meta">They may have worked together or used the same book, so ask before you decide. No mark changes, and only you see this.</Type> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Space.sm, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  match: { gap: Space.xs, alignItems: 'flex-start' },
  passage: { alignSelf: 'stretch', paddingLeft: Space.sm, borderLeftWidth: 3, borderLeftColor: Maple.borderStrong },
});
