/**
 * The Institutions page's dialogs, in the invoice dialogs' look: Add School (name, town, country, the admin's email
 * and plan, as the design's Add School describes it) and Filters (country, plan and owner).
 */
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { COUNTRIES, type Plan } from '@/features/command/logic/institutions';
import { Btn } from '@/features/portal/PortalParts';
import { MUTED } from '@/features/portal/tokens';

import { Chips, Frame, modalStyles as styles } from './InvoiceModals';

export interface NewSchool {
  name: string;
  town: string;
  /** The country's code ("UG"). */
  country: string;
  email: string;
  plan: Plan;
}

/** Which schools the table lists; '' is every one. */
export interface SchoolFilter {
  country: string;
  plan: string;
  owner: string;
}

export const NO_FILTER: SchoolFilter = { country: '', plan: '', owner: '' };

const COUNTRY_CODES = Object.keys(COUNTRIES).filter((c) => c !== 'XX');
const PLANS: readonly { label: string; plan: Plan }[] = [
  { label: 'No plan yet', plan: '' },
  { label: 'Standard', plan: 'Standard' },
  { label: 'Pro Plan', plan: 'Pro Plan' },
  { label: 'Enterprise', plan: 'Enterprise' },
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What is wrong with a new school, as the API would say it, or nothing. */
export function newSchoolProblem(n: NewSchool): string | undefined {
  if (!n.name.trim()) return 'Give the school’s name.';
  if (n.email.trim() && !EMAIL.test(n.email.trim())) return 'The admin’s email doesn’t look right.';
  return undefined;
}

/** Add a school to the pipeline; it starts registered. */
export function AddSchoolModal({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (n: NewSchool) => Promise<string | undefined> }) {
  const [name, setName] = useState('');
  const [town, setTown] = useState('');
  const [country, setCountry] = useState(COUNTRY_CODES[0]);
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState(PLANS[0].label);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => {
    setName('');
    setTown('');
    setEmail('');
    setPlan(PLANS[0].label);
    setError('');
    onClose();
  };
  if (!open) return null;
  const add = async () => {
    if (busy) return;
    const n: NewSchool = { name: name.trim(), town: town.trim(), country, email: email.trim(), plan: PLANS.find((p) => p.label === plan)?.plan ?? '' };
    const problem = newSchoolProblem(n);
    if (problem) return setError(problem);
    setBusy(true);
    const err = await onAdd(n);
    setBusy(false);
    if (err) return setError(err);
    close();
  };
  return (
    <Frame visible title="Add School" onClose={close}>
      <Text style={styles.body}>The school joins the pipeline as registered. Teachers who already use Maple there make it a bottom-up opportunity.</Text>
      <Text style={styles.label}>School name</Text>
      <TextInput style={styles.field} value={name} onChangeText={setName} placeholder="Mount Elgon Academy" placeholderTextColor={MUTED} accessibilityLabel="School name" />
      <Text style={styles.label}>Town</Text>
      <TextInput style={styles.field} value={town} onChangeText={setTown} placeholder="Mbale" placeholderTextColor={MUTED} accessibilityLabel="Town" />
      <Text style={styles.label}>Country</Text>
      <Chips items={COUNTRY_CODES.map((c) => COUNTRIES[c])} active={COUNTRIES[country]} onPick={(v) => setCountry(COUNTRY_CODES.find((c) => COUNTRIES[c] === v) ?? country)} label="Country" />
      <Text style={styles.label}>Admin email</Text>
      <TextInput style={styles.field} value={email} onChangeText={setEmail} placeholder="head@school.example" placeholderTextColor={MUTED} keyboardType="email-address" autoCapitalize="none" accessibilityLabel="Admin email" />
      <Text style={styles.label}>Plan</Text>
      <Chips items={PLANS.map((p) => p.label)} active={plan} onPick={setPlan} label="Plan" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.btns}>
        <Btn label="Cancel" kind="outline" onPress={close} height={44} style={styles.flex} />
        <Pressable style={styles.confirm} onPress={add} accessibilityRole="button" accessibilityLabel="Add School">
          <Text style={styles.confirmText}>Add School</Text>
        </Pressable>
      </View>
    </Frame>
  );
}

const ALL = 'All';

/** Filter the table by country, plan and owner. */
export function FiltersModal({ open, owners, value, onClose, onApply }: { open: boolean; owners: readonly string[]; value: SchoolFilter; onClose: () => void; onApply: (f: SchoolFilter) => void }) {
  const [f, setF] = useState(value);
  if (!open) return null;
  const pick = (k: keyof SchoolFilter) => (v: string) => setF((x) => ({ ...x, [k]: v === ALL ? '' : v }));
  const countries = [ALL, ...COUNTRY_CODES.map((c) => COUNTRIES[c])];
  const plans = [ALL, ...PLANS.map((p) => p.label)];
  return (
    <Frame visible title="Filters" onClose={onClose}>
      <Text style={styles.label}>Country</Text>
      <Chips items={countries} active={f.country ? COUNTRIES[f.country] : ALL} onPick={(v) => pick('country')(COUNTRY_CODES.find((c) => COUNTRIES[c] === v) ?? ALL)} label="Country" />
      <Text style={styles.label}>Plan</Text>
      <Chips items={plans} active={f.plan || ALL} onPick={pick('plan')} label="Plan" />
      <Text style={styles.label}>Owner</Text>
      <Chips items={[ALL, ...owners]} active={f.owner || ALL} onPick={pick('owner')} label="Owner" />
      <View style={styles.btns}>
        <Btn label="Clear" kind="outline" onPress={() => setF(NO_FILTER)} height={44} style={styles.flex} />
        <Pressable
          style={styles.confirm}
          onPress={() => {
            onApply(f);
            onClose();
          }}
          accessibilityRole="button"
          accessibilityLabel="Show schools"
        >
          <Text style={styles.confirmText}>Show schools</Text>
        </Pressable>
      </View>
    </Frame>
  );
}

/** Whether a school is listed under the filter. A plan of "No plan yet" lists the schools with none. */
export function filtered(s: { flag: string; plan: string; owner: string }, f: SchoolFilter): boolean {
  const plan = PLANS.find((p) => p.label === f.plan);
  return (!f.country || s.flag === f.country) && (!f.plan || s.plan === (plan?.plan ?? f.plan)) && (!f.owner || s.owner === f.owner);
}
