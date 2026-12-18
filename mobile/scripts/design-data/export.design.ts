/**
 * Exports the design build's sample data as one JSON file for the Go seeder (api/cmd/seed-design),
 * so a local Postgres database holds the same school, people and records the designs show.
 *
 * Run with `npm run db:design` (or `npm run design:export` on its own). It runs under Jest only
 * because Jest already loads the sample data with its @/ paths and images; it is not a test, and the
 * normal test run never picks it up (its name doesn't end in .test.ts).
 *
 * Two sources, kept as they are:
 * - `api`: what the design build's fake API (mock/shared.ts) answers for every page that already
 *   runs on the real API, read as the school admin, who sees every school record.
 * - `school`: the school-admin designs' own rows (roster, timetable, marks, fees, payments, arrears).
 *
 * It also writes .local/design-pages.json: every sample page's data as it is (lib/design-pages/codec.ts),
 * with the path of every image it draws. The seeder stores both in the design database, and the app on
 * that database draws every sample page from it, so each page keeps its exact sample look.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { encodeSample } from '@/lib/design-pages/codec';
import { mock } from '@/mock';
import * as access from '@/mock/access';
import { sampleLessonPage } from '@/mock/learner-lesson';
import * as schoolAdmin from '@/mock/school-admin';
import { Maple } from '@/constants/maple';
import { demoAccounts, mockApiFetch, setActiveDemoAccount, type DemoAccountKey } from '@/mock/shared';

const OUT = process.env.DESIGN_DATA_OUT ?? path.resolve(__dirname, '../../../.local/design-data.json');
const PAGES_OUT = process.env.DESIGN_PAGES_OUT ?? path.resolve(__dirname, '../../../.local/design-pages.json');
const APP_ROOT = path.resolve(__dirname, '../..');

/** Jest stands in each bundled image as { testUri: '../../../src/mock/images/x.jpg' }: its path in the app, from mobile/. */
function assetPath(v: object): string | null {
  const keys = Object.keys(v);
  if (keys.length !== 1 || !('testUri' in v) || typeof v.testUri !== 'string') return null;
  return v.testUri.replace(/^(\.\.\/)+/, '');
}

/** The fake API's read endpoints the live app calls, with every class the samples name (each thread is added from the list). */
const ENDPOINTS: readonly string[] = [
  '/api/v1/classes/',
  ...[1, 2, 3, 4].map((id) => `/api/v1/classes/${id}/roster/`),
  '/api/v1/scheduling/timetable/',
  '/api/v1/lessons/lesson/',
  '/api/v1/live-sessions/live-session/',
  '/api/v1/assessments/assessment/',
  '/api/v1/assessments/submission/',
  '/api/v1/grading/records/',
  '/api/v1/grading/reports/',
  '/api/v1/grading/subjects/',
  '/api/v1/finance/fee-items/',
  '/api/v1/finance/invoices/',
  '/api/v1/finance/invoices/2/payments/',
  '/api/v1/library/items/',
  '/api/v1/messages/threads/',
  '/api/v1/inbox/',
  '/api/v1/attendance/daily/',
];

async function get(url: string): Promise<unknown> {
  const res = await mockApiFetch(`http://localhost:8080${url}`);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

test('export the design data', async () => {
  const keys = Object.keys(demoAccounts) as DemoAccountKey[];
  const accounts: Record<string, unknown> = {};
  for (const key of keys) accounts[key] = { ...demoAccounts[key].me, portal: demoAccounts[key].portal, title: demoAccounts[key].role };

  setActiveDemoAccount('institution');
  const api: Record<string, unknown> = {};
  for (const url of ENDPOINTS) api[url] = await get(url);
  // Every conversation the list names, so the seed has each one's messages.
  const threads = api['/api/v1/messages/threads/'] as { results: { id: number }[] };
  expect(threads.results.length).toBeGreaterThan(0);
  for (const { id } of threads.results) api[`/api/v1/messages/threads/${id}/`] = await get(`/api/v1/messages/threads/${id}/`);

  const school = {
    timetable: schoolAdmin.timetable,
    marks: schoolAdmin.reportCards.marks,
    subjects: schoolAdmin.reportCards.subjects,
    roster: schoolAdmin.roster.rows,
    fees: { structures: schoolAdmin.fees.structures, payments: schoolAdmin.fees.payments, arrears: schoolAdmin.fees.arrears, installments: schoolAdmin.fees.installments, scholarships: schoolAdmin.fees.scholarships },
  };

  // Each payer's plans and how far into the free month the sample is; a plan's colour by palette name.
  const tintName = (hex: string) => (Object.entries(Maple).find(([, v]) => v === hex)?.[0] ?? 'blue');
  const plans = Object.fromEntries(
    Object.entries(access.plans).map(([payer, list]) => [payer, list.map((p) => ({ ...p, tint: tintName(p.tint) }))]),
  );
  const accessData = { plans, trialDaysUsed: access.trialDaysUsed };

  // The live classes hub: its week of sessions, tutors (with their photo files), bootcamps and wallet.
  const lh = mock.learner.liveHub;
  const photoPath = (p: unknown) => (typeof p === 'object' && p !== null ? assetPath(p) : null);
  const hub = {
    now: lh.now,
    sessionMinutes: lh.sessionMinutes,
    walletUGX: lh.walletUGX,
    sessions: lh.sessions,
    thisWeek: lh.thisWeek,
    liveClasses: lh.liveClasses.map(({ face, thumb, ...c }) => ({ ...c, face: photoPath(face), thumb: photoPath(thumb) })),
    tutors: lh.tutors.map(({ photo, ...t }) => ({ ...t, photo: photoPath(photo) })),
    bootcamps: lh.bootcamps.map(({ icon, ...b }) => b),
  };

  // The lesson page's sample (the learner's latest lesson): what it teaches, its video's parts, notes, check and progress.
  const { icon, facts, play, ...page } = sampleLessonPage(mock.learner, undefined);
  const lesson = { ...page, subjectIcon: icon, seconds: play.kind === 'sample' ? play.seconds : 0, updated: facts.find((f) => f.label === 'Last updated')?.value ?? '' };

  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify({ exportedAt: new Date().toISOString(), accounts, api, school, access: accessData, hub, lesson }, null, 2)}\n`);
  expect(Object.keys(api)).toHaveLength(ENDPOINTS.length + threads.results.length);
});

test('export every sample page as it is', () => {
  const { value, assets, dropped } = encodeSample(mock, assetPath);
  const missing = assets.filter((a) => !existsSync(path.join(APP_ROOT, a)));
  expect(missing).toEqual([]);
  mkdirSync(path.dirname(PAGES_OUT), { recursive: true });
  // What each icon image draws instead (mock/icon-art.ts): the vector icon and tile colour, by the image's path.
  const art = Object.fromEntries(
    [...mock.iconArt].flatMap(([asset, a]) => {
      const p = typeof asset === 'object' && asset !== null ? assetPath(asset) : null;
      return p ? [[p, a]] : [];
    }),
  );
  writeFileSync(PAGES_OUT, `${JSON.stringify({ exportedAt: new Date().toISOString(), pages: value, assets, dropped, art })}\n`);
  // Only the fake API's helpers and two date formatters (now in lib/day-label.ts) are code, not data.
  expect(dropped.every((d) => d.startsWith('shared.') || /\.(dayLabel|dateLabel)$/.test(d))).toBe(true);
});
