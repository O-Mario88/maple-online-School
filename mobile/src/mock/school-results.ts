/**
 * The For Schools results card's sample. The design database (api cmd/seed-design/school_results.go) stores
 * a cohort of learners at the four network sample schools: their marked Mathematics tests this year and
 * their registers for the last 20 school days. The API then works the card's figures out from every open
 * school's records, these and the other samples' alike. `schoolResults` is what it works out from the
 * design database, so the sample build draws the same card; real builds only ever show the API's figures.
 */
import type { ResultFigure, SchoolsResults } from '@/features/public/schools/schools';

export interface CohortMark {
  percent: number;
  /** How many days before the seed ran the work was handed in. */
  daysAgo: number;
}

export interface CohortLearner {
  name: string;
  marks: readonly CohortMark[];
  /** Of the last 20 school days, oldest first (0–19): the days the learner was absent, and late. */
  absent: readonly number[];
  late: readonly number[];
}

export interface CohortSchool {
  /** The network sample school, by its name in the design database. */
  school: string;
  teacher: string;
  subject: string;
  learners: readonly CohortLearner[];
}

/** The school days each register covers, and when each school's four tests were handed in. */
export const REGISTER_DAYS = 20;
const TEST_DAYS_AGO = [75, 50, 28, 9] as const;
const LEARNERS_PER_SCHOOL = 18;

const FIRST = ['Amina', 'Brian', 'Catherine', 'Daniel', 'Esther', 'Francis', 'Grace', 'Henry', 'Irene', 'Joseph', 'Kevin', 'Lillian', 'Moses', 'Naomi', 'Oscar', 'Patience', 'Ronald', 'Sarah'];
const FAMILY = ['Akello', 'Byaruhanga', 'Kato', 'Mugisha', 'Nakato', 'Ochieng', 'Tumusiime', 'Wanjiru'];

const SCHOOLS = [
  { school: 'Riverside High School', teacher: 'Agnes Kabugo' },
  { school: 'Greenhill Academy', teacher: 'Peter Ssemwogerere' },
  { school: 'Kigezi Hills College', teacher: 'Ruth Ainembabazi' },
  { school: 'St. Mary’s Girls’ School', teacher: 'Florence Namubiru' },
] as const;

/** Learner n's marks: a start between 48% and 72% and a gain of 2 to 12 points over four tests (one learner in nine falls back 4); one learner in six stopped after the second test. */
function marksFor(n: number): CohortMark[] {
  const start = 48 + ((n * 13) % 25);
  const change = n % 9 === 4 ? -4 : 2 + ((n * 7) % 11);
  const wobble = [0, (n % 3) - 1, 1 - (n % 2), 0];
  const tests = n % 6 === 5 ? 2 : TEST_DAYS_AGO.length;
  return TEST_DAYS_AGO.slice(0, tests).map((daysAgo, i) => ({ percent: start + Math.round((change * i) / 3) + wobble[i], daysAgo }));
}

function learnerAt(school: number, i: number): CohortLearner {
  const n = school * LEARNERS_PER_SCHOOL + i;
  const absent = [n % 2 === 0 ? (n * 3) % REGISTER_DAYS : -1, n % 5 === 0 ? (n * 11 + 7) % REGISTER_DAYS : -1].filter((d) => d >= 0);
  const late = n % 4 === 0 ? [(n * 7 + 2) % REGISTER_DAYS].filter((d) => !absent.includes(d)) : [];
  return { name: `${FIRST[i]} ${FAMILY[(i + school * 3) % FAMILY.length]}`, marks: marksFor(n), absent: [...new Set(absent)], late };
}

export const schoolResultsCohort: readonly CohortSchool[] = SCHOOLS.map((s, school) => ({
  ...s,
  subject: 'Mathematics',
  learners: Array.from({ length: LEARNERS_PER_SCHOOL }, (_, i) => learnerAt(school, i)),
}));

/**
 * The card's words as the design database stores them (site content schools.results): its title, each
 * figure's label and who is behind the figures, where {learners} and {schools} take the counts.
 */
export const schoolResultsWords: { title: string; basis: string; basisOne: string } & Record<ResultFigure['key'], string> = {
  title: 'Real Results for Schools',
  rise: 'Rise in marks this year',
  active: 'Handed in work this month',
  passed: 'Marked work passed',
  attendance: 'Attendance this term',
  basis: 'From {learners} learners in {schools} schools on Maple',
  basisOne: 'From {learners} learners in one school on Maple',
};

/** The counts and figures the API works out from the design database (every open school's records). */
const CARD_LEARNERS = 88;
const CARD_SCHOOLS = 6;
const FIGURES: readonly (readonly [ResultFigure['key'], number])[] = [
  ['rise', 5],
  ['active', 69],
  ['passed', 95],
  ['attendance', 97],
];

/** The card as the API sends it from the design database. */
export const schoolResults: SchoolsResults = {
  title: schoolResultsWords.title,
  learners: CARD_LEARNERS,
  schools: CARD_SCHOOLS,
  basis: schoolResultsWords.basis.replace("{learners}", CARD_LEARNERS.toLocaleString('en-US')).replace("{schools}", String(CARD_SCHOOLS)),
  figures: FIGURES.map(([key, value]) => ({ key, value, label: schoolResultsWords[key] })),
};
