import { type ComponentRef, type ReactNode, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Modal } from '@/components/ui/Modal';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { Growth, Maple, Radii, Space } from '@/constants/maple';
import { Elevation } from '@/constants/theme';
import type { IconName } from '@/lib/icons';

export interface Pick {
  key: string;
  label: string;
  icon?: IconName;
  /** Red: it ends or takes something away. */
  danger?: boolean;
}

const WIDTH = 210;
const GAP = 4;
const EDGE = 8;
/** A long list scrolls inside the menu. */
const MAX_HEIGHT = 320;

/** A control that opens a short list under itself: a filter's choices (with the chosen one or ones ticked) or a row's actions. */
export function PickMenu({ label, picks, chosen, onPick, children }: { label: string; picks: readonly Pick[]; chosen?: string | readonly string[]; onPick: (key: string) => void; children: ReactNode }) {
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const screen = useWindowDimensions();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const close = () => setAt(null);
  const open = () =>
    anchor.current?.measureInWindow((x, y, w, h) => {
      const height = Math.min(MAX_HEIGHT, picks.length * 38 + 12);
      const below = y + h + GAP;
      setAt({ top: below + height > screen.height ? Math.max(EDGE, y - height - GAP) : below, left: Math.min(Math.max(EDGE, x + w - WIDTH > x ? x : x + w - WIDTH), screen.width - WIDTH - EDGE) });
    });
  return (
    <View ref={anchor} collapsable={false}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: at !== null }} hitSlop={4}>
        {children}
      </Pressable>
      <Modal visible={at !== null} transparent animationType="none" onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close the menu" />
        {at ? (
          <ScrollView style={[s.menu, at]} contentContainerStyle={s.list} accessibilityRole="menu">
            {picks.map((p) => {
              const on = typeof chosen === 'string' ? p.key === chosen : (chosen?.includes(p.key) ?? false);
              return (
                <Tap
                  key={p.key}
                  label={p.label}
                  selected={chosen === undefined ? undefined : on}
                  onPress={() => {
                    close();
                    onPick(p.key);
                  }}
                  style={s.row}
                  hoverStyle={s.hover}>
                  {p.icon ? <Icon name={p.icon} size={16} color={p.danger ? Maple.errorText : Maple.navy} /> : null}
                  <Text style={[s.text, on && s.on, p.danger && s.danger]}>{p.label}</Text>
                  {on ? <Icon name="tick" size={15} color={Growth.mintDot} /> : null}
                </Tap>
              );
            })}
          </ScrollView>
        ) : null}
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  menu: { position: 'absolute', width: WIDTH, maxHeight: MAX_HEIGHT, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, ...Elevation.floating },
  list: { paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 38, paddingHorizontal: Space.sm },
  hover: { backgroundColor: Maple.blueSoft },
  text: { flex: 1, fontSize: 13.5, lineHeight: 18, color: Maple.navy },
  on: { fontWeight: '600' },
  danger: { color: Maple.errorText },
});
