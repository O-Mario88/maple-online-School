/** The Academic Structure page's sample, answering its year picker, forms and export in the design build as the API does in real ones. */
import { useCallback, useMemo, useState } from 'react';

import { csv } from '@/lib/files/csv';
import { saveCsv } from '@/lib/files/save-csv';
import { toast } from '@/lib/toast';

import { type Imported, importedLine, type Structure, type StructureLive, type Writes, type TermClosing } from './structure';

type Kind = keyof Writes;

const nextId = (rows: readonly { id: number }[]) => rows.reduce((top, r) => Math.max(top, r.id), 0) + 1;

/** Puts a row in a list in place of the one with its id, or at the end. */
function put<T extends { id: number }>(rows: readonly T[], row: T): T[] {
  return rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row];
}

function withCampus(s: Structure, id: number, b: Writes['campus']): Structure {
  const was = s.campuses.find((c) => c.id === id);
  const row = { id: id || nextId(s.campuses), name: '', district: '', school_type: 'secondary' as const, boarding: 'day' as const, is_main: false, is_active: true, enrolled: 0, ...was, ...b };
  return { ...s, campuses: put(row.is_main ? s.campuses.map((c) => ({ ...c, is_main: false })) : s.campuses, row) };
}

function withYear(s: Structure, id: number, b: Writes['year']): Structure {
  const was = s.years.find((y) => y.id === id);
  const { is_current: current, ...rest } = b;
  const row = { id: id || nextId(s.years), name: '', start_date: '', end_date: '', terms: 0, status: 'upcoming' as Structure['years'][number]['status'], ...was, ...rest };
  const others = current ? s.years.map((y) => (y.status === 'current' ? { ...y, status: 'closed' as const } : y)) : s.years;
  return { ...s, years: put(others, current ? { ...row, status: 'current' } : row) };
}

function withTerm(s: Structure, id: number, b: Writes['term']): Structure {
  const was = s.terms.find((t) => t.id === id);
  const { is_current: current, breaks, ...rest } = b;
  const row = {
    id: id || nextId(s.terms),
    year_id: s.year,
    name: '',
    start_date: '',
    end_date: '',
    progress: 0,
    closed: false,
    status: 'upcoming' as Structure['terms'][number]['status'],
    ...was,
    ...rest,
    breaks: breaks ? breaks.map((x, i) => ({ id: i + 1, ...x })) : (was?.breaks ?? []),
  };
  const others = current ? s.terms.map((t) => (t.status === 'active' ? { ...t, status: 'completed' as const } : t)) : s.terms;
  return { ...s, terms: put(others, current ? { ...row, status: 'active' } : row) };
}

function withStream(s: Structure, id: number, b: Writes['stream']): Structure {
  const was = s.streams.find((x) => x.id === id);
  const merged = { id: id || nextId(s.streams), name: '', class_level_id: 0, teacher_id: 0, capacity: null, enrolled: 0, campus_id: null, pathway: '', is_active: true, ...was, ...b };
  const level = s.levels.find((l) => l.classes.some((c) => c.id === merged.class_level_id));
  const row = {
    ...merged,
    class_level: level?.classes.find((c) => c.id === merged.class_level_id)?.name ?? '',
    level_id: level?.id ?? 0,
    teacher: s.teachers.find((t) => t.id === merged.teacher_id)?.name ?? '',
    campus: s.campuses.find((c) => c.id === merged.campus_id)?.name ?? '',
  };
  return { ...s, streams: put(s.streams, row) };
}

function withSubjectClass(s: Structure, id: number, b: Writes['subjectClass']): Structure {
  const teacher = s.teachers.find((t) => t.id === b.teacher_id)?.name ?? '';
  const was = s.subject_classes.find((c) => c.id === id);
  if (was) return { ...s, subject_classes: put(s.subject_classes, { ...was, teacher_id: b.teacher_id, teacher }) };
  const stream = s.streams.find((x) => x.id === b.stream_id);
  const subject = s.subjects.find((x) => x.id === b.subject_id)?.name ?? '';
  const row = {
    id: nextId(s.subject_classes),
    name: `${subject} ${stream?.name ?? ''}`,
    level_id: stream?.level_id ?? 0,
    stream_id: b.stream_id,
    stream: stream?.name ?? '',
    subject_id: b.subject_id,
    subject,
    teacher_id: b.teacher_id,
    teacher,
    curriculum: s.school.authority,
    learners: b.all_learners ? (stream?.enrolled ?? 0) : 0,
  };
  return { ...s, subject_classes: put(s.subject_classes, row) };
}

function withScale(s: Structure, id: number, b: Writes['scale']): Structure {
  const was = s.scales.find((x) => x.id === id);
  const merged = { id: id || nextId(s.scales), name: '', kind: 'letters' as const, level_id: 0, pass_mark: 50, is_active: true, bands: [], ...was, ...b };
  const row = { ...merged, level: s.levels.find((l) => l.id === merged.level_id)?.label ?? '' };
  // One scale is in use for a level.
  const others = row.is_active ? s.scales.map((x) => (x.level_id === row.level_id ? { ...x, is_active: false } : x)) : s.scales;
  return { ...s, scales: put(others, row) };
}

function withFramework(s: Structure, id: number, b: Writes['framework']): Structure {
  const was = s.frameworks.find((x) => x.id === id);
  const { areas, ...rest } = b;
  const merged = { id: id || nextId(s.frameworks), name: '', source: 'school' as const, level_id: 0, levels: [], used_for: [], is_active: true, ...was, ...rest };
  const row = { ...merged, level: s.levels.find((l) => l.id === merged.level_id)?.label ?? '', areas: areas ? areas.map((a) => ({ name: a.name, description: a.description ?? '' })) : (was?.areas ?? []) };
  return { ...s, frameworks: put(s.frameworks, row) };
}

