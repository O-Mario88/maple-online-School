/** The learner's lessons at school on their Study Schedule. */
import { lessonSessions } from './class-lessons';

const lesson = { id: 1, date: '2027-03-03', start: '08:00', end: '08:40', name: 'Mathematics', subject: 'Mathematics', class: 'S1', room: 'Room 1', teacher: 'Ms. Nansubuga' };

test('a lesson is on its day, with its class, room and teacher', () => {
  expect(lessonSessions({ week_start: '2027-03-01', lessons: [lesson] })).toEqual([
    { day: 'Wed', start: '08:00', end: '08:40', subject: 'Mathematics', topic: 'S1 · Room 1 · Ms. Nansubuga', kind: 'lesson' },
  ]);
});

test('a class named after its subject is not named twice, and a bare lesson still says what it is', () => {
  const bare = { ...lesson, class: 'Mathematics', room: '', teacher: '' };
  expect(lessonSessions({ week_start: '2027-03-01', lessons: [bare] })[0].topic).toBe('Lesson at school');
});
