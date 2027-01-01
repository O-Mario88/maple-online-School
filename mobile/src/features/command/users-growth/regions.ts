/** Users & Growth › Regions: what the page says about the API's answer, and where everything on its map goes. */
import type { components } from '@/lib/api/schema';

import { UNKNOWN } from './engagement';
import { AFRICA, MARKETS } from './africaMap';
import { countryName, num } from './usersGrowth';

type Schemas = components['schemas'];
export type Regions = Schemas['CommandRegions'];
export type Market = Schemas['CommandCountry'];
export type Cell = Schemas['CommandCell'];
export type CellKey = Cell['cell'];
export type Launch = Schemas['CommandLaunch'];
type Rates = Schemas['CommandRegionalRates']['countries'][number];

/** The references name the server regions and call the United Kingdom by its short name. */
export const CELL_NAMES: Readonly<Record<CellKey, { name: string; region: string }>> = {
  ea: { name: 'cell-ea-01', region: 'East Africa' },
  wa: { name: 'cell-wa-01', region: 'West Africa' },
  za: { name: 'cell-za-01', region: 'Southern Africa' },
  eu: { name: 'cell-eu-01', region: 'Europe / Diaspora' },
};
export const HEALTH: Readonly<Record<Cell['status'], string>> = { healthy: 'Healthy', degraded: 'Degraded', unavailable: 'Unavailable' };
const UNITED_KINGDOM = 'GB';
export const shortName = (code: string) => (code === UNITED_KINGDOM ? 'UK' : countryName(code));
export const shortCode = (code: string) => (code === UNITED_KINGDOM ? 'UK' : code);
/** "Kenya (KE)". */
export const namedCode = (code: string) => `${shortName(code)} (${shortCode(code)})`;

export const ratesOf = (d: Regions, code: string): Rates | undefined => d.rates?.countries.find((c) => c.code === code);
/** "+18%", "−3%", or a dash when it can't be worked out. */
export function growthText(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return UNKNOWN;
  return pct < 0 ? `−${num(-pct)}%` : `${pct > 0 ? '+' : ''}${num(pct)}%`;
}
export const fell = (pct: number | null | undefined) => (pct ?? 0) < 0;
export const ugx = (n: number) => `UGX ${num(n)}`;
export const ms = (n: number | null) => (n === null ? UNKNOWN : `${num(n)} ms`);

export function online(cells: readonly Cell[]): { up: number; all: number } {
  return { up: cells.filter((c) => c.status !== 'unavailable').length, all: cells.length };
}

/** How many of a cell's five bars are lit: none out of reach, and the last goes when anything has failed. */
export const BARS = 5;
export function barsLit(c: Pick<Cell, 'status' | 'failed_pct'>): number {
  if (c.status === 'unavailable') return 0;
  return c.status === 'healthy' && (c.failed_pct ?? 0) > 0 ? BARS - 1 : BARS;
}

/** The board shows the seven countries with the most people; the breakdown lists them all. */
export const LEADERS = 7;
export const leaders = (d: Regions) => d.countries.slice(0, LEADERS);

const STAGES: readonly Launch['stage'][] = ['live', 'pilot', 'waitlist'];
export const STAGE_NAMES: Readonly<Record<Launch['stage'], string>> = { live: 'Live', pilot: 'Pilot', waitlist: 'Waitlist' };
export const TAX_NAMES: Readonly<Record<Launch['tax'], string>> = { local: 'Local', non_local: 'Non-local', '': 'Not set' };
/** Countries where Maple is resident for tax, the furthest along first; then those abroad. The most people breaks a tie. */
export function readiness(d: Regions): Launch[] {
  const people = (code: string) => d.countries.find((c) => c.code === code)?.users ?? 0;
  const abroad = (l: Launch) => Number(l.tax === 'non_local');
  const along = (l: Launch) => (abroad(l) ? 0 : STAGES.indexOf(l.stage));
  return [...d.launches].sort((a, b) => abroad(a) - abroad(b) || along(a) - along(b) || people(b.country) - people(a.country));
}
/** The examining bodies with a column of their own. */
export const BOARDS = ['UNEB', 'KNEC', 'REB', 'WAEC'] as const;

