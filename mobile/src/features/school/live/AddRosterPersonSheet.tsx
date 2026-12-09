import { useState } from 'react';

import { FormMessage, FormRow, Input, PrimaryButton } from '@/features/shared/DesignForm';
import { contactLabel } from '@/features/school/admin/RosterViews';
import { FormSheet } from '@/features/shared/FormSheet';
import type { Outcome } from '@/lib/school/roster-import-queries';
import { toast } from '@/lib/toast';

interface PersonField {
  field: string;
  placeholder: string;
  /** Asked only of students. */
  learnerOnly?: boolean;
}

/** The fields a person added by hand fills, by the names the roster's columns map to. */
const FIELDS: readonly PersonField[] = [
  { field: 'First Name', placeholder: 'Daniel' },
  { field: 'Last Name', placeholder: 'Okello' },
  { field: 'Class / Grade', placeholder: 'P4A', learnerOnly: true },
  { field: 'Date of Birth', placeholder: '2015-03-12', learnerOnly: true },
  { field: 'Gender', placeholder: 'Female or Male', learnerOnly: true },
  { field: 'Parent Phone', placeholder: '+256 772 123 456' },
  { field: 'Parent Email', placeholder: 'name@example.com' },
];
const PER_ROW = 2;

interface Props {
  /** Whom the sheet adds ("Students"), or null when it is closed. */
  audience: string | null;
  onClose: () => void;
  onAdd: (fields: Record<string, string>) => Promise<Outcome>;
}

/**
 * Add Individual: one student, teacher or parent added to the open import by hand (or to a new one), checked like a
 * row of the file before it is imported.
 */
export function AddRosterPersonSheet({ audience, onClose, onAdd }: Props) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = FIELDS.filter((f) => audience === 'Students' || !f.learnerOnly);
  const rows = Array.from({ length: Math.ceil(shown.length / PER_ROW) }, (_, i) => shown.slice(i * PER_ROW, i * PER_ROW + PER_ROW));
  const first = values['First Name']?.trim() ?? '';
  const last = values['Last Name']?.trim() ?? '';

  const save = async () => {
    if (!first || !last) return setProblem('Give their first and last name.');
    setProblem(null);
    setBusy(true);
    const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ''));
    const r = await onAdd(filled);
    setBusy(false);
    if (!r.ok) return setProblem(r.detail);
    toast(`${first} ${last} added to the import: check them under Review & Fix, then import.`);
    setValues({});
    onClose();
  };

  const one = audience ? audience.slice(0, -1).toLowerCase() : 'person';
  return (
    <FormSheet visible={audience !== null} title={`Add a ${one}`} onClose={onClose}>
      {rows.map((row) => (
        <FormRow key={row[0].field}>
          {row.map((f) => (
            <Input
              key={f.field}
              label={contactLabel(f.field, audience)}
              value={values[f.field] ?? ''}
              onChangeText={(v) => setValues((prev) => ({ ...prev, [f.field]: v }))}
              placeholder={f.placeholder}
              autoCapitalize={f.field === 'Parent Email' ? 'none' : 'words'}
              maxLength={200}
            />
          ))}
        </FormRow>
      ))}
      <FormMessage text={problem} />
      <PrimaryButton label={`Add ${one}`} busy={busy} onPress={save} />
    </FormSheet>
  );
}
