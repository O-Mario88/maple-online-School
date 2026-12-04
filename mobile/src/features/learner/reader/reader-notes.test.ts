import { noteStamp, numberedContents, percentRead, pageFromTrack } from './reader-notes';

describe('a learner’s notes and place in a book', () => {
  test('a note is stamped with its page and the time it was written', () => {
    expect(noteStamp({ page: 4, created_at: new Date(2026, 11, 4, 14, 15).toISOString() })).toBe('Page 4 • 2:15 PM');
    expect(noteStamp({ page: 12, created_at: new Date(2026, 11, 4, 0, 5).toISOString() })).toBe('Page 12 • 12:05 AM');
    expect(noteStamp({ page: 1, created_at: new Date(2026, 11, 4, 12, 0).toISOString() })).toBe('Page 1 • 12:00 PM');
  });

  test('a note with an unreadable time shows its page alone', () => {
    expect(noteStamp({ page: 3, created_at: 'not a time' })).toBe('Page 3');
  });

  test('how far through the book the learner is, in whole percent', () => {
    expect(percentRead(4, 24)).toBe(17);
    expect(percentRead(24, 24)).toBe(100);
    expect(percentRead(1, 0)).toBe(0);
  });

  test('the contents are numbered by chapter and section', () => {
    const contents = [
      { title: 'Introduction', page: 1, depth: 0 },
      { title: 'Our Changing Earth', page: 3, depth: 0 },
      { title: 'Landforms', page: 4, depth: 1 },
      { title: 'Rivers', page: 6, depth: 1 },
      { title: 'Weather', page: 9, depth: 0 },
      { title: 'Rain', page: 10, depth: 1 },
    ];
    expect(numberedContents(contents).map((c) => c.number)).toEqual(['1', '2', '2.1', '2.2', '3', '3.1']);
  });

  test('a section before any chapter is still numbered', () => {
    expect(numberedContents([{ title: 'Preface', page: 1, depth: 1 }]).map((c) => c.number)).toEqual(['0.1']);
  });

  test('a tap along the progress track turns to the page under it', () => {
    expect(pageFromTrack(0, 200, 24)).toBe(1);
    expect(pageFromTrack(100, 200, 24)).toBe(12);
    expect(pageFromTrack(200, 200, 24)).toBe(24);
    expect(pageFromTrack(250, 200, 24)).toBe(24);
    expect(pageFromTrack(50, 0, 24)).toBe(1);
  });
});
