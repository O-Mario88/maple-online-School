import {
  buildStorefrontSavePayload,
  DEFAULT_HOURS,
  formatDayCompact,
  fromApi,
  normalizeHandle,
  validateHandle,
  type StorefrontSubject,
} from './storefront-data';

const SUBJECTS: readonly StorefrontSubject[] = [
  {
    id: 'sub-1',
    title: 'O-Level Mathematics',
    description: 'Exam preparation, problem solving, and past papers.',
    tags: ['O-Level', 'Exam Prep'],
    tone: 'blue',
    icon: 'chart',
    featured: true,
  },
  {
    id: 'sub-2',
    title: 'Lower Secondary Maths',
    description: 'Build strong foundations with clear explanations.',
    tags: ['Lower Secondary', 'Foundation'],
    tone: 'warning',
    icon: 'grid',
    featured: true,
  },
  {
    id: 'sub-3',
    title: 'Primary Mathematics',
    description: 'Fun and engaging lessons for young learners.',
    tags: ['Primary', 'Concept Building'],
    tone: 'good',
    icon: 'book',
    featured: true,
  },
];


describe('storefront-data', () => {
  it('validates and normalizes public @handles', () => {
    expect(validateHandle('sarahn')).toBeNull();
    expect(validateHandle('sarah-kimani')).toBeNull();
    expect(validateHandle('a')).not.toBeNull();
    expect(validateHandle('Bad Handle!')).not.toBeNull();
    expect(normalizeHandle('@Sarah N. 2026')).toBe('sarah-n-2026');
  });

  it('formats weekly tutoring slots concisely', () => {
    expect(formatDayCompact({ day: 'Mon', available: true, start: '3:00 PM', end: '8:00 PM' })).toBe('3PM–8PM');
    expect(formatDayCompact({ day: 'Sun', available: false, start: null, end: null })).toBe('Off');
  });

  it('hydrates cleanly from the Go API response, featuring no subjects until the teacher chooses some', () => {
    const vm = fromApi({
      handle: 'sarahn',
      name: 'Sarah N.',
      title: 'Mathematics Teacher',
      banner_url: null,
      avatar_url: null,
      intro_video_url: null,
      quotes: [],
      tags: ['Maths'],
      about: ['Hello world.'],
      highlights: [],
      published: true,
      figures: { students: 42, rating: 4.9, reviews: 3 },
      reviews: [],
      tutoring: { subject: 'Mathematics', price_minor: 40000, currency: 'UGX', minutes: 60, available: true },
    });
    expect(vm.displayName).toBe('Sarah N.');
    // A teacher who hasn't featured any subjects shows none, not the sample's.
    expect(vm.subjects).toEqual([]);
    expect(vm.tutoringHours.length).toBe(7);
    expect(vm.rating).toBe(4.9);
  });

  it("draws the teacher's photo from the API's own address", () => {
    const vm = fromApi(
      {
        handle: 'sarahn',
        name: 'Sarah N.',
        title: 'Mathematics Teacher',
        banner_url: null,
        avatar_url: '/api/v1/site/assets/storefront-editor/sarah.png',
        intro_video_url: null,
        quotes: [],
        tags: [],
        about: [],
        highlights: [],
        published: true,
        figures: { students: 0, rating: 0, reviews: 0 },
        reviews: [],
      },
      'http://localhost:8288',
    );
    expect(vm.avatar).toEqual({ uri: 'http://localhost:8288/api/v1/site/assets/storefront-editor/sarah.png' });
  });

  it('builds a valid PUT payload and rejects invalid handles', () => {
    const ok = buildStorefrontSavePayload({
      displayName: 'Sarah N.',
      handle: '@sarahn',
      roleTitle: 'Mathematics Teacher',
      bio: 'Clear explanations.\n\nWeekly parent updates.',
      introVideoUrl: 'https://maple.school/v.mp4',
      published: true,
      timezone: 'East Africa Time (EAT)',
      tutoringPrice: 40000,
      tutoringCurrency: 'UGX',
      tutoringMinutes: 60,
      tutoringAvailable: true,
      subjects: SUBJECTS,
      tutoringHours: DEFAULT_HOURS,
      promotions: [],
    });
    expect(ok.error).toBeUndefined();
    expect(ok.payload?.handle).toBe('sarahn');
    expect(ok.payload?.about).toEqual(['Clear explanations.', 'Weekly parent updates.']);
    expect(ok.payload?.tutoring.price_minor).toBe(40000);

    const bad = buildStorefrontSavePayload({
      displayName: 'Sarah N.',
      handle: 'x',
      roleTitle: 'Teacher',
      bio: '',
      introVideoUrl: '',
      published: true,
      timezone: 'East Africa Time (EAT)',
      tutoringPrice: 40000,
      tutoringCurrency: 'UGX',
      tutoringMinutes: 60,
      tutoringAvailable: true,
      subjects: SUBJECTS,
      tutoringHours: DEFAULT_HOURS,
      promotions: [],
    });
    expect(bad.error).toBeTruthy();
  });
});
