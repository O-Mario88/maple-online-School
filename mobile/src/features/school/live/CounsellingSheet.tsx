import { StyleSheet, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Choice, Choices, FormLabel, FormMessage, OutlineButton } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { dueLine, summaryLine } from '@/lib/school/counselling';
import { useCounselSummary, useCounsellors } from '@/lib/school/counselling-queries';

interface Props {
  visible: boolean;
  onClose: () => void;
  school: number;
}

/**
 * Academics › Guidance & Counselling (docs/curriculum-ncdc.md section 14, N8c): for the headteacher, deputy and
 * director of studies, how many sessions were held this term and which follow-ups are due, by counsellor and day only,
 * and who counsels: staff with the counselor role, and the teachers the school names. What was said, and with whom,
 * stays with each counsellor; a concern for a learner's safety goes through Safeguarding & Support.
 */
export function CounsellingSheet({ visible, onClose, school }: Props) {
  const summary = useCounselSummary(school, visible);
  const change = useCounsellors(school);
  const s = summary.data;

  return (
    <FormSheet visible={visible} title="Guidance & Counselling" onClose={onClose}>
      <Text style={styles.note}>
        Counsellors keep a private record of each session. You see how many were held and when follow-ups are due, never what was said or with whom.
      </Text>
      <FormMessage text={summary.error?.message ?? change.error?.message} />
      {s ? (
        <>
          <FormLabel>This term</FormLabel>
          <Text style={styles.body}>{summaryLine(s)}</Text>
          <FormLabel>Follow-ups due this week</FormLabel>
          {s.follow_ups.length === 0 ? <Text style={styles.body}>None due.</Text> : null}
          {s.follow_ups.map((f) => (
            <Text key={`${f.counsellor}-${f.due_on}`} style={[styles.body, f.overdue && styles.late]}>
              {dueLine(f)}
            </Text>
          ))}
          <FormLabel>Who counsels</FormLabel>
          {s.counsellors.length === 0 ? <Text style={styles.body}>No one yet. Give a member of staff the counselor role, or name a teacher below.</Text> : null}
          {s.counsellors.map((c) => (
            <View key={c.id} style={styles.row}>
              <Text style={[styles.body, styles.flexOne]}>{`${c.name} · ${c.by_role ? 'Counsellor' : 'Named by the school'}`}</Text>
              {c.by_role ? null : (
                <OutlineButton label="Remove" accessibilityLabel={`Stop ${c.name} counselling; their record stays theirs`} onPress={() => change.submit({ user: c.id, name: false })} />
              )}
            </View>
          ))}
          {s.nameable.length > 0 ? (
            <>
              <FormLabel>Name a teacher to counsel</FormLabel>
              <Choices>
                {s.nameable.map((t) => (
                  <Choice key={t.id} label={t.name} on={false} onPress={() => change.submit({ user: t.id, name: true })} />
                ))}
              </Choices>
            </>
          ) : null}
        </>
      ) : null}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  note: { color: Maple.muted, fontSize: 13, lineHeight: 19 },
  body: { color: Maple.body, fontSize: 14, lineHeight: 20 },
  late: { color: Maple.errorText, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flexOne: { flex: 1 },
});
