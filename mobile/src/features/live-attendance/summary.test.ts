import { bucketLabel, summaryView } from './summary';

const sum = {
  period: 'week' as const,
  buckets: [
    { start: '2026-12-01', classes: 2, attendances: 30, learners: 18 },
    { start: '2026-12-08', classes: 0, attendances: 0, learners: 0 },
    { start: '2026-12-15', classes: 3, attendances: 41, learners: 20 },
  ],
  total_classes: 5,
  total_attendances: 71,
  total_learners: 25,
  groups: {
    class: [{ id: 1, name: 'S2 Maths', classes: 5, attendances: 71, learners: 25 }],
    level: [{ id: 7, name: 'S2', classes: 5, attendances: 71, learners: 25 }],
    subject: [],
    teacher: [{ id: 3, name: 'Sarah Nakato', classes: 5, attendances: 71, learners: 25 }],
  },
};

describe('live-class attendance summary', () => {
  test('labels days, weeks and months the way people say them', () => {
    expect(bucketLabel('day', '2026-12-15')).toBe('Tue 15 Dec');
    expect(bucketLabel('week', '2026-12-14')).toBe('Week of 14 Dec');
    expect(bucketLabel('month', '2026-12-01')).toBe('Dec 2026');
  });

  test('leads with the current period and keeps the range totals, bars scaled to the busiest period', () => {
    const v = summaryView(sum);
    expect(v.current).toEqual({ label: 'This week', classes: 3, attendances: 41, learners: 20 });
    expect(v.range).toEqual({ label: 'Last 3 weeks', classes: 5, attendances: 71, learners: 25 });
    expect(v.bars.map((b) => b.share)).toEqual([30 / 41, 0, 1]);
    expect(v.bars[2].label).toBe('Week of 15 Dec');
  });

  test('average attendance per class is shown only when classes were held', () => {
    expect(summaryView(sum).perClass).toBe('14.2');
    expect(summaryView({ ...sum, total_classes: 0, total_attendances: 0 }).perClass).toBeNull();
  });
});
