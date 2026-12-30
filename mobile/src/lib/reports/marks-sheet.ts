import type { components } from '@/lib/api/schema';

import { FORMATIVE_MAX, parseMark, SUMMATIVE_MAX } from './marks';

export type SheetLearner = components['schemas']['TermMarksLearner'];
export type Part = 'classwork' | 'exam';
export type Boxes = Record<Part, string>;
/** What the teacher has typed, by learner. */
export type Typed = Readonly<Record<number, Partial<Boxes>>>;

export interface SheetEntry { student: number; classwork: number; exam: number }

const text = (value: number | null | undefined): string => (value == null ? '' : String(value));
const hasMark = (l: SheetLearner): boolean => l.classwork != null || l.exam != null || l.whole != null;

/** A learner's two boxes: what is typed, else the mark that stands, else what their marked work this term gives. */
export function boxesOf(l: SheetLearner, typed: Partial<Boxes> | undefined): Boxes {
  const start = hasMark(l) ? l : l.work;
  return { classwork: typed?.classwork ?? text(start?.classwork), exam: typed?.exam ?? text(start?.exam) };
}

/** The new and changed marks to save, and the first learner's boxes that stop them being saved. */
export function marksToSave(learners: readonly SheetLearner[], typed: Typed): { entries: SheetEntry[]; problem: string | null } {
  const entries: SheetEntry[] = [];
  for (const l of learners) {
    if (l.published) continue;
    const boxes = boxesOf(l, typed[l.student]);
    const both = boxes.classwork.trim() !== '' && boxes.exam.trim() !== '';
    if (!both) {
      const touched = typed[l.student] !== undefined;
      const empty = boxes.classwork.trim() === '' && boxes.exam.trim() === '';
      // A mark that stands can be changed here but not taken away.
      if (touched && (!empty || l.classwork != null)) return { entries: [], problem: `${l.name} needs both classwork and an exam mark.` };
      continue;
    }
    const classwork = parseMark(boxes.classwork, FORMATIVE_MAX);
    const exam = parseMark(boxes.exam, SUMMATIVE_MAX);
    if (classwork === null || exam === null) {
      return { entries: [], problem: `${l.name}: classwork is from 0 to ${FORMATIVE_MAX} and the exam from 0 to ${SUMMATIVE_MAX}.` };
    }
    if (classwork !== l.classwork || exam !== l.exam) entries.push({ student: l.student, classwork, exam });
  }
  return { entries, problem: null };
}

/** What to say under a learner's boxes, or undefined when they show the mark that stands. */
export function lineNote(l: SheetLearner, typed: Partial<Boxes> | undefined): string | undefined {
  if (l.published) return `${l.whole != null ? `The mark is ${l.whole} out of 100. ` : ''}Their report card is published, so this mark is locked.`;
  if (typed !== undefined) return undefined;
  if (l.whole != null) return `The mark is ${l.whole} out of 100. Fill in both boxes to replace it.`;
  if (hasMark(l) || !l.work) return undefined;
  const notes: string[] = [];
  if (l.work.classwork != null || l.work.exam != null) notes.push('From this term’s marked work. Not saved yet.');
  if (l.work.waiting > 0) notes.push(l.work.waiting === 1 ? '1 piece is waiting to be marked.' : `${l.work.waiting} pieces are waiting to be marked.`);
  return notes.length > 0 ? notes.join(' ') : undefined;
}
