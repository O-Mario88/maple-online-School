import type { components } from '@/lib/api/schema';

import { pageFromStorefront } from './storefront-api';

type Storefront = components['schemas']['Storefront'];

const storefront = (extra: Partial<Storefront> = {}): Storefront => ({
  handle: 'sarah-kimani',
  online: false,
  name: 'Ms. Sarah Kimani',
  title: 'Mathematics Teacher',
  banner_url: '/api/v1/site/assets/storefront/teacher-banner.jpg',
  avatar_url: null,
  intro_video_url: null,
  quotes: ['Better students.'],
  tags: ['Mathematics'],
  about: ['Hi, I teach maths.'],
  highlights: ['Clear explanations'],
  badges: [{ label: 'MSc Education', icon: 'school' }],
  credentials: [{ title: 'MSc', detail: 'University of Nairobi', icon: 'school' }],
  tutoring: { tutor_id: 7, subject: 'Mathematics', price_minor: 25000, currency: 'UGX', minutes: 50, available: true, group: null },
  figures: { students: 1250, rating: 4.8, reviews: 4, pass_rate: null, countries: 0, courses: 1, shorts: 0 },
  reviews: [{ learner: 'Amina N.', rating: 4, text: 'So clear.', at: '2026-11-20T10:00:00Z' }],
  courses: [{ slug: 'fractions', kind: 'course', title: 'Fractions', meta: 'UNEB · P7', photo_url: '/api/v1/site/assets/storefront/c1.jpg', price_ugx: 120000, was_ugx: 160000, lessons: 12 }],
  ...extra,
});

