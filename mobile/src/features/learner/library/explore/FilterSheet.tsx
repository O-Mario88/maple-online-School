/**
 * The library's ticks for resource type, language and publisher. On a laptop or tablet they sit in a column at the
 * left of Explore books (Edwin, 25 Dec 2026). On a phone, More filters opens them in a small box in the middle of the
 * page, as every pop-up drawer is: at most 480 wide and 80% of the page tall, only as tall as what it holds, with its
 * Show button always in view.
 */
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import type { Hub, ShelfState } from '../useShelf';

function Check({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.check} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="check" size={12} color={Maple.white} /> : null}</View>
      <Text style={styles.checkText}>{label}</Text>
    </Pressable>
  );
}

function Group({ title, first = false, children }: { title: string; first?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.group, first && styles.groupFirst]}>
      <Text style={styles.groupTitle}>{title}</Text>
      {children}
    </View>
  );
}

/** The width of the filter column beside Explore books, the same as the school sidebar. */
export const FILTER_COLUMN = 232;

interface ChoicesProps {
  hub: Hub;
  s: ShelfState;
}

function Choices({ hub, s }: ChoicesProps) {
  return (
    <>
      <Group title="Resource type" first>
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
    </>
  );
}

/** The filters as a column at the left of Explore books, on a laptop or tablet. */
export function FilterColumn({ hub, s }: ChoicesProps) {
  return (
    <View style={styles.column} role="group" accessibilityLabel="Filter the books">
      <View style={styles.columnHead}>
        <Text style={styles.title} accessibilityRole="header">
          Filters
        </Text>
        <Pressable onPress={s.reset} accessibilityRole="button" accessibilityLabel="Reset the filters" hitSlop={8}>
          <Text style={styles.reset}>Reset</Text>
        </Pressable>
      </View>
      <Choices hub={hub} s={s} />
    </View>
  );
}

interface FilterSheetProps extends ChoicesProps {
  open: boolean;
  onClose: () => void;
  /** The books the filters leave, for the button. */
  showing: number;
}

/** The widest the box grows, the same as the teacher's drawers. */
const BOX_WIDTH = 480;

export function FilterSheet({ hub, s, open, onClose, showing }: FilterSheetProps) {
  return (
    <Modal visible={open} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.page} testID="filters-page">
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close this panel" />
        <View style={styles.panel} accessibilityViewIsModal testID="filters-box">
          <View style={styles.head}>
            <Text style={styles.title} accessibilityRole="header">
              More filters
            </Text>
            <Pressable onPress={s.reset} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.reset}>Reset</Text>
            </Pressable>
            <Pressable style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters">
              <Icon name="close" size={20} color={Maple.navy} />
            </Pressable>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
            <Choices hub={hub} s={s} />
          </ScrollView>
          <View style={styles.foot}>
            <Pressable style={styles.done} onPress={onClose} accessibilityRole="button">
              <Text style={styles.doneText}>{`Show ${showing.toLocaleString('en-US')} ${showing === 1 ? 'book' : 'books'}`}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  column: { width: FILTER_COLUMN, alignSelf: 'flex-start', padding: Space.md, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  columnHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, paddingBottom: Space.sm },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Space.md, backgroundColor: Maple.overlay },
  panel: { width: '100%', maxWidth: BOX_WIDTH, maxHeight: '80%', borderRadius: Radii.card, overflow: 'hidden', backgroundColor: Maple.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingLeft: Space.md, paddingRight: Space.sm, paddingVertical: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  title: { ...TypeScale.sectionTitle, flex: 1, color: Maple.navy },
  close: { width: ControlHeight.touch, height: ControlHeight.touch, borderRadius: Radii.control, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: Space.md, paddingBottom: Space.md },
  foot: { paddingHorizontal: Space.md, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  reset: { ...TypeScale.label, fontWeight: '600', color: Maple.blue },
  group: { paddingTop: 12, marginTop: 8, borderTopWidth: 1, borderTopColor: Maple.border },
  groupFirst: { marginTop: 0, borderTopWidth: 0 },
  groupTitle: { ...TypeScale.label, marginBottom: 6, fontWeight: '700', color: Maple.navy },
  check: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 10 },
  box: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderRadius: 4, borderWidth: 1.5, borderColor: Maple.faint },
  boxOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  checkText: { ...TypeScale.bodySecondary, flex: 1, color: Maple.body },
  done: { height: ControlHeight.touch, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, backgroundColor: Maple.navy },
  doneText: { ...TypeScale.button, color: Maple.white },
});
