/**
 * The Columns dialog a live Maple Command table opens from its Columns button, in the invoice dialogs' look: tick the
 * columns to show. A table's always-shown columns aren't offered.
 */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Btn } from '@/features/portal/PortalParts';

import { Frame, modalStyles as styles } from './InvoiceModals';

interface ColumnsModalProps {
  open: boolean;
  /** The columns an admin may show or hide. */
  columns: readonly string[];
  hidden: ReadonlySet<string>;
  onApply: (hidden: ReadonlySet<string>) => void;
  onClose: () => void;
}

export function ColumnsModal({ open, ...rest }: ColumnsModalProps) {
  if (!open) return null;
  return <ColumnsForm {...rest} />;
}

function ColumnsForm({ columns, hidden, onApply, onClose }: Omit<ColumnsModalProps, 'open'>) {
  const [off, setOff] = useState<ReadonlySet<string>>(hidden);
  const toggle = (label: string) =>
    setOff((was) => {
      const next = new Set(was);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  return (
    <Frame visible title="Columns" onClose={onClose}>
      <Text style={styles.label}>Show these columns</Text>
      <View style={styles.chips} accessibilityLabel="Columns">
        {columns.map((label) => {
          const on = !off.has(label);
          return (
            <Pressable key={label} style={[styles.chip, on && styles.chipOn]} onPress={() => toggle(label)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.btns}>
        <Btn label="Show All" kind="outline" onPress={() => setOff(new Set())} height={44} style={styles.flex} />
        <Pressable
          style={styles.confirm}
          onPress={() => {
            onApply(off);
            onClose();
          }}
          accessibilityRole="button"
          accessibilityLabel="Apply Columns">
          <Text style={styles.confirmText}>Apply Columns</Text>
        </Pressable>
      </View>
    </Frame>
  );
}
