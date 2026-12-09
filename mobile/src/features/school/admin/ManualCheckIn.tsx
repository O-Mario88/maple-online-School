import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Btn } from '@/features/portal/PortalParts';
import { BODY, LINE, MUTED, NAVY, SOFT, WHITE } from '@/features/portal/tokens';
import { Search } from '@/features/school/kit/AdminKit';

export interface ManualPerson {
  id: number;
  name: string;
  detail: string;
}

/**
 * Manual Check-in in real builds: find the learner or teacher by name, say why they had no badge, and check them in.
 * The design names the action but draws no panel; this one is built from the admin kit.
 */
export function ManualCheckIn({
  query,
  onQuery,
  people,
  searching,
  onCheckIn,
  onClose,
}: {
  query: string;
  onQuery: (q: string) => void;
  people: readonly ManualPerson[];
  searching: boolean;
  onCheckIn: (person: ManualPerson, reason: string) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<ManualPerson | null>(null);
  const [reason, setReason] = useState('');
  const ready = picked !== null && reason.trim().length >= 3;
  const hint = query.trim().length < 2 ? 'Type two letters or more of their name.' : searching ? 'Searching…' : people.length === 0 ? 'No learner or teacher by that name.' : null;
  return (
    <View style={styles.panel} accessibilityLabel="Manual check-in">
      <Text style={styles.title}>Manual Check-in</Text>
      <Search placeholder="Search a learner or teacher" value={query} onChange={(q) => { onQuery(q); setPicked(null); }} />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {people.map((p) => {
        const on = picked?.id === p.id;
        return (
          <Pressable key={p.id} style={[styles.row, on && styles.rowOn]} onPress={() => setPicked(p)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${p.name}, ${p.detail}`}>
            <Text style={styles.name}>{p.name}</Text>
            <Text style={styles.detail}>{p.detail}</Text>
          </Pressable>
        );
      })}
      <TextInput
        style={styles.reason}
        value={reason}
        onChangeText={setReason}
        placeholder="Why no badge? It goes in the record."
        placeholderTextColor={MUTED}
        accessibilityLabel="Reason for the manual check-in"
        maxLength={300}
      />
      <View style={styles.btns}>
        <Btn label="Cancel" kind="outline" onPress={onClose} height={44} style={styles.flex} />
        <Btn label="Check in" icon="check" onPress={() => picked && ready && onCheckIn(picked, reason.trim())} disabled={!ready} height={44} style={styles.flex} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  panel: { gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE },
  title: { fontSize: 15, fontWeight: '800', color: NAVY },
  hint: { fontSize: 12.5, color: BODY },
  row: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: LINE },
  rowOn: { borderColor: NAVY, backgroundColor: SOFT },
  name: { fontSize: 14, fontWeight: '700', color: NAVY },
  detail: { fontSize: 12, color: BODY },
  reason: { height: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: LINE, fontSize: 14, color: NAVY, backgroundColor: WHITE },
  btns: { flexDirection: 'row', gap: 10 },
});
