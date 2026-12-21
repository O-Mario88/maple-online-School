/**
 * What the School Network's sample schools show of their life beyond results (Edwin's School Connect mockups 04, 05
 * and 18, approved 19 Dec 2026), by School Network slug: their words and pictures, people,
 * grades, campus, yearly fees, sports, clubs and Competency-Based Curriculum projects. The seeder (api/cmd/seed-design/prospectus.go) stores it on the schools of mock/school-network.ts, so the
 * comparison and the profile read the same records. Illustrative.
 */
import type { ImageSourcePropType } from 'react-native';

import { photos } from './photos';

export interface SampleProject {
  readonly title: string;
  readonly area: string;
  readonly classLabel: string;
  readonly photo?: ImageSourcePropType;
}

/** A year's UCE candidates and how many had each grade; together the grades make the year's pass rate. */
export interface SampleGrades {
  readonly candidates: number;
  readonly distinctions: number;
  readonly credits: number;
  readonly passes: number;
}

export interface SampleProspectus {
  readonly tagline: string;
  readonly cover?: ImageSourcePropType;
  readonly sportsPhoto?: ImageSourcePropType;
  readonly teachers: number;
  /** A year ago, so the growth shown is worked out. */
  readonly learnersBefore: number;
  readonly teachersBefore: number;
  readonly learningResources: number;
  /** 2021 to 2025, as mock/exam-registration.ts has the pass rates. */
  readonly grades: readonly SampleGrades[];
  readonly campus: readonly { readonly title: string; readonly photo?: ImageSourcePropType }[];
  /** For the whole year: three of the terms the School Network's fee range is for. */
  readonly fees: { readonly year: number; readonly lines: readonly { readonly label: string; readonly amountUGX: number }[]; readonly includes: string };
  readonly sports: readonly string[];
  readonly clubs: readonly string[];
  /** In the order the school shows them. */
  readonly projects: readonly SampleProject[];
}

const { irrigation, solar, jam } = photos.prospectus.projects;
const { dormitory, library, dining } = photos.prospectus.campus;

const grades = (rows: readonly (readonly [number, number, number, number])[]): SampleGrades[] =>
  rows.map(([candidates, distinctions, credits, passes]) => ({ candidates, distinctions, credits, passes }));

export const schoolProspectus: Readonly<Record<'lakeview' | 'greenhill' | 'kigezi', SampleProspectus>> = {
  lakeview: {
    tagline: 'A Premier Ugandan Day and Boarding School',
    cover: photos.prospectus.cover,
    sportsPhoto: photos.prospectus.sports,
    teachers: 87,
    learnersBefore: 1161,
    teachersBefore: 83,
    learningResources: 3612,
    grades: grades([[392, 82, 180, 75], [416, 100, 200, 66], [438, 123, 219, 57], [452, 144, 235, 46], [476, 171, 243, 52]]),
    campus: [
      { title: 'Boarding & Accommodation', photo: dormitory },
      { title: 'Library & Study Spaces', photo: library },
      { title: 'Dining & Student Welfare', photo: dining },
    ],
    fees: {
      year: 2027,
      lines: [
        { label: 'Boarding (S.1 – S.4)', amountUGX: 7_200_000 },
        { label: 'Boarding (S.5 – S.6)', amountUGX: 7_800_000 },
        { label: 'Day (S.1 – S.4)', amountUGX: 5_400_000 },
        { label: 'Day (S.5 – S.6)', amountUGX: 6_000_000 },
      ],
      includes: 'tuition, boarding (where applicable), meals, co-curricular and basic learning resources.',
    },
    sports: ['Football', 'Netball', 'Athletics', 'Rugby', 'Basketball'],
    clubs: ['Robotics', 'Debate', 'Environmental', 'Music'],
    projects: [
      { title: 'Smart Irrigation for School Gardens', area: 'Agriculture', classLabel: 'Senior 3', photo: irrigation },
      { title: 'Solar Power for Boarding Houses', area: 'Physics', classLabel: 'Senior 4', photo: solar },
      { title: 'Value Addition: Pineapple Jam', area: 'Entrepreneurship', classLabel: 'Senior 2', photo: jam },
    ],
  },
  greenhill: {
    tagline: 'A Day School for Enterprise and the Arts',
    teachers: 52,
    learnersBefore: 744,
    teachersBefore: 50,
    learningResources: 1480,
    grades: grades([[120, 20, 52, 31], [128, 24, 58, 31], [134, 29, 63, 29], [140, 35, 67, 27], [146, 42, 72, 25]]),
    campus: [{ title: 'New Examination Block' }, { title: 'Library & Study Spaces' }, { title: 'Sports Fields' }],
    fees: {
      year: 2027,
      lines: [
        { label: 'Day (S.1 – S.4)', amountUGX: 3_300_000 },
        { label: 'Day (S.5 – S.6)', amountUGX: 4_500_000 },
      ],
      includes: 'tuition, lunch, co-curricular and basic learning resources.',
    },
    sports: ['Football', 'Rugby', 'Netball', 'Volleyball', 'Athletics'],
    clubs: ['Debate', 'Entrepreneurship', 'Music'],
    projects: [
      { title: 'Solar Water Pump', area: 'Physics', classLabel: 'Senior 4' },
      { title: 'Green Campus', area: 'Geography', classLabel: 'Senior 2' },
      { title: 'Community Health Outreach', area: 'Biology', classLabel: 'Senior 3' },
    ],
  },
  kigezi: {
    tagline: 'A Boarding School in the Kigezi Hills',
    teachers: 108,
    learnersBefore: 1502,
    teachersBefore: 104,
    learningResources: 2960,
    grades: grades([[310, 38, 122, 85], [318, 45, 133, 86], [326, 55, 144, 81], [334, 66, 154, 77], [340, 79, 165, 72]]),
    campus: [{ title: 'Boarding & Accommodation' }, { title: 'School Farm' }, { title: 'Library & Study Spaces' }],
    fees: {
      year: 2027,
      lines: [
        { label: 'Boarding (S.1 – S.4)', amountUGX: 3_900_000 },
        { label: 'Boarding (S.5 – S.6)', amountUGX: 5_100_000 },
      ],
      includes: 'tuition, boarding, meals, co-curricular and basic learning resources.',
    },
    sports: ['Football', 'Basketball', 'Netball', 'Lawn Tennis', 'Athletics'],
    clubs: ['Young Farmers', 'Debate', 'Art & Design'],
    projects: [
      { title: 'School Poultry Unit', area: 'Agriculture', classLabel: 'Senior 3' },
      { title: 'Plastic Recycling', area: 'Chemistry', classLabel: 'Senior 2' },
      { title: 'Digital Heritage Archive', area: 'History', classLabel: 'Senior 4' },
    ],
  },
};
