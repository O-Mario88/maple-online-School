/** The Assignment Workspace's data and rules, apart from how it is drawn. */
import type { Picture } from '@/components/picture';
import type { WorkOfFile } from '@/features/files/open-file';
import type { components } from '@/lib/api/schema';
import { schoolDay, shortDate, timeOfDay } from '@/lib/format/dates';
import type { LocalFile } from '@/lib/network/feedback-media';
import { hasWriting } from '@/lib/solution-text';

type ApiWork = components['schemas']['AssignmentWork'];
export type WorkFile = components['schemas']['AssignmentFile'];
export type WorkUpload = components['schemas']['AssignmentUpload'];
export type Draft = components['schemas']['AssignmentDraft'];
export type Standing = components['schemas']['AssignmentStanding'];
export type Thinking = components['schemas']['AssignmentThinking'];
export type WorkResource = ApiWork['resources'][number];
export type UploadKind = WorkUpload['kind'];

/** One piece of work as the page draws it. */
export interface WorkPage extends Omit<ApiWork, 'diagram' | 'graph'> {
  readonly diagram: Picture | null;
  /** Where the assignment's own picture is, for the typed page; '' when it has none. */
  readonly graph: string;
}

/** What the page can do with the work: on the API in the real app, on the sample in the design build. */
export interface WorkActions {
  /**
   * Saves over the version last read and answers the new one. Both this and a hand-in are turned away with a
   * ChangedElsewhereError when another device saved since.
   */
  readonly save: (draft: Draft, version: string) => Promise<string>;
  readonly submit: (draft: Draft, version: string) => Promise<void>;
  /** Opens timed work and sets its clock going. */
  readonly start: () => Promise<void>;
  /** The work as Maple holds it now. */
  readonly readAgain: () => Promise<WorkPage>;
  readonly upload: (kind: UploadKind, file: LocalFile, seconds?: number) => Promise<void>;
  readonly remove: (upload: number) => Promise<void>;
  /** Opens a file in its own tab, or the phone's share sheet. */
  readonly open: (file: WorkOfFile, about: { among?: readonly WorkOfFile[]; about: string; voice?: string }) => Promise<void>;
  /** An address this device can draw a picture or play a recording from. */
  readonly address: (upload: WorkUpload) => Promise<string>;
}

export type PageTab = 'instructions' | 'work' | 'submit' | 'feedback';
export type WorkTab = 'text' | 'code' | 'files' | 'scanner' | 'viva';

/** What is typed into the page. */
export interface Typed {
  readonly solution: string;
  readonly final_answer: string;
  readonly code: string;
  readonly code_language: string;
}

/** The learner's own notes before the solution. */
export interface Thoughts {
  readonly understanding: string;
  readonly plan: string;
}

/** The longest note the API keeps. */
export const MAX_THOUGHT = 2000;

/** Work under exam conditions shows no steps to fill in; the learner looks back on it once it is marked, as on any other. */
export const thinksFirst = (thinking: Thinking | null): thinking is Thinking => thinking !== null && thinking.mode !== 'exam';

const DAY_MS = 24 * 60 * 60 * 1000;
const KB = 1024;
const JUST_NOW_MS = 60 * 1000;

const daysTo = (at: string, now: Date) => Math.round((Date.parse(schoolDay(at)) - Date.parse(schoolDay(now))) / DAY_MS);
const dayName = (at: string, now: Date) => ({ '-1': 'yesterday', 0: 'today', 1: 'tomorrow' })[daysTo(at, now)] ?? shortDate(at, now);

/** "Due today 23:59", "Due Fri 18 Dec 16:00", or "Was due yesterday 23:59". */
export function dueText(at: string | null, now: Date = new Date()): string {
  if (!at) return 'No due date';
  return `${Date.parse(at) < now.getTime() ? 'Was due' : 'Due'} ${dayName(at, now)} ${timeOfDay(at)}`;
}

/** "today at 16:42", for a hand-in. */
export const whenText = (at: string, now: Date = new Date()): string => `${dayName(at, now)} at ${timeOfDay(at)}`;

export function savedText(at: string | null, now: Date = new Date()): string {
  if (!at) return 'Saved as you type';
  return now.getTime() - Date.parse(at) < JUST_NOW_MS ? 'Saved just now' : `Saved ${daysTo(at, now) === 0 ? '' : `${dayName(at, now)} `}${timeOfDay(at)}`;
}

