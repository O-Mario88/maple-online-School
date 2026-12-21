/**
 * Sample for Maple Command › Centre verification (Edwin's School Connect mockup 19, approved 19 Dec 2026): what schools
 * have sent and Maple has not decided yet. The mockup's Lakeview College is already verified on every other page, so
 * the first application here is Riverside High School's, with its own centre numbers. The seeder
 * (api/cmd/seed-design/centreverification.go) stores each one. The certificate says it is a sample and carries no
 * emblem or seal of the examinations board. Illustrative.
 */
import type { CentreInput, DocumentInput, ProfileInput, ResultsInput, VerificationInput } from '@/features/command/centre-verification/centreVerification';

import { schoolNetwork } from '../school-network';
import { schoolProspectus } from '../school-prospectus';

type School = CentreInput['school'];
type Content = ProfileInput['content'];

const PDF = 'application/pdf';
const PDF_BYTES = 1000;
const CERTIFICATE_PICTURE = require('@/assets/images/mock/centre-certificate-riverside.png') as number;
const CERTIFICATE_BYTES = 69636;
const ACCEPTED = '2026-12-08T11:07:00Z';

/** A school of the School Network by its slug, or one Maple hasn't listed yet. */
function school(id: number, slug: string, name: string, town: string, district: string, phone: string, email: string, ownership = 'Private'): School {
  const card = schoolNetwork.schools.find((x) => x.id === slug);
  return { id, name, slug, type: '', ownership, levels: [...(card?.levels ?? ['O-Level', 'A-Level'])], town, district, country: 'Uganda', phone, email };
}

const riverside = school(4, 'riverside', 'Riverside High School', 'Entebbe', 'Wakiso', '+256 772 419 663', 'exams@riverside.example');
const stmarys = school(7, 'stmarys', 'St. Mary’s Girls’ School', 'Mbarara', 'Mbarara', '+256 772 410 207', 'office@stmarys.example', 'Faith-based');
const secondary = school(12, 'riverside-secondary', 'Riverside Secondary School', 'Kampala', 'Kampala', '+256 772 410 212', 'office@riverside-secondary.example');
const online = school(8, 'maple-online', 'Maple Online Academy', 'Online', 'Kampala', '+256 772 410 208', 'office@maple-online.example');
const greenhill = school(5, 'greenhill', 'Greenhill Academy', 'Jinja', 'Jinja', '+256 772 410 205', 'office@greenhill.example');
const kigezi = school(6, 'kigezi', 'Kigezi Hills College', 'Kabale', 'Kabale', '+256 772 410 206', 'office@kigezi.example');

interface CentreRow {
  school: School;
  /** The centre's number, and its annex's when candidates sit there. */
  code: string;
  annex?: string;
  officer: string;
  sentAt: string;
  inspection: string;
  /** Rooms of forty candidates in its main hall, and in the annex. */
  rooms: readonly [main: number, annex: number];
  /** Maple verified it before, for its own candidates alone. */
  listed?: boolean;
}

