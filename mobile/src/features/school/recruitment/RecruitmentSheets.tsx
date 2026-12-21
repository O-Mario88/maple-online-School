/** Recruitment & transitions' forms: the invitation, an application to decide, and an enrolment to confirm. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space, TypeScale } from '@/constants/maple';
import { type Saved, useSave } from '@/features/school/exams/form';
import { FormMessage, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';

import { type AdmittedRow, type Detail, enrolmentNote, inviteNote, type ProspectRow } from './recruitment';

const NOTE_LIMIT = 1000;

function Details({ rows }: { rows: Detail[] }) {
  return (
    <View style={s.details}>
      {rows.map((d) => (
        <View key={d.label} style={s.detail}>
          <Text style={s.label}>{d.label}</Text>
          <Text style={s.value}>{d.value}</Text>
        </View>
      ))}
    </View>
  );
}

export function InviteSheet({ people, school, onSave, onClose }: { people: ProspectRow[]; school: string; onSave: () => Saved; onClose: () => void }) {
  const { problem, save } = useSave<null>({ onSave, onClose });
  const names = people.map((p) => p.name);
  return (
    <FormSheet visible title="Invite to apply" onClose={onClose}>
      {names.length > 1 ? <Text style={s.value}>{names.join(', ')}</Text> : null}
      <Text style={s.label}>{inviteNote(names, school)}</Text>
      <FormMessage text={problem} />
      <PrimaryButton label={names.length > 1 ? `Send ${names.length} invitations` : 'Send invitation'} onPress={() => save(null)} />
    </FormSheet>
  );
}

interface DecisionProps {
  title: string;
  name: string;
  details: Detail[];
  /** What the main button does, and what is said before it. */
  yes: string;
  line: string;
  no: string;
  onYes: () => Saved;
  onNo: (reason: string) => Saved;
  onClose: () => void;
}

/** An application the school accepts or turns down; turning it down asks for the reason the family is given. */
function DecisionSheet({ title, name, details, yes, line, no, onYes, onNo, onClose }: DecisionProps) {
  const accept = useSave<null>({ onSave: onYes, onClose });
  const refuse = useSave<string[]>({ onSave: ([reason]) => onNo(reason), onClose });
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState('');
  if (refusing) {
    const reason = note.trim();
    return (
      <FormSheet visible title={no} onClose={onClose}>
        <Text style={s.label}>{`${name} and their family will be told the school could not offer a place this time, with your reason.`}</Text>
        <TextArea label="Reason" value={note} onChangeText={setNote} maxLength={NOTE_LIMIT} placeholder="Why the school can’t offer a place" />
        <FormMessage text={refuse.problem} />
        <PrimaryButton label={no} onPress={() => refuse.save(reason ? [reason] : 'Give the family a reason.')} />
        <OutlineButton label="Back to the application" onPress={() => setRefusing(false)} />
      </FormSheet>
    );
  }
  return (
    <FormSheet visible title={title} onClose={onClose}>
      <Details rows={details} />
      <Text style={s.label}>{line}</Text>
      <FormMessage text={accept.problem} />
      <PrimaryButton label={yes} onPress={() => accept.save(null)} />
      <OutlineButton label={no} onPress={() => setRefusing(true)} />
    </FormSheet>
  );
}

type Decide = Pick<DecisionProps, 'onYes' | 'onNo' | 'onClose'>;

export function ApplicationSheet({ p, ...on }: Decide & { p: ProspectRow }) {
  return (
    <DecisionSheet
      title={`${p.name}’s application`}
      name={p.name}
      details={p.details}
      yes="Offer a place"
      no="Decline application"
      line="They and their family are told of the offer. They join only when you confirm their enrolment."
      {...on}
    />
  );
}

export function EnrolmentSheet({ a, school, ...on }: Decide & { a: AdmittedRow; school: string }) {
  return <DecisionSheet title={`Confirm ${a.name}’s enrolment`} name={a.name} details={a.details} yes="Confirm enrolment" no="Withdraw the offer" line={enrolmentNote([a.name], school)} {...on} />;
}

export function EnrolmentsSheet({ people, school, onSave, onClose }: { people: AdmittedRow[]; school: string; onSave: () => Saved; onClose: () => void }) {
  const { problem, save } = useSave<null>({ onSave, onClose });
  const names = people.map((p) => p.name);
  return (
    <FormSheet visible title={`Confirm ${names.length} enrolments`} onClose={onClose}>
      <Text style={s.value}>{names.join(', ')}</Text>
      <Text style={s.label}>{enrolmentNote(names, school)}</Text>
      <FormMessage text={problem} />
      <PrimaryButton label="Confirm enrolments" onPress={() => save(null)} />
    </FormSheet>
  );
}

const s = StyleSheet.create({
  details: { gap: Space.sm },
  detail: { gap: Space.xxs },
  label: { ...TypeScale.bodySecondary, color: Maple.body },
  value: { ...TypeScale.button, color: Maple.navy },
});
