import { StyleSheet, View } from 'react-native';

import { Type } from '@/components/ui';
import { Maple, Radii, Space } from '@/constants/maple';

import { formatShortDate, outcomeLevelLabel, type LearnerGap } from './learners-data';

/** The learner's gaps in the class's topics: what their own page says of each, and the outcomes to revisit with the work. */
export function LearnerGaps({ gaps, name }: { readonly gaps: readonly LearnerGap[]; readonly name: string }) {
  if (gaps.length === 0) return <Type role="meta">No gap has shown in {name}&apos;s marked work.</Type>;
  return (
    <View style={styles.list}>
      {gaps.map((g) => (
        <View key={g.topicId} style={styles.gap}>
          <Type role="label">{g.topic}</Type>
          {g.summary ? <Type role="meta">{g.summary}</Type> : null}
          {g.outcomes.map((o) => (
            <View key={o.outcome} style={styles.outcome}>
              <Type role="bodySecondary">{o.outcome}</Type>
              <Type role="meta">
                {outcomeLevelLabel(o.level)} in {o.work}, {formatShortDate(o.at)}
              </Type>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Space.sm },
  gap: { gap: Space.xs, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  outcome: { paddingLeft: Space.sm, borderLeftWidth: 2, borderLeftColor: Maple.warning },
});
