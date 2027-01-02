import { studyDays, studyDone } from './study-line';

describe('what My Progress says of a learner’s study', () => {
  test.each([
    [0, 0, '0 videos · 0 books'],
    [1, 1, '1 video · 1 book'],
    [2, 5, '2 videos · 5 books'],
  ])('%d and %d', (videos_watched, books_opened, line) => {
    expect(studyDone({ videos_watched, books_opened })).toBe(line);
  });

  test('a single day is one day', () => {
    expect(studyDays({ active_study_days: 1 })).toBe('1 active day · Separate from mastery');
    expect(studyDays({ active_study_days: 4 })).toBe('4 active days · Separate from mastery');
  });
});
