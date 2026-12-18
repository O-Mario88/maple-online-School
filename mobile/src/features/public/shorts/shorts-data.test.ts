import type { components } from '@/lib/api/schema';

import { shortsFromApi } from './shorts-data';

type SiteShorts = components['schemas']['SiteShorts'];

const clip: SiteShorts['clips'][number] = {
  id: 's1',
  title: 'Multiply Fractions Easily',
  topic: 'Mathematics',
  board: 'UNEB',
  level: 'Primary',
  subject: 'Mathematics',
  type: 'Revision tip',
  language: 'English',
  teacher: 'Mr. James Kato',
  teacher_title: 'Mathematics Teacher',
  meta: 'UNEB · P7',
  caption: { lead: 'Multiply', highlight: 'Fractions', tail: 'in 60 Seconds' },
  tint: '#223A58',
  emoji: '👨🏾‍🏫',
  description: 'A quick and simple method.',
  tags: ['UNEB', 'Fractions'],
  photo_url: '/api/v1/site/assets/shorts/s1.jpg',
  views: 1200001,
  likes: 34000,
  comments: 1201,
};

const page: SiteShorts = {
  course_slug: 'complete-mathematics-primary-7',
  topics: ['For You', 'Mathematics'],
  promises: ['Bite-sized learning'],
  hero_photo_url: '/api/v1/site/assets/shorts/hero.jpg',
  clips: [clip, { ...clip, id: 's2', title: 'Keep Going', photo_url: null, tint: '' }],
};

describe('Maple Shorts from the API', () => {
  it('keeps the topics, promises and clips in order, with pictures on the API', () => {
    const feed = shortsFromApi(page, 'http://api.test');
    expect(feed.topics).toEqual(['For You', 'Mathematics']);
    expect(feed.promises).toEqual(['Bite-sized learning']);
    expect(feed.heroPhoto).toEqual({ uri: 'http://api.test/api/v1/site/assets/shorts/hero.jpg' });
    expect(feed.clips.map((c) => c.id)).toEqual(['s1', 's2']);
    expect(feed.clips[0]).toMatchObject({
      title: 'Multiply Fractions Easily',
      teacherTitle: 'Mathematics Teacher',
      desc: 'A quick and simple method.',
      type: 'Revision tip',
      caption: { highlight: 'Fractions' },
      photo: { uri: 'http://api.test/api/v1/site/assets/shorts/s1.jpg' },
    });
  });

  it('carries each clip’s views, likes and comments, and the course the viewer links to', () => {
    const feed = shortsFromApi(page, 'http://api.test');
    expect(feed.clips[0]).toMatchObject({ views: 1200001, likes: 34000, comments: 1201 });
    expect(feed.courseSlug).toBe('complete-mathematics-primary-7');
  });

  it('counts no shares, and a clip without a picture or tint has none', () => {
    const [first, second] = shortsFromApi({ ...page, hero_photo_url: null }, 'http://api.test').clips;
    expect(first).not.toHaveProperty('shares');
    expect(second.photo).toBeUndefined();
    expect(second.tint).toBe('');
    expect(shortsFromApi({ ...page, hero_photo_url: null }, 'http://api.test').heroPhoto).toBeUndefined();
  });
});
