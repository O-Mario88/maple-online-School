import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

/**
 * Sample for Maple Command › Users & Growth › Regions (Edwin's references of 21 Dec 2026), in the shape the Go API
 * answers. `evidence` is what the seeder (api/cmd/seed-design/regions.go) stores for it. The monthly revenue is
 * Subscriptions' UGX 468,750,000 shared out as the reference's is, since two pages of one Command can't disagree.
 */
const MARKETS = [
  { code: 'KE', learners: 30_920, teachers: 2_460, schools: 820, opened: 38, conversion: 0.74, mrr: 134_450_000 },
  { code: 'NG', learners: 19_760, teachers: 1_980, schools: 660, opened: 27, conversion: 0.7, mrr: 92_310_000 },
  { code: 'UG', learners: 17_560, teachers: 1_320, schools: 415, opened: 22, conversion: 0.72, mrr: 78_820_000 },
  { code: 'TZ', learners: 13_020, teachers: 1_140, schools: 390, opened: 14, conversion: 0.71, mrr: 60_310_000 },
  { code: 'ZA', learners: 8_940, teachers: 880, schools: 310, opened: 9, conversion: 0.71, mrr: 39_410_000 },
  { code: 'RW', learners: 7_160, teachers: 540, schools: 230, opened: 10, conversion: 0.73, mrr: 31_110_000 },
  { code: 'GH', learners: 4_620, teachers: 380, schools: 180, opened: 5, conversion: 0.72, mrr: 21_590_000 },
  { code: 'GB', learners: 2_380, teachers: 240, schools: 24, opened: 1, conversion: 0.69, mrr: 10_750_000 },
];

/** Who is waiting for which curriculum, by country. */
const WAITING: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  KE: { KCSE: 2_140 },
  UG: { KCSE: 1_100, 'UCE/UNEB': 320, IGCSE: 100, IB: 40 },
  TZ: { KCSE: 760, NECTA: 480, IGCSE: 60, IB: 20 },
  NG: { WAEC: 3_660, IGCSE: 320 },
  RW: { KCSE: 500, REB: 320, IGCSE: 40 },
  GH: { WAEC: 700, IGCSE: 20 },
  ZA: { CAPS: 1_140, IB: 640, IGCSE: 560 },
  GB: { IGCSE: 1_640, IB: 1_280, KCSE: 320 },
};

