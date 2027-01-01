import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Modal } from '@/components/ui/Modal';
import { Overlay } from '@/constants/palette';
import { Btn } from '@/features/portal/PortalParts';
import { BODY, NAVY, WHITE } from '@/features/portal/tokens';
import { statusLabel } from '@/lib/school/roster-import';
import type { RosterRow } from '@/mock/school-admin';

import { MenuRow, MiniBtn, Segments, StatusCell } from '../kit/AdminKit';

/** What Filters narrows the Review & Fix table to: one class and one gender, or every one (null). */
export interface RosterFilter {
  cls: string | null;
  gender: string | null;
}

export const NO_FILTER: RosterFilter = { cls: null, gender: null };
const ALL = 'All';
const GENDERS = ['Female', 'Male'] as const;

/** How many filters are on, for the button: "Filters" or "Filters (2)". */
export const filterLabel = (f: RosterFilter) => {
  const on = [f.cls, f.gender].filter((v) => v !== null).length;
  return on ? `Filters (${on})` : 'Filters';
};

/** The rows the filter keeps. */
export const filtered = (rows: readonly RosterRow[], f: RosterFilter) =>
  rows.filter((x) => (f.cls === null || x.cls === f.cls) && (f.gender === null || x.gender === f.gender));

/** A panel over the page in the kit's style: a white card with its heading, a close button and what it holds. */
function Panel({ title, subtitle, onClose, children }: { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={styles.panel} accessibilityViewIsModal>
          <View style={styles.head}>
            <View style={styles.flex}>
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
              {subtitle}
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={20} color={NAVY} />
            </Pressable>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

/** Filters: the import's classes and the genders as the kit's segments; Apply narrows the table, Clear shows it all. */
export function RosterFilters({ classes, value, onApply, onClose }: { classes: readonly string[]; value: RosterFilter; onApply: (f: RosterFilter) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<RosterFilter>(value);
  const pick = (v: string) => (v === ALL ? null : v);
  return (
    <Panel title="Filter records" subtitle={<Text style={styles.sub}>Narrow Review & Fix Records to a class or gender.</Text>} onClose={onClose}>
      <Text style={styles.label}>Class</Text>
      <Segments items={[ALL, ...classes]} active={draft.cls ?? ALL} onChange={(v) => setDraft((d) => ({ ...d, cls: pick(v) }))} size={14} style={styles.wrap} />
      <Text style={styles.label}>Gender</Text>
      <Segments items={[ALL, ...GENDERS]} active={draft.gender ?? ALL} onChange={(v) => setDraft((d) => ({ ...d, gender: pick(v) }))} size={14} style={styles.wrap} />
      <View style={styles.actions}>
        <MiniBtn label="Clear" onPress={() => onApply(NO_FILTER)} />
        <Btn label="Apply" onPress={() => onApply(draft)} height={40} />
      </View>
    </Panel>
  );
}

/** What a row's options do: on the API in real builds, or on the sample in design builds. */
export interface RowActions {
  edit: (row: RosterRow) => void;
  importRow: (row: RosterRow) => void;
  remove: (row: RosterRow) => void;
}

const why: Readonly<Record<RosterRow['status'], string>> = {
  Ready: 'Ready to import.',
  'Missing email': 'Needs a parent email before it can be imported.',
  'Needs fixing': 'Correct its details before it can be imported.',
  Duplicate: 'Matches someone already at the school: remove it to skip them, or edit it if it is someone else.',
};

/** A row's ⋮ menu: its name and status, then edit its details, import it (when ready) or remove it from the import. */
export function RowMenu({ row, actions, onClose }: { row: RosterRow; actions: RowActions; onClose: () => void }) {
  const run = (f: (r: RosterRow) => void) => () => {
    onClose();
    f(row);
  };
  const subtitle = (
    <View style={styles.status}>
      <StatusCell label={statusLabel(row)} tone={row.status === 'Ready' ? 'green' : row.status === 'Duplicate' ? 'orange' : 'red'} icon={row.status === 'Ready' ? 'check' : 'alert'} />
      <Text style={[styles.sub, styles.flex]}>{`Row ${row.n}. ${row.problems?.length && row.status !== 'Duplicate' ? row.problems.map((p) => p.why).join(' ') : why[row.status]}`}</Text>
    </View>
  );
  return (
    <Panel title={`${row.first} ${row.last}`} subtitle={subtitle} onClose={onClose}>
      <MenuRow icon="edit" tone="blue" title="Edit details" body="Correct the name, class, date of birth, gender or contact." onPress={run(actions.edit)} />
      {row.status === 'Ready' ? <MenuRow icon="check" tone="green" title="Import this record" body="Add them to the school now." onPress={run(actions.importRow)} /> : null}
      <MenuRow icon="trash" tone="red" title="Remove from import" body="Leave this row out; the file is not changed." onPress={run(actions.remove)} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: Overlay.tint111C4EA35 },
  panel: { width: '100%', maxWidth: 460, gap: 12, padding: 22, borderRadius: 16, backgroundColor: WHITE },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontSize: 18, fontWeight: '700', color: NAVY },
  sub: { marginTop: 4, fontSize: 13.5, lineHeight: 19, color: BODY },
  label: { fontSize: 14, fontWeight: '700', color: NAVY },
  wrap: { flexWrap: 'wrap', alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginTop: 4 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
});
