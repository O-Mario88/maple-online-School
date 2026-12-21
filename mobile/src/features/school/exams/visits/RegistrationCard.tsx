/** Physical verification's official registration (Edwin's School Connect mockup 17): the board's evidence and what it says. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, IconButton } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { DropZone } from '@/features/learner/exams/apply/DropZone';
import { Choice } from '@/features/learner/exams/Choice';
import { DateField, Field } from '@/features/learner/schools/ApplyParts';
import { Card, Pill } from '@/features/portal/PortalParts';
import { type Saved, yearsTo } from '@/features/school/exams/form';
import type { LocalFile } from '@/lib/network/feedback-media';

import { checkRegistration, EVIDENCE_KINDS, type EvidenceRow, type Registration, type RegistrationForm } from './examVisits';

export interface RegistrationActions {
  browse: () => void;
  upload: (f: LocalFile) => void;
  /** Opens the evidence's own controls: read it, accept it or turn it down. */
  evidence: () => void;
  confirm: (f: RegistrationForm) => Saved;
  sent: () => Promise<void> | void;
  refused: () => void;
}

interface CardProps {
  r: Registration;
  on: RegistrationActions;
  today: string;
  phone?: boolean;
}

function EvidenceFile({ e, open, locked }: { e: EvidenceRow; open: () => void; locked: boolean }) {
  return (
    <View style={s.file}>
      <Icon name="doc" size={24} color={Maple.navy} />
      <View style={s.fill}>
        <Text style={s.fileName}>{e.name}</Text>
        <Text style={s.small}>{e.meta}</Text>
        {e.note ? <Text style={s.bad}>{e.note}</Text> : null}
        <View style={s.fileFoot}>
          <View>
            <Pill label={e.status.label} tone={e.status.tone} icon={e.status.icon} />
          </View>
          {e.accepted || locked ? null : <Button label="Check it" compact variant="secondary" onPress={open} />}
        </View>
      </View>
      <IconButton icon="more" label={`${e.name}: open or check it`} onPress={open} />
    </View>
  );
}

const Required = ({ children }: { children: string }) => (
  <Text style={s.label}>
    {children} <Text style={s.star}>*</Text>
  </Text>
);

function Form({ r, on, today }: CardProps) {
  const [form, setForm] = useState<RegistrationForm>({ kind: 'registration_receipt', ref: '', on: '', registration: r.centres.registration, sitting: r.centres.sitting });
  const [problem, setProblem] = useState('');
  const set = (v: Partial<RegistrationForm>) => setForm({ ...form, ...v });
  const confirm = async () => {
    const checked = checkRegistration(form, today);
    setProblem(typeof checked === 'string' ? checked : await on.confirm(checked));
  };
  return (
    <>
      <View style={s.row}>
        <Choice label="Kind of evidence" value={form.kind} options={EVIDENCE_KINDS} onChange={(kind) => set({ kind })} small />
      </View>
      <View style={s.row}>
        <Field label="Official reference" required value={form.ref} onChange={(ref) => set({ ref })} placeholder="As the evidence has it" />
      </View>
      <View style={s.row}>
        <DateField label="Reference date" required value={form.on} onChange={(day) => set({ on: day })} years={yearsTo(today)} />
      </View>
      <View style={s.row}>
        <Field label="Registration centre number" required value={form.registration} onChange={(registration) => set({ registration })} />
        <Field label="Sitting centre number" required value={form.sitting} onChange={(sitting) => set({ sitting })} />
      </View>
      {problem ? <ErrorText message={problem} /> : null}
      <Button label="Confirm official registration" icon="tick" size="large" block disabled={!r.canConfirm} busyLabel="Confirming" onPress={confirm} />
      {r.why ? (
        <View style={s.why}>
          <Icon name="info" size={18} color={Maple.body} />
          <Text style={[s.line, s.fill]}>{r.why}</Text>
        </View>
      ) : null}
      {r.canRefuse ? (
        <View style={s.others}>
          {r.canSend ? <Button label="Sent to the board" variant="ghost" compact busyLabel="Saving" onPress={on.sent} /> : null}
          <Button label="Not registered by the board" variant="ghost" compact onPress={on.refused} />
        </View>
      ) : null}
    </>
  );
}

function Recorded({ r }: { r: Registration }) {
  return (
    <View>
      {r.done.map((f) => (
        <View key={f.label} style={s.fact}>
          <Text style={[s.small, s.fill]}>{f.label}</Text>
          <Text style={[s.cell, s.fill]}>{f.value}</Text>
        </View>
      ))}
    </View>
  );
}

export function RegistrationCard({ r, on, today, phone }: CardProps) {
  const recorded = r.done.length > 0;
  return (
    <Card style={s.card}>
      <View>
        <Text style={s.title} accessibilityRole="header">
          Official registration
        </Text>
        <Text style={s.line}>{recorded ? 'Registered with the board, on the evidence your school holds.' : 'Record official registration details and upload evidence.'}</Text>
      </View>
      <View style={s.evidence}>
        <Required>Registration evidence</Required>
        {r.canUpload ? <DropZone one phone={phone} onBrowse={on.browse} onFiles={([f]) => f && on.upload(f)} /> : null}
        {r.evidence ? <EvidenceFile e={r.evidence} open={on.evidence} locked={recorded} /> : null}
        {!r.canUpload && !r.evidence ? <Text style={s.wait}>Add the board’s evidence once the candidate is checked in.</Text> : null}
      </View>
      {recorded ? <Recorded r={r} /> : <Form r={r} on={on} today={today} />}
    </Card>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  card: { gap: Space.md },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  line: { ...TypeScale.bodySecondary, color: Maple.body },
  label: { ...TypeScale.label, color: Maple.navy },
  star: { color: Maple.errorText },
  evidence: { gap: Space.sm },
  wait: { ...TypeScale.bodySecondary, color: Maple.body, padding: Space.md, borderWidth: 1, borderStyle: 'dashed', borderColor: Maple.borderStrong, borderRadius: Radii.control },
  file: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, padding: Space.sm, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  fileName: { ...TypeScale.button, color: Maple.navy },
  fileFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm, marginTop: Space.xs },
  small: { ...TypeScale.meta, color: Maple.body },
  bad: { ...TypeScale.meta, color: Maple.errorText },
  cell: { ...TypeScale.bodySecondary, color: Maple.navy },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: Space.md },
  why: { flexDirection: 'row', gap: Space.sm },
  others: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  fact: { flexDirection: 'row', gap: Space.md, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
});
