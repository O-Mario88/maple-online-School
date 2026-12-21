/** Regions: growth's sign, a cell's bars, launch order, demand's shares, districts nobody gave, and the map's circles. */
import { barsLit, demandRows, districtRows, firstPicked, growthText, type Launch, leaders, LEADERS, type Market, online, readiness, type Regions, spots } from './regions';

const market = (code: string, users: number, more: Partial<Market> = {}): Market => ({
  code, cell: 'ea', users, active_learners: 0, teachers: 0, schools: 0, joined: 0, schools_joined: 0, currency: 'UGX', mrr_ugx: 0, mrr_local: null, mrr_usd: null, districts: [], ...more,
});
const launch = (country: string, stage: Launch['stage'], tax: Launch['tax']): Launch => ({ country, stage, tax, waiting: 0, curriculum: '', board: '', payments: false, rails: [], routing: false });
const regions = (over: Partial<Regions>) => ({ countries: [], launches: [], demand: [], cells: [], ...over }) as unknown as Regions;

test('writes growth with its sign, and a dash when it isn’t known', () => {
  expect([18, 0, -6, null].map(growthText)).toEqual(['+18%', '0%', '−6%', '—']);
});

test('lights no bar for a cell out of reach, and takes one from a healthy cell that has failed', () => {
  expect(barsLit({ status: 'unavailable', failed_pct: 100 })).toBe(0);
  expect(barsLit({ status: 'healthy', failed_pct: 0 })).toBe(5);
  expect(barsLit({ status: 'healthy', failed_pct: 0.4 })).toBe(4);
});

test('counts a degraded cell as online and an unavailable one as not', () => {
  expect(online([{ status: 'healthy' }, { status: 'degraded' }, { status: 'unavailable' }] as Regions['cells'])).toEqual({ up: 2, all: 3 });
});

test('puts home tax first by how far along a launch is, then those abroad by their people', () => {
  const countries = [market('ZA', 90), market('KE', 50), market('UG', 40), market('TZ', 60), market('GB', 9)];
  const launches = [launch('GB', 'live', 'non_local'), launch('ZA', 'pilot', 'non_local'), launch('TZ', 'waitlist', 'local'), launch('UG', 'live', 'local'), launch('KE', 'live', 'local')];
  expect(readiness(regions({ countries, launches })).map((l) => l.country)).toEqual(['KE', 'UG', 'TZ', 'ZA', 'GB']);
});

test('measures demand against the most wanted, and has no rows without any', () => {
  const demand = ['KCSE', 'WAEC', 'IGCSE', 'IB', 'CBC'].map((curriculum, i) => ({ curriculum, waiting: 200 - i * 50 }));
  expect(demandRows(regions({ demand })).map((x) => x.pct)).toEqual([100, 75, 50, 25]);
  expect(demandRows(regions({}))).toEqual([]);
});

test('keeps everyone whose district isn’t known on a row of their own', () => {
  const rows = districtRows(market('UG', 100, { schools: 3, districts: [{ name: 'Kampala', users: 60, schools: 3 }] }));
  expect(rows).toEqual([{ name: 'Kampala', users: 60, schools: 3, pct: 60 }, { name: 'Not given', users: 40, schools: 0, pct: 40 }]);
  expect(districtRows(market('UG', 0))).toEqual([]);
});

test('draws four times the people as a circle twice as wide, and leaves out a country off the map', () => {
  const [big, small, ...rest] = spots([market('KE', 40_000), market('UG', 10_000), market('US', 5)]);
  expect(big.r / small.r).toBeCloseTo(2);
  expect(rest).toEqual([]);
});

test('opens on Uganda, or on the largest country without it', () => {
  expect(firstPicked(regions({ countries: [market('KE', 2), market('UG', 1)] }))).toBe('UG');
  expect(firstPicked(regions({ countries: [market('KE', 2)] }))).toBe('KE');
  expect(firstPicked(regions({}))).toBe('');
  expect(leaders(regions({ countries: Array.from({ length: 9 }, () => market('KE', 1)) }))).toHaveLength(LEADERS);
});
