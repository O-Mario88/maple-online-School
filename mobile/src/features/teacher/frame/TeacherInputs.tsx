import { type ComponentRef, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import type { IconName } from '@/lib/icons';
import { MENU_GAP, menuTop } from '@/lib/menu-place';
import { useWindowDimensions } from '@/lib/window-size';

import { BLUE, BODY, INK, LINE, RED } from './TeacherParts';
import { Maple } from '@/constants/maple';

/** A small label above a bordered text box, as the builder's settings draw them. */
export function TField({ label, value, onChange, trailing }: { label: string; value: string; onChange: (text: string) => void; trailing?: IconName }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.box}>
        <TextInput style={styles.input} value={value} onChangeText={onChange} accessibilityLabel={label} />
        {trailing ? <Icon name={trailing} size={14} color={BODY} /> : null}
      </View>
    </View>
  );
}

/** A label and a box that opens its options in place. */
export function TSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.field, open && styles.raised]}>
      <Text style={styles.label}>{label}</Text>
      <Pressable style={styles.box} onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`${label}: ${value}. Change`} accessibilityState={{ expanded: open }}>
        <Text style={styles.input} numberOfLines={1}>
          {value}
        </Text>
        <Icon name="chevronDown" size={14} color={INK} />
      </Pressable>
      {open ? (
        <View style={styles.options}>
          {options.map((o) => (
            <Pressable
              key={o}
              style={[styles.option, o === value && styles.optionOn]}
              onPress={() => {
                onChange(o);
                setOpen(false);
              }}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: o === value }}>
              <Text style={[styles.optionText, o === value && styles.optionTextOn]}>{o}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** An icon, a label and a switch on one row. */
export function TToggle({ label, icon, value, onChange }: { label: string; icon: IconName; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <Icon name={icon} size={14} color={BODY} />
      <Text style={styles.toggleText} numberOfLines={1}>
        {label}
      </Text>
      <Pressable style={[styles.track, value && styles.trackOn]} onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} hitSlop={8}>
        <View style={[styles.knob, value && styles.knobOn]} />
      </Pressable>
    </View>
  );
}

export interface MenuItem {
  label: string;
  icon: IconName;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Degrees to turn the icon, e.g. -90 to point an arrow up. */
  turn?: number;
}

/**
 * A "⋮" (or any) button that opens a short list of actions below it. The list is drawn in a layer of its own,
 * placed under the button, so the rows that follow the button can't cover it; a tap outside closes it.
 */
export function PopMenu({ items, label, icon = 'more', children, width = 190 }: { items: readonly MenuItem[]; label: string; icon?: IconName; children?: React.ReactNode; width?: number }) {
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const screen = useWindowDimensions();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const close = () => setAt(null);
  const toggle = () => {
    if (at) return close();
    anchor.current?.measureInWindow((x, y, w, h) => {
      const height = Math.min(MENU_MAX_HEIGHT, items.length * MENU_ROW_HEIGHT + MENU_PADDING);
      setAt({ top: menuTop({ y, h }, height, screen.height), left: Math.max(MENU_GAP, x + w - width) });
    });
  };
  return (
    <View ref={anchor} collapsable={false}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: at !== null }} hitSlop={8}>
        {children ?? <Icon name={icon} size={15} color={BODY} />}
      </Pressable>
      <Modal visible={at !== null} transparent animationType="none" onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close the menu" />
        {at ? (
          <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={[styles.menu, { top: at.top, left: at.left, width }]} accessibilityRole="menu">
            {items.map((m) => (
              <Pressable
                key={m.label}
                style={[styles.menuRow, m.disabled && styles.disabled]}
                disabled={m.disabled}
                onPress={() => {
                  close();
                  m.onPress();
                }}
                accessibilityRole="menuitem">
                <View style={m.turn ? { transform: [{ rotate: `${m.turn}deg` }] } : null}>
                  <Icon name={m.icon} size={14} color={m.danger ? RED : INK} />
                </View>
                <Text style={[styles.menuText, m.danger && styles.danger]}>{m.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </Modal>
    </View>
  );
}

/** A long list scrolls inside the menu. */
const MENU_MAX_HEIGHT = 340;
/** One action's row, and the menu's own padding and lines: enough to tell whether it fits before it is drawn. */
const MENU_ROW_HEIGHT = 34;
const MENU_PADDING = 10;

const styles = StyleSheet.create({
  field: { gap: 4 },
  raised: { zIndex: 20 },
  label: { fontSize: 11, fontWeight: '600', color: INK },
  box: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, borderRadius: 6, borderWidth: 1, borderColor: LINE, backgroundColor: Maple.surface },
  input: { flex: 1, minWidth: 0, fontSize: 11, color: INK },
  options: { position: 'absolute', top: 48, left: 0, right: 0, paddingVertical: 4, borderRadius: 8, backgroundColor: Maple.surface, borderWidth: 1, borderColor: LINE, shadowColor: Maple.navy, shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  option: { paddingHorizontal: 10, paddingVertical: 7 },
  optionOn: { backgroundColor: Maple.blueSoft },
  optionText: { fontSize: 11.5, color: INK },
  optionTextOn: { color: BLUE, fontWeight: '600' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 23 },
  toggleText: { flex: 1, fontSize: 9.5, color: INK, letterSpacing: -0.1 },
  track: { width: 28, height: 16, justifyContent: 'center', paddingHorizontal: 2, borderRadius: 8, backgroundColor: Maple.borderStrong },
  trackOn: { backgroundColor: BLUE },
  knob: { width: 12, height: 12, borderRadius: 6, backgroundColor: Maple.surface },
  knobOn: { alignSelf: 'flex-end' },
  menu: { position: 'absolute', maxHeight: MENU_MAX_HEIGHT, paddingVertical: 4, borderRadius: 10, backgroundColor: Maple.surface, borderWidth: 1, borderColor: LINE, shadowColor: Maple.navy, shadowOpacity: 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 4 } },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingVertical: 8 },
  menuText: { fontSize: 12.5, color: INK },
  danger: { color: RED },
  disabled: { opacity: 0.4 },
});
