/**
 * The Settings page's sheets in real builds: invite staff (one, or a pasted list for Import), a person's actions
 * (change position, suspend or reactivate, send a password-reset link, resend an invitation, remove from the school),
 * the exports, and the System Settings. Each sends to the Go API and says what happened in the API's words.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, ErrorText } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { BODY, NAVY } from '@/features/portal/tokens';
import { SelectBox } from '@/features/school/kit/AdminKit';
import { Input, TextArea } from '@/features/shared/DesignForm';
import { saveFile } from '@/lib/files/save-file';
import type { components } from '@/lib/api/schema';
import { toast } from '@/lib/toast';

import type { LogFilter, SettingsActions } from './settings-api';
import type { SettingsUser } from './settings-data';

type System = components['schemas']['SchoolSystemSettings'];
/** A position a person can be invited to or moved to. */
export interface PositionChoice {
  key: string;
  name: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_INVITES = 200;

/** Add User (one email) or Import (a pasted list): everyone joins pending at one position. */
export function InviteSheet({ visible, many, positions, act, onClose }: { visible: boolean; many: boolean; positions: readonly PositionChoice[]; act: SettingsActions; onClose: () => void }) {
  const [text, setText] = useState('');
  const [role, setRole] = useState(positions.find((p) => p.key === 'class_teacher')?.name ?? positions[0]?.name ?? '');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const emails = [...new Set(text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
    const bad = emails.find((e) => !EMAIL.test(e));
    const position = positions.find((p) => p.name === role);
    if (!emails.length || bad || !position) {
      setProblem(bad ? `${bad} isn’t an email address.` : 'Give at least one email address and a position.');
      return;
    }
    if (emails.length > MAX_INVITES) {
      setProblem(`Invite up to ${MAX_INVITES} people at a time.`);
      return;
    }
    setBusy(true);
    const r = await act.invite(emails, position.key);
    setBusy(false);
    if (!r.data) {
      setProblem(r.error ?? '');
      return;
    }
    toast(r.data.detail);
    setText('');
    setProblem('');
    onClose();
  };
  return (
    <Sheet visible={visible} title={many ? 'Import Staff' : 'Add User'} onClose={onClose}>
      <View style={styles.sheet}>
        {many ? (
          <TextArea label="Email addresses" hint="Paste a column from a spreadsheet: one address per line, or separated by commas." value={text} onChangeText={setText} placeholder="name@school.ac.ug" autoCapitalize="none" />
        ) : (
          <Input label="Email address" value={text} onChangeText={setText} placeholder="name@school.ac.ug" autoCapitalize="none" keyboardType="email-address" />
        )}
        <SelectBox label="Position" value={role} options={positions.map((p) => p.name)} onChange={setRole} />
        <Text style={styles.note}>They join as pending and set their password with “Forgot password”. Finance positions are set up with Maple, not here.</Text>
        {problem ? <ErrorText message={problem} /> : null}
        <Button label={many ? 'Send Invitations' : 'Send Invitation'} icon="send" busy={busy} onPress={() => void send()} />
      </View>
    </Sheet>
  );
}

/** A person's actions. Finance-only staff have none here: their positions are set up with Maple. */
export function PersonSheet({ user, positions, act, onClose }: { user: SettingsUser | null; positions: readonly PositionChoice[]; act: SettingsActions; onClose: () => void }) {
  const memberships = user?.memberships ?? [];
  const [role, setRole] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState('');
  const close = () => {
    setRole('');
    setConfirm(false);
    onClose();
  };
  const run = async (label: string, calls: (() => Promise<{ error?: string }>)[], said: string) => {
    setBusy(label);
    for (const call of calls) {
      const r = await call();
      if (r.error) {
        setBusy('');
        toast(r.error);
        return;
      }
    }
    setBusy('');
    toast(said);
    close();
  };
  if (!user) return null;
  const first = memberships[0];
  const suspended = user.status === 'Suspended';
  const chosen = positions.find((p) => p.name === role);
  return (
    <Sheet visible title={user.name} onClose={close}>
      <View style={styles.sheet}>
        <Text style={styles.line}>{`${user.email}  ·  ${user.role}  ·  ${user.status}`}</Text>
        {!first ? (
          <Text style={styles.note}>Their finance position is set up with Maple; it can’t be changed here.</Text>
        ) : (
          <>
            <SelectBox label="Change position" value={role || 'Choose a position'} options={positions.map((p) => p.name)} onChange={setRole} />
            {chosen ? (
              <Button label={`Make ${chosen.name}`} icon="check" busy={busy === 'role'} onPress={() => void run('role', [() => act.update(first.id, { role: chosen.key })], `${user.name} is now ${chosen.name}. Logged in the activity log.`)} />
            ) : null}
            {user.status === 'Pending' ? (
              <Button label="Resend Invitation" icon="send" variant="secondary" busy={busy === 'invite'} onPress={() => void run('invite', [() => act.invite([user.email], first.role)], `Invitation sent again to ${user.email}.`)} />
            ) : (
              <Button
                label={suspended ? 'Reactivate' : 'Suspend'}
                icon={suspended ? 'check' : 'lock'}
                variant="secondary"
                busy={busy === 'status'}
                onPress={() => void run('status', memberships.map((m) => () => act.update(m.id, { status: suspended ? 'active' : 'suspended' })), suspended ? `${user.name} can sign in again.` : `${user.name} is suspended and can’t open this school.`)}
              />
            )}
            <Button label="Send Password Reset Link" icon="mail" variant="secondary" busy={busy === 'reset'} onPress={() => void run('reset', [() => act.resetLink(user.email)], `A reset link is on its way to ${user.email}.`)} />
            {confirm ? (
              <Button label={`Confirm: remove ${user.name}`} icon="trash" variant="danger" busy={busy === 'remove'} onPress={() => void run('remove', memberships.map((m) => () => act.remove(m.id)), `${user.name} was removed from the school. Logged in the activity log.`)} />
            ) : (
              <Button label="Remove from School" icon="trash" variant="secondary" onPress={() => setConfirm(true)} />
            )}
          </>
        )}
      </View>
    </Sheet>
  );
}

/** The ⋯ menu: the people and the activity log, as CSV. */
export function ExportSheet({ visible, filter, act, onClose }: { visible: boolean; filter: LogFilter; act: SettingsActions; onClose: () => void }) {
  const [busy, setBusy] = useState('');
  const save = async (label: string, name: string, get: () => Promise<{ data?: ArrayBuffer; error?: string }>) => {
    setBusy(label);
    const r = await get();
    setBusy('');
    if (!r.data) {
      toast(r.error ?? '');
      return;
    }
    const problem = await saveFile(name, r.data, 'text/csv');
    toast(problem ?? `${name} downloaded.`);
    onClose();
  };
  return (
    <Sheet visible={visible} title="Export" onClose={onClose}>
      <View style={styles.sheet}>
        <Button label="Export Users (CSV)" icon="download" busy={busy === 'people'} onPress={() => void save('people', 'school-users.csv', act.peopleCsv)} />
        <Button label="Export Activity Log (CSV)" icon="download" variant="secondary" busy={busy === 'log'} onPress={() => void save('log', 'school-activity.csv', () => act.logCsv(filter))} />
        <Text style={styles.note}>The activity log exports with the filters you chose.</Text>
      </View>
    </Sheet>
  );
}

const ZONES: readonly { key: System['time_zone']; label: string }[] = [
  { key: 'Africa/Kampala', label: 'Kampala, East Africa Time (UTC+3)' },
  { key: 'Africa/Nairobi', label: 'Nairobi, East Africa Time (UTC+3)' },
  { key: 'Africa/Dar_es_Salaam', label: 'Dar es Salaam, East Africa Time (UTC+3)' },
  { key: 'Africa/Kigali', label: 'Kigali, Central Africa Time (UTC+2)' },
];

/** System Settings: the languages, the time zone and how many years the school keeps records. */
export function SystemSheet({ visible, system, act, onClose }: { visible: boolean; system: System; act: SettingsActions; onClose: () => void }) {
  const [languages, setLanguages] = useState(system.languages.join(', '));
  const [zone, setZone] = useState(ZONES.find((z) => z.key === system.time_zone)?.label ?? ZONES[0].label);
  const [years, setYears] = useState(String(system.retention_years));
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const n = Number(years);
    if (!Number.isInteger(n)) {
      setProblem('Give the years as a whole number.');
      return;
    }
    setBusy(true);
    const r = await act.saveSystem({
      languages: languages.split(',').map((l) => l.trim()).filter(Boolean),
      time_zone: ZONES.find((z) => z.label === zone)?.key ?? 'Africa/Kampala',
      retention_years: n,
    });
    setBusy(false);
    if (!r.data) {
      setProblem(r.error ?? '');
      return;
    }
    toast('System settings saved. Logged in the activity log.');
    setProblem('');
    onClose();
  };
  return (
    <Sheet visible={visible} title="System Settings" onClose={onClose}>
      <View style={styles.sheet}>
        <SelectBox label="Time zone" value={zone} options={ZONES.map((z) => z.label)} onChange={setZone} />
        <Input label="Languages" value={languages} onChangeText={setLanguages} placeholder="English, Luganda" />
        <Input label="Keep records for (years)" value={years} onChangeText={setYears} keyboardType="number-pad" />
        <Text style={styles.note}>The years are your school’s own policy; Maple keeps records and doesn’t delete them on it.</Text>
        {problem ? <ErrorText message={problem} /> : null}
        <Button label="Save" icon="check" busy={busy} onPress={() => void save()} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 12 },
  line: { fontSize: 14, color: NAVY },
  note: { fontSize: 12.5, color: BODY },
});
