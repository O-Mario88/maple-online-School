import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

/**
 * Sample for Maple Command › Users & Growth › Retention (Edwin's references of 21 Dec 2026), in the shape the Go API
 * answers. `evidence` is what the seeder (api/cmd/seed-design/retention.go) makes true of the people Engagement's
 * sample follows; `retention` is what the page then counts. Illustrative.
 */
export const evidence = {
  /** The share of the schools' newcomers still about so many days on, beside Engagement's for everyone. */
  schoolKept: [
    { day: 0, share: 1 },
    { day: 1, share: 0.83 },
    { day: 7, share: 0.61 },
    { day: 14, share: 0.52 },
    { day: 30, share: 0.44 },
    { day: 60, share: 0.36 },
    { day: 90, share: 0.3 },
    { day: 180, share: 0.24 },
    { day: 400, share: 0.15 },
  ],
  trials: { first: 0.49, last: 0.55, before: 0.46, inMonth: 32 / 52 },
  reasons: [
    { key: 'class', count: 1_125 },
    { key: 'assignment', count: 795 },
    { key: 'checkout', count: 563 },
    { key: 'access', count: 298 },
  ],
  /** The share of the schools' people who came back for each of the last terms, the latest last. */
  terms: [0.84, 0.82, 0.84, 0.86, 0.87],
};

export const retention: Schemas['CommandRetention'] = {
  sample: true,
  days: 30,
  through: '2026-12-20',
  began: '2026-06-24',
  new: 4_820,
  returned: 820,
  lost: 3_265,
  net: 2_375,
  rates: {
    kept: [{ day: 1, pct: 78 }, { day: 7, pct: 56 }, { day: 30, pct: 38 }, { day: 90, pct: 26 }],
    churn: 4.2,
    cohorts: [
      { start: '2026-11-02', end: '2026-11-08', size: 1_034, kept: [78, 55, 47, 40, null, null, null] },
      { start: '2026-10-26', end: '2026-11-01', size: 1_035, kept: [76, 54, 43, 37, null, null, null] },
      { start: '2026-10-19', end: '2026-10-25', size: 695, kept: [77, 52, 44, 37, null, null, null] },
      { start: '2026-10-12', end: '2026-10-18', size: 942, kept: [77, 51, 43, 37, null, null, null] },
      { start: '2026-10-05', end: '2026-10-11', size: 940, kept: [76, 53, 44, 37, 33, null, null] },
      { start: '2026-09-28', end: '2026-10-04', size: 939, kept: [74, 50, 42, 34, 29, null, null] },
      { start: '2026-09-21', end: '2026-09-27', size: 940, kept: [75, 51, 42, 35, 30, null, null] },
      { start: '2026-09-14', end: '2026-09-20', size: 884, kept: [74, 50, 41, 35, 31, null, null] },
      { start: '2026-09-07', end: '2026-09-13', size: 884, kept: [76, 52, 43, 36, 30, 27, null] },
      { start: '2026-08-31', end: '2026-09-06', size: 892, kept: [74, 48, 40, 35, 30, 26, null] },
      { start: '2026-08-24', end: '2026-08-30', size: 882, kept: [77, 51, 43, 37, 30, 27, null] },
      { start: '2026-08-17', end: '2026-08-23', size: 845, kept: [74, 48, 37, 30, 26, 23, null] },
      { start: '2026-08-10', end: '2026-08-16', size: 831, kept: [71, 46, 39, 32, 27, 23, 23] },
    ],
    curves: [
      { key: 'school', people: 905, kept: [80, 54, 46, 40, 32, 29] },
      { key: 'independent', people: 10_838, kept: [75, 51, 42, 35, 30, 25] },
    ],
    trial: {
      value: 52,
      change: 6,
      points: [
        { day: '2026-10-07', people: 104, pct: 49 },
        { day: '2026-10-08', people: 100, pct: 50 },
        { day: '2026-10-09', people: 105, pct: 49 },
        { day: '2026-10-10', people: 100, pct: 50 },
        { day: '2026-10-11', people: 99, pct: 49 },
        { day: '2026-10-12', people: 104, pct: 50 },
        { day: '2026-10-13', people: 101, pct: 50 },
        { day: '2026-10-14', people: 102, pct: 51 },
        { day: '2026-10-15', people: 104, pct: 50 },
        { day: '2026-10-16', people: 100, pct: 51 },
        { day: '2026-10-17', people: 104, pct: 51 },
        { day: '2026-10-18', people: 101, pct: 51 },
        { day: '2026-10-19', people: 102, pct: 51 },
        { day: '2026-10-20', people: 104, pct: 52 },
        { day: '2026-10-21', people: 43, pct: 51 },
        { day: '2026-10-23', people: 56, pct: 52 },
        { day: '2026-10-24', people: 111, pct: 53 },
        { day: '2026-10-25', people: 112, pct: 53 },
        { day: '2026-10-26', people: 113, pct: 53 },
        { day: '2026-10-27', people: 115, pct: 53 },
        { day: '2026-10-28', people: 113, pct: 53 },
        { day: '2026-10-29', people: 112, pct: 54 },
        { day: '2026-10-30', people: 118, pct: 53 },
        { day: '2026-10-31', people: 114, pct: 54 },
        { day: '2026-11-01', people: 117, pct: 54 },
        { day: '2026-11-02', people: 112, pct: 54 },
        { day: '2026-11-03', people: 112, pct: 54 },
        { day: '2026-11-04', people: 115, pct: 55 },
        { day: '2026-11-05', people: 114, pct: 55 },
      ],
    },
    renewal: { value: 87, change: 3, terms: [{ term: 1, year: 2026, pct: 82 }, { term: 2, year: 2026, pct: 84 }, { term: 3, year: 2026, pct: 86 }, { term: 4, year: 2026, pct: 87 }] },
    reasons: [
      { key: 'class', people: 1_125, pct: 34 },
      { key: 'assignment', people: 795, pct: 24 },
      { key: 'checkout', people: 563, pct: 17 },
      { key: '', people: 484, pct: 15 },
      { key: 'access', people: 298, pct: 9 },
    ],
  },
  countries: ['GB', 'GH', 'KE', 'NG', 'RW', 'TZ', 'UG', 'ZA'],
};
