import type { components } from '@/lib/api/schema';

import { logFromApi, peopleFromApi, permissionsFor, planFromApi, recentFromLog, roleTones, systemRows } from './settings-data';

type Page = components['schemas']['SchoolSettingsPage'];
type Activity = components['schemas']['SchoolActivityPage'];
type Sub = components['schemas']['SchoolSubscriptionPage'];

const BASE = 'http://api.test';
// 2026-10-18 15:00 in Kampala.
const NOW = new Date('2026-10-18T12:00:00Z');

const person = (user: number, name: string, positions: string[], status: 'active' | 'pending' | 'suspended', last: string | null, since: string | null, photo: string | null = null) => ({
  user,
  name,
  email: `${name.split(' ')[0].toLowerCase()}@school.test`,
  positions,
  memberships: positions.filter((p) => p !== 'bursar').map((role, i) => ({ id: user * 10 + i, role, status })),
  status,
  last_login: last,
  since,
  photo_url: photo,
});

const page: Page = {
  school: 1,
  people: [
    person(1, 'Annette Lanyero', ['registrar'], 'active', '2026-10-15T09:00:00Z', '2026-09-01T05:00:00Z'),
    person(2, 'Peter Okello', ['deputy', 'dos'], 'active', '2026-10-18T06:15:00Z', '2026-09-01T05:00:00Z', '/api/v1/media/a/'),
    person(3, 'Peter Ajok', ['class_teacher'], 'pending', null, '2026-10-15T09:00:00Z'),
    person(4, 'Ruth Achieng', ['bursar'], 'active', '2026-10-18T05:30:00Z', '2026-09-01T05:00:00Z'),
    person(5, 'Henry Ochan', ['class_teacher'], 'active', null, '2026-10-18T11:00:00Z'),
  ],
  positions: [
    { key: 'headteacher', name: 'Principal', finance: false, template: false, people: 1 },
    { key: 'deputy', name: 'Deputy Head', finance: false, template: false, people: 1 },
    { key: 'dos', name: 'Director of Studies', finance: false, template: false, people: 1 },
    { key: 'class_teacher', name: 'Class Teacher', finance: false, template: false, people: 1 },
    { key: 'registrar', name: 'Registrar', finance: false, template: false, people: 1 },
    { key: 'bursar', name: 'Bursar', finance: true, template: false, people: 1 },
  ],
  areas: ['Academic', 'Finance', 'Settings'],
  permissions: [
    { key: 'finance.payments', area: 'Finance', label: 'Record and confirm student payments' },
    { key: 'finance.chart', area: 'Finance', label: 'Edit chart of accounts' },
    { key: 'academic.moderate', area: 'Academic', label: 'Moderate and approve marks', pending: 'Takes effect when Report Cards’ moderation is built.' },
    { key: 'settings.users', area: 'Settings', label: 'Manage users' },
  ],
  switches: {
    bursar: {
      'finance.payments': { on: true, locked: '', kept: false },
      'finance.chart': { on: false, locked: '', kept: false },
      'academic.moderate': { on: false, locked: 'Finance positions only cover the money work.', kept: false },
      'settings.users': { on: false, locked: 'Finance positions only cover the money work.', kept: false },
    },
    headteacher: {
      'finance.payments': { on: false, locked: 'Only the Bursar records payments.', kept: false },
      'finance.chart': { on: false, locked: 'Only the Bursar records payments.', kept: false },
      'academic.moderate': { on: true, locked: '', kept: false },
      'settings.users': { on: true, locked: '', kept: true },
    },
  },
  system: { languages: ['English', 'Luganda'], time_zone: 'Africa/Kampala', time_zone_label: 'East Africa Time (UTC+3)', retention_years: 7 },
  can_manage: true,
};

