import type { components } from '@/lib/api/schema';

import { pageFromStorefront } from './storefront-api';

type Storefront = components['schemas']['Storefront'];

const storefront = (extra: Partial<Storefront> = {}): Storefront => ({
  handle: 'sarah-kimani',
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
  tutoring: { subject: 'Mathematics', price_minor: 25000, currency: 'UGX', minutes: 50, available: true },
  figures: { students: 1250, rating: 4.8, reviews: 4 },
  reviews: [{ learner: 'Amina N.', rating: 4, text: 'So clear.', at: '2026-11-20T10:00:00Z' }],
  courses: [{ slug: 'fractions', kind: 'course', title: 'Fractions', meta: 'UNEB · P7', photo_url: '/api/v1/site/assets/storefront/c1.jpg', price_ugx: 120000, was_ugx: 160000 }],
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
      { value: '1K+', label: 'Students taught', icon: 'people' },
      { value: '4.8', label: '4 reviews', icon: 'star' },
    ]);
    const fresh = pageFromStorefront(storefront({ figures: { students: 0, rating: 0, reviews: 0 }, reviews: [] }));
    expect(fresh.stats).toEqual([{ value: '0', label: 'Students taught', icon: 'people' }]);
    expect(fresh.tabs).not.toContain('Reviews (0)');
  });

  it('offers one-to-one tutoring as stored, with no made-up times or group classes', () => {
    const t = pageFromStorefront(storefront());
    expect(t.booking.modes).toEqual([{ key: 'one', label: '1:1 Tutoring', title: '1:1 Online Tutoring', priceUGX: 25000, minutes: 50 }]);
    expect(t.booking.days).toBeUndefined();
    expect(t.booking.available).toBe(true);
    expect(pageFromStorefront(storefront({ tutoring: null })).booking.modes).toEqual([]);
  });

  it("lists the teacher's courses and reviews, and only the tabs that have something behind them", () => {
    const t = pageFromStorefront(storefront(), 'http://api.test');
    expect(t.courses).toEqual([
      expect.objectContaining({ title: 'Fractions', meta: 'UNEB · P7', priceUGX: 120000, wasUGX: 160000, href: '/courses/fractions', photo: { uri: 'http://api.test/api/v1/site/assets/storefront/c1.jpg' } }),
    ]);
    expect(t.reviews).toEqual([{ name: 'Amina N.', text: 'So clear.', stars: 4 }]);
    expect(t.rating).toBe(4.8);
    expect(t.reviewCount).toBe(4);
    expect(t.tabs).toEqual(['Overview', 'Subjects (1)', 'Reviews (4)']);
    expect(t.shorts).toEqual([]);
  });

  it('hides what the real platform has not got: presence, an intro without a video, following and messages', () => {
    const t = pageFromStorefront(storefront());
    expect(t.online).toBe(false);
    expect(t.introLength).toBeUndefined();
    expect(t.canFollow).toBe(false);
    expect(t.canMessage).toBe(false);
  });
});
