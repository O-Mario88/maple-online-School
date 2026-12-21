/**
 * The visit in person (Edwin's School Connect mockups 12 and 13, approved 19 Dec 2026): the times an accepted
 * learner's exam centre sees candidates, the one they choose, and the pass they show there. The Go API's answers
 * become what both pages draw; the design build draws the sample through the same shape.
 */
import type { components } from '@/lib/api/schema';

import type { ApiCentre, ApiVenue } from '../apply/centreStep';
import { CANDIDATE_TYPE } from '../apply/subjectsStep';

type Schemas = components['schemas'];
type ApiApplication = Schemas['ExamApplication'];
type ApiSlot = Schemas['ExamAppointmentTimes']['slots'][number];

export interface VisitInput {
  application: Pick<ApiApplication, 'id' | 'reference' | 'learner_name' | 'status' | 'exam' | 'year' | 'sitting' | 'requirement' | 'appointment'>;
  centre: ApiCentre;
  slots: ApiSlot[];
}

export interface VisitTime {
  id: number;
  /** "11:00 – 11:30" */
  label: string;
  minutes: number;
  /** It has a place left, or the place is the learner's. */
  open: boolean;
}

interface Common {
  id: number;
  candidate: string;
  reference: string;
  place: { name: string; line: string };
  map: ApiVenue[];
}

export interface VisitPageData extends Common {
  exam: string;
  year: string;
  /** The centre's times by day ("2027-02-17"), soonest first. */
  days: Record<string, VisitTime[]>;
  /** Every month from the first time to the last ("2027-02"). */
  months: string[];
  chosenDay: string | null;
  chosenSlot: number | null;
  /** The learner has a visit and is moving it. */
  moving: boolean;
  /** Where they sit the examination, when it isn't where they are checked. */
  sitting: { name: string; note: string } | null;
}

export interface PassData extends Common {
  day: string;
  time: string;
  facts: { label: string; value: string }[];
  board: { title: string; status: string; note: string };
  sitting: string;
}

// --- East African Time: every examination centre Maple verifies keeps it, and it has no summer time. ---

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The moment as a date whose UTC fields read East African Time. */
const eat = (iso: string): Date => new Date(new Date(iso).getTime() + EAT_OFFSET_MS);
export const dayKey = (iso: string): string => eat(iso).toISOString().slice(0, 10);
export const clock = (iso: string): string => eat(iso).toISOString().slice(11, 16);

/** "Wednesday, 17 February 2027" */
export function longDay(iso: string): string {
  const d = eat(iso);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** A day of the calendar ("2027-02-17") in words. */
export const longDate = (key: string): string => longDay(`${key}T00:00:00Z`);

export interface MonthGrid {
  title: string;
  /** Weeks from Monday; null where a week reaches into another month. */
  weeks: ({ key: string; day: number } | null)[][];
}

export function monthGrid(month: string): MonthGrid {
  const [y, m] = month.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((lead + count) / 7) * 7 }, (_, i) => {
    const day = i - lead + 1;
    return day < 1 || day > count ? null : { key: `${month}-${String(day).padStart(2, '0')}`, day };
  });
  return { title: `${MONTHS[m - 1]} ${y}`, weeks: Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7)) };
}

function monthsBetween(first: string, last: string): string[] {
  const at = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1;
  return Array.from({ length: at(last) - at(first) + 1 }, (_, i) => {
    const n = at(first) + i;
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
  });
}

// --- The pages. ---

const withCode = (name: string, code: string): string => (code ? `${name} (${code})` : name);

function common({ application, centre }: VisitInput, at?: { location: string; office: string } | null): Common {
  const c = centre.centre;
  const main = centre.venues.find((v) => v.kind === 'main') ?? centre.venues[0];
  const where = at && at.location !== c.name ? at.location : '';
  return {
    id: application.id,
    candidate: application.learner_name,
    reference: application.reference,
    place: { name: withCode(c.name, c.centre_number), line: [at?.office, where, main?.address].filter(Boolean).join(', ') || c.country },
    map: main ? [main] : [],
  };
}