const centreRows: readonly CentreRow[] = [
  { school: riverside, code: 'U0418', rooms: [5, 2], annex: 'U0419', officer: 'Peter Agaba', sentAt: '2026-12-07T07:24:00Z', inspection: '2027-01-19T07:00:00Z' },
  { school: stmarys, code: 'U0431', rooms: [6, 0], officer: 'Florence Kemigisha', sentAt: '2026-12-09T08:10:00Z', inspection: '2027-01-20T07:00:00Z' },
  { school: secondary, code: 'U0436', rooms: [6, 3], annex: 'U0437', officer: 'Samuel Opio', sentAt: '2026-12-10T06:45:00Z', inspection: '2027-01-21T07:00:00Z' },
  { school: school(14, 'sunrise-secondary', 'Sunrise Secondary', 'Masaka', 'Masaka', '+256 772 410 214', 'office@sunrise.example'), code: 'U0442', rooms: [4, 0], officer: 'Judith Acen', sentAt: '2026-12-10T12:20:00Z', inspection: '2027-01-22T07:00:00Z' },
  { school: school(17, 'riverside-academy', 'Riverside Academy', 'Mukono', 'Mukono', '+256 772 410 217', 'office@riverside-academy.example'), code: 'U0447', rooms: [4, 0], officer: 'Paul Kizza', sentAt: '2026-12-11T07:05:00Z', inspection: '2027-01-25T07:00:00Z' },
  { school: school(18, 'green-valley', 'Green Valley School', 'Mbale', 'Mbale', '+256 772 410 218', 'office@greenvalley.example'), code: 'U0451', rooms: [4, 2], annex: 'U0452', officer: 'Rehema Nabukeera', sentAt: '2026-12-14T09:30:00Z', inspection: '2027-01-26T07:00:00Z' },
  { school: school(20, 'kisubi-high', 'Kisubi High School', 'Kisubi', 'Wakiso', '+256 772 410 220', 'office@kisubi-high.example'), code: 'U0458', rooms: [5, 0], officer: 'Andrew Wamala', sentAt: '2026-12-14T13:15:00Z', inspection: '2027-01-27T07:00:00Z' },
  { school: school(21, 'st-marys-college', 'St. Mary’s College', 'Lira', 'Lira', '+256 772 410 221', 'office@stmaryscollege.example', 'Faith-based'), code: 'U0463', rooms: [5, 0], officer: 'Isaac Mwesigwa', sentAt: '2026-12-15T06:50:00Z', inspection: '2027-01-28T07:00:00Z' },
  { school: school(22, 'greenfields', 'Greenfields School', 'Gulu', 'Gulu', '+256 772 410 222', 'office@greenfields.example'), code: 'U0469', rooms: [3, 0], officer: 'Doreen Kabahenda', sentAt: '2026-12-16T07:40:00Z', inspection: '2027-02-01T07:00:00Z' },
  { school: school(23, 'lakeside-academy', 'Lakeside Academy', 'Soroti', 'Soroti', '+256 772 410 223', 'office@lakeside.example'), code: 'U0474', rooms: [4, 0], officer: 'Stephen Odongo', sentAt: '2026-12-16T11:25:00Z', inspection: '2027-02-02T07:00:00Z' },
  { school: school(24, 'hillview-secondary', 'Hillview Secondary', 'Fort Portal', 'Kabarole', '+256 772 410 224', 'office@hillview.example'), code: 'U0480', rooms: [3, 0], officer: 'Beatrice Namuli', sentAt: '2026-12-17T08:00:00Z', inspection: '2027-02-03T07:00:00Z' },
  { school: school(1, 'kampala-hill', 'Kampala Hill School', 'Entebbe', 'Wakiso', '+256 414 320 112', 'admissions@riverside.example'), code: 'U0405', rooms: [4, 0], officer: 'Agnes Nakato', sentAt: '2026-12-18T07:15:00Z', inspection: '2027-02-04T07:00:00Z', listed: true },
];

/** Candidates in a room. */
const ROOM = 40;

const DOCUMENTS = [
  { key: 'certificate', label: 'Centre registration certificate', file: 'Centre_Registration' },
  { key: 'inspection', label: 'Centre inspection report', file: 'Inspection_Report' },
  { key: 'seating', label: 'Seating plan', file: 'Seating_Plan' },
  { key: 'fire', label: 'Fire safety and risk assessment', file: 'Fire_Safety' },
] as const;

