/** The International Exam Centre Directory (Edwin's School Connect mockup 02): the Go API's answer as the page draws it. */
import { type Pic, picture } from '../examHome';

export interface DirectoryInput {
  /** The nearest year an examination is open for registration. */
  readonly year: number | null;
  /** A country's centres together. */
  readonly centres: readonly {
    readonly school: number;
    readonly slug: string;
    readonly name: string;
    readonly town: string;
    readonly country: string;
    readonly board: string;
    readonly centre_number: string;
    readonly photo: string | number | null;
    readonly venue: { readonly code: string; readonly name: string; readonly hall: string } | null;
  }[];
}

type Row = readonly [label: string, value: string];

export interface DirectoryCentre {
  readonly id: number;
  readonly slug: string;
  readonly name: string;
  readonly country: string;
  readonly heading: string;
  readonly numberLabel: string;
  /** Empty until Maple records it. */
  readonly number: string;
  readonly photo?: Pic;
  readonly registration: readonly Row[];
  readonly sittingTitle: string;
  readonly sitting: readonly Row[];
}

export interface DirectoryPage {
  readonly title: string;
  readonly intro: string;
  readonly centres: readonly DirectoryCentre[];
}

const UNKNOWN = 'Not recorded yet';
const INTRO = 'Maple Online School registration of candidates for official national examinations';
/** KNEC calls a centre's number its code. */
const CODED_BOARDS: readonly string[] = ['KNEC'];

const joined = (parts: readonly string[], by: string) => parts.filter(Boolean).join(by);

function introduction(centres: DirectoryInput['centres']): string {
  const places = [...new Set(centres.filter((c) => c.country).map((c) => (c.board ? `${c.country} (${c.board})` : c.country)))];
  if (places.length === 0) return `${INTRO}.`;
  if (places.length === 1) return `${INTRO} in ${places[0]}.`;
  return `${INTRO} across ${places.slice(0, -1).join(', ')} and ${places[places.length - 1]}.`;
}

function adaptCentre(c: DirectoryInput['centres'][number], apiUrl: string): DirectoryCentre {
  return {
    id: c.school,
    slug: c.slug,
    name: c.name,
    country: c.country,
    heading: joined([c.country, c.board], ' – '),
    numberLabel: joined([c.board, CODED_BOARDS.includes(c.board) ? 'Centre Code' : 'Centre Number'], ' '),
    number: c.centre_number,
    photo: picture(c.photo, apiUrl),
    registration: [
      ['School Name', c.name],
      ['School Type', 'Registration (Candidates’ Entry)'],
      ['Location', joined([c.town, c.country], ', ')],
    ],
    sittingTitle: c.board ? `Exam Sitting Centre (${c.board})` : 'Exam Sitting Centre',
    sitting: [
      ['Centre Name', c.venue?.name || UNKNOWN],
      ['Hall', c.venue?.hall || UNKNOWN],
      ['Centre Code', c.venue?.code || UNKNOWN],
    ],
  };
}

export function adaptDirectory(input: DirectoryInput, apiUrl = ''): DirectoryPage {
  return {
    title: joined(['National Exam Registration', input.year ? String(input.year) : ''], ' '),
    intro: introduction(input.centres),
    centres: input.centres.map((c) => adaptCentre(c, apiUrl)),
  };
}
