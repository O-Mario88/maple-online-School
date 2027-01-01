import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { Overlay } from '@/constants/palette';
import { Btn } from '@/features/portal/PortalParts';
import type { MessageContact } from '@/features/portal/portalTypes';
import { BODY, LINE, NAVY, SELECT, WHITE } from '@/features/portal/tokens';

export interface ContactGroup {
  title: string;
  people: readonly MessageContact[];
}

/** The people a parent can write to, under each child: "Liam’s teachers at Acceptance High School". */
export function contactGroups(contacts: readonly MessageContact[]): readonly ContactGroup[] {
  const groups = new Map<string, MessageContact[]>();
  for (const c of contacts) {
    const title = `${c.child.split(' ')[0]}’s teachers at ${c.school}`;
    groups.set(title, [...(groups.get(title) ?? []), c]);
  }
  return [...groups].map(([title, people]) => ({ title, people }));
}

/** New Message: whom to write to. Choosing somebody opens their conversation, or a new one. */
export function StartMessage({ open, contacts, onPick, onClose }: { open: boolean; contacts: readonly MessageContact[]; onPick: (c: MessageContact) => void; onClose: () => void }) {
  const groups = contactGroups(contacts);
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.box} role="dialog" accessibilityLabel="Start a Message" accessibilityViewIsModal>
          <View style={styles.head}>
            <Text style={styles.title} role="heading">
              Start a Message
            </Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close this box">
              <Icon name="close" size={20} color={NAVY} />
            </Pressable>
          </View>
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={styles.list} contentContainerStyle={styles.listBody}>
            {groups.map((g) => (
              <View key={g.title} style={styles.group}>
                <Text style={styles.sub}>{g.title}</Text>
                {g.people.map((c) => (
                  <Pressable
                    key={`${c.thread}-${c.name}`}
                    style={({ hovered }) => [styles.row, hovered && styles.hover]}
                    onPress={() => onPick(c)}
                    accessibilityRole="button">
                    <Text style={styles.name}>{c.name}</Text>
                    <Text style={styles.detail}>{c.detail}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
            {groups.length === 0 ? (
              <Text style={styles.sub}>There is nobody to write to yet. Your child’s teachers appear here once their school has confirmed that you are their parent.</Text>
            ) : null}
          </ScrollView>
          <Btn label="Close" kind="outline" onPress={onClose} height={44} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Overlay.blackA45, alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 460, maxHeight: '90%', borderRadius: 16, backgroundColor: WHITE, padding: 18, gap: 12, borderWidth: 1, borderColor: LINE },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flex: 1, fontSize: 18, fontWeight: '800', color: NAVY },
  list: { flexShrink: 1, flexGrow: 0 },
  listBody: { gap: 16 },
  group: { gap: 12 },
  sub: { fontSize: 14.5, lineHeight: 21, color: BODY },
  row: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10, borderWidth: 1, borderColor: LINE, backgroundColor: WHITE, gap: 3 },
  hover: { backgroundColor: SELECT },
  name: { fontSize: 15.5, fontWeight: '700', color: NAVY },
  detail: { fontSize: 14, color: BODY },
});
