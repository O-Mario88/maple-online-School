/** Physical verification's forms: the signature, the board's evidence, a missed visit, a refusal and new visit times. */
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Maple, TypeScale } from '@/constants/maple';
import { DateField, Select } from '@/features/learner/schools/ApplyParts';
import { type SheetProps, useSave } from '@/features/school/exams/form';
import { FormMessage, FormRow, Input, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';

import { type CheckInPage, checkTimes, type EvidenceRow, SIGNERS, type Strokes, VISIT_LENGTHS, type VisitTimes, type VisitTimesForm } from './examVisits';
import { SignaturePad } from './Signature';

const NOTE_LIMIT = 1000;
const NAME_LIMIT = 120;

export interface SignatureForm {
  name: string;
  relationship: string;
  strokes: Strokes;
}

export function SignSheet({ c, ...on }: SheetProps<SignatureForm> & { c: CheckInPage }) {
  const { problem, save } = useSave(on);
  const [form, setForm] = useState<SignatureForm>({ ...c.signer, strokes: [] });
  const name = form.name.trim();
  return (
    <FormSheet visible title={c.self ? 'Candidate signature' : 'Guardian signature'} onClose={on.onClose}>
      <Text style={s.line}>
        {form.name || 'The guardian'} signs to confirm that {c.name} came in person with the original documents.
      </Text>
      <SignaturePad strokes={form.strokes} onChange={(strokes) => setForm({ ...form, strokes })} hint="Sign here" />
      <OutlineButton label="Clear the signature" onPress={() => setForm({ ...form, strokes: [] })} />
      <FormRow>
        <Input label="Name of who signs" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} maxLength={NAME_LIMIT} />
      </FormRow>
      <FormRow>
        <Select label="Relationship" value={form.relationship} options={SIGNERS} onChange={(relationship) => setForm({ ...form, relationship })} />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Save signature" onPress={() => save(!name ? 'Give the name of who signs.' : form.strokes.length === 0 ? 'Sign in the box first.' : { ...form, name })} />
    </FormSheet>
  );
}

export interface EvidenceDecision {
  status: 'accepted' | 'rejected';
  note: string;
}

/** Reads the board's evidence, and says whether it is this candidate's. */
export function EvidenceSheet({ c, e, locked, onView, ...on }: SheetProps<EvidenceDecision> & { c: CheckInPage; e: EvidenceRow; locked: boolean; onView: () => void }) {
  const { problem, save } = useSave(on);
  const [note, setNote] = useState('');
  return (
    <FormSheet visible title="Registration evidence" onClose={on.onClose}>
      <Text style={s.line}>{e.name}</Text>
      <Text style={s.small}>{e.meta}</Text>
      <OutlineButton label="Open the file" onPress={onView} />
      {locked ? null : (
        <>
          <Text style={s.line}>
            Check that the examination board issued it, and that it names {c.name} for {c.facts[1].value}. Your name stays with this check.
          </Text>
          <FormMessage text={problem} />
          {e.accepted ? null : <PrimaryButton label="Mark evidence verified" onPress={() => save({ status: 'accepted', note: '' })} />}
          <FormRow>
            <TextArea label="What is wrong with it" value={note} onChangeText={setNote} maxLength={NOTE_LIMIT} placeholder="Another candidate’s receipt, or a page is missing" />
          </FormRow>
          <OutlineButton label="Not the right evidence" onPress={() => save(note.trim() ? { status: 'rejected', note: note.trim() } : 'Say what is wrong with it.')} />
        </>
      )}
    </FormSheet>
  );
}

export function MissedSheet({ c, ...on }: SheetProps<true> & { c: CheckInPage }) {
  const { problem, save } = useSave(on);
  return (
    <FormSheet visible title={`${c.name} did not come`} onClose={on.onClose}>
      <Text style={s.line}>The candidate is told they missed the visit and can book another time. Their place stays held. If they come later today, you can still check them in.</Text>
      <FormMessage text={problem} />
      <PrimaryButton label="Record a missed visit" onPress={() => save(true)} />
    </FormSheet>
  );
}

export function RefusedSheet({ c, ...on }: SheetProps<string[]> & { c: CheckInPage }) {
  const { problem, save } = useSave(on);
  const [note, setNote] = useState('');
  const reason = note.trim();
  return (
    <FormSheet visible title="Not registered by the board" onClose={on.onClose}>
      <Text style={s.line}>This closes {c.reference}. {c.name} is told the board did not register them, with the reason you give.</Text>
      <FormRow>
        <TextArea label="Reason" value={note} onChangeText={setNote} maxLength={NOTE_LIMIT} placeholder="What the board told your school" />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Close the application" onPress={() => save(reason ? [reason] : 'Give the candidate the reason.')} />
    </FormSheet>
  );
}

const MINUTES = VISIT_LENGTHS.map((m) => `${m} minutes`);

/** Adds the times when the office sees candidates: a stretch of a day, split into visits. */
export function TimesSheet({ first, today, ...on }: SheetProps<VisitTimes> & { first: { location: string; office: string }; today: string }) {
  const { problem, save } = useSave(on);
  const [form, setForm] = useState<VisitTimesForm>({ day: '', from: '09:00', to: '12:00', minutes: 30, places: '1', ...first });
  const set = (v: Partial<VisitTimesForm>) => setForm({ ...form, ...v });
  const year = Number(today.slice(0, 4));
  const ready = checkTimes(form);
  return (
    <FormSheet visible title="Add visit times" onClose={on.onClose}>
      <Text style={s.line}>Candidates your school has accepted book one of these times and come with their original documents.</Text>
      <FormRow>
        <DateField label="Day" value={form.day} onChange={(day) => set({ day })} years={[year, year + 1]} />
      </FormRow>
      <FormRow>
        <Input label="From" value={form.from} onChangeText={(from) => set({ from })} placeholder="09:00" maxLength={5} />
        <Input label="To" value={form.to} onChangeText={(to) => set({ to })} placeholder="12:00" maxLength={5} />
      </FormRow>
      <FormRow>
        <Select label="Each visit" value={`${form.minutes} minutes`} options={MINUTES} onChange={(v) => set({ minutes: VISIT_LENGTHS[MINUTES.indexOf(v)] })} />
        <Input label="Candidates at a time" value={form.places} onChangeText={(places) => set({ places })} inputMode="numeric" maxLength={3} />
      </FormRow>
      <FormRow>
        <Input label="Where to come" value={form.location} onChangeText={(location) => set({ location })} />
      </FormRow>
      <FormRow>
        <Input label="Office (optional)" value={form.office} onChangeText={(office) => set({ office })} />
      </FormRow>
      {typeof ready === 'string' ? null : (
        <Text style={s.small}>
          That is {ready.visits} visit{ready.visits === 1 ? '' : 's'} of {ready.minutes} minutes, in East African Time.
        </Text>
      )}
      <FormMessage text={problem} />
      <PrimaryButton label="Add visit times" onPress={() => save(ready)} />
    </FormSheet>
  );
}

const s = StyleSheet.create({
  line: { ...TypeScale.bodySecondary, color: Maple.navy },
  small: { ...TypeScale.meta, color: Maple.body },
});
