import {
  buildStorefrontSavePayload,
  DEFAULT_HOURS,
  DEFAULT_SUBJECTS,
  formatDayCompact,
  fromApi,
  normalizeHandle,
  validateHandle,
} from './storefront-data';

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

  it('hydrates cleanly from the Go API response with fallback defaults', () => {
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
    expect(vm.subjects.length).toBe(3);
    expect(vm.tutoringHours.length).toBe(7);
    expect(vm.rating).toBe(4.9);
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
      subjects: DEFAULT_SUBJECTS,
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
      subjects: DEFAULT_SUBJECTS,
      tutoringHours: DEFAULT_HOURS,
      promotions: [],
    });
    expect(bad.error).toBeTruthy();
  });
});
