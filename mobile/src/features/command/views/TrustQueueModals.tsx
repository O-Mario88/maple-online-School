/**
 * The verification queue's own dialogs in a live build, in the invoice dialogs' look: Filters (country, subject, level,
 * quality score and the AI's confidence, as the design's Filters button describes) and an application's menu (assign
 * it to me, add a note, its audit trail, as the design's row menu describes).
 */
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { blockers, type Check } from '@/features/command/logic/trust';
import { Btn } from '@/features/portal/PortalParts';
import { MUTED } from '@/features/portal/tokens';

import { Chips, Frame, modalStyles as styles } from './InvoiceModals';

export interface QueueFilters {
  country: string;
  subject: string;
  level: string;
  score: string;
  confidence: string;
}

const ANY = { country: 'All Countries', subject: 'All Subjects', level: 'All Levels', score: 'Any Score', confidence: 'Any Confidence' } as const;
export const NO_FILTERS: QueueFilters = { ...ANY };
const SCORES = [ANY.score, '70 and above', '80 and above', '90 and above'];
const CONFIDENCE = [ANY.confidence, 'High Confidence', 'Needs Review'];

interface Filterable {
  country: string;
  subjects: string;
  level: string;
  score: number;
  checks: readonly Check[];
  safeguarding: 'clear' | 'alert';
}

/** The applications the filters let through. */
export function applyQueueFilters<A extends Filterable>(apps: readonly A[], f: QueueFilters): readonly A[] {
  const least = f.score === ANY.score ? 0 : Number.parseInt(f.score, 10);
  return apps.filter(
    (a) =>
      (f.country === ANY.country || a.country === f.country) &&
      (f.subject === ANY.subject || a.subjects === f.subject) &&
      (f.level === ANY.level || a.level === f.level) &&
      a.score >= least &&
      (f.confidence === ANY.confidence || (blockers(a).length > 0) === (f.confidence === 'Needs Review')),
  );
}

/** How many filters are set. */
export const filtersSet = (f: QueueFilters) => (Object.keys(ANY) as (keyof QueueFilters)[]).filter((k) => f[k] !== ANY[k]).length;

const choices = (first: string, values: readonly string[]) => [first, ...[...new Set(values)].sort((a, b) => a.localeCompare(b))];

/** Filter the queue by country, subject, level, quality score and the AI's confidence. */
export function QueueFiltersModal({ open, apps, filters, onApply, onClose }: { open: boolean; apps: readonly Filterable[]; filters: QueueFilters; onApply: (f: QueueFilters) => void; onClose: () => void }) {
  if (!open) return null;
  return <FiltersForm apps={apps} filters={filters} onApply={onApply} onClose={onClose} />;
}

function FiltersForm({ apps, filters, onApply, onClose }: { apps: readonly Filterable[]; filters: QueueFilters; onApply: (f: QueueFilters) => void; onClose: () => void }) {
  const [f, setF] = useState(filters);
  const set = (key: keyof QueueFilters) => (value: string) => setF((was) => ({ ...was, [key]: value }));
  return (
    <Frame visible title="Filters" onClose={onClose}>
      <Text style={styles.label}>Country</Text>
      <Chips items={choices(ANY.country, apps.map((a) => a.country))} active={f.country} onPick={set('country')} label="Country" />
      <Text style={styles.label}>Subject</Text>
      <Chips items={choices(ANY.subject, apps.map((a) => a.subjects))} active={f.subject} onPick={set('subject')} label="Subject" />
      <Text style={styles.label}>Level</Text>
      <Chips items={choices(ANY.level, apps.map((a) => a.level))} active={f.level} onPick={set('level')} label="Level" />
      <Text style={styles.label}>Quality score</Text>
      <Chips items={SCORES} active={f.score} onPick={set('score')} label="Quality score" />
      <Text style={styles.label}>AI confidence</Text>
      <Chips items={CONFIDENCE} active={f.confidence} onPick={set('confidence')} label="AI confidence" />
      <View style={styles.btns}>
        <Btn label="Clear" kind="outline" onPress={() => setF(NO_FILTERS)} height={44} style={styles.flex} />
        <Pressable
          style={styles.confirm}
          onPress={() => {
            onApply(f);
            onClose();
          }}
          accessibilityRole="button"
          accessibilityLabel="Apply Filters">
          <Text style={styles.confirmText}>Apply Filters</Text>
        </Pressable>
      </View>
    </Frame>
  );
}

export interface QueueMenuApp {
  name: string;
  id: string;
}

interface QueueMenuProps {
  app: QueueMenuApp;
  assignedTo: string;
  trail: readonly string[];
  onAssign: (a: QueueMenuApp) => Promise<string | undefined>;
  onNote: (a: QueueMenuApp, note: string) => Promise<string | undefined>;
  onClose: () => void;
}

/** An application's menu: assign it to me, add a note and its audit trail. */
export function QueueMenuModal({ app, ...rest }: Omit<QueueMenuProps, 'app'> & { app: QueueMenuApp | null }) {
  if (!app) return null;
  return <QueueMenu key={app.id} app={app} {...rest} />;
}

function QueueMenu({ app, assignedTo, trail, onAssign, onNote, onClose }: QueueMenuProps) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (send: () => Promise<string | undefined>, after?: () => void) => {
    if (busy) return;
    setBusy(true);
    const err = await send();
    setBusy(false);
    setError(err ?? '');
    if (!err) after?.();
  };
  const addNote = () => {
    if (!note.trim()) return setError('Write the note first.');
    void run(
      () => onNote(app, note.trim()),
      () => setNote(''),
    );
  };
  return (
    <Frame visible title={`More for ${app.name}`} onClose={onClose}>
      <Text style={styles.body}>{assignedTo ? `Assigned to ${assignedTo}.` : 'Nobody has taken this application on yet.'}</Text>
      <Btn label="Assign to Me" kind="outline" onPress={() => void run(() => onAssign(app))} height={44} />
      <Text style={styles.label}>Add note</Text>
      <TextInput style={styles.field} value={note} onChangeText={setNote} placeholder="e.g. Called the referee; waiting on a reply" placeholderTextColor={MUTED} accessibilityLabel="Note" multiline />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.btns}>
        <Btn label="Close" kind="outline" onPress={onClose} height={44} style={styles.flex} />
        <Pressable style={styles.confirm} onPress={addNote} accessibilityRole="button" accessibilityLabel="Add Note">
          <Text style={styles.confirmText}>Add Note</Text>
        </Pressable>
      </View>
      <Text style={styles.label}>Audit trail</Text>
      {trail.length ? (
        trail.map((line, i) => (
          <Text key={i} style={styles.body}>
            {line}
          </Text>
        ))
      ) : (
        <Text style={styles.body}>No decisions or notes yet.</Text>
      )}
    </Frame>
  );
}
