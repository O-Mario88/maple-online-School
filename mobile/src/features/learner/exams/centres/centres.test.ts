import { examRegistration } from '@/mock/exam-registration';

import { adaptCentres, applyProblem, type CentresInput, centreDistricts, compareProblem, NO_FILTERS, resultsYear, shownCentres, trendOf } from './centres';

// Jest loads a bundled image as an object, not the number a real bundle gives it.
const sample: CentresInput = { ...examRegistration.discover, results: examRegistration.discover.results.map((c) => ({ ...c, photo: 1 })) };
const page = adaptCentres(sample);
const names = (list: readonly { name: string }[]) => list.map((c) => c.name);
const LAKEVIEW = 'Lakeview International School';
const GREENHILL = 'Greenhill Academy';
const KIGEZI = 'Kigezi Hills College';

describe('Discover Exam Centres', () => {
  it('draws a centre with its number, seats, full fee, venue and results', () => {
    expect(page.sitting).toBe('UNEB–UCE');
    expect(page.centres[1]).toMatchObject({
      name: GREENHILL, place: 'Jinja', number: 'U0387', seats: '420', fee: 'UGX 235,000', availability: 'open',
      venue: 'New Examination Block, Greenhill Academy', hall: 'New Examination Block', saved: true,
      trend: { change: '+9 pts', direction: 'up', span: '(86% → 95%)', latest: '95%', year: 2025 },
    });
  });

  it('says how results moved, whichever way, and only when there are two years to compare', () => {
    expect(trendOf([{ year: 2024, rate: 80 }, { year: 2025, rate: 74 }])).toMatchObject({ change: '−6 pts', direction: 'down' });
    expect(trendOf([{ year: 2025, rate: 74 }])).toMatchObject({ change: '', span: '', latest: '74%' });
    expect(trendOf([])).toBeUndefined();
  });

  it('links a photo the API serves, and keeps a centre without a fee or a venue', () => {
    const input: CentresInput = { ...sample, results: [{ ...sample.results[0], photo: '/media/x.jpg', total_fee_ugx: null, venue: null, results: [] }] };
    expect(adaptCentres(input, 'https://api').centres[0]).toMatchObject({ photo: { uri: 'https://api/media/x.jpg' }, fee: 'Not set yet', venue: '', hall: '', trend: undefined });
  });

  it('filters by district, distance, fee and availability', () => {
    expect(names(shownCentres(page.centres, { ...NO_FILTERS, district: 'Kabale' }))).toEqual([KIGEZI]);
    expect(names(shownCentres(page.centres, { ...NO_FILTERS, distance: 100 }))).toEqual([LAKEVIEW, GREENHILL]);
    expect(shownCentres(page.centres, { ...NO_FILTERS, fees: 'low' })).toEqual([]);
    expect(shownCentres(page.centres, { ...NO_FILTERS, availability: 'full' })).toEqual([]);
    const unknown = page.centres.map((c) => ({ ...c, km: null }));
    expect(shownCentres(unknown, { ...NO_FILTERS, distance: 200 })).toEqual([]);
    expect(centreDistricts(page.centres)).toEqual(['Jinja', 'Kabale', 'Kampala']);
  });

  it('orders by match, results, fee, distance or name, with a missing figure last', () => {
    const order = (sort: typeof NO_FILTERS.sort, list = page.centres) => names(shownCentres(list, { ...NO_FILTERS, sort }));
    expect(order('best')).toEqual([LAKEVIEW, GREENHILL, KIGEZI]);
    expect(order('fees')).toEqual([GREENHILL, LAKEVIEW, KIGEZI]);
    expect(order('results')).toEqual([LAKEVIEW, GREENHILL, KIGEZI]);
    expect(order('name')).toEqual([GREENHILL, KIGEZI, LAKEVIEW]);
    expect(order('near', page.centres.map((c, i) => (i === 0 ? { ...c, km: null } : c)))).toEqual([GREENHILL, KIGEZI, LAKEVIEW]);
    expect(order('near', page.centres.map((c) => ({ ...c, km: null })))).toEqual([GREENHILL, KIGEZI, LAKEVIEW]);
    expect(resultsYear(page.centres)).toBe(2025);
  });

  it('compares two to four centres', () => {
    expect(compareProblem(1)).toMatch(/at least two/);
    expect(compareProblem(3)).toBe('');
    expect(compareProblem(5)).toMatch(/up to 4/);
  });

  it('applies to one open centre, once for a sitting', () => {
    const free = { application: null };
    expect(applyProblem(page, [page.centres[1]])).toBe('You already have an application for this sitting, through Lakeview International School.');
    expect(applyProblem(free, page.centres)).toMatch(/one centre/);
    expect(applyProblem(free, [page.centres[1]])).toBe('');
    expect(applyProblem(free, [{ ...page.centres[1], availability: 'full' }])).toBe('Greenhill Academy has no places left.');
    expect(applyProblem(free, [{ ...page.centres[1], availability: 'closed' }])).toMatch(/not taking applications/);
  });
});
