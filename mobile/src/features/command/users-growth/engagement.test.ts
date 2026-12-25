import { busiest, deskLabels, EVERYONE, moved, phoneLabels, rated, scaleFor, segmentFilters, segmentQuery, signed, type TrendDay, undivided } from './engagement';

const days = (n: number, from = '2025-01-02'): TrendDay[] =>
  Array.from({ length: n }, (_, i) => ({ day: new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10), daily: i === 4 ? 90 : i, weekly: 100, monthly: 200 }));

describe('Engagement’s words and scales', () => {
  it('names every other day and always the last on a computer', () => {
    const labels = deskLabels(days(30)).filter(Boolean);
    expect(labels).toHaveLength(15);
    expect(labels.slice(0, 2)).toEqual(['Jan 2', 'Jan 4']);
    expect(labels.at(-1)).toBe('Jan 31');
    expect(deskLabels(days(90)).filter(Boolean).length).toBeLessThanOrEqual(16);
  });

  it('names about six days on a phone, with the month where it changes', () => {
    expect(phoneLabels(days(30, '2025-01-01')).filter(Boolean)).toEqual(['1 Jan', '7', '13', '19', '25', '30']);
    expect(phoneLabels(days(30, '2025-01-20')).filter(Boolean)).toEqual(['20 Jan', '26', '1 Feb', '7', '13', '18']);
    expect(phoneLabels(days(7)).filter(Boolean)).toHaveLength(7);
  });

  it('scales a chart in round steps', () => {
    expect(scaleFor(80_028, 9)).toEqual({ step: 10_000, top: 90_000 });
    expect(scaleFor(80_028, 4)).toEqual({ step: 25_000, top: 100_000 });
    expect(scaleFor(0, 4)).toEqual({ step: 1, top: 1 });
    expect(scaleFor(3, 9)).toEqual({ step: 1, top: 3 });
  });

  it('opens on the busiest day', () => expect(busiest(days(30))).toBe(4));

  it('says what it doesn’t know, and which way is better', () => {
    expect([rated(null, '%'), rated(undefined), rated(14.2, ' hrs')]).toEqual(['—', '—', '14.2 hrs']);
    expect(moved({ value: 14.2, change: -18 }, '%', true)).toEqual({ text: '−18%', up: false, better: true });
    expect(moved({ value: 66, change: -6 }, ' pp')).toEqual({ text: '−6 pp', up: false, better: false });
    expect(moved({ value: 5, change: null }, '%')).toBeNull();
    expect([signed(12), signed(-3), signed(null)]).toEqual(['+12%', '−3%', '—']);
  });

  it('asks the API for a kind of place or for one school', () => {
    expect(segmentQuery({ ...EVERYONE, place: 'school' })).toMatchObject({ context: 'school', school: undefined });
    expect(segmentQuery({ ...EVERYONE, place: '12', region: 'ea' })).toMatchObject({ context: undefined, school: 12, region: 'ea' });
    expect(undivided({ ...EVERYONE, region: 'ea', place: '12' })).toBe(false);
    expect(undivided({ ...EVERYONE, role: 'student' })).toBe(true);
  });

  it('offers the regions before the countries people signed up from', () => {
    const region = segmentFilters({ countries: ['KE'], schools: [], curricula: [], term: false }).find((f) => f.key === 'region')!;
    expect(region.options.map((o) => o.label)).toEqual(['East Africa', 'West Africa', 'Southern Africa', 'Europe', 'Kenya']);
  });
});