export function sizeText(bytes: number): string {
  if (bytes < KB) return `${bytes} B`;
  return bytes < KB * KB ? `${Math.round(bytes / KB)} KB` : `${(bytes / KB / KB).toFixed(1)} MB`;
}

/** 0:42 */
export function clockText(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function progressOf(checks: readonly { done: boolean }[]): { done: number; total: number; percent: number } {
  const done = checks.filter((c) => c.done).length;
  return { done, total: checks.length, percent: checks.length ? Math.round((done / checks.length) * 100) : 0 };
}

export type Missing = 'work' | 'viva' | 'unsent';

/**
 * What the work still needs before it can go in; the API holds the same rule. Work set as a viva needs only its
 * recording. `unsent` is a recording this device still holds.
 */
export function missingFrom(typed: Typed, uploads: readonly WorkUpload[], viva: Pick<WorkPage['viva'], 'required' | 'alone'>, unsent = false): Missing[] {
  const has = (kind: UploadKind) => uploads.some((u) => u.kind === kind);
  const work = viva.alone || hasWriting(typed.solution) || typed.final_answer.trim() !== '' || typed.code.trim() !== '' || has('scan') || has('file');
  const spoken: Missing[] = unsent ? ['unsent'] : viva.required && !has('voice') ? ['viva'] : [];
  return [...(work ? [] : (['work'] as const)), ...spoken];
}

/** Whether the clock of timed work is the learner's to beat: not once it is handed in, nor when it is back for changes. */
const againstTheClock = (work: Pick<WorkPage, 'timed' | 'status' | 'returned'>): boolean => work.timed !== null && work.returned === null && (work.status === 'due' || work.status === 'draft');

/** The time the learner has now; null for work with no limit, and once the limit no longer counts. */
export const runningTime = (work: Pick<WorkPage, 'timed' | 'status' | 'returned'>): WorkPage['timed'] => (againstTheClock(work) ? work.timed : null);

/** Timed work the learner has not started, so Maple has not sent what the task is. */
export const waitsToStart = (work: Pick<WorkPage, 'timed' | 'status' | 'returned'>): boolean => runningTime(work)?.started_at === null;

/** Why nothing more can be handed in; said beside a greyed Submit assignment. */
export const CLOSED = 'This assignment has closed, so work can no longer be submitted.';

export function missingText(missing: readonly Missing[]): string {
  if (missing.length === 2) return `Add your work and ${missing[1] === 'unsent' ? 'send' : 'record'} your viva, then submit.`;
  if (missing[0] === 'unsent') return 'Your viva is not sent yet. Send it or remove it, then submit.';
  return missing[0] === 'work' ? 'Type your solution, scan your pages or upload a file, then submit.' : 'Record your viva, then submit.';
}

/** Where a file in "Files to submit" is changed. */
/** The subjects whose work can be code. */
const COMPUTING = /comput|\bict\b|information and communication|programming|coding/i;
/** Pages of written work one piece of work holds (as the server does). */
export const MAX_PAGES = 6;

/** Whether the work can be answered in code: a computing subject's, one that gives code or its output, or one with code in it. */
export function takesCode(work: Pick<WorkPage, 'subject' | 'code' | 'expected_output'>): boolean {
  return COMPUTING.test(work.subject) || work.code.trim() !== '' || work.expected_output.trim() !== '';
}

/** Whether the work has a viva: its teacher asked for one, or the learner has recorded one. */
export function takesViva(work: Pick<WorkPage, 'viva' | 'uploads'>): boolean {
  return work.viva.required || work.uploads.some((u) => u.kind === 'voice');
}

/** The files to turn through from the one opened: the work's own, its scanned pages, or the files added to it. */
export function besideFile(work: Pick<WorkPage, 'files' | 'uploads'>, path: string): WorkOfFile[] {
  const of = (kind: UploadKind, name: (u: WorkUpload, i: number) => string) => work.uploads.filter((u) => u.kind === kind).map((u, i) => ({ path: u.path, name: name(u, i), addedAt: u.created_at }));
  const lists = [work.files.map((f) => ({ path: f.path, name: f.name, addedAt: f.added_at })), of('scan', (_, i) => `Page ${i + 1}.jpg`), of('file', (u) => u.filename)];
  return lists.find((l) => l.some((f) => f.path === path)) ?? [];
}

export function tabFor(file: WorkFile): WorkTab {
  if (file.key === 'solution') return 'text';
  if (file.key === 'scans') return 'scanner';
  return file.kind === 'audio' ? 'viva' : 'files';
}
