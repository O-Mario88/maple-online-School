/**
 * What the learner has saved in Career Compass (careers and programs) and their agreed career
 * actions, while the app is open. Private to the learner: no university sees who saved a program.
 */
import { useSyncExternalStore } from 'react';

import { toast } from '@/lib/toast';

import type { Counseling } from './compass';

export interface CareerAction {
  id: string;
  text: string;
  due: string;
  done: boolean;
  /** What the step is for; a step the learner wrote, or one from before this was kept, has none. */
  source?: StepSource;
}

/** The career, program, scholarship or event a step came from: two programs can share a title. */
export interface StepSource {
  kind: 'career' | 'program' | 'scholarship' | 'event';
  id: string;
  /** The words the step was added with, once the learner has changed them. */
  step?: string;
}

/** Whether `a` is the step that says `text` for that source, even when the learner has since reworded it. */
export const isStep = (a: Pick<CareerAction, 'text' | 'source'>, text: string, source?: StepSource): boolean =>
  (a.source?.step ?? a.text) === text && a.source?.kind === source?.kind && a.source?.id === source?.id;

export interface Saves {
  careers: readonly string[];
  programs: readonly string[];
  institutions: readonly string[];
  actions: readonly CareerAction[];
  /** Event id to the learner's status: registered, or just interested. */
  events: Readonly<Record<string, EventStatus>>;
  scholarships: readonly string[];
  /** Scholarships the learner is planning an application for. */
  scholarshipPlans: readonly string[];
  communities: readonly string[];
}

export type EventStatus = 'registered' | 'interested';
type Extras = 'institutions' | 'events' | 'scholarships' | 'scholarshipPlans' | 'communities';

let state: Saves | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** No saves: a visitor's, or before anyone's have loaded. */
export const EMPTY: Saves = { careers: [], programs: [], institutions: [], actions: [], events: {}, scholarships: [], scholarshipPlans: [], communities: [] };
const snapshot = () => state ?? EMPTY;

/** Whose saves these are (a real build), so a learner who signs in after another never sees theirs. */
let owner: string | undefined;

/**
 * Seeds the saves without replacing anything the learner has changed: once in a sample build, and
 * in a real one whenever another learner's Career Compass loads. A part of the page that doesn't know whose saves they
 * are leaves the ones the page has loaded alone: when each put its own back, they never stopped (audit A65).
 */
export function seedSaves(s: Omit<Saves, Extras> & Partial<Pick<Saves, Extras>>, from?: string): void {
  if (state && (from === undefined || from === owner)) return;
  owner = from;
  unanswered = null;
  state = { ...EMPTY, ...s };
}

/** Takes the saves as the server has them now, with what another device added. */
export function adoptSaves(next: Saves): void {
  if (JSON.stringify(next) !== JSON.stringify(snapshot())) set(next);
}

/** The saves as they are now. */
export const savesNow = (): Saves => snapshot();

const toggle = (list: readonly string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
const set = (next: Saves) => {
  state = next;
  emit();
};

export const toggleCareer = (id: string) => set({ ...snapshot(), careers: toggle(snapshot().careers, id) });
export const toggleProgram = (id: string) => set({ ...snapshot(), programs: toggle(snapshot().programs, id) });
export const toggleInstitution = (id: string) => set({ ...snapshot(), institutions: toggle(snapshot().institutions, id) });
export const toggleScholarship = (id: string) => set({ ...snapshot(), scholarships: toggle(snapshot().scholarships, id) });
export const toggleScholarshipPlan = (id: string) => set({ ...snapshot(), scholarshipPlans: toggle(snapshot().scholarshipPlans, id) });
export const toggleCommunity = (id: string) => set({ ...snapshot(), communities: toggle(snapshot().communities, id) });
/** Sets or clears (null) the learner's status for an event. */
export function setEventStatus(id: string, status: EventStatus | null): void {
  const { [id]: _old, ...rest } = snapshot().events;
  set({ ...snapshot(), events: status ? { ...rest, [id]: status } : rest });
}

/** A change to an event the server hasn't answered yet: what to say when it is kept, and what to put back when it isn't. */
let unanswered: { said: string; before: Saves['events'] } | null = null;
/** True once after a refused change was put back, so putting it back isn't itself sent as a change. */
let putBack = false;
const sameEvents = (a: Saves['events'], b: Readonly<Record<string, string>>) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((id) => a[id] === b[id]);

/**
 * Registers for an event, or cancels, and says so only once it is kept (audit A101, A110: the page said "Registered"
 * while the server refused). A sample build keeps it here, so it says so at once.
 */
export function changeEvent(id: string, status: EventStatus | null, said: string): void {
  const before = unanswered?.before ?? snapshot().events;
  setEventStatus(id, status);
  if (owner === undefined) return toast(said);
  unanswered = { said, before };
}

/** The server's answer to a save holding these events. An answer to an earlier save leaves a newer change waiting. */
export function eventsAnswered(sent: Readonly<Record<string, string>>, kept: boolean): void {
  if (!unanswered || !sameEvents(snapshot().events, sent)) return;
  const { said, before } = unanswered;
  unanswered = null;
  if (kept) return toast(said);
  putBack = true;
  set({ ...snapshot(), events: before });
}

/** Whether the saves just changed only because a refused change was put back. */
export function wasPutBack(): boolean {
  const was = putBack;
  putBack = false;
  return was;
}

export const toggleAction = (id: string) => set({ ...snapshot(), actions: snapshot().actions.map((a) => (a.id === id ? { ...a, done: !a.done } : a)) });
/** Adds a step under an id of its own: several added at once (a registered event each) used to share the time as theirs (audit A111). */
export function addAction(a: CareerAction): void {
  const taken = snapshot().actions;
  let id = a.id;
  for (let n = 2; taken.some((x) => x.id === id); n++) id = `${a.id}-${n}`;
  set({ ...snapshot(), actions: [...taken, { ...a, id }] });
}

/** Adds the steps the learner chose, leaving out any already there for the same thing. Returns how many are in the plan now. */
export function addCareerSteps(steps: readonly Omit<CareerAction, 'id' | 'done'>[]): number {
  for (const x of steps) {
    const there = snapshot().actions.some((a) => isStep(a, x.text, x.source));
    if (!there) addAction({ ...x, id: `a-${Date.now()}`, done: false });
  }
  return steps.length;
}

export const changeAction = (id: string, next: Pick<CareerAction, 'text' | 'due'>) => set({ ...snapshot(), actions: snapshot().actions.map((a) => (a.id === id ? changed(a, next) : a)) });
/** The step as changed; one from Career Compass keeps the words it was added with, so it is not offered again. */
const changed = (a: CareerAction, next: Pick<CareerAction, 'text' | 'due'>): CareerAction =>
  a.source && next.text !== a.text ? { ...a, ...next, source: { ...a.source, step: a.source.step ?? a.text } } : { ...a, ...next };
export const removeAction = (id: string) => set({ ...snapshot(), actions: snapshot().actions.filter((a) => a.id !== id) });

export function useCareerSaves(): Saves {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** The learner's counselor bookings and remaining included sessions. Notes from a session are never shared with institutions. */
let counseling: Counseling | null = null;
const NO_COUNSELING: Counseling = { credits: 0, sessions: [] };
const counselingSnapshot = () => counseling ?? NO_COUNSELING;

export function seedCounseling(c: Counseling): void {
  if (!counseling) counseling = c;
}

export function setCounseling(next: Counseling): void {
  counseling = next;
  emit();
}

export function useCounseling(): Counseling {
  return useSyncExternalStore(subscribe, counselingSnapshot, counselingSnapshot);
}
