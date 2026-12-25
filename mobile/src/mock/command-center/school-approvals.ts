/**
 * Sample for Maple Command › School approvals (Edwin's School Connect mockup 19, approved 19 Dec 2026): the results and
 * public profiles schools have sent and Maple has not decided yet. The mockup's Lakeview College is already verified on
 * every other page, so the first submission here is Riverside High School's. The seeder
 * (api/cmd/seed-design/schoolapprovals.go) stores each one. Illustrative.
 */
import type { ApprovalsInput, ProfileInput, ResultsInput, SchoolInput } from '@/features/command/school-approvals/schoolApprovals';

import { schoolNetwork } from '../school-network';
import { schoolProspectus } from '../school-prospectus';

type School = SchoolInput;
type Content = ProfileInput['content'];

const PDF = 'application/pdf';
const PDF_BYTES = 1000;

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

const yearly = resultRows.map(results);
const profiles = profileRows.map(profile);

export const schoolApprovals: ApprovalsInput = {
  counts: { results: yearly.length, profiles: profiles.length },
  results: yearly,
  profiles,
};
