/**
 * More filters: resource type, language and publisher ticks, in a panel from the left on wide screens and a bottom
 * sheet on phones. The toolbar keeps the everyday choices; these are the occasional ones.
 */
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Maple, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

import type { Hub, ShelfState } from '../useShelf';

function Check({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.check} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="check" size={12} color={Maple.white} /> : null}</View>
      <Text style={styles.checkText}>{label}</Text>
    </Pressable>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      {children}
    </View>
  );
}

interface FilterSheetProps {
  hub: Hub;
  s: ShelfState;
  open: boolean;
  onClose: () => void;
  wide: boolean;
  /** The books the filters leave, for the button. */
  showing: number;
}

export function FilterSheet({ hub, s, open, onClose, wide, showing }: FilterSheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType={wide ? 'fade' : 'slide'} transparent onRequestClose={onClose}>
      <View style={[styles.bg, wide && styles.bgWide, { paddingTop: insets.top + (wide ? 0 : 40) }]}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" />
        <View style={[styles.sheet, wide && styles.sheetWide, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.head}>
            <Text style={styles.title}>More filters</Text>
            <Pressable onPress={s.reset} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.reset}>Reset</Text>
            </Pressable>
          </View>
          <PageScroll>
            <Group title="Resource type">
              <Check label="All types" on={s.types.length === 0} onPress={s.allTypes} />
              {hub.filters.types.map(([t, n]) => (
                <Check key={t} label={`${t} (${n.toLocaleString('en-US')})`} on={s.types.includes(t)} onPress={() => s.toggleType(t)} />
              ))}
            </Group>
            <Group title="Language">
              {hub.filters.languages.map((x) => (
                <Check key={x} label={x} on={s.languages.includes(x)} onPress={() => s.toggleLanguage(x)} />
              ))}
            </Group>
            <Group title="Publisher">
              {hub.filters.publishers.map((x) => (
                <Check key={x} label={x} on={s.publishers.includes(x)} onPress={() => s.togglePublisher(x)} />
              ))}
            </Group>
          </PageScroll>
          <Pressable style={styles.done} onPress={onClose} accessibilityRole="button">
            <Text style={styles.doneText}>{`Show ${showing.toLocaleString('en-US')} ${showing === 1 ? 'book' : 'books'}`}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, justifyContent: 'flex-end', backgroundColor: Overlay.tint080C14A50 },
  bgWide: { justifyContent: 'flex-start', alignItems: 'flex-start' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sheet: { maxHeight: '85%', padding: 20, borderTopLeftRadius: 16, borderTopRightRadius: 16, backgroundColor: Maple.surface },
  sheetWide: { width: 320, height: '100%', maxHeight: '100%', borderTopLeftRadius: 0, borderTopRightRadius: 12, borderBottomRightRadius: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  reset: { ...TypeScale.label, fontWeight: '600', color: Maple.blue },
  group: { paddingTop: 12, marginTop: 8, borderTopWidth: 1, borderTopColor: Maple.border },
  groupTitle: { ...TypeScale.label, marginBottom: 6, fontWeight: '700', color: Maple.navy },
  check: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 10 },
  box: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1.5, borderColor: Maple.faint },
  boxOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  checkText: { ...TypeScale.bodySecondary, flex: 1, color: Maple.body },
  done: { height: 46, alignItems: 'center', justifyContent: 'center', marginTop: 14, borderRadius: 8, backgroundColor: Maple.navy },
  doneText: { ...TypeScale.button, color: Maple.white },
});
