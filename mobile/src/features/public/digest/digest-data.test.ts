import type { components } from '@/lib/api/schema';

import { digestFromApi, validUntilLabel, weekLabel } from './digest-data';

type Api = components['schemas']['Digest'];

const BASE = 'http://api.test';

const week = (over: Partial<Api> = {}): Api => ({
  learner: { id: 7, name: 'Daniel Okello' },
  levels: ['Senior 1'],
  schools: ['Kampala Hill School'],
  week_start: '2026-12-07',
  expires_at: '2026-12-22T16:30:00Z',
  days: [
    { date: '2026-12-07', status: 'present' },
    { date: '2026-12-08', status: 'late' },
    { date: '2026-12-09', status: 'absent' },
    { date: '2026-12-10', status: '' },
    { date: '2026-12-11', status: '' },
  ],
  assessed: [
    { kind: 'integration', activity_id: 3, title: 'Sharing water fairly', subject_key: 'class-1', subject_name: 'Mathematics', due_at: null, state: 'assessed', assessed_at: '2026-12-08T09:00:00Z', levels: { demonstrating: 1, developing: 0, further_practice: 1 } },
  ],
  feedback: [
    { kind: 'integration', activity_id: 3, title: 'Sharing water fairly', subject_key: 'class-1', subject_name: 'Mathematics', stage: 'assessed', feedback: 'Compare with a common denominator first.', by: 'Ms Achieng', at: '2026-12-08T09:00:00Z' },
  ],
  subjects: ['Mathematics', 'English'],
  fees: { invoice: 'INV-000002', term: 'Term 3', currency: 'UGX', total_minor: 570_000, paid_minor: 200_000, credited_minor: 70_000, balance_minor: 300_000, status: 'partially_paid' },
  ...over,
});

describe('the family digest from the API', () => {
  it('labels the week and when the link stops opening, in East Africa Time', () => {
    expect(weekLabel('2026-12-07')).toBe('Week of 7 – 11 Dec 2026');
    expect(weekLabel('2026-11-30')).toBe('Week of 30 Nov – 4 Dec 2026');
    expect(validUntilLabel('2026-12-22T16:30:00Z')).toBe('Tue, 22 Dec 2026 · 7:30 PM');
  });

  it('draws the register, the work a teacher assessed and what they wrote', () => {
    const d = digestFromApi(week(), BASE);
    expect(d.child).toEqual({ name: 'Daniel Okello', level: 'Senior 1', school: 'Kampala Hill School', photo: null });
    expect(d.attendance.map((a) => `${a.day} ${a.date} ${a.mark}`)).toEqual(['Mon Dec 7 present', 'Tue Dec 8 late', 'Wed Dec 9 absent', 'Thu Dec 10 ', 'Fri Dec 11 ']);
    expect(d.stats.map((s) => `${s.value} ${s.label}`)).toEqual(['2/3 Days Attended', '1 Work Assessed', '2 Subjects']);
    expect(d.quote).toEqual({ text: 'Compare with a common denominator first.', by: 'Ms Achieng, on Sharing water fairly' });
    expect(d.skills.title).toBe('Assessed This Week');
    expect(d.skills.items.map((i) => `${i.title} · ${i.detail} · ${i.badge}`)).toEqual(['Sharing water fairly · Mathematics · Assessed']);
  });

  it('never says a child mastered anything, and leaves out what nothing stores', () => {
    const d = digestFromApi(week(), BASE);
    expect(JSON.stringify(d)).not.toMatch(/master/i);
    expect(d.voice).toBeNull();
    expect(d.highlights).toEqual([]);
    expect(d.subjects.every((s) => s.score === null)).toBe(true);
  });

  it('reads the fees in shillings, with bursaries counted as paid, and has none without an invoice', () => {
    expect(digestFromApi(week(), BASE).fees).toEqual({ term: 'Term 3', currency: 'UGX', total: 570_000, paid: 270_000 });
    expect(digestFromApi(week({ fees: null }), BASE).fees).toBeNull();
  });

  it('names each subject once, though the learner takes it in more than one class', () => {
    const d = digestFromApi(week({ subjects: ['Mathematics', 'English', 'Mathematics'] }), BASE);
    expect(d.subjects.map((s) => s.name)).toEqual(['Mathematics', 'English']);
    expect(d.stats[2].value).toBe('2');
  });

  it('says no day was marked rather than a rate of nothing', () => {
    const none = week({ days: week().days.map((d) => ({ ...d, status: '' })), feedback: [] });
    const d = digestFromApi(none, BASE);
    expect(d.stats[0].value).toBe('–');
    expect(d.quote).toBeNull();
  });
});
