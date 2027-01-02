import { type Href, router } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';

export interface Crumb {
  readonly label: string;
  readonly href?: Href;
  /** The page itself, set in bold where the trail runs three deep. */
  readonly here?: boolean;
}

/** Where the page sits: "Assignments / Mathematics". The last one is where the learner is. */
export function Crumbs({ items }: { items: readonly Crumb[] }) {
  return (
    <View style={styles.row}>
      {items
        .filter((c) => c.label)
        .map((c, i) => (
          <Fragment key={c.label}>
            {i > 0 ? <Text aria-hidden style={styles.text}>/</Text> : null}
            {c.href ? (
              <Pressable onPress={() => c.href && router.push(c.href)} accessibilityRole="link" hitSlop={8}>
                <Text style={styles.text}>{c.label}</Text>
              </Pressable>
            ) : (
              <Text style={[styles.text, c.here && styles.here]}>{c.label}</Text>
            )}
          </Fragment>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  text: { ...TypeScale.bodySecondary, color: Maple.body },
  here: { fontWeight: '700', color: Maple.navy },
});