export const evidence = {
  markets: MARKETS,
  waiting: Object.entries(WAITING).flatMap(([country, by]) => Object.entries(by).map(([curriculum, people]) => ({ country, curriculum, people }))),
  /** Each cell's requests a minute, their usual time to answer, and how many in a thousand fail. */
  cells: [
    { cell: 'ea', requests: 520, latency: 78, failing: 0 },
    { cell: 'wa', requests: 260, latency: 82, failing: 4 },
    { cell: 'za', requests: 130, latency: 118, failing: 9 },
    { cell: 'eu', requests: 90, latency: 79, failing: 3 },
  ],
  launches: [
    { country: 'KE', stage: 'live', curriculum: 'KCSE', board: 'KNEC', rails: ['M-Pesa', 'Stripe (Cards)'], tax: 'local' },
    { country: 'UG', stage: 'live', curriculum: 'UCE/UNEB', board: 'UNEB', rails: ['MTN MoMo', 'Airtel Money'], tax: 'local' },
    { country: 'TZ', stage: 'live', curriculum: 'NECTA', board: '', rails: ['Airtel Money', 'M-Pesa'], tax: 'local' },
    { country: 'NG', stage: 'pilot', curriculum: 'WAEC', board: 'WAEC', rails: ['Stripe (Cards)'], tax: 'local' },
    { country: 'RW', stage: 'pilot', curriculum: 'REB', board: 'REB', rails: ['MTN MoMo', 'Airtel Money'], tax: 'local' },
    { country: 'GH', stage: 'pilot', curriculum: 'WAEC', board: 'WAEC', rails: ['MTN MoMo'], tax: 'local' },
    { country: 'ZA', stage: 'pilot', curriculum: 'CAPS', board: '', rails: ['Stripe (Cards)'], tax: 'non_local' },
    { country: 'GB', stage: 'live', curriculum: 'IGCSE/IB', board: '', rails: ['Stripe (Cards)'], tax: 'non_local' },
  ],
  /** Of a country's people and schools, the share in each of its biggest districts or cities. */
  districts: {
    UG: [{ name: 'Kampala', share: 0.36 }, { name: 'Wakiso', share: 0.21 }, { name: 'Mbarara', share: 0.08 }, { name: 'Gulu', share: 0.06 }, { name: 'Entebbe', share: 0.05 }, { name: 'Jinja', share: 0.05 }],
    KE: [{ name: 'Nairobi', share: 0.38 }, { name: 'Mombasa', share: 0.13 }, { name: 'Kisumu', share: 0.11 }, { name: 'Nakuru', share: 0.1 }, { name: 'Eldoret', share: 0.07 }],
    NG: [{ name: 'Lagos', share: 0.41 }, { name: 'Abuja', share: 0.17 }, { name: 'Ibadan', share: 0.11 }, { name: 'Port Harcourt', share: 0.08 }, { name: 'Kano', share: 0.06 }],
    TZ: [{ name: 'Dar es Salaam', share: 0.44 }, { name: 'Arusha', share: 0.14 }, { name: 'Mwanza', share: 0.11 }, { name: 'Dodoma', share: 0.09 }],
    ZA: [{ name: 'Johannesburg', share: 0.33 }, { name: 'Cape Town', share: 0.24 }, { name: 'Durban', share: 0.15 }, { name: 'Pretoria', share: 0.11 }],
    RW: [{ name: 'Kigali', share: 0.57 }, { name: 'Musanze', share: 0.11 }, { name: 'Huye', share: 0.09 }],
    GH: [{ name: 'Accra', share: 0.46 }, { name: 'Kumasi', share: 0.25 }, { name: 'Tamale', share: 0.08 }],
    GB: [{ name: 'London', share: 0.52 }, { name: 'Birmingham', share: 0.14 }, { name: 'Manchester', share: 0.11 }, { name: 'Leeds', share: 0.06 }],
  } as Readonly<Record<string, readonly { name: string; share: number }[]>>,
  /** How much of each currency a shilling of Uganda buys, beside the two Invoices holds. */
  rates: { TZS: 0.68, RWF: 0.39, NGN: 0.4, GHS: 0.0031, ZAR: 0.0048, GBP: 0.0002 },
};

