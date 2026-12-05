import { noteStamp } from './reader-notes';

describe('a learner’s notes', () => {
  test('a note is stamped with its page and the time it was written', () => {
    expect(noteStamp({ page: 4, created_at: new Date(2026, 11, 4, 14, 15).toISOString() })).toBe('Page 4 • 2:15 PM');
    expect(noteStamp({ page: 12, created_at: new Date(2026, 11, 4, 0, 5).toISOString() })).toBe('Page 12 • 12:05 AM');
    expect(noteStamp({ page: 1, created_at: new Date(2026, 11, 4, 12, 0).toISOString() })).toBe('Page 1 • 12:00 PM');
  });

  test('a note with an unreadable time shows its page alone', () => {
    expect(noteStamp({ page: 3, created_at: 'not a time' })).toBe('Page 3');
  });
});