/** The curricula most waited for, and each as a share of the first. */
export const WANTED = 4;
export function demandRows(d: Regions): { curriculum: string; waiting: number; pct: number }[] {
  const most = d.demand[0]?.waiting ?? 0;
  return d.demand.slice(0, WANTED).map((x) => ({ ...x, pct: Math.round((x.waiting / Math.max(1, most)) * 100) }));
}

/** A country's districts, and everyone whose school hasn't said where it is. */
export function districtRows(c: Market): { name: string; users: number; schools: number; pct: number }[] {
  const known = (key: 'users' | 'schools') => c.districts.reduce((n, x) => n + x[key], 0);
  const rest = { name: 'Not given', users: Math.max(0, c.users - known('users')), schools: Math.max(0, c.schools - known('schools')) };
  return [...c.districts, ...(rest.users || rest.schools ? [rest] : [])].map((x) => ({ ...x, pct: Math.round((x.users / Math.max(1, c.users)) * 100) }));
}

export const cellOf = (d: Regions, code: string): CellKey | undefined => d.cells.find((c) => c.countries.includes(code))?.cell;

// ---- The map, in the units of the desktop reference's card -------------------

export const MAP = { width: 850, height: 720, left: 112, top: 92, scale: 0.828 } as const;
const BIGGEST = 26;
const SMALLEST = 6;
type Point = readonly [number, number];

/** Where each country's name goes (`end`: where it ends, not starts), and the line to it from its circle. */
const SIGNS: Readonly<Record<string, { at: Point; end?: boolean; line: readonly Point[] }>> = {
  UG: { at: [712, 304], line: [[533, 396], [704, 328]] },
  KE: { at: [703, 371], line: [[578, 402], [693, 389]] },
  RW: { at: [716, 443], line: [[513, 423], [706, 463]] },
  TZ: { at: [701, 510], line: [[553, 459], [692, 527]] },
  ZA: { at: [536, 640], line: [[473, 647], [526, 655]] },
  GH: { at: [156, 358], end: true, line: [[255, 341], [208, 381], [164, 381]] },
  NG: { at: [262, 386], line: [[331, 328], [306, 382]] },
};
export const UK_BOX = { x: 631, y: 26, width: 193, height: 110 } as const;

export interface Spot {
  market: Market;
  x: number;
  y: number;
  r: number;
  sign: (typeof SIGNS)[string];
}

/** The circles: by area, so a country with four times the people has a circle twice as wide. */
export function spots(countries: readonly Market[]): Spot[] {
  const shown = countries.filter((c) => c.code in MARKETS);
  const most = Math.max(1, ...shown.map((c) => c.users));
  return shown.map((market) => {
    const [x, y] = MARKETS[market.code].at;
    return { market, x: MAP.left + x * MAP.scale, y: MAP.top + y * MAP.scale, r: Math.max(SMALLEST, BIGGEST * Math.sqrt(market.users / most)), sign: SIGNS[market.code] };
  });
}
export const africaBox = { width: AFRICA.width * MAP.scale, height: AFRICA.height * MAP.scale };

/** Uganda, Maple's home, is described as the page opens. */
export const firstPicked = (d: Regions) => (d.countries.find((c) => c.code === 'UG') ?? d.countries[0])?.code ?? '';

export const BANDS: readonly { label: string; r: number }[] = [
  { label: '< 5,000', r: 7 },
  { label: '5,000 – 10,000', r: 10.5 },
  { label: '10,001 – 25,000', r: 13.5 },
  { label: '> 25,000', r: 16.5 },
];

export const facts = (c: Market): string[] => [`Users: ${num(c.users)}`, `Active learners: ${num(c.active_learners)}`, `Teachers: ${num(c.teachers)}`, `Schools: ${num(c.schools)}`];
