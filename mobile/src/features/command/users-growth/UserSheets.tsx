/** User Management's pop-ups: a change of access and its reason, the whole trail, the account's details, and an export. */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ErrorText, Loading } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { Choice, Choices, FormLabel, FormMessage, FormRow, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { FormSheet } from '@/features/shared/FormSheet';
import { toast } from '@/lib/toast';

import { personName } from './marks';
import { type Action, actionNames, countryName, dayYear, MAX_REASON, MIN_REASON, type Person, ROLE_NAMES, stamp, type UserEvent } from './usersGrowth';

const SHORT = 'Say why, in a few words. It goes in the audit log.';
const tooShort = (reason: string) => reason.trim().length < MIN_REASON;

function ReasonField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <FormRow>
      <TextArea label="Reason" value={value} onChangeText={onChange} maxLength={MAX_REASON} placeholder="Why you are doing this" hint="Kept in the audit log" />
    </FormRow>
  );
}

export function AccessSheet({ p, act, onClose }: { p: Person; act: (action: Action, reason: string) => Promise<string>; onClose: () => void }) {
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!action) return setProblem('Choose what to do.');
    if (tooShort(reason)) return setProblem(SHORT);
    setBusy(true);
    const why = await act(action, reason.trim());
    setBusy(false);
    if (why) return setProblem(why);
    toast(actionNames[action].done);
    onClose();
  };
  return (
    <FormSheet visible title={`Manage access: ${personName(p)}`} onClose={onClose}>
      {p.admin_request ? (
        <Text style={s.text}>{`${p.admin_request.by || 'An admin'} asked to ${p.admin_request.make_admin ? 'make them a Maple admin' : 'remove their admin access'} on ${stamp(p.admin_request.at)}: ${p.admin_request.reason}`}</Text>
      ) : null}
      {p.actions.length === 0 ? (
        <Text style={s.text}>You can’t change your own account here. Another Maple admin can.</Text>
      ) : (
        <>
          <FormLabel>What to do</FormLabel>
          <Choices>
            {p.actions.map((a) => (
              <Choice
                key={a}
                label={actionNames[a].label}
                on={a === action}
                onPress={() => {
                  setAction(a);
                  setProblem('');
                }}
              />
            ))}
          </Choices>
          {action ? <Text style={s.text}>{actionNames[action].does}</Text> : null}
          <ReasonField value={reason} onChange={setReason} />
          <FormMessage text={problem} />
          <PrimaryButton label={action ? actionNames[action].label : 'Choose what to do'} busy={busy} onPress={send} />
        </>
      )}
    </FormSheet>
  );
}

const TRAIL_FAILED = 'Could not load the audit trail.';

export function TrailSheet({ p, events, onClose }: { p: Person; events: () => Promise<readonly UserEvent[]>; onClose: () => void }) {
  const [list, setList] = useState<readonly UserEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    events()
      .then((e) => on && setList(e))
      .catch(() => on && setFailed(true));
    return () => {
      on = false;
    };
  }, [events]);
  return (
    <FormSheet visible title={`Audit trail: ${personName(p)}`} onClose={onClose}>
      {failed ? <ErrorText message={TRAIL_FAILED} /> : null}
      {!list && !failed ? <Loading label="Loading the audit trail" /> : null}
      {list?.length === 0 ? <Text style={s.text}>Nothing recorded yet.</Text> : null}
      {list?.map((e, i) => (
        <View key={`${e.at}-${i}`} style={[s.row, i > 0 && s.line]}>
          <View style={s.fill}>
            <Text style={s.strong}>{e.action}</Text>
            {e.detail ? <Text style={s.quiet}>{e.detail}</Text> : null}
          </View>
          <Text style={s.quiet}>{stamp(e.at)}</Text>
        </View>
      ))}
    </FormSheet>
  );
}

const CONSENTS: Readonly<Record<string, string>> = { approved: 'consent given', pending: 'consent pending' };
const GUARDIAN: Readonly<Record<string, string>> = { not_required: 'Not needed', pending: 'Waiting for the guardian', approved: 'Given' };
const words = (key: string) => {
  const text = key.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function DetailsSheet({ p, onClose }: { p: Person; onClose: () => void }) {
  const rows: [string, string][] = [
    ['Account', `${p.ref}, ${ROLE_NAMES[p.role].toLowerCase()}`],
    ['Email', `${p.email} (${p.email_verified ? 'verified' : 'not verified'})`],
    ['Phone', p.phone || 'Not given'],
    ['Signs in with', p.qr_badge ? 'Password, or a school QR badge and PIN' : 'Password'],
    ['Country', countryName(p.country)],
    ['Joined', dayYear(p.joined)],
    ...(p.role === 'teacher' ? ([['Teacher check', p.teacher_checked ? 'Checked by Maple' : 'Not checked yet']] as [string, string][]) : []),
    ...(p.role === 'student' ? ([['Guardian consent', GUARDIAN[p.guardian_status] ?? words(p.guardian_status)]] as [string, string][]) : []),
    ...p.schools.map((m, i): [string, string] => [i === 0 ? 'Schools' : '', `${m.name}: ${words(m.role).toLowerCase()}, ${m.status}${m.primary ? ' (primary)' : ''}`]),
    ...(p.schools.length === 0 ? ([['Schools', p.school ? `${p.school}, through a child` : 'None']] as [string, string][]) : []),
    ...p.family.map((f, i): [string, string] => [i === 0 ? 'Family' : '', `${f.name} (${f.kind}, ${CONSENTS[f.consent] ?? words(f.consent).toLowerCase()})`]),
  ];
  return (
    <FormSheet visible title={personName(p)} onClose={onClose}>
      {rows.map(([label, value], i) => (
        <View key={`${label}-${value}`} style={[s.row, i > 0 && label !== '' && s.line]}>
          <Text style={[s.quiet, s.label]}>{label}</Text>
          <Text style={[s.text, s.fill]}>{value}</Text>
        </View>
      ))}
    </FormSheet>
  );
}

export function ExportSheet({ what, note = 'Email addresses are masked in the file.', save, onClose }: { what: string; note?: string; save: (reason: string) => Promise<string>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (tooShort(reason)) return setProblem(SHORT);
    setBusy(true);
    const why = await save(reason.trim());
    setBusy(false);
    if (why) return setProblem(why);
    toast('Exported. It is in the audit log.');
    onClose();
  };
  return (
    <FormSheet visible title="Export CSV" onClose={onClose}>
      <Text style={s.text}>{`${what} ${note}`}</Text>
      <ReasonField value={reason} onChange={setReason} />
      <FormMessage text={problem} />
      <PrimaryButton label="Export CSV" busy={busy} onPress={send} />
    </FormSheet>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  text: { fontSize: 14, lineHeight: 20, color: Maple.navy },
  strong: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: Maple.navy },
  quiet: { fontSize: 13, lineHeight: 20, color: Maple.secondary },
  label: { width: 120 },
  row: { flexDirection: 'row', gap: Space.sm, paddingVertical: 7 },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
});
