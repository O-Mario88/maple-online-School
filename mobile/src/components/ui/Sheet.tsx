import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { Maple } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';

import { type PressAction, usePressOnce } from './press-once';

const INK = Palette.blue950g;
const BLUE = Maple.blue;

interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** A centred pop-up with a title, a close button and a scrolling body: the frame every small dialog shares. */
export function Sheet({ visible, title, onClose, children }: SheetProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <View style={styles.head}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
              <Icon name="close" size={18} color={INK} />
            </Pressable>
          </View>
          <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

interface SheetButtonProps {
  label: string;
  /** An action that returns a promise keeps the button busy, and ignores further presses, until it settles. */
  onPress: PressAction;
  primary?: boolean;
  disabled?: boolean;
  /** The form's own "saving" state, for work started elsewhere. */
  busy?: boolean;
  /** Shown instead of the label while busy, e.g. "Recording…". */
  busyLabel?: string;
}

/** A full-width button for a sheet's actions: blue when it is the main one, outlined otherwise. */
export function SheetButton({ label, onPress, primary = false, disabled = false, busy = false, busyLabel }: SheetButtonProps) {
  const { press, running } = usePressOnce(onPress);
  const working = busy || running;
  const inactive = disabled || working;
  return (
    <Pressable
      style={[styles.button, primary ? styles.primary : styles.outline, inactive && styles.disabled]}
      onPress={press}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: working }}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{working && busyLabel ? busyLabel : label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: Overlay.tint080C14A50 },
  dialog: { width: '100%', maxWidth: 460, maxHeight: '90%', borderRadius: 14, backgroundColor: Maple.surface, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 18, paddingTop: 16 },
  title: { flex: 1, fontSize: 17, fontWeight: '700', color: INK },
  body: { gap: 10, padding: 18 },
  button: { height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  primary: { backgroundColor: BLUE },
  outline: { borderWidth: 1, borderColor: Maple.blueLine },
  disabled: { opacity: 0.5 },
  buttonText: { fontSize: 14, fontWeight: '600', color: INK },
  primaryText: { color: Maple.surface },
});
