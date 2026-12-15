/**
 * Trust & Safety's Columns dialog in a live build, in the invoice dialogs' look: tick the teacher table's columns to
 * show, as the design's Columns button describes. The applicant, the status and the actions always show.
 */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Btn } from '@/features/portal/PortalParts';

import { Frame, modalStyles as styles } from './InvoiceModals';

/** The teacher table's columns an admin may hide. */
export const HUB_OPTIONAL_COLUMNS = ['Country', 'Qualification', 'Subjects', 'AI Risk', 'Checks', 'Application Date'] as const;

export function HubColumnsModal({ open, hidden, onApply, onClose }: { open: boolean; hidden: ReadonlySet<string>; onApply: (hidden: ReadonlySet<string>) => void; onClose: () => void }) {
  if (!open) return null;
  return <ColumnsForm hidden={hidden} onApply={onApply} onClose={onClose} />;
}

function ColumnsForm({ hidden, onApply, onClose }: { hidden: ReadonlySet<string>; onApply: (hidden: ReadonlySet<string>) => void; onClose: () => void }) {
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
        {HUB_OPTIONAL_COLUMNS.map((label) => {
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
