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
  watched: 0,
  last_watched: null,
  uploader: 'Ms. Achieng',
  views: 0,
  likes: 0,
  comments: 0,
  rating: null,
  board: '',
  ...over,
});

const hubOf = (lessons: ApiLesson[], over: Partial<Api> = {}): Api => ({ hero: null, lessons, saved: { later: [], downloaded: [] }, quizzes: [], ...over });

const BASE = 'http://localhost:8088';

describe('videoHubFromApi', () => {
  test('draws each recorded lesson as a video lesson of the learner, attended ones watched', () => {
    // Arrange
    const api = hubOf([lesson({ id: 7, done: true, watched: 842, last_watched: '2026-09-20T18:00:00Z' }), lesson({ id: 8, number: 2, title: 'Factorising', topic: '', seconds: 965, added: '2026-09-09T08:00:00Z' })], {
      hero: '/api/v1/site/assets/video-lessons/hero.png',
    });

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
      lastWatched: '2026-09-20',
      mine: true,
      board: 'Quadratics',
      uploader: 'Ms. Achieng',
      views: 0,
      likes: 0,
      comments: 0,
    });
    expect(hub.lessons[1]).toMatchObject({ id: '8', n: 2, topic: 'More lessons', board: 'Mathematics', watched: 0, added: '2026-09-09' });
  });

  test("draws where the learner is, who uploaded it, its figures and what its chalkboard writes", () => {
    // Act
    const hub = videoHubFromApi(hubOf([lesson({ watched: 756, last_watched: '2026-10-30T09:00:00Z', uploader: 'Mr. James Kato', views: 12400, likes: 1560, comments: 98, rating: 4.8, board: 'y = x²' })]), BASE);

    // Assert
    expect(hub.lessons[0]).toMatchObject({ watched: 756, lastWatched: '2026-10-30', uploader: 'Mr. James Kato', views: 12400, likes: 1560, comments: 98, rating: 4.8, board: 'y = x²' });
  });

  test('leaves out a rating no one gave', () => {
    // Act
    const hub = videoHubFromApi(hubOf([lesson({})]), BASE);

    // Assert
    expect(hub.lessons[0].rating).toBeUndefined();
    expect(hub.lessons[0].lastWatched).toBeUndefined();
    expect(hub.hero).toBeNull();
  });

  test("keeps the learner's saved lists and each subject's topic quiz", () => {
    // Act
    const hub = videoHubFromApi(hubOf([lesson({ id: 7 }), lesson({ id: 8, subject: 'Physics' })], { saved: { later: [7], downloaded: [8] }, quizzes: [{ subject: 'Mathematics', paper: 3 }] }), BASE);

    // Assert
    expect(hub.saved).toEqual({ later: ['7'], downloaded: ['8'] });
    expect(hub.quiz).toBe(true);
    expect(hub.quizPapers).toEqual({ Mathematics: '3' });
  });

  test('has no topic quiz where no subject has a practice paper', () => {
    expect(videoHubFromApi(hubOf([lesson({})]), BASE).quiz).toBe(false);
  });

  test('offers each subject once, the one with the newest lesson first, and each level once', () => {
    // Act
    const hub = videoHubFromApi(
      hubOf([
        lesson({ subject: 'Biology', level: 'S3', added: '2026-10-01T08:00:00Z' }),
        lesson({ subject: 'Chemistry', level: 'S3', added: '2026-09-01T08:00:00Z' }),
        lesson({ subject: 'Mathematics', level: 'S3', added: '2026-09-15T08:00:00Z' }),
        lesson({ subject: 'Mathematics', level: 'S4', added: '2026-11-01T08:00:00Z' }),
      ]),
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
  test("a real hub offers its saved lists, and sorts by rating only when every lesson was rated", () => {
    // Arrange
    const unrated = videoHubFromApi(hubOf([lesson({}), lesson({ id: 2, rating: 4.5 })]), BASE);
    const rated = videoHubFromApi(hubOf([lesson({ rating: 4.9 }), lesson({ id: 2, rating: 4.5 })]), BASE);

    // Act / Assert
    expect(lessonTabs(unrated)).toEqual(['all', 'downloaded', 'later', 'completed']);
    expect(lessonSorts(unrated.lessons)).toEqual(['order', 'latest']);
    expect(lessonSorts(rated.lessons)).toEqual(['order', 'latest', 'popular', 'rating']);
  });

  test('the sample hub offers every tab and sort', () => {
    // Arrange
    const real = videoHubFromApi(hubOf([lesson({})]), BASE);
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
