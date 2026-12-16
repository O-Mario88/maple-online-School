/**
 * The curricula page's own dialogs in a live build, in the invoice dialogs' look: Add Curriculum (the board, grades and
 * region the design's Add Curriculum asks for; it starts as a draft) and a subject's menu (move it between categories
 * or grades, or retire it), as the design's row menu describes.
 */
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Btn } from '@/features/portal/PortalParts';
import { MUTED } from '@/features/portal/tokens';

import { Chips, Frame, modalStyles as styles } from './InvoiceModals';

export interface NewCurriculum {
  short: string;
  name: string;
  board: string;
  region: string;
  gradeRange: string;
}

export interface SubjectChange {
  category: string;
  levels: string;
  retired: boolean;
}

/** The grade spans the design's Add Subject offers. */
export const SUBJECT_LEVELS = ['P1 – P7', 'S1 – S4', 'S1 – S6', 'S5 – S6', 'P1 – S6'];

/** What is wrong with a new curriculum, as the API would say it, or nothing. */
export function newCurriculumProblem(n: NewCurriculum): string | undefined {
  if (!/^[A-Za-z]/.test(n.short.trim())) return 'Give the curriculum a short name that starts with a letter, like CBC.';
  if (!n.region) return 'Choose the curriculum’s region.';
  return undefined;
}

/** Add a curriculum framework; it is a draft until it is first published. */
export function AddCurriculumModal({ open, regions, onClose, onAdd }: { open: boolean; regions: readonly string[]; onClose: () => void; onAdd: (n: NewCurriculum) => Promise<string | undefined> }) {
  const [short, setShort] = useState('');
  const [name, setName] = useState('');
  const [board, setBoard] = useState('');
  const [region, setRegion] = useState(regions[0] ?? '');
  const [gradeRange, setGradeRange] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => {
    setShort('');
    setName('');
    setBoard('');
    setGradeRange('');
    setError('');
    onClose();
  };
  if (!open) return null;
  const add = async () => {
    if (busy) return;
    const n: NewCurriculum = { short: short.trim(), name: name.trim(), board: board.trim(), region, gradeRange: gradeRange.trim() };
    const problem = newCurriculumProblem(n);
    if (problem) return setError(problem);
    setBusy(true);
    const err = await onAdd(n);
    setBusy(false);
    if (err) return setError(err);
    close();
  };
  return (
    <Frame visible title="Add Curriculum" onClose={close}>
      <Text style={styles.body}>The framework starts as a draft. Add its subjects, then publish it so schools can clone it.</Text>
      <Text style={styles.label}>Short name</Text>
      <TextInput style={styles.field} value={short} onChangeText={setShort} placeholder="CBC" placeholderTextColor={MUTED} accessibilityLabel="Short name" />
      <Text style={styles.label}>Full name</Text>
      <TextInput style={styles.field} value={name} onChangeText={setName} placeholder="CBC – Kenya" placeholderTextColor={MUTED} accessibilityLabel="Full name" />
      <Text style={styles.label}>Examining board</Text>
      <TextInput style={styles.field} value={board} onChangeText={setBoard} placeholder="Kenya Institute of Curriculum Development" placeholderTextColor={MUTED} accessibilityLabel="Examining board" />
      <Text style={styles.label}>Grades</Text>
      <TextInput style={styles.field} value={gradeRange} onChangeText={setGradeRange} placeholder="Grade 1 – Grade 12" placeholderTextColor={MUTED} accessibilityLabel="Grades" />
      <Text style={styles.label}>Region</Text>
      <Chips items={regions} active={region} onPick={setRegion} label="Region" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.btns}>
        <Btn label="Cancel" kind="outline" onPress={close} height={44} style={styles.flex} />
        <Pressable style={styles.confirm} onPress={add} accessibilityRole="button" accessibilityLabel="Add Curriculum">
          <Text style={styles.confirmText}>Add Curriculum</Text>
        </Pressable>
      </View>
    </Frame>
  );
}

/** A subject as its menu shows it. */
interface MenuSubject {
  name: string;
  category: string;
  levels: string;
}

interface SubjectMenuProps<S extends MenuSubject> {
  subject: S;
  framework: string;
  categories: readonly string[];
  onClose: () => void;
  onSave: (s: S, change: SubjectChange) => Promise<string | undefined>;
}

/** A subject's menu: move it between categories or grades, or retire it from the template. */
export function SubjectMenuModal<S extends MenuSubject>({ subject, ...rest }: Omit<SubjectMenuProps<S>, 'subject'> & { subject: S | null }) {
  if (!subject) return null;
  return <SubjectMenu key={subject.name} subject={subject} {...rest} />;
}

function SubjectMenu<S extends MenuSubject>({ subject, framework, categories, onClose, onSave }: SubjectMenuProps<S>) {
  const [category, setCategory] = useState(subject.category);
  const [levels, setLevels] = useState(subject.levels);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const spans = SUBJECT_LEVELS.includes(subject.levels) ? SUBJECT_LEVELS : [subject.levels, ...SUBJECT_LEVELS];
  const save = async (retired: boolean) => {
    if (busy) return;
    setBusy(true);
    const err = await onSave(subject, { category, levels, retired });
    setBusy(false);
    if (err) setError(err);
  };
  return (
    <Frame visible title={subject.name} onClose={onClose}>
      <Text style={styles.body}>{`Move ${subject.name} to another category or grades in ${framework}, or retire it from the template.`}</Text>
      <Text style={styles.label}>Category</Text>
      <Chips items={categories} active={category} onPick={setCategory} label="Category" />
      <Text style={styles.label}>Levels</Text>
      <Chips items={spans} active={levels} onPick={setLevels} label="Levels" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.btns}>
        <Btn label="Retire Subject" kind="outline" onPress={() => void save(true)} height={44} style={styles.flex} />
        <Pressable style={styles.confirm} onPress={() => void save(false)} accessibilityRole="button" accessibilityLabel="Save Subject">
          <Text style={styles.confirmText}>Save Subject</Text>
        </Pressable>
      </View>
    </Frame>
  );
}
