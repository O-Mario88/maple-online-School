/** Application review's forms: the candidate's own registration form, a correction, and the invitation to the visit. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';
import { DateField } from '@/features/learner/schools/ApplyParts';
import { type SheetProps, useSave, yearsTo } from '@/features/school/exams/form';
import { Choice, Choices, FormLabel, FormMessage, FormRow, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';

import { type CandidatePage, checkCorrection, type Correction } from './examReview';

const NOTE_LIMIT = 1000;

function Facts({ title, facts }: CandidatePage['form']['sections'][number]) {
  return (
    <View style={s.section}>
      <Text style={s.title}>{title}</Text>
      {facts.map((f) => (
        <View key={f.label} style={s.fact}>
          <Text style={s.label}>{f.label}</Text>
          <Text style={s.value}>{f.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** The registration form as the candidate filled it in. */
export function FormDetailsSheet({ c, onClose }: { c: CandidatePage; onClose: () => void }) {
  return (
    <FormSheet visible title={`Registration form – ${c.reference}`} onClose={onClose}>
      {c.form.sections.map((x) => (
        <Facts key={x.title} {...x} />
      ))}
      <View style={s.section}>
        <Text style={s.title}>Subjects ({c.form.subjects.length})</Text>
        <Text style={s.value}>{c.form.subjects.join(', ') || 'None chosen'}</Text>
      </View>
    </FormSheet>
  );
}

export function ConsentSheet({ c, onClose }: { c: CandidatePage; onClose: () => void }) {
  const guardian = c.form.sections[c.form.sections.length - 1];
  const facts = [{ label: 'Consent', value: c.consent.state }, ...(c.consent.date ? [{ label: 'Date', value: c.consent.date }] : []), ...guardian.facts];
  return (
    <FormSheet visible title="Guardian consent" onClose={onClose}>
      <Facts title={c.consent.guardian} facts={facts} />
      <Text style={s.label}>Consent is given from the parent or guardian’s own Maple account.</Text>
    </FormSheet>
  );
}

/** Sends the application back with what to correct, or turns it down. */
export function CorrectionSheet({ c, onDecline, ...on }: SheetProps<Correction> & { c: CandidatePage; onDecline: (reason: string) => Promise<string> }) {
  const { problem, save } = useSave(on);
  const decline = useSave<string[]>({ onSave: ([reason]) => onDecline(reason), onClose: on.onClose });
  const [declining, setDeclining] = useState(false);
  const [form, setForm] = useState<Correction>({ note: '', documents: [], due: '' });
  const files = c.documents.flatMap((d) => (d.file ? [{ id: d.file.id, label: d.label }] : []));
  const toggle = (id: number) => setForm({ ...form, documents: form.documents.includes(id) ? form.documents.filter((x) => x !== id) : [...form.documents, id] });
  const note = (label: string, placeholder: string) => (
    <TextArea label={label} value={form.note} onChangeText={(text) => setForm({ ...form, note: text })} maxLength={NOTE_LIMIT} placeholder={placeholder} />
  );
  if (declining) {
    const reason = form.note.trim();
    return (
      <FormSheet visible title={`Decline ${c.reference}`} onClose={on.onClose}>
        <Text style={s.line}>{c.name} will be told your school did not accept this application, with your reason. They can apply to another centre.</Text>
        {note('Reason', 'Why the school can’t register this candidate')}
        <FormMessage text={decline.problem} />
        <PrimaryButton label="Decline application" onPress={() => decline.save(reason ? [reason] : 'Give the candidate a reason.')} />
        <OutlineButton label="Back to the correction" onPress={() => setDeclining(false)} />
      </FormSheet>
    );
  }
  return (
    <FormSheet visible title={`Request correction – ${c.reference}`} onClose={on.onClose}>
      {files.length > 0 ? (
        <>
          <FormLabel>Documents to replace</FormLabel>
          <Choices multiple>
            {files.map((d) => (
              <Choice key={d.id} label={d.label} on={form.documents.includes(d.id)} onPress={() => toggle(d.id)} multiple />
            ))}
          </Choices>
        </>
      ) : null}
      {note('What to correct', `What ${c.name} has to change before you can go on`)}
      <FormRow>
        <DateField label="Send again by (optional)" value={form.due} onChange={(due) => setForm({ ...form, due })} years={yearsTo(c.closesOn)} />
      </FormRow>
      <FormMessage text={problem} />
      <PrimaryButton label="Send back for correction" onPress={() => save(checkCorrection(form))} />
      <OutlineButton label="Decline this application instead" onPress={() => setDeclining(true)} />
    </FormSheet>
  );
}

/** Accepting the candidate, or keeping them on the waiting list while the centre is full. */
export interface Invitation {
  to: 'accept' | 'waitlist';
}

const some = (n: number) => n.toLocaleString('en-US');

/** "418 of 1,200", or that the centre has set no limit for the sitting. */
const placesLeft = ({ left, capacity }: CandidatePage['places']) => (left === null || capacity === null ? 'No limit set' : `${some(left)} of ${some(capacity)}`);

/** Accepts the application at the school, so the candidate can book a visit; a full centre offers its waiting list. */
export function InviteSheet({ c, ...on }: SheetProps<Invitation> & { c: CandidatePage }) {
  const { problem, save } = useSave(on);
  const full = c.places.left === 0;
  return (
    <FormSheet visible title={`Invite ${c.name}`} onClose={on.onClose}>
      <Text style={s.line}>
        This accepts {c.reference} and its documents for {c.sitting} at {c.sitsAt}, and holds one of your places. {c.name} then books a visit and brings the original documents.
      </Text>
      <Text style={s.line}>It is not registration with {c.board}: that is recorded later, with the board’s evidence.</Text>
      <Facts
        title="Your centre"
        facts={[
          { label: 'Places left', value: placesLeft(c.places) },
          { label: 'Visit times open', value: some(c.places.openVisits) },
        ]}
      />
      {full ? <FormMessage text={c.waitlisted ? 'Your places for this sitting are still full.' : 'Your places for this sitting are full. Put the candidate on the waiting list, and invite them when a place opens.'} /> : null}
      {!full && c.places.openVisits === 0 ? <FormMessage text="No visit times are open yet, so the candidate can’t book until you add some." /> : null}
      <FormMessage text={problem} />
      {full ? null : <PrimaryButton label="Invite for verification" onPress={() => save({ to: 'accept' })} />}
      {full && !c.waitlisted ? <PrimaryButton label="Put on the waiting list" onPress={() => save({ to: 'waitlist' })} /> : null}
    </FormSheet>
  );
}

const s = StyleSheet.create({
  section: { gap: Space.xs },
  title: { ...TypeScale.cardTitle, color: Maple.navy },
  fact: { flexDirection: 'row', gap: Space.md, paddingVertical: Space.xs },
  label: { ...TypeScale.bodySecondary, color: Maple.body, flex: 1 },
  value: { ...TypeScale.bodySecondary, color: Maple.navy, flex: 1.4 },
  line: { ...TypeScale.bodySecondary, color: Maple.navy },
});
