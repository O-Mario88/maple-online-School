/**
 * Registration Confirmed (Edwin's School Connect mockup 14, approved 19 Dec 2026): what the page draws, from the
 * learner's own application once the school has recorded the board's evidence, its centre, the papers of their
 * subjects and the centre's school in the School Network. The design build draws the sample through the same shape.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

import type { ApiCentre, ApiVenue } from '../apply/centreStep';
import { CANDIDATE_TYPE } from '../apply/subjectsStep';
import { clock, longDay } from '../visit/visit';

type Schemas = components['schemas'];
type ApiApplication = Schemas['ExamApplication'];
type ApiPaper = Schemas['ExamTimetable']['papers'][number];
type Evidence = NonNullable<ApiApplication['evidence']>;

/** The registration centre as the School Network lists it. */
export interface InvitingSchool {
  slug: string;
  name: string;
  levels: string[];
  facilities: string[];
  /** The last day it takes applications; null when it takes them all year. */
  deadline: string | null;
  photo: Picture | null;
}

export interface ConfirmedInput {
  application: Pick<ApiApplication, 'id' | 'reference' | 'learner_name' | 'school' | 'exam' | 'year' | 'sitting' | 'requirement' | 'personal' | 'subjects' | 'evidence'>;
  centre: ApiCentre;
  papers: ApiPaper[];
  /** Null when the centre's school isn't listed. */
  school: InvitingSchool | null;
  today: string;
}

export interface Place {
  name: string;
  number: string;
  hall: string;
  address: string;
}

export interface ConfirmedPage {
  id: number;
  reference: string;
  /** "UCE 2027" */
  exam: string;
  board: string;
  country: string;
  candidate: { name: string; type: string; facts: { icon: IconName; label: string; value: string }[] };
  details: { label: string; value: string; good: boolean }[];
  registration: Place;
  sitting: Place;
  map: ApiVenue[];
  distance: string;
  papers: { date: string; name: string; time: string; length: string }[];
  papersNote: string;
  invitation: { school: string; slug: string; schoolId: number; text: string; points: string[]; photo: Picture | null } | null;
}

/** The evidence as the candidate's own detail, and as what was verified. */
const EVIDENCE: Record<Evidence['kind'], { short: string; full: string }> = {
  index_number: { short: 'Candidate No.', full: 'Candidate number' },
  registration_receipt: { short: 'Board’s receipt', full: 'Board’s receipt' },
  board_letter: { short: 'Board’s letter', full: 'Board’s letter' },
};

const POINTS = 3;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "Mon, 10 May 2027", from "Monday, 10 May 2027". */
const shortDay = (iso: string): string => longDay(iso).replace(/^(\w{3})\w*, (\d+) (\w{3})\w* /, '$1, $2 $3 ');
const dayOnly = (iso: string): string => shortDay(iso).replace(/^\w+, /, '');
const said = (personal: ApiApplication['personal'], key: string): string => {
  const value = personal?.[key];
  return typeof value === 'string' ? value : '';
};
const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1).replace(/_/g, ' ');

function lasting(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours}h` : '', rest > 0 ? `${rest}m` : ''].filter(Boolean).join(' ');
}

const METRES_PER_DEGREE = 111_320;

/** How far apart two venues are in a straight line, to the nearest 100 metres; Maple has no road distances. */
function apart(a?: ApiVenue, b?: ApiVenue): string {
  if (!a || !b || a.id === b.id || a.lat == null || a.lng == null || b.lat == null || b.lng == null) return '';
  const north = (a.lat - b.lat) * METRES_PER_DEGREE;
  const east = (a.lng - b.lng) * METRES_PER_DEGREE * Math.cos((a.lat * Math.PI) / 180);
  const metres = Math.round(Math.hypot(north, east) / 100) * 100;
  if (metres === 0) return 'Next to';
  return `About ${metres >= 1000 ? `${metres / 1000} km` : `${metres} m`} in a straight line from`;
}

function papersNote(input: ConfirmedInput, board: string): string {
  const { application: a, papers } = input;
  if (papers.length === 0) return `Maple has not recorded the ${board} timetable for ${a.exam} ${a.year} yet.`;
  const missing = (a.subjects ?? []).filter((code) => !papers.some((p) => p.subject === code)).length;
  if (missing === 0) return '';
  return missing === 1 ? '1 of your subjects is not on the timetable yet.' : `${missing} of your subjects are not on the timetable yet.`;
}

function invitation({ application, school, today }: ConfirmedInput): ConfirmedPage['invitation'] {
  if (!school || (school.deadline !== null && school.deadline < today)) return null;
  const levels = school.levels.length > 0 ? ` for ${school.levels.join(' or ')}` : '';
  return {
    school: school.name,
    slug: school.slug,
    schoolId: application.school,
    text: `You’re invited to apply for admission to ${school.name}${levels}. Your exam registration does not enrol you at the school, and you can sit your exams without applying.`,
    points: school.facilities.slice(0, POINTS),
    photo: school.photo,
  };
}

export function adaptConfirmed(input: ConfirmedInput): ConfirmedPage {
  const { application: a, centre, papers } = input;
  const c = centre.centre;
  const main = centre.venues.find((v) => v.kind === 'main') ?? centre.venues[0];
  const venue = (a.sitting && centre.venues.find((v) => v.id === a.sitting?.id)) || (a.sitting ? undefined : main);
  const registration: Place = { name: c.name, number: c.centre_number, hall: '', address: main?.address ?? '' };
  const away = apart(main, venue);
  const born = said(a.personal, 'date_of_birth');
  const gender = said(a.personal, 'gender');
  const evidence = a.evidence ? EVIDENCE[a.evidence.kind] : null;
  const at = a.evidence?.confirmed_at;
  const category = a.requirement.category;
  const exam = `${a.exam} ${a.year}`;
  return {
    id: a.id,
    reference: a.reference,
    exam,
    board: c.board,
    country: c.country,
    candidate: {
      name: a.learner_name,
      type: category ? CANDIDATE_TYPE[category] : '',
      facts: [
        { icon: 'cap', label: 'Examination', value: exam },
        { icon: 'pin', label: 'Country', value: c.country },
        ...(evidence && a.evidence ? [{ icon: 'idCard' as const, label: evidence.short, value: a.evidence.ref }] : []),
        ...(DAY.test(born) ? [{ icon: 'calendar' as const, label: 'Date of Birth', value: dayOnly(`${born}T00:00:00Z`) }] : []),
        ...(gender ? [{ icon: 'person' as const, label: 'Gender', value: capital(gender) }] : []),
      ],
    },
    details: [
      { label: 'Registration Status', value: 'Confirmed', good: true },
      ...(evidence ? [{ label: `Evidence (${evidence.full})`, value: 'Verified', good: true }] : []),
      { label: 'Reference', value: a.reference, good: false },
      ...(at ? [{ label: 'Registration Date', value: `${dayOnly(at)}, ${clock(at)}`, good: false }] : []),
    ],
    registration,
    sitting: a.sitting ? { name: a.sitting.name, number: a.sitting.code, hall: a.sitting.hall, address: a.sitting.address } : { ...registration, hall: main?.hall ?? '' },
    map: venue ? [venue] : [],
    distance: away ? `${away} ${c.name}${c.centre_number ? ` (${c.centre_number})` : ''}` : '',
    papers: papers.map((p) => ({ date: shortDay(`${p.sits_on}T00:00:00Z`), name: p.name, time: `${p.starts} – ${p.ends}`, length: lasting(p.minutes) })),
    papersNote: papersNote(input, c.board),
    invitation: invitation(input),
  };
}
