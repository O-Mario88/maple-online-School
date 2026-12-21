/** School approvals' forms: the approval, and a correction to ask the school for. */
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Maple, TypeScale } from '@/constants/maple';
import { type SheetProps, useSave } from '@/features/school/exams/form';
import { FormMessage, FormRow, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';

import { checkCorrection, type Correction, type Item } from './schoolApprovals';

const NOTE_LIMIT = 500;
const APPROVAL = {
  results: (name: string) => `These results will be shown on ${name}’s public profile as verified by Maple.`,
  profiles: (name: string) => `${name}’s public profile will show these changes to everyone.`,
} as const;

export function ApproveSheet({ item, ...on }: SheetProps<null> & { item: Item }) {
  const { problem, save } = useSave(on);
  return (
    <FormSheet visible title={`Approve ${item.school}`} onClose={on.onClose}>
      <Text style={s.line}>{`${APPROVAL[item.tab](item.school)} The school is told.`}</Text>
      <FormMessage text={problem} />
      <PrimaryButton label="Approve" onPress={() => save(null)} />
    </FormSheet>
  );
}

export function CorrectionSheet({ item, ...on }: SheetProps<Correction> & { item: Item }) {
  const { problem, save } = useSave(on);
  const [form, setForm] = useState<Correction>({ note: '' });
  return (
    <FormSheet visible title="Request correction" onClose={on.onClose}>
      <Text style={s.line}>{`${item.school} is told what to put right, in your words, and can send it again.`}</Text>
      <FormRow>
        <TextArea label="What to correct" value={form.note} onChangeText={(note) => setForm({ note })} maxLength={NOTE_LIMIT} placeholder="What the school has to change before Maple can approve it" />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Send back for correction" onPress={() => save(checkCorrection(form))} />
    </FormSheet>
  );
}

const s = StyleSheet.create({
  line: { ...TypeScale.bodySecondary, color: Maple.navy },
});