function centre(c: CentreRow, at: number): CentreInput {
  const checked = at === 0;
  const documents = DOCUMENTS.map(({ key, label, file }, i): DocumentInput => {
    const picture = checked && key === 'certificate';
    return {
      id: at * DOCUMENTS.length + i + 1,
      key,
      label,
      file_name: `${file}_${c.code}.${picture ? 'png' : 'pdf'}`,
      content_type: picture ? 'image/png' : PDF,
      size_bytes: picture ? CERTIFICATE_BYTES : PDF_BYTES,
      url: '',
      status: checked ? 'accepted' : 'pending',
      ...(picture ? { picture: CERTIFICATE_PICTURE } : {}),
    };
  });
  const venue = (code: string, name: string, kind: 'main' | 'annex', hall: string, places: number) => ({ code, name, kind, hall, address: `${c.school.town}, Uganda`, places, verified: false });
  return {
    id: at + 1,
    school: c.school,
    sent: { by: c.officer, role: 'registrar', at: c.sentAt },
    centre_number: c.code,
    verified: !!c.listed,
    external: !c.listed,
    exam: 'UCE',
    year: 2027,
    board: 'UNEB',
    starts_on: '2027-05-10',
    ends_on: '2027-05-28',
    venues: [venue(c.code, c.school.name, 'main', 'Main Hall', c.rooms[0] * ROOM), ...(c.annex ? [venue(c.annex, `${c.school.name} Annex`, 'annex', 'Annex Hall', c.rooms[1] * ROOM)] : [])],
    inspection_at: c.inspection,
    certificate: checked ? { ref: 'UNEB-2026-01487', valid_from: '2026-02-01', valid_until: '2028-01-31' } : null,
    checked: checked ? { by: 'Maple', at: ACCEPTED } : null,
    documents,
    rounds: [],
  };
}

interface ResultRow {
  school: School;
  officer: string;
  year: number;
  sentAt: string;
  grades: readonly [distinctions: number, credits: number, passes: number, candidates: number];
  mean: string;
  transition: number;
}

const resultRows: readonly ResultRow[] = [
  { school: riverside, officer: 'Peter Agaba', year: 2025, sentAt: '2026-12-08T09:12:00Z', grades: [52, 61, 34, 156], mean: 'B', transition: 88.5 },
  { school: stmarys, officer: 'Florence Kemigisha', year: 2025, sentAt: '2026-12-09T08:40:00Z', grades: [71, 66, 32, 174], mean: 'B+', transition: 92.1 },
  { school: secondary, officer: 'Samuel Opio', year: 2025, sentAt: '2026-12-10T07:15:00Z', grades: [48, 70, 41, 169], mean: 'B', transition: 86.4 },
  { school: online, officer: 'Moses Tumwebaze', year: 2025, sentAt: '2026-12-11T10:05:00Z', grades: [60, 118, 72, 281], mean: 'B-', transition: 79.8 },
  { school: greenhill, officer: 'Grace Nansubuga', year: 2025, sentAt: '2026-12-14T06:55:00Z', grades: [31, 44, 22, 104], mean: 'B', transition: 84.6 },
  { school: kigezi, officer: 'Robert Byamugisha', year: 2025, sentAt: '2026-12-15T07:20:00Z', grades: [44, 83, 50, 193], mean: 'B-', transition: 81.3 },
  { school: stmarys, officer: 'Florence Kemigisha', year: 2024, sentAt: '2026-12-16T09:00:00Z', grades: [64, 63, 33, 168], mean: 'B+', transition: 90.4 },
  { school: secondary, officer: 'Samuel Opio', year: 2024, sentAt: '2026-12-17T07:30:00Z', grades: [41, 68, 40, 161], mean: 'B', transition: 84.9 },
];

const PERCENT = 100;

function results(r: ResultRow, at: number): ResultsInput {
  const [distinctions, credits, passes, candidates] = r.grades;
  return {
    id: at + 1,
    school: r.school,
    sent: { by: r.officer, role: 'registrar', at: r.sentAt },
    exam: 'UACE',
    level: 'A-Level',
    board: 'UNEB',
    year: r.year,
    pass_rate: Math.round((PERCENT * (distinctions + credits + passes)) / candidates),
    candidates,
    distinctions,
    credits,
    passes,
    mean_grade: r.mean,
    transition_pct: r.transition,
    source: `UNEB UACE ${r.year}`,
    pass_rate_before: null,
    evidence: { file_name: `UACE_${r.year}.pdf`, content_type: PDF, size_bytes: PDF_BYTES, url: '' },
    rounds: [],
  };
}

