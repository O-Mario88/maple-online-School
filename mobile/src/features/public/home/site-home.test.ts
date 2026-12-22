import type { components } from '@/lib/api/schema';

import { figure, homeFigure, landingFromSite } from './site-home';

type SiteHome = components['schemas']['SiteHome'];

const SITE: SiteHome = {
  eyebrow: 'Learning without borders',
  headline: { lead: 'A global online school', pre: 'for a ', accent: 'brighter future.' },
  sub: 'Live classes.',
  hero: { photo_url: '/api/v1/site/assets/home/hero.png', frame: { w: 916, h: 513, left: 620, phone_x: 150, phone_w: 528 } },
  sticky_note_url: '/api/v1/site/assets/home/sticky.png',
  story_video_url: null,
  curricula: [{ code: 'IB', region: 'International', badge_url: '/api/v1/site/assets/home/ib.png' }],
  trust: [{ label: 'Certified teachers', icon: 'person', color: '#1D5A6E' }],
  stats: [{ metric: 'learners', value: 35, label: 'Active Learners', icon: 'person', color: '#159947' }],
  lesson: {
    title: 'Pythagoras',
    poster_url: '/api/v1/site/assets/home/poster.jpg',
    video_url: null,
    questions: [{ text: 'c?', options: ['5', '6'], answer: 0 }],
    trophy_url: '/api/v1/site/assets/home/trophy.png',
    results: ['See your score'],
    first_picked: true,
    copy: { heading: 'H', intro: 'I', points: [{ label: 'P', icon: 'check', color: '#3E7A97' }], perfect: 'A', partial: 'B', finish: 'C' },
  },
};

describe('the homepage from the API', () => {
  it('becomes the designed page, with images from the API and the counted figures', () => {
    const l = landingFromSite(SITE, 'http://api.test');
    expect(l.heroPhoto).toEqual({ uri: 'http://api.test/api/v1/site/assets/home/hero.png' });
    expect(l.heroFrame).toEqual({ w: 916, h: 513, left: 620, phoneX: 150, phoneW: 528 });
    expect(l.curricula[0]).toMatchObject({ code: 'IB', badge: { uri: 'http://api.test/api/v1/site/assets/home/ib.png' } });
    expect(l.stats).toEqual([{ value: '35', label: 'Active Learners', icon: 'person', color: '#159947' }]);
    expect(l.story).toBe(false);
    expect(l.sampleLesson).toMatchObject({ title: 'Pythagoras', firstPicked: true, copy: { finish: 'C' }, trophy: { uri: 'http://api.test/api/v1/site/assets/home/trophy.png' } });
    expect(l.sampleLesson.videoUrl).toBeUndefined();
    expect(l.liveClasses).toEqual([]);
  });

  it('turns a film link into the story button and a lesson video into its player', () => {
    const l = landingFromSite({ ...SITE, story_video_url: 'https://video.test/story', lesson: { ...SITE.lesson, video_url: 'https://video.test/lesson' } }, 'http://api.test');
    expect(l.story).toBe(true);
    expect(l.sampleLesson.videoUrl).toBe('https://video.test/lesson');
  });

  it('writes counts the way the design does', () => {
    expect([0, 35, 999, 1000, 12_400, 999_999, 1_000_000, 2_600_000].map(figure)).toEqual(['0', '35', '999', '1K+', '12K+', '999K+', '1M+', '2M+']);
  });

  it('writes the homepage figures as its design does: hundreds rounded down with a plus (D-14)', () => {
    expect([35, 99, 150, 523, 999, 10_000, 1_000_000].map(homeFigure)).toEqual(['35', '99', '150+', '520+', '990+', '10K+', '1M+']);
  });
});
