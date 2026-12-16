import type { components } from '@/lib/api/schema';

import { pageFromCourse } from './course-api';

type CourseDetail = components['schemas']['CourseDetail'];

const detail = (extra: Partial<CourseDetail> = {}): CourseDetail => ({
  item: {
    id: 1, slug: 'complete-mathematics-primary-7', kind: 'course', title: 'Complete Mathematics for Primary 7', board: 'UNEB', country: 'Uganda',
    level: 'Primary', subject: 'Mathematics', teacher: 'Ms. Sarah Kimani', teacher_photo_url: null, photo_url: null, meta: 'UNEB · Primary 7',
    tint: '#223A58', price_ugx: 120000, was_ugx: 160000, popularity: 9, rating: 4.7, reviews: 3, has_page: true, curriculum: 'Uganda CBC',
  },
  page: {
    badge: 'Bestseller', sub: 'Master Primary 7 maths.', tags: ['UNEB (Uganda)'], hours: 40,
    trailer_url: '/api/v1/site/assets/course/course-trailer.jpg', video_url: null, includes: ['40+ video lessons'],
    features: [{ title: 'Curriculum aligned', detail: 'UNEB 2024', icon: 'map' }],
    outcomes: [{ title: 'Problem solving', detail: 'Apply ideas.', icon: 'sparkle' }],
    outline: [{ title: 'Numbers', hours: 5, lesson_count: 12, lessons: [{ title: 'Place value', items: [{ title: 'Video', kind: 'video', mins: 12 }] }] }],
    sample: { minutes: 5, questions: [{ text: '3/4 + 2/3?', options: ['5/7', '17/12'], answer: 1, why: 'Use 12.' }] },
    plans: [{ key: 'self', label: 'Self-paced', price_ugx: 120000, was_ugx: 160000 }],
    totals: { modules: 1, lessons: 12, hours: 40 },
  },
  teacher: { name: 'Ms. Sarah Kimani', handle: 'sarah-kimani', title: 'Mathematics Teacher', photo_url: '/api/v1/site/assets/storefront/teacher-avatar.jpg', verified: true, bio: 'Hi!', students: 1250, rating: 4.9 },
  rating_bars: [0.67, 0.33, 0, 0, 0],
  review_list: [{ learner: 'Nakato S.', stars: 5, text: 'So clear.', at: '2026-11-20T10:00:00Z' }],
  related: [{ id: 2, slug: 'english-p7', kind: 'course', title: 'English for Primary 7', meta: 'UNEB · Primary 7', photo_url: null, price_ugx: 100000, was_ugx: null, rating: 0, reviews: 0 }],
  ...extra,
});

describe('a course page from the API', () => {
  it("draws the design's page from what Maple wrote and what learners' reviews count", () => {
    const c = pageFromCourse(detail(), 'http://api.test');
    expect(c).toMatchObject({
      slug: 'complete-mathematics-primary-7',
      breadcrumb: ['Explore', 'Primary', 'UNEB (Uganda)', 'Mathematics'],
      badge: 'Bestseller',
      rating: 4.7,
      reviews: 3,
      hours: 40,
      trailer: { photo: { uri: 'http://api.test/api/v1/site/assets/course/course-trailer.jpg' }, board: [] },
      totals: { modules: 1, lessons: 12, hours: 40 },
      ratingBars: [0.67, 0.33, 0, 0, 0],
      canReview: false,
    });
    expect(c?.outline[0]).toEqual({ title: 'Numbers', hours: 5, lessonCount: 12, lessons: [{ title: 'Place value', items: [{ title: 'Video', kind: 'video', mins: 12 }] }] });
    expect(c?.reviewList[0]).toMatchObject({ name: 'Nakato S.', stars: 5, text: 'So clear.' });
    expect(c?.related[0]).toMatchObject({ title: 'English for Primary 7', slug: 'english-p7', reviews: '0', priceUGX: 100000 });
  });

  it("hides what Maple doesn't record: a learner count, a trailer to play, writing a review", () => {
    const c = pageFromCourse(detail());
    expect(c?.learners).toBeUndefined();
    expect(c?.trailer.length).toBeUndefined();
    expect(c?.canReview).toBe(false);
  });

  it("shows the teacher's counted figures and opens their storefront", () => {
    expect(pageFromCourse(detail(), 'http://api.test')?.teacher).toEqual({
      name: 'Ms. Sarah Kimani',
      photo: { uri: 'http://api.test/api/v1/site/assets/storefront/teacher-avatar.jpg' },
      title: 'Mathematics Teacher',
      verified: true,
      bio: 'Hi!',
      handle: 'sarah-kimani',
      stats: [
        { value: '1K+', label: 'Learners taught' },
        { value: '4.9★', label: 'Tutoring rating' },
      ],
    });
    expect(pageFromCourse(detail({ teacher: null }))?.teacher).toMatchObject({ name: 'Ms. Sarah Kimani', verified: false, stats: [] });
  });

  it('has no page to draw for an item Maple has not written one for', () => {
    expect(pageFromCourse(detail({ page: null }))).toBeNull();
  });
});