/** What a listed school's public profile shows now. */
function shown(slug: string): Content {
  const card = schoolNetwork.schools.find((x) => x.id === slug);
  const people = Object.entries(schoolProspectus).find(([key]) => key === slug)?.[1];
  return {
    name: card?.name ?? '',
    tagline: people?.tagline ?? '',
    about: card?.blurb ?? '',
    cover: '',
    cover_url: null,
    students: card?.learners ?? 0,
    staff: people?.teachers ?? 0,
    projects: [],
    resources: [],
    facilities: [],
    sports: [...(people?.sports ?? [])],
    clubs: [...(people?.clubs ?? [])],
  };
}

const upload = (key: string, picture: number) => ({ ref: `media:${key}`, picture });
const photos = {
  farm: upload('plant', require('@/assets/images/mock/net-plant.jpg') as number),
  robotics: upload('robotics', require('@/assets/images/mock/net-robotics.jpg') as number),
  fair: upload('fair', require('@/assets/images/mock/net-science-fair.jpg') as number),
  recycle: upload('recycle', require('@/assets/images/mock/net-recycle.jpg') as number),
  classroom: upload('classroom', require('@/assets/images/mock/net-teacher-class.jpg') as number),
};

interface ProfileRow {
  school: School;
  officer: string;
  sentAt: string;
  /** What the school changed; the rest stays as its profile has it. */
  changes: Partial<Content>;
}

const profileRows: readonly ProfileRow[] = [
  {
    school: stmarys,
    officer: 'Florence Kemigisha',
    sentAt: '2026-12-10T08:20:00Z',
    changes: {
      tagline: 'A Girls’ School for Science and Music',
      cover: photos.fair.ref,
      cover_url: photos.fair.picture,
      projects: [{ title: 'Kitchen garden water saver', area: 'Agriculture', class_label: 'Senior 2', photo: photos.farm.ref, photo_url: photos.farm.picture, published: true }],
      sports: ['Netball', 'Athletics', 'Swimming'],
      clubs: ['Choir', 'Science Club', 'Debate'],
    },
  },
  {
    school: riverside,
    officer: 'Peter Agaba',
    sentAt: '2026-12-11T07:10:00Z',
    changes: {
      tagline: 'Science and Innovation by the Lake',
      staff: 64,
      facilities: [{ title: 'Robotics lab', photo: photos.robotics.ref, photo_url: photos.robotics.picture, available: true }],
      clubs: ['Robotics', 'Coding', 'Debate'],
    },
  },
  {
    school: secondary,
    officer: 'Samuel Opio',
    sentAt: '2026-12-14T10:00:00Z',
    changes: {
      projects: [{ title: 'Paper bricks from waste', area: 'Technology and Design', class_label: 'Senior 3', photo: photos.recycle.ref, photo_url: photos.recycle.picture, published: true }],
      sports: ['Football', 'Basketball'],
    },
  },
  { school: online, officer: 'Moses Tumwebaze', sentAt: '2026-12-15T12:30:00Z', changes: { tagline: 'Live Classes from Anywhere', cover: photos.classroom.ref, cover_url: photos.classroom.picture, clubs: ['Online Debate', 'Chess'] } },
  { school: kigezi, officer: 'Robert Byamugisha', sentAt: '2026-12-17T06:40:00Z', changes: { about: 'A boarding college in the hills known for agriculture, the sciences and strong discipline, with its own farm and a full sports programme.' } },
];

function profile(p: ProfileRow, at: number): ProfileInput {
  const now = shown(p.school.slug);
  return { id: at + 1, school: p.school, sent: { by: p.officer, role: 'registrar', at: p.sentAt }, content: { ...now, ...p.changes }, shown: now, rounds: [] };
}

const centres = centreRows.map(centre);
const yearly = resultRows.map(results);
const profiles = profileRows.map(profile);

export const centreVerification: VerificationInput = {
  counts: { centres: centres.length, results: yearly.length, profiles: profiles.length },
  centres,
  results: yearly,
  profiles,
};
