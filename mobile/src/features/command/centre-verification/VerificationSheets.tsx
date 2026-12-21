/** Centre verification's forms: what the certificate says, the approval, and a correction to ask the school for. */
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Maple, TypeScale } from '@/constants/maple';
import { DateField } from '@/features/learner/schools/ApplyParts';
import { type SheetProps, useSave } from '@/features/school/exams/form';
import { Choice, Choices, FormLabel, FormMessage, FormRow, Input, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';

import { type Certificate, checkCertificate, checkCorrection, type Correction, type Item } from './centreVerification';

const NOTE_LIMIT = 500;
const REFERENCE_LIMIT = 60;
/** A certificate may have started, or may end, this many years from now. */
const YEARS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6] as const;

export function CheckSheet({ item, ...on }: SheetProps<Certificate> & { item: Item }) {
  const { problem, save } = useSave(on);
  const [form, setForm] = useState<Certificate>(item.certificate);
  const years = YEARS.map((y) => new Date().getFullYear() + y);
  const [application] = item.columns[0];
  return (
    <FormSheet visible title="Complete initial check" onClose={on.onClose}>
      <Text style={s.line}>{`Read every document ${item.school} sent, then copy what its registration certificate says. The documents are marked as checked; the centre is verified only when you approve it.`}</Text>
      <FormRow>
        <Input label={application.label} value={form.board_ref} onChangeText={(board_ref) => setForm({ ...form, board_ref })} maxLength={REFERENCE_LIMIT} autoCapitalize="characters" />
      </FormRow>
      <FormRow>
        <DateField label="Valid from" value={form.valid_from} onChange={(valid_from) => setForm({ ...form, valid_from })} years={years} />
        <DateField label="Valid until" value={form.valid_until} onChange={(valid_until) => setForm({ ...form, valid_until })} years={years} />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Documents complete and legible" onPress={() => save(checkCertificate(form))} />
    </FormSheet>
  );
}

const APPROVAL = {
  centres: (name: string) => `${name} and its sitting centres will be shown as verified by Maple. This is Maple’s own check: it registers nobody with the examinations board.`,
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
  const [form, setForm] = useState<Correction>({ note: '', documents: [] });
  const toggle = (id: number) => setForm({ ...form, documents: form.documents.includes(id) ? form.documents.filter((x) => x !== id) : [...form.documents, id] });
  return (
    <FormSheet visible title="Request correction" onClose={on.onClose}>
      <Text style={s.line}>{`${item.school} is told what to put right, in your words, and can send it again.`}</Text>
      {item.documents.length > 0 ? (
        <>
          <FormLabel>Documents to replace</FormLabel>
          <Choices multiple>
            {item.documents.map((d) => (
              <Choice key={d.id} label={d.label} on={form.documents.includes(d.id)} onPress={() => toggle(d.id)} multiple />
            ))}
          </Choices>
        </>
      ) : null}
      <FormRow>
        <TextArea label="What to correct" value={form.note} onChangeText={(note) => setForm({ ...form, note })} maxLength={NOTE_LIMIT} placeholder="What the school has to change before Maple can approve it" />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Send back for correction" onPress={() => save(checkCorrection(form))} />
    </FormSheet>
  );
}

const s = StyleSheet.create({
  line: { ...TypeScale.bodySecondary, color: Maple.navy },
});
