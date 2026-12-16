import type { components } from '@/lib/api/schema';

import { counsellingFromApi, localAt, sessionFromApi } from './counselling-data';

type Api = components['schemas']['Counselling'];

const BASE = 'http://api.test';

const api = (over: Partial<Api> = {}): Api => ({
  counsellors: [
    {
      id: 7,
      name: 'Dr. Miriam Akello',
      title: 'Career Counselor · Health & Life Sciences',
      about: 'Helps with health careers.',
      location: 'Kampala, Uganda',
      languages: ['English', 'Luganda'],
      focus: ['Healthcare'],
      areas: ['health'],
      photo: '/api/v1/site/assets/counsellors/c1.png',
      verified: '2026-09',
    },
    { id: 8, name: 'Mr. B', title: '', about: '', location: '', languages: [], focus: [], areas: [], photo: '', verified: '' },
  ],
  slots: [{ id: 31, counsellor_id: 7, starts_at: '2026-12-09T13:00:00Z', minutes: 45 }],
  sessions: [{ id: 5, counsellor_id: 8, starts_at: '2026-12-10T12:00:00Z', minutes: 45, topic: 'Exploring careers' }],
  topics: ['Exploring careers', 'Choosing A-Level subjects'],
  upcoming_limit: 1,
  ...over,
});

describe('counsellingFromApi', () => {
  const now = '2026-12-08T22:00';

  it('draws the counsellors Maple checked, with their photos and when Maple checked them', () => {
    const c = counsellingFromApi(api(), BASE, now);
    expect(c.counselors.map((p) => p.id)).toEqual(['7', '8']);
    expect(c.counselors[0].photo).toEqual({ uri: `${BASE}/api/v1/site/assets/counsellors/c1.png` });
    expect(c.counselors[0].checked).toBe('Credentials verified by Maple · Sep 2026');
    expect(c.counselors[1].checked).toBe('Credentials checked by Maple');
    expect(c.counselors[1].photo).toBeUndefined();
  });

  it('keeps no price, ratings or session counts', () => {
    const c = counsellingFromApi(api(), BASE, now);
    expect(c.pricePerSessionUGX).toBe(0);
    expect(c.counselors.every((p) => p.rating === 0 && p.sessions === 0)).toBe(true);
  });

  it('gives times and sessions in local time, with the session tied to its counsellor', () => {
    const c = counsellingFromApi(api(), BASE, now);
    expect(c.slots).toEqual([{ id: '31', counselorId: '7', at: localAt('2026-12-09T13:00:00Z') }]);
    expect(c.booked).toEqual([{ id: '5', slotId: 'session-5', counselorId: '8', at: localAt('2026-12-10T12:00:00Z'), topic: 'Exploring careers' }]);
    expect(c.topics).toEqual(['Exploring careers', 'Choosing A-Level subjects']);
  });

  it('counts how many more sessions the learner may book now', () => {
    expect(counsellingFromApi(api(), BASE, now).credits).toBe(0);
    expect(counsellingFromApi(api({ sessions: [] }), BASE, now).credits).toBe(1);
    const past = api({ sessions: [{ id: 4, counsellor_id: 8, starts_at: '2026-11-01T12:00:00Z', minutes: 45, topic: 'Exploring careers' }] });
    expect(counsellingFromApi(past, BASE, now).credits).toBe(1);
  });
});

describe('localAt', () => {
  it('writes an instant as the device’s local "YYYY-MM-DDTHH:mm"', () => {
    const d = new Date('2026-12-09T13:05:00Z');
    const pad = (n: number) => String(n).padStart(2, '0');
    expect(localAt('2026-12-09T13:05:00Z')).toBe(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
  });
});

describe('sessionFromApi', () => {
  it('reads a session with its counsellor and, only while open, its room', () => {
    const s = sessionFromApi(
      {
        id: 5,
        topic: 'Exploring careers',
        starts_at: '2026-12-10T12:00:00Z',
        minutes: 45,
        opens_at: '2026-12-10T11:50:00Z',
        state: 'open',
        join_url: 'https://meet.jit.si/maple-abc',
        counsellor: { id: 8, name: 'Mr. B', title: 'Career Counselor', photo: '/api/v1/site/assets/counsellors/c2.png' },
      },
      BASE,
    );
    expect(s).toEqual({
      id: '5',
      topic: 'Exploring careers',
      at: localAt('2026-12-10T12:00:00Z'),
      minutes: 45,
      opensAt: localAt('2026-12-10T11:50:00Z'),
      state: 'open',
      joinUrl: 'https://meet.jit.si/maple-abc',
      counselor: { name: 'Mr. B', title: 'Career Counselor', photo: { uri: `${BASE}/api/v1/site/assets/counsellors/c2.png` } },
    });
  });
});
