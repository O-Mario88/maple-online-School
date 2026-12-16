import { Maple } from '@/constants/maple';
import type { components } from '@/lib/api/schema';

import { liveFromBootcamp } from './live-api';

type BootcampPage = components['schemas']['BootcampPage'];
type Page = NonNullable<BootcampPage['page']>;

const page = (extra: Partial<Page> = {}): Page => ({
  badge: 'Live bootcamp', title_accent: 'Revision Bootcamp', sub: 'Master exam techniques.', photo_url: '/api/v1/site/assets/live/live-hero-wide.png',
  level_title: 'Primary 7', level_detail: 'UNEB (Uganda)', was_minor: 60000, capacity: 100, access: 'One-time access · Includes recording + materials',
  perks: [{ label: '30-day access\nto recording', short: '30-day\nrecording', icon: 'clock' }],
  features: [{ title: 'Live Q&A', detail: 'Ask questions in real time', icon: 'chat', tone: 'green' }],
  about: 'An intensive revision bootcamp.', about_points: ['Frequently tested topics'], for_who: 'Primary 7 learners.',
  syllabus: [{ title: 'Fractions', detail: 'Simplify.', icon: 'sparkle', tone: 'orange', minutes: 20 }],
  intro_url: '',
  intro_seconds: 0,
  ...extra,
});

const detail = (extra: Partial<BootcampPage> = {}): BootcampPage => ({
  bootcamp: {
    id: 4, slug: 'p7-maths-revision-bootcamp', title: 'Primary 7 Mathematics Revision Bootcamp', subject: 'Mathematics', host_name: 'Ms. Sarah Kimani',
    certificate: true, price_minor: 40000, currency: 'UGX', starts_at: '2026-12-05T10:00:00+03:00', minutes: 120, sessions: 1, booked: 21, status: 'upcoming',
  },
  page: page(),
  teacher: {
    name: 'Ms. Sarah Kimani', handle: 'sarah-kimani', title: 'Mathematics Teacher', photo_url: '/api/v1/site/assets/storefront/teacher-avatar.jpg',
    verified: true, bio: 'Hi!', badges: ['MSc Education', 'Verified by Maple'], students: 1250, rating: 4.9, reviews: 12,
  },
  more: [
    { id: 5, slug: 'english-p7', title: 'English P7 Revision Bootcamp', price_minor: 40000, currency: 'UGX', photo_url: null, starts_at: '2026-12-12T10:00:00+03:00', status: 'upcoming', seats_left: 88 },
    { id: 6, slug: 'science-p7', title: 'Science P7 Masterclass', price_minor: 30000, currency: 'UGX', photo_url: null, starts_at: '2026-12-01T14:00:00+03:00', status: 'ongoing', seats_left: null },
  ],
  ...extra,
});

describe('a live class page from the API', () => {
  it("draws the design's page from what Maple wrote, its time from its first session and seats counted from enrolments", () => {
    const l = liveFromBootcamp(detail(), 'http://api.test');
    expect(l).toMatchObject({
      slug: 'p7-maths-revision-bootcamp',
      bootcampId: 4,
      photo: { uri: 'http://api.test/api/v1/site/assets/live/live-hero-wide.png' },
      badge: 'Live bootcamp',
      breadcrumb: ['Live Classes', 'UNEB (Uganda)', 'Mathematics'],
      title: { lead: 'Primary 7 Mathematics', accent: 'Revision Bootcamp' },
      startUTC: Date.UTC(2026, 11, 5, 7, 0, 0),
      minutes: 120,
      when: { day: 'Saturday, Dec 5, 2026', time: '10:00 AM – 12:00 PM EAT' },
      where: { title: 'Live on Maple', detail: 'Interactive Classroom' },
      level: { title: 'Primary 7', detail: 'UNEB (Uganda)' },
      booked: 21,
      capacity: 100,
      priceUGX: 40000,
      wasUGX: 60000,
    });
    expect(l?.features[0]).toEqual({ title: 'Live Q&A', detail: 'Ask questions in real time', icon: 'chat', fg: Maple.successText, bg: Maple.successSoft });
    expect(l?.syllabus[0]).toMatchObject({ title: 'Fractions', minutes: 20, bg: Maple.warningSoft });
  });

  it('offers saving, and the introduction video only where the page has one', () => {
    const l = liveFromBootcamp(detail({ page: page({ capacity: null, was_minor: null }) }));
    expect(l?.hasIntro).toBe(false);
    expect(l?.canSave).toBe(true);
    expect(l?.capacity).toBeUndefined();
    expect(l?.wasUGX).toBe(0);
    const intro = liveFromBootcamp(detail({ page: page({ intro_url: 'https://videos.example/intro.mp4', intro_seconds: 95 }) }));
    expect(intro).toMatchObject({ hasIntro: true, introSeconds: 95 });
  });

  it("shows the teacher's counted figures and rating, and opens their storefront", () => {
    const t = liveFromBootcamp(detail(), 'http://api.test')?.teacher;
    expect(t).toMatchObject({ name: 'Ms. Sarah Kimani', handle: 'sarah-kimani', badges: ['MSc Education', 'Verified by Maple'], rating: { value: '4.9', reviews: '12' } });
    expect(t?.stats.map((s) => [s.value, s.label])).toEqual([
      ['1K+', 'Students Taught'],
      ['4.9', '(12 reviews)'],
    ]);
    const none = liveFromBootcamp(detail({ teacher: { ...detail().teacher, handle: '', students: 0, rating: 0, reviews: 0 } }))?.teacher;
    expect(none?.handle).toBeUndefined();
    expect(none?.stats).toEqual([]);
    expect(none?.rating).toBeUndefined();
  });

  it('lists the other live classes with their own pages, live when under way', () => {
    expect(liveFromBootcamp(detail())?.more).toEqual([
      { title: 'English P7 Revision Bootcamp', when: 'Sat, Dec 12 • 10:00 AM', priceUGX: 40000, seats: 88, status: 'soon', photo: undefined, slug: 'english-p7' },
      { title: 'Science P7 Masterclass', when: 'Tue, Dec 1 • 2:00 PM', priceUGX: 30000, seats: undefined, status: 'live', photo: undefined, slug: 'science-p7' },
    ]);
  });

  it('has no page to draw for a bootcamp Maple has not written one for', () => {
    expect(liveFromBootcamp(detail({ page: null }))).toBeNull();
  });
});
