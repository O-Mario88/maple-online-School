import { type ApiOverviewPage, overviewBooks } from './overview-data';

const SAMPLE_API: ApiOverviewPage = {
  north_star: [
    { label: 'Zero-Signup Conversion', value: '42.8%', delta: '12%', from: 'From 38.2%', icon: 'userPlus', tone: 'blue' },
  ],
  signups: {
    visited: 152_890,
    started: 65_420,
    completed: 28_032,
    visitors: [3400, 3500],
    started_daily: [1500, 1600],
    completed_daily: [620, 680],
    conversion: [34.2, 35.1],
    windows: ['Last 30 Days', 'Last 7 Days'],
  },
  cohorts: [{ cohort: 'Oct 1 – 7', size: 3842, d1: 79, d7: 66, d30: 51 }],
  cohort_windows: ['Signups from Oct 2026'],
  live: {
    in_progress: 1248,
    teaching: 892,
    upcoming: 320,
    ended: 36,
    classes: [{ title: 'P5 Mathematics', teacher: 'Mary N.', students: 24, progress: 0.55, photo: '/api/v1/site/assets/overview/livehub-tutor-1.png' }],
  },
  regions: [{ country: 'Uganda', code: 'UG', users: 8942, growth: '+32%' }],
  gmv: { total: 185_600_000, delta: '23%', months: ['May', 'Jun'], tuition: [34, 41], resources: [16, 18], other: [8, 9], windows: ['Last 6 Months'] },
  activity: [{ title: 'New school registration', body: 'Green Valley Academy (Kenya)', when: '2 minutes ago', icon: 'building', tone: 'green' }],
  updated: '2 minutes ago',
  periods: ['This Month'],
  ranges: ['Oct 1, 2026 – Oct 31, 2026'],
};

describe('overviewBooks', () => {
  it('maps the Go API overview response and resolves site asset URLs', () => {
    const { overview, ranges } = overviewBooks(SAMPLE_API, 'http://localhost:8088');
    expect(overview.northStar).toHaveLength(1);
    expect(overview.signups.visited).toBe(152_890);
    expect(overview.live.classes[0].photo).toBe('http://localhost:8088/api/v1/site/assets/overview/livehub-tutor-1.png');
    expect(overview.regions[0].code).toBe('UG');
    expect(ranges).toEqual(['Oct 1, 2026 – Oct 31, 2026']);
  });
});
