import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Maple, TypeScale } from '@/constants/maple';
import { FormLabel, FormMessage } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { DELIVERY_NOTE, deliveryLines, ratio, share, topicLine } from '@/lib/curriculum/delivery';
import { useClassDelivery } from '@/lib/curriculum/delivery-queries';
import { completionLine, learnerSupportLine, outcomeSupportLine } from '@/lib/curriculum/reports';

interface Props {
  visible: boolean;
  onClose: () => void;
  school: number;
  /** The class to read; 0 reads nothing. */
  classId: number;
}

const names = (people: readonly { name: string }[]) => people.map((p) => p.name).join(', ');

/**
 * Academics › Curriculum Delivery, one class (docs/curriculum-cbc.md, 7e): for the school's leaders, how the class's
 * curriculum is being delivered, each topic taught or not with its lessons, resources, scheme of work weeks and
 * outcomes assessed, and the next steps its teacher reads on Learners & Insights (7d). Leaders read; the class teacher
 * records the follow-ups.
 */
export function DeliverySheet({ visible, onClose, school, classId }: Props) {
  const detail = useClassDelivery(school, visible ? classId : 0);
  const d = detail.data;
  const row = d?.delivery;
  const many = new Set(d?.topics.map((t) => t.subject_name)).size > 1;

  return (
    <FormSheet visible={visible} title={row ? `${row.class.name} · Curriculum Delivery` : 'Curriculum Delivery'} onClose={onClose}>
      <Text style={styles.note}>{DELIVERY_NOTE}</Text>
      <FormMessage text={detail.error?.message} />
      {visible && detail.isPending ? <ActivityIndicator color={Maple.blue} accessibilityLabel="Loading this class’s delivery" /> : null}
      {d && row ? (
        <>
          <Text style={styles.body}>
            {[row.level_name, row.subject_name || 'Every subject on its level', row.teacher || 'No class teacher', `${row.learners} ${row.learners === 1 ? 'learner' : 'learners'}`].join(' · ')}
          </Text>
          <FormLabel>This term</FormLabel>
          {deliveryLines(row).map((l) => (
            <View key={l.label} style={styles.line}>
              <Text style={styles.label}>{l.label}</Text>
              <Text style={[styles.body, styles.value]}>{l.value}</Text>
            </View>
          ))}
          {d.subjects.length > 0 ? (
            <>
              <FormLabel>By subject</FormLabel>
              {d.subjects.map((s) => (
                <View key={s.subject.id} style={styles.item}>
                  <Text style={styles.name}>{s.subject.name}</Text>
                  <Text style={styles.body}>
                    {`Topics taught ${ratio(s.topics)} · Outcomes assessed ${ratio(s.outcomes)} · Assessed ${share(s.assessment)} · ${s.to_support} to support`}
                  </Text>
                </View>
              ))}
            </>
          ) : null}
          <FormLabel>Topics</FormLabel>
          {d.topics.length === 0 ? <Text style={styles.body}>No topics on this class’s curriculum yet.</Text> : null}
          {d.topics.map((t) => (
            <View key={t.id} style={styles.item}>
              <Text style={styles.name}>{many ? `${t.subject_name} · ${t.name}` : t.name}</Text>
              <Text style={[styles.body, !t.taught && styles.muted]}>{topicLine(t)}</Text>
            </View>
          ))}
          <FormLabel>Outcomes to support</FormLabel>
          {d.support.outcomes.length === 0 ? <Text style={styles.body}>No learner needs support on an outcome yet.</Text> : null}
          {d.support.outcomes.map((o) => (
            <View key={`${o.topic_id}-${o.outcome.id}`} style={styles.item}>
              <Text style={styles.name}>{`${o.topic_name}${o.outcome.code ? ` · ${o.outcome.code}` : ''}: ${o.outcome.description}`}</Text>
              <Text style={styles.body}>{outcomeSupportLine(o)}</Text>
              {o.further_practice.length > 0 ? <Text style={styles.muted}>{`Further practice recommended: ${names(o.further_practice)}`}</Text> : null}
              {o.developing.length > 0 ? <Text style={styles.muted}>{`Developing: ${names(o.developing)}`}</Text> : null}
              {o.practice_gap.length > 0 ? <Text style={styles.muted}>{`Practice shows a gap: ${names(o.practice_gap)}`}</Text> : null}
            </View>
          ))}
          <FormLabel>Learners to support</FormLabel>
          {d.support.to_support.length === 0 ? <Text style={styles.body}>None at the moment.</Text> : null}
          {d.support.to_support.map((l) => (
            <View key={l.learner.id} style={styles.item}>
              <Text style={styles.name}>{l.learner.name}</Text>
              <Text style={styles.body}>{learnerSupportLine(l)}</Text>
            </View>
          ))}
          <FormLabel>Activities not everyone has handed in</FormLabel>
          {d.support.activities.length === 0 ? <Text style={styles.body}>Everyone has handed in what was set.</Text> : null}
          {d.support.activities.map((a) => (
            <View key={a.id} style={styles.item}>
              <Text style={styles.name}>{a.title}</Text>
              <Text style={styles.body}>{completionLine(a)}</Text>
            </View>
          ))}
          <Text style={styles.note}>The class teacher records each follow-up from Learners & Insights.</Text>
        </>
      ) : null}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  note: { ...TypeScale.meta, color: Maple.muted },
  body: { ...TypeScale.bodySecondary, color: Maple.body },
  muted: { ...TypeScale.meta, color: Maple.muted },
  name: { ...TypeScale.button, color: Maple.navy },
  line: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, alignItems: 'flex-start' },
  label: { ...TypeScale.button, width: 190, color: Maple.navy },
  value: { flex: 1, minWidth: 160 },
  item: { gap: 2 },
});