/** The page as the API answers it from the evidence above. */
export const regions: Schemas['CommandRegions'] = {
  sample: true,
  days: 30,
  through: '2026-12-20',
  countries: [
    { code: 'KE', cell: 'ea', users: 41_760, active_learners: 30_920, teachers: 2_460, schools: 820, schools_joined: 38, joined: 885, mrr_ugx: 134_450_000, mrr_usd: 36_302, mrr_local: 4_678_860, currency: 'KES', districts: [{ name: 'Nairobi', users: 15_869, schools: 312 }, { name: 'Mombasa', users: 5_429, schools: 107 }, { name: 'Kisumu', users: 4_594, schools: 90 }, { name: 'Nakuru', users: 4_176, schools: 82 }, { name: 'Eldoret', users: 2_923, schools: 57 }] },
    { code: 'NG', cell: 'wa', users: 28_140, active_learners: 19_760, teachers: 1_980, schools: 660, schools_joined: 27, joined: 1_086, mrr_ugx: 92_310_000, mrr_usd: 24_924, mrr_local: 36_924_000, currency: 'NGN', districts: [{ name: 'Lagos', users: 11_537, schools: 271 }, { name: 'Abuja', users: 4_784, schools: 112 }, { name: 'Ibadan', users: 3_095, schools: 73 }, { name: 'Port Harcourt', users: 2_251, schools: 53 }, { name: 'Kano', users: 1_688, schools: 40 }] },
    { code: 'UG', cell: 'ea', users: 24_280, active_learners: 17_560, teachers: 1_320, schools: 415, schools_joined: 22, joined: 638, mrr_ugx: 78_820_000, mrr_usd: 21_281, mrr_local: 78_820_000, currency: 'UGX', districts: [{ name: 'Kampala', users: 8_741, schools: 149 }, { name: 'Wakiso', users: 5_099, schools: 87 }, { name: 'Mbarara', users: 1_942, schools: 33 }, { name: 'Gulu', users: 1_457, schools: 25 }, { name: 'Entebbe', users: 1_214, schools: 21 }, { name: 'Jinja', users: 1_214, schools: 21 }, { name: 'Kabale', users: 20, schools: 1 }] },
    { code: 'TZ', cell: 'ea', users: 18_360, active_learners: 13_020, teachers: 1_140, schools: 390, schools_joined: 14, joined: 827, mrr_ugx: 60_310_000, mrr_usd: 16_284, mrr_local: 41_010_800, currency: 'TZS', districts: [{ name: 'Dar es Salaam', users: 8_078, schools: 172 }, { name: 'Arusha', users: 2_570, schools: 55 }, { name: 'Mwanza', users: 2_020, schools: 43 }, { name: 'Dodoma', users: 1_652, schools: 35 }] },
    { code: 'ZA', cell: 'za', users: 12_640, active_learners: 8_940, teachers: 880, schools: 310, schools_joined: 9, joined: 605, mrr_ugx: 39_410_000, mrr_usd: 10_641, mrr_local: 189_168, currency: 'ZAR', districts: [{ name: 'Johannesburg', users: 4_171, schools: 102 }, { name: 'Cape Town', users: 3_034, schools: 74 }, { name: 'Durban', users: 1_896, schools: 47 }, { name: 'Pretoria', users: 1_390, schools: 34 }] },
    { code: 'RW', cell: 'ea', users: 9_840, active_learners: 7_160, teachers: 540, schools: 230, schools_joined: 10, joined: 260, mrr_ugx: 31_110_000, mrr_usd: 8_400, mrr_local: 12_132_900, currency: 'RWF', districts: [{ name: 'Kigali', users: 5_609, schools: 131 }, { name: 'Musanze', users: 1_082, schools: 25 }, { name: 'Huye', users: 886, schools: 21 }] },
    { code: 'GH', cell: 'wa', users: 6_430, active_learners: 4_620, teachers: 380, schools: 180, schools_joined: 5, joined: 324, mrr_ugx: 21_590_000, mrr_usd: 5_829, mrr_local: 66_929, currency: 'GHS', districts: [{ name: 'Accra', users: 2_958, schools: 83 }, { name: 'Kumasi', users: 1_608, schools: 45 }, { name: 'Tamale', users: 514, schools: 14 }] },
    { code: 'GB', cell: 'eu', users: 3_240, active_learners: 2_380, teachers: 240, schools: 24, schools_joined: 1, joined: 195, mrr_ugx: 10_750_000, mrr_usd: 2_903, mrr_local: 2_150, currency: 'GBP', districts: [{ name: 'London', users: 1_685, schools: 12 }, { name: 'Birmingham', users: 454, schools: 3 }, { name: 'Manchester', users: 356, schools: 3 }, { name: 'Leeds', users: 194, schools: 1 }] },
  ],
  diaspora: 3_240,
  latency_ms: 84,
  cells: [
    { cell: 'ea', status: 'healthy', latency_ms: 78, failed_pct: 0, heard_at: '2026-12-21T20:06:00+03:00', countries: ['UG', 'KE', 'TZ', 'RW', 'BI', 'SS', 'ET'], laws: ['Uganda: Data Protection and Privacy Act, 2019', 'Kenya: Data Protection Act, 2019', 'Tanzania: Personal Data Protection Act, 2022', 'Rwanda: Law No. 058/2021 on personal data and privacy'] },
    { cell: 'wa', status: 'healthy', latency_ms: 82, failed_pct: 0.4, heard_at: '2026-12-21T20:06:00+03:00', countries: ['NG', 'GH', 'SL', 'LR', 'GM'], laws: ['Nigeria: Data Protection Act, 2023', 'Ghana: Data Protection Act, 2012'] },
    { cell: 'za', status: 'degraded', latency_ms: 118, failed_pct: 0.8, heard_at: '2026-12-21T20:06:00+03:00', countries: ['ZA', 'BW', 'NA', 'LS', 'SZ', 'ZM', 'ZW', 'MW'], laws: ['South Africa: Protection of Personal Information Act, 2013'] },
    { cell: 'eu', status: 'healthy', latency_ms: 79, failed_pct: 0.2, heard_at: '2026-12-21T20:06:00+03:00', countries: ['GB', 'IE', 'DE', 'FR', 'NL', 'SE'], laws: ['United Kingdom: UK GDPR and Data Protection Act 2018'] },
  ],
  launches: [
    { country: 'GB', stage: 'live', waiting: 3_240, curriculum: 'IGCSE/IB', board: '', payments: true, rails: ['Stripe (Cards)'], tax: 'non_local', routing: true },
    { country: 'KE', stage: 'live', waiting: 2_140, curriculum: 'KCSE', board: 'KNEC', payments: true, rails: ['M-Pesa', 'Stripe (Cards)'], tax: 'local', routing: true },
    { country: 'TZ', stage: 'live', waiting: 1_320, curriculum: 'NECTA', board: '', payments: true, rails: ['Airtel Money', 'M-Pesa'], tax: 'local', routing: true },
    { country: 'UG', stage: 'live', waiting: 1_560, curriculum: 'UCE/UNEB', board: 'UNEB', payments: true, rails: ['MTN MoMo', 'Airtel Money'], tax: 'local', routing: true },
    { country: 'GH', stage: 'pilot', waiting: 720, curriculum: 'WAEC', board: 'WAEC', payments: true, rails: ['MTN MoMo'], tax: 'local', routing: true },
    { country: 'NG', stage: 'pilot', waiting: 3_980, curriculum: 'WAEC', board: 'WAEC', payments: true, rails: ['Stripe (Cards)'], tax: 'local', routing: true },
    { country: 'RW', stage: 'pilot', waiting: 860, curriculum: 'REB', board: 'REB', payments: true, rails: ['MTN MoMo', 'Airtel Money'], tax: 'local', routing: true },
    { country: 'ZA', stage: 'pilot', waiting: 2_340, curriculum: 'CAPS', board: '', payments: true, rails: ['Stripe (Cards)'], tax: 'non_local', routing: true },
  ],
  demand: [
    { curriculum: 'KCSE', waiting: 4_820 },
    { curriculum: 'WAEC', waiting: 4_360 },
    { curriculum: 'IGCSE', waiting: 2_740 },
    { curriculum: 'IB', waiting: 1_980 },
    { curriculum: 'CAPS', waiting: 1_140 },
    { curriculum: 'NECTA', waiting: 480 },
    { curriculum: 'REB', waiting: 320 },
    { curriculum: 'UCE/UNEB', waiting: 320 },
  ],
  rates: {
    countries: [
      { code: 'KE', growth: 18, conversion: 74, kept: 39, arpu_ugx: 3_220 },
      { code: 'NG', growth: 12, conversion: 70, kept: 37, arpu_ugx: 3_280 },
      { code: 'UG', growth: 15, conversion: 72, kept: 41, arpu_ugx: 3_246 },
      { code: 'TZ', growth: 11, conversion: 71, kept: 39, arpu_ugx: 3_285 },
      { code: 'ZA', growth: 9, conversion: 71, kept: 34, arpu_ugx: 3_118 },
      { code: 'RW', growth: 14, conversion: 73, kept: 35, arpu_ugx: 3_162 },
      { code: 'GH', growth: 8, conversion: 72, kept: 35, arpu_ugx: 3_358 },
      { code: 'GB', growth: 5, conversion: 69, kept: 37, arpu_ugx: 3_318 },
    ],
    fastest: { code: 'KE', growth: 18 },
  },
};