function withSubject(s: Structure, id: number, b: Writes['subject']): Structure {
  return {
    ...s,
    subjects: s.subjects.map((sub) => {
      if (sub.id !== id) return sub;
      const cells = sub.cells.map((c) => {
        const next = b.classes?.find((x) => x.class_level_id === c.class_level_id);
        return next ? { ...c, status: c.locked ? c.status : next.status, periods: next.periods ?? c.periods } : c;
      });
      return { ...sub, name: b.display_name || sub.curriculum_name, code: b.code ?? sub.code, department: b.department ?? sub.department, cells };
    }),
  };
}

/** The sample as it stands once a form is saved. */
export function applySample<K extends Kind>(s: Structure, kind: K, id: number, body: Writes[K]): Structure {
  const by: { [P in Kind]: (s: Structure, id: number, b: Writes[P]) => Structure } = { campus: withCampus, year: withYear, term: withTerm, stream: withStream, subjectClass: withSubjectClass, scale: withScale, framework: withFramework, subject: withSubject };
  return by[kind](s, id, body);
}

const TEMPLATE_BANDS = [
  { label: '4', min: 80, max: 100, descriptor: 'Exceeding' },
  { label: '3', min: 65, max: 79, descriptor: 'Meeting' },
  { label: '2', min: 50, max: 64, descriptor: 'Approaching' },
  { label: '1', min: 0, max: 49, descriptor: 'Beginning' },
];
const TEMPLATE_AREAS = [
  { name: 'Knowledge', description: 'The learner recalls and explains what was taught.' },
  { name: 'Skills', description: 'The learner applies it to a task.' },
  { name: 'Values', description: 'The learner works with care and with others.' },
  { name: 'Communication', description: 'The learner shares the work clearly.' },
];

/** The sample after an import from Maple's template, as the API does it: only a level with no scale in use, or no rubric, gains one. */
export function withTemplate(s: Structure): { s: Structure; added: Imported } {
  let next = s;
  const added = { scales: 0, frameworks: 0 };
  for (const level of s.levels) {
    if (!next.scales.some((x) => x.level_id === level.id && x.is_active)) {
      next = withScale(next, 0, { name: `Maple ${level.label} Scale`, kind: 'descriptors', level_id: level.id, pass_mark: 50, is_active: true, bands: TEMPLATE_BANDS });
      added.scales += 1;
    }
    if (!next.frameworks.some((x) => x.level_id === level.id)) {
      next = withFramework(next, 0, { name: `Maple ${level.label} Competency Rubric`, source: 'maple', level_id: level.id, levels: ['Exceeding', 'Meeting', 'Approaching', 'Beginning'], used_for: ['exercise', 'project'], is_active: true, areas: TEMPLATE_AREAS });
      added.frameworks += 1;
    }
  }
  return { s: next, added };
}

/** The sample's sheet: its streams and the matrix, naming no learner. */
export function sampleSheet(s: Structure): (string | number)[][] {
  return [
    [s.school.name, 'Academic structure'],
    [],
    ['Grade streams'],
    ['Stream', 'Class', 'Class teacher', 'Campus', 'Pathway', 'Seats', 'Learners'],
    ...s.streams.map((x) => [x.name, x.class_level, x.teacher, x.campus, x.pathway, x.capacity ?? '', x.enrolled]),
    [],
    ['Subject matrix'],
    ['Subject', 'Code', 'Department', 'Class', 'Status', 'Periods a week'],
    ...s.subjects.flatMap((sub) => sub.cells.filter((c) => c.status !== 'none').map((c) => [sub.name, sub.code, sub.department, c.class_level, c.status, c.periods])),
  ];
}

function sampleClosing(s: Structure, id: number): TermClosing {
  const name = s.terms.find((t) => t.id === id)?.name ?? '';
  return { term_id: id, name, blocked: '', cards: { done: 3, of: 3 }, not_approved: [], unmarked: 2, registers: { done: 64, of: 64 }, next: null };
}

export function useSampleStructure(sample: Structure, rosters: Readonly<Record<number, readonly string[]>> = {}): { s: Structure; live: StructureLive } {
  const [stored, setStored] = useState(sample);
  const [year, setYear] = useState(sample.year);
  // The sample holds the terms of its own year; another year has none yet.
  const s = useMemo(() => (year === stored.year ? stored : { ...stored, year, terms: [] }), [stored, year]);
  const save = useCallback<StructureLive['save']>(async (kind, id, body) => {
    setStored((was) => applySample(was, kind, id, body));
    return null;
  }, []);
  const exportSheet = () => {
    saveCsv('academic-structure.csv', csv(sampleSheet(s))).catch(() => toast('Could not save the sheet.'));
  };
  const importTemplate = async () => {
    const { s: next, added } = withTemplate(stored);
    setStored(next);
    return importedLine(added);
  };
  const roster = useCallback(async (stream: number) => rosters[stream] ?? [], [rosters]);
  // The sample keeps no marks or registers, so its term is shown as finished and ready to close.
  const closing = useCallback<StructureLive['closing']>(async (id) => sampleClosing(stored, id), [stored]);
  const closeTerm = useCallback<StructureLive['closeTerm']>(async (id) => {
    setStored((was) => ({ ...was, terms: was.terms.map((t) => (t.id === id ? { ...t, status: 'completed' as const, progress: 100, closed: true } : t)) }));
    return null;
  }, []);
  return { s, live: { chooseYear: setYear, save, closing, closeTerm, yearMove: null, moveUp: async () => null, exportSheet, exporting: false, importTemplate, roster } };
}