describe('a teacher storefront from the API', () => {
  it("draws the teacher's words and pictures, served by the API", () => {
    const t = pageFromStorefront(storefront(), 'http://api.test');
    expect(t).toMatchObject({
      handle: 'sarah-kimani',
      name: 'Ms. Sarah Kimani',
      bannerPhoto: { uri: 'http://api.test/api/v1/site/assets/storefront/teacher-banner.jpg' },
      quotes: ['Better students.'],
      badges: [{ label: 'MSc Education', icon: 'school' }],
      credentials: [{ title: 'MSc', detail: 'University of Nairobi', icon: 'school' }],
    });
    expect(t.avatar).toBeUndefined();
  });

  it('shows only counted figures: students taught, and the rating once learners have reviewed', () => {
    expect(pageFromStorefront(storefront()).stats).toEqual([
      { value: '1K+', label: 'students taught', icon: 'people' },
      { value: '4.8 / 5', label: '(4 reviews)', icon: 'star' },
    ]);
    const fresh = pageFromStorefront(storefront({ figures: { students: 0, rating: 0, reviews: 0, pass_rate: null, countries: 0, courses: 0, shorts: 0 }, reviews: [] }));
    expect(fresh.stats).toEqual([{ value: '0', label: 'students taught', icon: 'people' }]);
    expect(fresh.tabs).not.toContain('Reviews (0)');
  });

  it('adds the pass rate and countries, with the figures brought forward, as the design shows them', () => {
    const figures = { students: 25_012, rating: 4.9, reviews: 2340, pass_rate: 96, countries: 15, courses: 8, shorts: 42 };
    const t = pageFromStorefront(storefront({ figures }));
    expect(t.stats).toEqual([
      { value: '25K+', label: 'students taught', icon: 'people' },
      { value: '96%', label: 'exam pass rate', icon: 'chart' },
      { value: '4.9 / 5', label: '(2,340 reviews)', icon: 'star' },
      { value: '15+', label: 'countries', icon: 'globe' },
    ]);
    expect(t.tabs).toEqual(['Overview', 'Tutoring (1)', 'Courses (8)', 'Reviews (2.3K)', 'Achievements (1)', 'About']);
    expect(pageFromStorefront(storefront({ figures: { ...figures, countries: 1 } })).stats[3]).toEqual({ value: '1', label: 'country', icon: 'globe' });
    expect(t.reviewCount).toBe(2340);
  });

  it('offers one-to-one tutoring as stored, with no made-up times or group classes', () => {
    const t = pageFromStorefront(storefront());
    expect(t.booking.modes).toEqual([{ key: 'one', label: '1-on-1', title: '1-on-1 tutoring', priceUGX: 25000, minutes: 50 }]);
    expect(t.booking.days).toBeUndefined();
    expect(t.booking.available).toBe(true);
    expect(pageFromStorefront(storefront({ tutoring: null })).booking.modes).toEqual([]);
  });

  it("offers the teacher's group class and the times from their tutoring hours, each 1:1 or group time as still open", () => {
    const at = (h: number) => `2026-12-21T0${h - 3}:00:00Z`;
    const tutoring = {
      tutor_id: 7, subject: 'Mathematics', price_minor: 25000, currency: 'UGX', minutes: 50, available: true,
      group: { price_minor: 12000, minutes: 60, seats: 6 },
      days: [
        { date: '2026-12-21', day: 'Mon', label: 'Dec 21', times: [
          { starts_at: at(9), time: '9:00 AM', one: false, group_seats_left: 0 },
          { starts_at: at(10), time: '10:00 AM', one: false, group_seats_left: 5 },
          { starts_at: at(11), time: '11:00 AM', one: true, group_seats_left: 6 },
        ] },
        { date: '2026-12-22', day: 'Tue', label: 'Dec 22', times: [] },
      ],
    };
    const t = pageFromStorefront(storefront({ tutoring }));
    expect(t.booking.modes).toEqual([
      { key: 'one', label: '1-on-1', title: '1-on-1 tutoring', priceUGX: 25000, minutes: 50 },
      { key: 'group', label: 'Group tutoring', title: 'Group tutoring (up to 6)', priceUGX: 12000, minutes: 60 },
    ]);
    expect(t.booking.days).toEqual([
      { key: '2026-12-21', day: 'Mon', date: 'Dec 21', slots: ['11:00 AM'], groupSlots: ['10:00 AM', '11:00 AM'],
        startsAt: { '9:00 AM': at(9), '10:00 AM': at(10), '11:00 AM': at(11) } },
      { key: '2026-12-22', day: 'Tue', date: 'Dec 22', slots: [], groupSlots: [], startsAt: {} },
    ]);
  });

  it("offers the teacher's own sessions at their own title, price and length, with a group tab for a group session", () => {
    const at = '2026-12-19T14:00:00Z';
    const session = { title: 'Fractions clinic', price_minor: 15000, minutes: 60 };
    const tutoring = {
      tutor_id: 7, subject: 'Mathematics', price_minor: 25000, currency: 'UGX', minutes: 50, available: true, group: null,
      days: [{ date: '2026-12-19', day: 'Sat', label: 'Dec 19', times: [{ starts_at: at, time: '5:00 PM', one: false, group_seats_left: 4, session }] }],
    };
    const t = pageFromStorefront(storefront({ tutoring }));
    expect(t.booking.modes.map((m) => m.key)).toEqual(['one', 'group']);
    expect(t.booking.modes[1]).toEqual({ key: 'group', label: 'Group tutoring', title: 'Group tutoring', priceUGX: 15000, minutes: 60 });
    expect(t.booking.days?.[0].sessions).toEqual({ '5:00 PM': { title: 'Fractions clinic', priceUGX: 15000, minutes: 60 } });
  });

  it("lists the teacher's courses and reviews, and counts only the tabs that have something behind them", () => {
    const t = pageFromStorefront(storefront(), 'http://api.test');
    expect(t.courses).toEqual([
      expect.objectContaining({ title: 'Fractions', meta: 'UNEB · P7', priceUGX: 120000, wasUGX: 160000, lessons: 12, href: '/courses/fractions', photo: { uri: 'http://api.test/api/v1/site/assets/storefront/c1.jpg' } }),
    ]);
    expect(t.reviews).toEqual([{ name: 'Amina N.', text: 'So clear.', stars: 4 }]);
    expect(t.rating).toBe(4.8);
    expect(t.reviewCount).toBe(4);
    expect(t.tabs).toEqual(['Overview', 'Tutoring (1)', 'Courses (1)', 'Reviews (4)', 'Achievements (1)', 'About']);
    expect(t.shorts).toEqual([]);
  });

  it('lists what a visitor can join next, counted on the Live Classes tab', () => {
    const upcoming = [
      { kind: 'group' as const, id: 41, title: 'Fractions clinic', starts_at: '2026-12-19T13:00:00Z', minutes: 60, price_minor: 15000, currency: 'UGX' },
      { kind: 'live' as const, id: 9, title: 'Solving linear equations', starts_at: '2026-12-21T07:00:00Z', minutes: 45, price_minor: 0, currency: 'UGX' },
    ];
    const t = pageFromStorefront(storefront({ upcoming }));
    expect(t.upcoming).toEqual([
      { key: 'group-41', kind: 'group', id: 41, title: 'Fractions clinic', startsAt: '2026-12-19T13:00:00Z', minutes: 60, priceUGX: 15000 },
      { key: 'live-9', kind: 'live', id: 9, title: 'Solving linear equations', startsAt: '2026-12-21T07:00:00Z', minutes: 45, priceUGX: 0 },
    ]);
    expect(t.tabs.slice(0, 3)).toEqual(['Overview', 'Live Classes (2)', 'Tutoring (1)']);
    expect(pageFromStorefront(storefront()).upcoming).toEqual([]);
  });

  it('shows Online now only while the API says the teacher has Maple open', () => {
    expect(pageFromStorefront({ ...storefront(), online: true }).online).toBe(true);
    expect(pageFromStorefront({ ...storefront(), online: false }).online).toBe(false);
  });

  it('offers Follow and Message, and hides an intro without a video', () => {
    const t = pageFromStorefront(storefront());
    expect(t.introLength).toBeUndefined();
    expect(t.introUrl).toBeUndefined();
    expect(pageFromStorefront(storefront({ intro_video_url: 'https://videos.test/intro.mp4' })).introUrl).toBe('https://videos.test/intro.mp4');
    expect(t.canFollow).toBe(true);
    expect(t.canMessage).toBe(true);
  });
});