export function adaptVisit(input: VisitInput): VisitPageData {
  const { application, slots } = input;
  const days = slots.reduce<Record<string, VisitTime[]>>((all, t) => {
    const key = dayKey(t.starts_at);
    const time: VisitTime = {
      id: t.id,
      label: `${clock(t.starts_at)} – ${clock(t.ends_at)}`,
      minutes: Math.round((new Date(t.ends_at).getTime() - new Date(t.starts_at).getTime()) / 60_000),
      open: t.open,
    };
    return { ...all, [key]: [...(all[key] ?? []), time] };
  }, {});
  const keys = Object.keys(days).sort();
  const mine = slots.find((t) => t.mine);
  const { sitting } = application;
  const number = input.centre.centre.centre_number;
  return {
    ...common(input, mine ?? slots[0]),
    exam: `${application.exam} ${application.year}`,
    year: String(application.year),
    days,
    months: keys.length > 0 ? monthsBetween(keys[0], keys[keys.length - 1]) : [],
    chosenDay: mine ? dayKey(mine.starts_at) : (keys.find((k) => days[k].some((t) => t.open)) ?? null),
    chosenSlot: mine?.id ?? null,
    moving: application.status === 'appointment_scheduled',
    sitting:
      sitting && sitting.code !== number
        ? { name: withCode(sitting.name, sitting.code), note: `Please note: The national exam will be sat at ${withCode(sitting.name, sitting.code)}, which is a separate venue from the verification location.` }
        : null,
  };
}

/** Why the chosen time can't be booked yet, or nothing. */
export function bookingProblem(page: VisitPageData, slot: number | null): string {
  if (slot === null) return 'Choose a date and a time first.';
  if (page.moving && slot === page.chosenSlot) return 'This is the time you already have. Choose another to move your visit.';
  return '';
}

export function adaptPass(input: VisitInput): PassData {
  const { application: a, centre } = input;
  const c = centre.centre;
  const visit = a.appointment;
  const category = a.requirement.category;
  return {
    ...common(input, visit),
    day: visit ? longDay(visit.starts_at) : '',
    time: visit ? `${clock(visit.starts_at)} – ${clock(visit.ends_at)} EAT` : '',
    facts: [
      { label: 'Candidate Name', value: a.learner_name },
      { label: 'Application Reference', value: a.reference },
      ...(category ? [{ label: 'Candidate Type', value: CANDIDATE_TYPE[category] }] : []),
      { label: 'Examination', value: `${a.exam} (${c.exam_name})` },
      { label: 'Exam Year', value: String(a.year) },
      { label: 'Country', value: c.country },
    ],
    board: {
      title: `${c.board} Registration Status`,
      status: `Official ${c.board} registration: Pending`,
      note: `The school sends your details to the ${c.board_name || c.board} (${c.board}) after it has checked your documents.`,
    },
    sitting: a.sitting ? [withCode(a.sitting.name, a.sitting.code), a.sitting.hall].filter(Boolean).join(' – ') : '',
  };
}

// --- The pass's barcode: the application's reference in Code 39, as the printed pass has it (api examreg/pass.go). ---

const CODE39: Record<string, string> = {
  '0': '000110100',
  '1': '100100001',
  '2': '001100001',
  '3': '101100000',
  '4': '000110001',
  '5': '100110000',
  '6': '001110000',
  '7': '000100101',
  '8': '100100100',
  '9': '001100100',
  E: '100011000',
  X: '010010001',
  '-': '010000101',
  '*': '010010100',
};
const WIDE = 3;

/** The widths of the bars and gaps that spell text, a bar first; none when a character isn't in the table. */
export function code39(text: string): number[] {
  const patterns = [...`*${text}*`].map((ch) => CODE39[ch]);
  if (patterns.some((p) => !p)) return [];
  return patterns.flatMap((p, i) => [...(i > 0 ? [1] : []), ...[...p].map((wide) => (wide === '1' ? WIDE : 1))]);
}
