import { mock } from '@/mock';

import { actionNames, changeText, clock, countryName, dayYear, devicesText, directoryRange, latestChange, roleSplit, samplePage, samplePerson, shortSchool, stamp, START_QUERY, trailStamp } from './usersGrowth';

const g = mock.commandCenter.usersGrowth;

describe('User Management figures', () => {
  test('dates and times are Kampala time, whatever the reader’s clock', () => {
    expect(dayYear('2025-01-09')).toBe('Jan 09, 2025');
    expect(stamp('2025-01-26T07:14:00Z')).toBe('Jan 26, 2025, 10:14 AM EAT');
    expect(trailStamp('2025-01-25T21:05:00Z')).toBe('Jan 26, 12:05 AM');
    expect(clock('2025-01-26T13:14:00Z')).toBe('16:14 EAT');
  });

  test('a change says its direction, and nothing when there was nothing to compare with', () => {
    expect(changeText({ value: 1, change: 12.4 }, '%')).toEqual({ text: '+12.4%', up: true });
    expect(changeText({ value: 1, change: -2 }, ' pp')).toEqual({ text: '−2 pp', up: false });
    expect(changeText({ value: 1, change: null }, '%')).toBeNull();
  });

  test('registered splits by role, and the shares are of everyone', () => {
    expect(roleSplit(g.summary)).toEqual([
      { label: 'Students', count: '105,970', share: '73.2%' },
      { label: 'Teachers', count: '14,590', share: '10.1%' },
      { label: 'Admins', count: '5,420', share: '3.7%' },
      { label: 'Guardians', count: '18,710', share: '12.9%' },
    ]);
  });

  test('schools read short on a phone, without losing what kind of school they are', () => {
    expect(shortSchool('Kampala International School')).toBe('Kampala International');
    expect(shortSchool('Green Hills Secondary School')).toBe('Green Hills');
    expect(shortSchool('Nile High School')).toBe('Nile High School');
    expect(shortSchool('')).toBe('No school');
  });

  test('a page says which rows it holds, and an empty one says so', () => {
    expect(directoryRange({ page: 2, total: 12, pages: 2 }, 8)).toBe('9–12');
    expect(directoryRange({ page: 1, total: 0, pages: 1 }, 8)).toBe('0');
  });

  test('devices, countries and actions read as words', () => {
    expect(devicesText(['Laptop', 'iPhone'])).toBe('2 (Laptop • iPhone)');
    expect(devicesText([])).toBe('None signed in');
    expect(countryName('GB')).toBe('United Kingdom');
    expect(countryName('ZZ')).toBe('ZZ');
    expect(countryName('')).toBe('Not given');
    for (const a of g.person.actions) expect(actionNames[a].label).toBeTruthy();
  });

  test('the phone’s trail shows the last thing done, not the last sign-in', () => {
    expect(latestChange(g.person)).toBe('Updated class: S.4 Physics');
    expect(latestChange({ ...g.person, events: [] })).toBe('Nothing yet');
  });
});

describe('the design build’s own directory', () => {
  test('starts as the reference has it, over everyone registered', () => {
    const p = samplePage(g, START_QUERY, 8);
    expect(p.results.map((r) => r.name)).toEqual(['Grace N.', 'David M.', 'Aisha K.', 'Peter O.', 'Sarah M.', 'James T.', 'Ruth W.', 'Brian K.']);
    expect([p.total, p.pages]).toEqual([144_690, 18_087]);
  });

  test('searches, filters and sorts the people it has', () => {
    const names = (q: object) => samplePage(g, { ...START_QUERY, ...q }, 8).results.map((r) => r.name);
    expect(names({ q: 'green hills' })).toEqual(['David M.', 'Sarah M.']);
    expect(names({ q: 'U-784317' })).toEqual(['Brian K.']);
    expect(names({ status: 'pending' })).toEqual(['James T.']);
    expect(names({ role: 'student', sort: 'name', dir: 'desc' })).toEqual(['James T.', 'Brian K.', 'Aisha K.']);
    expect(names({ plan: 'premium' })).toEqual([]);
  });

  test('opens anyone in it, with only what the sample knows about them', () => {
    expect(samplePerson(g, 784310)?.devices).toEqual(['Laptop', 'iPhone']);
    const james = samplePerson(g, 784315);
    expect(james).toMatchObject({ name: 'James T.', status: 'pending', events: [], guardian_status: 'pending' });
    expect(samplePerson(g, 1)).toBeNull();
  });
});
