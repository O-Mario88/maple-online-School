/**
 * Sample for Maple Command › Users & Growth › Engagement (Edwin's references of 21 Dec 2026), in the shape the Go API
 * answers. The references draw the trend three ways (the desktop's monthly line ends on 56,000 while its card says
 * 80,000), so the trend here is what the seeder's people did: it ends on the cards' figures. Illustrative.
 *
 * `evidence` is what the seeder (api/cmd/seed-design/useractivity.go) stores: people's days, their minutes, learners'
 * mastery, and the lessons, marking, digests and replies from before Maple kept them.
 */
import type { components } from '@/lib/api/schema';

import { productDays, trend } from './engagement-days';

type Schemas = components['schemas'];

const DAYS = 30;
const PEOPLE = { daily: 24_800, weekly: 52_400, monthly: 80_000 };

/** `minutes` a visit, `visits` a person in 30 days, `change` in people since the 30 days before. */
const PRODUCTS = [
  { key: 'reading', users: 58_400, rate: 73, minutes: 26, visits: 4.3, change: 12 },
  { key: 'video', users: 50_100, rate: 63, minutes: 34, visits: 3.8, change: 9 },
  { key: 'live', users: 28_900, rate: 36, minutes: 42, visits: 2.1, change: 15 },
  { key: 'practice', users: 46_700, rate: 58, minutes: 29, visits: 5.2, change: 11 },
  { key: 'squads', users: 19_600, rate: 25, minutes: 27, visits: 2.7, change: 18 },
] as const;

/** Learners' minutes in 30 days and assessed mastery, read off the reference's chart. */
const LEARNERS: readonly (readonly [number, number])[] = [
  [160, 14], [190, 24], [195, 32], [250, 39], [270, 34], [300, 46], [305, 29], [340, 35], [345, 39], [350, 60], [355, 47], [420, 31],
  [420, 54], [425, 65], [425, 40], [460, 44], [480, 50], [500, 53], [520, 40], [520, 51], [525, 38], [530, 48], [530, 62], [570, 54],
  [580, 59], [600, 70], [640, 46], [670, 65], [690, 53], [700, 60], [715, 58], [720, 71], [740, 57], [760, 61], [780, 64], [790, 53],
  [800, 62], [820, 69], [830, 66], [850, 63], [870, 67], [890, 60], [895, 79], [910, 66], [930, 64], [950, 69], [955, 66], [980, 72],
  [995, 60], [1000, 68], [1030, 70], [1040, 66], [1060, 71], [1080, 69], [1100, 63], [1105, 72], [1140, 78], [1170, 74], [1200, 70],
  [1220, 67], [1220, 60], [1240, 72], [1260, 69], [1290, 73], [1310, 74], [1340, 79], [1350, 76], [1390, 75], [1410, 70], [1430, 76],
  [1460, 78], [1480, 77], [1500, 74], [1545, 67], [1550, 83], [1590, 80], [1600, 81], [1640, 74], [1680, 80], [1700, 83], [1710, 79],
  [1720, 80], [1800, 88], [1805, 72], [1820, 80], [1840, 80], [1925, 76], [1930, 85], [1960, 81], [1980, 70], [2020, 83], [2025, 82],
  [2085, 89], [2170, 80], [2310, 84], [2390, 90], [2390, 77], [2455, 84], [2555, 85], [2680, 80], [2740, 95], [2850, 93],
  [1900, 22], [2040, 19], [2110, 29], [2170, 31], [2240, 29], [2310, 40], [2400, 42], [2490, 42], [2490, 46], [2620, 46],
];
const HIGH_EFFORT = 1_800;
const LOW_MASTERY = 50;
const points = LEARNERS.map(([minutes, mastery]) => ({ minutes, mastery, flagged: minutes >= HIGH_EFFORT && mastery < LOW_MASTERY })).toSorted(
  (a, b) => a.minutes - b.minutes || a.mastery - b.mastery,
);

export const engagement: Schemas['CommandEngagement'] = {
  sample: true,
  days: DAYS,
  through: trend[trend.length - 1].day,
  ...PEOPLE,
  trend,
  products: PRODUCTS.map((p) => ({ key: p.key, users: p.users, daily: productDays[p.key] })),
  lessons: 6_320,
  replies: 2_940,
  rates: {
    stickiness: 31,
    study_minutes: 38,
    active_days: 3.7,
    live_attendance: 82,
    frequency: [
      { key: '0', pct: 6 },
      { key: '1-2', pct: 34 },
      { key: '3-4', pct: 41 },
      { key: '5+', pct: 19 },
    ],
    products: PRODUCTS.map((p) => ({ key: p.key, usage_rate: p.rate, minutes: p.minutes, visits: p.visits, change: p.change })),
    mastery: { high_effort_minutes: HIGH_EFFORT, low_mastery: LOW_MASTERY, learners: points.length, flagged: points.filter((p) => p.flagged).length, points },
    grading_hours: { value: 14.2, change: -18 },
    lessons: { value: 6_320, change: 12 },
    digest_opens: { value: 72, change: 6 },
    replies: { value: 2_940, change: 14 },
  },
  choices: {
    countries: ['GB', 'GH', 'KE', 'NG', 'RW', 'TZ', 'UG', 'ZA'],
    schools: [
      { id: 2, name: 'Green Hills Secondary School' },
      { id: 3, name: 'Kampala Academy' },
      { id: 1, name: 'Kampala International School' },
      { id: 4, name: 'Nile High School' },
      { id: 5, name: "St. Joseph's College Kampala" },
    ],
    curricula: [
      { code: 'UG_CBC', name: 'NCDC', country: 'UG' },
      { code: 'KE_KICD_CBE', name: 'KICD', country: 'KE' },
    ],
    term: false,
  },
};

export const evidence = {
  activity: {
    ...PEOPLE,
    /** Active the week before the last one and not since. */
    lapsed: 3_345,
    /** Active on 1–2, 3–4 and 5 or more days of the last week, and the days those people came. */
    bands: [18_953, 22_855, 10_592],
    personDays: 193_880,
    studyMinutes: 38,
    /** Who was active the month before and left, and who came back after a month away (Retention's references). */
    churned: 3_265,
    returned: 820,
    /** The share of newcomers still about so many days on (Retention's references). */
    kept: [
      { day: 0, share: 1 },
      { day: 1, share: 0.785 },
      { day: 7, share: 0.555 },
      { day: 14, share: 0.46 },
      { day: 30, share: 0.38 },
      { day: 60, share: 0.31 },
      { day: 90, share: 0.26 },
      { day: 180, share: 0.2 },
      { day: 400, share: 0.12 },
    ],
    products: PRODUCTS.map(({ rate: _, ...p }) => p),
  },
  learners: LEARNERS,
  /** Each 30 days of what teachers and families did: `now`, and `before` it. */
  staff: [
    { measure: 'live_attendance', item: 'expected', now: 74_012, before: 65_300 },
    { measure: 'live_attendance', item: 'attended', now: 60_690, before: 52_240 },
    { measure: 'grading', item: 'pieces', now: 41_200, before: 37_900 },
    { measure: 'grading', item: 'minutes', now: 35_102_400, before: 39_379_700 },
    { measure: 'lessons', item: '', now: 6_320, before: 5_643 },
    { measure: 'digests', item: 'sent', now: 48_400, before: 45_100 },
    { measure: 'digests', item: 'opened', now: 34_848, before: 29_766 },
    { measure: 'replies', item: '', now: 2_940, before: 2_579 },
  ],
};