describe('the Settings page on the Go API', () => {
  it('lists people by their latest sign-in or invitation, with the design’s role names', () => {
    const users = peopleFromApi(page, BASE, NOW);
    expect(users.map((u) => [u.n, u.name, u.role, u.status, u.last])).toEqual([
      [1, 'Peter Okello', 'Deputy Head (DOS)', 'Active', 'Today, 9:15 AM'],
      [2, 'Ruth Achieng', 'Bursar', 'Active', 'Today, 8:30 AM'],
      [3, 'Annette Lanyero', 'Registrar', 'Active', 'Oct 15, 2026'],
      [4, 'Peter Ajok', 'Class Teacher', 'Pending', 'Oct 15, 2026'],
      [5, 'Henry Ochan', 'Class Teacher', 'Active', 'Never signed in'],
    ]);
    expect(users[0].avatar).toEqual({ uri: 'http://api.test/api/v1/media/a/' });
    expect(users[0].roles).toEqual(['Deputy Head', 'Director of Studies', 'Deputy Head (DOS)']);
  });

  it('shows each position’s switches, with why a switch can’t change', () => {
    const bursar = permissionsFor(page, 'bursar');
    expect(bursar.areas.Finance).toEqual([
      ['Record and confirm student payments', true],
      ['Edit chart of accounts', false],
    ]);
    expect(bursar.notes['Manage users']).toEqual({ note: 'Finance positions only cover the money work.', fixed: true });
    expect(bursar.notes['Edit chart of accounts']).toBeUndefined();
    const head = permissionsFor(page, 'headteacher');
    expect(head.notes['Manage users']).toEqual({ note: 'The Principal always keeps this.', fixed: true });
    expect(head.notes['Moderate and approve marks']).toEqual({ note: 'Takes effect when Report Cards’ moderation is built.', fixed: false });
  });

  it('reads the plan card from the school’s subscription', () => {
    const sub = {
      contract: { plan_id: 'growth', version: '2026-11' },
      plans: [{ plan_id: 'growth', version: '2026-11', name: 'Maple Growth', price_ugx: 3_500_000, learners: 700, allowances: { live_sessions: 1, storage_gb: 1, streaming_gb: 1 }, effective: '2026-11-01', highlights: ['Priority support'] }],
      renewal: '2027-01-13',
      learners: { licensed: 486, archived: 0, duplicates: 0, teachers: 0, parents: 0 },
      upcoming: { number: '', period: 'Term 1 2027', amount_ugx: 3_500_000, due: '2027-01-13', payable: false },
      billing: { contact: '', email: '', cycle: 'Termly', method: 'Bank transfer', tin: '' },
    } as unknown as Sub;
    expect(planFromApi(sub)).toEqual({
      name: 'Maple Growth',
      until: 'Renews Jan 13, 2027',
      price: 'UGX 3,500,000 / term',
      students: 486,
      limit: 700,
      features: ['Up to 700 learners (486 used)', 'Priority support'],
      next: 'Jan 13, 2027',
      amount: 'UGX 3,500,000',
      method: 'Bank transfer',
    });
  });

  it('writes the log as the design does, newest first, in the school’s time', () => {
    const activity: Activity = {
      results: [
        { id: 2, at: '2026-10-18T06:15:00Z', user: 'Peter O.', user_id: 2, kind: 'records', action: 'Created new class', detail: 'Primary 5B', ip: '41.220.15.8' },
        { id: 1, at: '2026-10-16T07:20:00Z', user: 'System', user_id: 4, kind: 'logins', action: 'Login successful', detail: 'Mary N.', ip: '' },
      ],
      actors: [],
      kinds: [],
    };
    const log = logFromApi(activity, 3);
    expect(log.map((x) => [x.n, x.when, x.user, x.action, x.detail, x.ip])).toEqual([
      [1, 'Oct 18, 09:15 AM', 'Peter O.', 'Created new class', 'Primary 5B', '41.220.15.8'],
      [2, 'Oct 16, 10:20 AM', 'System', 'Login successful', 'Mary N.', '—'],
    ]);
    expect(recentFromLog(log, NOW).map((x) => [x.title, x.when])).toEqual([
      ['Peter O. · Created new class', 'Today, 9:15 AM'],
      ['System · Login successful', 'Oct 16, 2026, 10:20 AM'],
    ]);
  });

  it('writes the System Settings rows from the school’s own settings', () => {
    expect(systemRows(page.system)).toEqual([
      ['Time zone', 'East Africa Time (UTC+3)'],
      ['Languages', 'English, Luganda'],
      ['Data retention', '7 years'],
    ]);
  });

  it('colours every role label, including someone who holds two positions', () => {
    const tones = roleTones([
      { role: 'Registrar, Bursar' },
      { role: 'Principal' },
      { role: 'Something new' },
    ]);
    expect(tones).toMatchObject({ 'Registrar, Bursar': 'grey', Principal: 'blue', 'Something new': 'grey' });
  });
});
