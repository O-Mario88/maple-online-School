import type { components } from '@/lib/api/schema';

import { videoHubFromApi } from './video-data';
import { lessonSorts, lessonTabs } from './videoLessons';

type Api = components['schemas']['LearnerVideoLessons'];
type ApiLesson = Api['lessons'][number];

const lesson = (over: Partial<ApiLesson>): ApiLesson => ({
  id: 1,
  title: 'Introduction to Quadratics',
  subject: 'Mathematics',
  level: 'S3',
  topic: 'Quadratics',
  number: 1,
  seconds: 842,
  added: '2026-09-02T08:00:00Z',
  done: false,
  ...over,
});

const BASE = 'http://localhost:8088';

describe('videoHubFromApi', () => {
  test('draws each recorded lesson as a video lesson of the learner, attended ones watched', () => {
    // Arrange
    const api: Api = {
      hero: '/api/v1/site/assets/video-lessons/hero.png',
      lessons: [lesson({ id: 7, done: true }), lesson({ id: 8, number: 2, title: 'Factorising', topic: '', seconds: 965, added: '2026-09-09T08:00:00Z' })],
    };

    // Act
    const hub = videoHubFromApi(api, BASE);

    // Assert
    expect(hub.hero).toEqual({ uri: `${BASE}/api/v1/site/assets/video-lessons/hero.png` });
    expect(hub.lessons[0]).toEqual({
      id: '7',
      n: 1,
      title: 'Introduction to Quadratics',
      subject: 'Mathematics',
      level: 'S3',
      topic: 'Quadratics',
      seconds: 842,
      watched: 842,
      added: '2026-09-02',
      mine: true,
      board: 'Quadratics',
    });
    expect(hub.lessons[1]).toMatchObject({ id: '8', n: 2, topic: 'More lessons', board: 'Mathematics', watched: 0, added: '2026-09-09' });
  });

  test('has no views, ratings, saves or topic quiz, since Maple keeps none', () => {
    // Act
    const hub = videoHubFromApi({ hero: null, lessons: [lesson({})] }, BASE);

    // Assert
    expect(hub.lessons[0].views).toBeUndefined();
    expect(hub.lessons[0].uploader).toBeUndefined();
    expect(hub.saved).toBeNull();
    expect(hub.quiz).toBe(false);
    expect(hub.hero).toBeNull();
  });

  test('offers each subject once, the one with the newest lesson first, and each level once', () => {
    // Act
    const hub = videoHubFromApi(
      {
        hero: null,
        lessons: [
          lesson({ subject: 'Biology', level: 'S3', added: '2026-10-01T08:00:00Z' }),
          lesson({ subject: 'Chemistry', level: 'S3', added: '2026-09-01T08:00:00Z' }),
          lesson({ subject: 'Mathematics', level: 'S3', added: '2026-09-15T08:00:00Z' }),
          lesson({ subject: 'Mathematics', level: 'S4', added: '2026-11-01T08:00:00Z' }),
        ],
      },
      BASE,
    );

    // Assert
    expect(hub.subjects).toEqual(['Mathematics', 'Biology', 'Chemistry']);
    expect(hub.levels).toEqual([
      { value: 'S3', label: 'S3' },
      { value: 'S4', label: 'S4' },
    ]);
  });
});

describe('what the page offers', () => {
  test('a real hub offers only tabs and sorts it has records for', () => {
    // Arrange
    const hub = videoHubFromApi({ hero: null, lessons: [lesson({})] }, BASE);

    // Act / Assert
    expect(lessonTabs(hub)).toEqual(['all', 'completed']);
    expect(lessonSorts(hub.lessons)).toEqual(['order', 'latest']);
  });

  test('the sample hub offers every tab and sort', () => {
    // Arrange
    const real = videoHubFromApi({ hero: null, lessons: [lesson({})] }, BASE);
    const sample = {
      ...real,
      lessons: [{ ...real.lessons[0], mine: false, uploader: 'Mr. Kato', views: 10, rating: 4.5, likes: 1, comments: 0 }],
      saved: { downloaded: [], later: [] },
    };

    // Act / Assert
    expect(lessonTabs(sample)).toEqual(['all', 'mine', 'downloaded', 'later', 'completed']);
    expect(lessonSorts(sample.lessons)).toEqual(['order', 'latest', 'popular', 'rating']);
  });
});
